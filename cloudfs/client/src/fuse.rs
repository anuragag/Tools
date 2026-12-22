//! The FUSE side: answers the kernel's requests from the tree.
//!
//! Requests arrive over /dev/fuse, or over io_uring on newer kernels, which
//! saves a system call and a CPU switch per request.

use std::collections::HashMap;
use std::fs::File;
use std::io::{self, IoSlice, Read, Write};
use std::net::TcpStream;
use std::os::fd::AsRawFd;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime};

use crate::log::*;
use crate::sys::{self, Ring};
use crate::tree::*;

const ENOSYS: i32 = 38;
const EROFS: i32 = 30;
const EOPNOTSUPP: i32 = 95;

const MAX_WRITE: usize = 1 << 20;
const IN_HEADER: usize = 40;
const OUT_HEADER: usize = 16;
/// How long the kernel may trust what it caches. The owner is the only writer.
const OWNER_TTL: u64 = 24 * 3600;
const LEASE: Duration = Duration::from_secs(10);
/// How long to try an owner that has already let one lease run out.
const SILENT_WAIT: Duration = Duration::from_millis(100);

pub struct Options {
    pub dir: String,
    pub read_only: bool,
    pub uring: bool,
    pub writeback: bool,
    pub threads: usize,
}

struct In {
    opcode: u32,
    unique: u64,
    ino: u64,
    uid: u32,
    gid: u32,
}

fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes(b[i..i + 4].try_into().unwrap())
}

fn u64_at(b: &[u8], i: usize) -> u64 {
    u64::from_le_bytes(b[i..i + 8].try_into().unwrap())
}

impl In {
    fn parse(b: &[u8]) -> In {
        In { opcode: u32_at(b, 4), unique: u64_at(b, 8), ino: u64_at(b, 16), uid: u32_at(b, 24), gid: u32_at(b, 28) }
    }
}

/// Size of the fixed structure at the start of each request; names or data follow it.
fn fixed_size(opcode: u32) -> usize {
    match opcode {
        3 | 8 | 20 | 30 | 35 | 45 => 16,          // getattr mknod fsync fsyncdir create rename2
        4 => 88,                                  // setattr
        9 | 12 | 13 | 14 | 27 | 2 | 42 => 8,      // mkdir rename link open opendir forget batch_forget
        15 | 16 | 28 | 44 => 40,                  // read write readdir readdirplus
        18 | 25 | 29 | 46 => 24,                  // release flush releasedir lseek
        43 => 32,                                 // fallocate
        _ => 0,
    }
}

/// Splits "a\0b\0" into names.
fn names(b: &[u8]) -> impl Iterator<Item = &[u8]> {
    b.split(|c| *c == 0)
}

fn now() -> u64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_nanos() as u64)
}

/// Writes a reply structure field by field.
struct Out<'a> {
    buf: &'a mut [u8],
    len: usize,
}

impl Out<'_> {
    fn bytes(&mut self, b: &[u8]) -> &mut Self {
        self.buf[self.len..self.len + b.len()].copy_from_slice(b);
        self.len += b.len();
        self
    }
    fn u32(&mut self, v: u32) -> &mut Self {
        self.bytes(&v.to_le_bytes())
    }
    fn u64(&mut self, v: u64) -> &mut Self {
        self.bytes(&v.to_le_bytes())
    }
    fn attr(&mut self, ino: u64, i: &Inode) -> &mut Self {
        const S: u64 = 1_000_000_000;
        let size = i.size();
        self.u64(ino).u64(size).u64(size.div_ceil(512)).u64(i.atime / S).u64(i.mtime / S).u64(i.ctime / S);
        self.u32((i.atime % S) as u32).u32((i.mtime % S) as u32).u32((i.ctime % S) as u32);
        self.u32(i.mode).u32(i.nlink).u32(i.uid).u32(i.gid).u32(i.rdev).u32(4096).u32(0)
    }
}

/// What a reader needs to know that its copy is current.
#[derive(Default)]
struct Freshness {
    quiet: bool,
    trusted_until: Option<Instant>, // while quiet: how long our copy is known to be current
    asked: Vec<(u64, Instant)>,     // renewals sent, and when
    owner_silent: bool,             // the last barrier timed out
    done: u64, // highest finished barrier
    dead: bool,
}

pub struct Fs {
    tree: Mutex<Tree>,
    log: Log,
    opts: Options,
    dev: File,
    fresh: Mutex<Freshness>,
    fresh_changed: Condvar,
    next_barrier: AtomicU64,
    to_server: Mutex<TcpStream>,
}

impl Fs {
    // ---- Readers: is our copy current?

    /// On a reader, waits until every file the owner has closed is visible here.
    fn make_current(&self) -> Result<()> {
        if !self.opts.read_only {
            return Ok(());
        }
        let mut f = self.fresh.lock().unwrap();
        if f.trusted_until.is_some_and(|t| Instant::now() < t) {
            return Ok(());
        }
        // Holding `fresh` keeps barrier numbers in the order they are sent.
        let mine = self.next_barrier.fetch_add(1, Ordering::Relaxed) + 1;
        if send(&mut *self.to_server.lock().unwrap(), BARRIER, mine & 0xffff_ffff).is_err() {
            return Err(EIO);
        }
        // An owner that doesn't answer within its lease doesn't get to block us:
        // we carry on with its last durable changes.
        let wait = if f.owner_silent { SILENT_WAIT } else { LEASE };
        let r = self.fresh_changed.wait_timeout_while(f, wait, |f| f.done < mine && !f.dead).unwrap();
        f = r.0;
        f.owner_silent = r.1.timed_out();
        if f.dead { Err(EIO) } else { Ok(()) }
    }

    /// On a reader, asks to rely on "quiet" for another lease.
    fn renew(&self) -> io::Result<()> {
        let mut f = self.fresh.lock().unwrap();
        if !f.quiet {
            return Ok(());
        }
        let n = self.next_barrier.fetch_add(1, Ordering::Relaxed) + 1;
        f.asked.retain(|a| a.1.elapsed() < QUIET_LEASE);
        f.asked.push((n, Instant::now()));
        send(&mut *self.to_server.lock().unwrap(), RENEW, n)
    }

    /// On a reader, applies what the server sends.
    pub fn run_reader(&self, mut r: impl Read) {
        let mut buf = Vec::new();
        let lost = loop {
            let h = match read_message(&mut r, &mut buf) {
                Ok(h) => h,
                Err(e) => break e.to_string(),
            };
            match h.kind {
                LOG => {
                    let mut changed = HashMap::new();
                    let mut mark = |i: u64| {
                        changed.insert(i, ());
                    };
                    let mut tree = self.tree.lock().unwrap();
                    let r = replay(&mut tree, &buf[HEADER..], |op| match *op {
                        Op::Create { parent, .. } | Op::Unlink { parent, .. } => mark(parent),
                        Op::Link { ino, parent, .. } => {
                            mark(parent);
                            mark(ino);
                        }
                        Op::Rename { from, to, .. } => {
                            mark(from);
                            mark(to);
                        }
                        Op::SetAttr { ino, .. } | Op::Write { ino, .. } => mark(ino),
                    });
                    // The kernel may need the tree to finish dropping a page, so let go first.
                    changed.retain(|i, _| tree.inodes.get(i).is_some_and(|n| n.lookups > 0));
                    drop(tree);
                    if let Err(e) = r {
                        break e;
                    }
                    changed.keys().for_each(|i| self.drop_kernel_cache(*i));
                }
                BARRIER_DONE => {
                    let mut f = self.fresh.lock().unwrap();
                    f.done = f.done.max(h.arg);
                    self.fresh_changed.notify_all();
                }
                QUIET => {
                    self.fresh.lock().unwrap().quiet = true;
                    if let Err(e) = self.renew() {
                        break e.to_string();
                    }
                }
                RENEW => {
                    let mut f = self.fresh.lock().unwrap();
                    if let Some((_, sent)) = f.asked.iter().find(|a| a.0 == h.arg).copied() {
                        f.trusted_until = Some(sent + QUIET_LEASE);
                    }
                }
                CHANGING => {
                    let mut f = self.fresh.lock().unwrap();
                    f.quiet = false;
                    f.trusted_until = None;
                    f.asked.clear();
                    drop(f);
                    if let Err(e) = send(&mut *self.to_server.lock().unwrap(), RECALLED, 0) {
                        break e.to_string();
                    }
                }
                _ => {}
            }
        };
        eprintln!("cfs: lost the server ({lost})");
        let mut f = self.fresh.lock().unwrap();
        f.dead = true;
        f.quiet = false;
        f.trusted_until = None;
        self.fresh_changed.notify_all();
    }

    fn drop_kernel_cache(&self, ino: u64) {
        const INVAL_INODE: i32 = 2;
        let mut b = [0u8; OUT_HEADER + 24];
        b[0..4].copy_from_slice(&((OUT_HEADER + 24) as u32).to_le_bytes());
        b[4..8].copy_from_slice(&INVAL_INODE.to_le_bytes());
        b[16..24].copy_from_slice(&ino.to_le_bytes());
        let _ = (&self.dev).write(&b); // fails if the kernel has nothing cached
    }

    // ---- The owner: making changes

    fn lock_for_change(&self) -> Result<MutexGuard<'_, Tree>> {
        if self.opts.read_only {
            return Err(EROFS);
        }
        self.log.throttle();
        loop {
            let tree = self.tree.lock().unwrap();
            if self.log.is_dead() {
                return Err(EIO);
            }
            if !self.log.is_quiet() {
                return Ok(tree);
            }
            drop(tree);
            self.log.leave_quiet()?;
        }
    }

    fn change(&self, tree: &mut Tree, op: Op) -> Result<()> {
        tree.apply(&op)?;
        self.log.append(&op);
        Ok(())
    }

    fn create(&self, h: &In, name: &[u8], mode: u32, rdev: u32, target: &[u8], out: &mut Out) -> Result<()> {
        let mut t = self.lock_for_change()?;
        let ino = t.next_ino;
        let dir = t.get(h.ino)?;
        // A set-group-ID directory passes its group on.
        let (gid, mode) = match dir.mode & 0o2000 != 0 {
            true if mode & S_IFMT == S_IFDIR => (dir.gid, mode | 0o2000),
            true => (dir.gid, mode),
            false => (h.gid, mode),
        };
        let op = Op::Create { parent: h.ino, name, ino, mode, uid: h.uid, gid, rdev, target, time: now() };
        self.change(&mut t, op)?;
        self.entry(&mut t, ino, out)
    }

    /// Replies with a file's identity, which gives the kernel a reference to it.
    fn entry(&self, t: &mut Tree, ino: u64, out: &mut Out) -> Result<()> {
        let ttl = if self.opts.read_only { 0 } else { OWNER_TTL };
        let i = t.inodes.get_mut(&ino).ok_or(ESTALE)?;
        i.lookups += 1;
        out.u64(ino).u64(0).u64(ttl).u64(ttl).u64(0).attr(ino, i);
        Ok(())
    }

    fn readdir(&self, ino: u64, pos: u64, size: usize, plus: bool, out: &mut Out) -> Result<()> {
        let mut tree = self.tree.lock().unwrap();
        let t = &mut *tree;
        let d = t.dir(ino)?;
        let fixed = [(1, &b"."[..], ino), (2, &b".."[..], d.parent)];
        let entries = fixed.into_iter().filter(|e| e.0 > pos).chain(d.after(pos.max(2)));
        let head = if plus { 128 } else { 0 };
        let mut given = Vec::new();
        for (at, name, child) in entries {
            let len = (head + 24 + name.len()).next_multiple_of(8);
            if out.len + len > size {
                break;
            }
            let start = out.len;
            let i = t.get(child)?;
            if plus && at > 2 {
                let ttl = if self.opts.read_only { 0 } else { OWNER_TTL };
                out.u64(child).u64(0).u64(ttl).u64(ttl).u64(0).attr(child, i);
                given.push(child);
            } else if plus {
                out.bytes(&[0; 128]); // the kernel ignores these for "." and ".."
            }
            out.u64(child).u64(at).u32(name.len() as u32).u32((i.mode & S_IFMT) >> 12).bytes(name);
            out.bytes(&[0; 8][..start + len - out.len]);
        }
        for i in given {
            if let Some(i) = t.inodes.get_mut(&i) {
                i.lookups += 1;
            }
        }
        Ok(())
    }

    fn setattr(&self, h: &In, a: &[u8], out: &mut Out) -> Result<()> {
        const ATIME_NOW: u32 = 1 << 7;
        const MTIME_NOW: u32 = 1 << 8;
        let (set, time) = (u32_at(a, 0), now());
        let stamp = |sec: usize, nsec: usize| u64_at(a, sec).wrapping_mul(1_000_000_000).wrapping_add(u32_at(a, nsec) as u64);
        let mut t = self.lock_for_change()?;
        let op = Op::SetAttr {
            ino: h.ino,
            set: set & (SET_MODE | SET_UID | SET_GID | SET_SIZE | SET_ATIME | SET_MTIME),
            mode: u32_at(a, 68),
            uid: u32_at(a, 76),
            gid: u32_at(a, 80),
            size: u64_at(a, 16),
            atime: if set & ATIME_NOW != 0 { time } else { stamp(32, 56) },
            mtime: if set & MTIME_NOW != 0 { time } else { stamp(40, 60) },
            time,
        };
        self.change(&mut t, op)?;
        self.attr(&t, h.ino, out)
    }

    fn attr(&self, t: &Tree, ino: u64, out: &mut Out) -> Result<()> {
        let ttl = if self.opts.read_only { 0 } else { OWNER_TTL };
        out.u64(ttl).u64(0).attr(ino, t.get(ino)?);
        Ok(())
    }

    /// Answers one request. `a` is its fixed structure and `rest` what follows.
    fn answer(&self, h: &In, a: &[u8], rest: &[u8], out: &mut Out) -> Result<()> {
        let name = || names(rest).next().unwrap_or_default();
        match h.opcode {
            1 => {
                self.make_current()?;
                let mut t = self.tree.lock().unwrap();
                match t.lookup(h.ino, name()) {
                    Ok(ino) => self.entry(&mut t, ino, out)?,
                    // Inode 0 lets the kernel remember that the name doesn't exist.
                    Err(ENOENT) if !self.opts.read_only => {
                        out.u64(0).u64(0).u64(OWNER_TTL).bytes(&[0; 104]);
                    }
                    Err(e) => return Err(e),
                }
            }
            3 => {
                self.make_current()?;
                self.attr(&self.tree.lock().unwrap(), h.ino, out)?;
            }
            4 => self.setattr(h, a, out)?,
            5 => match &self.tree.lock().unwrap().get(h.ino)?.body {
                Body::Link(target) => drop(out.bytes(target)),
                _ => return Err(EINVAL),
            },
            6 => {
                let mut n = names(rest);
                let (name, target) = (n.next().unwrap_or_default(), n.next().unwrap_or_default());
                self.create(h, name, S_IFLNK | 0o777, 0, target, out)?;
            }
            8 => self.create(h, name(), u32_at(a, 0), u32_at(a, 4), b"", out)?,
            9 => self.create(h, name(), S_IFDIR | u32_at(a, 0) & 0o7777, 0, b"", out)?,
            10 | 11 => {
                let op = Op::Unlink { parent: h.ino, name: name(), dir: h.opcode == 11, time: now() };
                self.change(&mut *self.lock_for_change()?, op)?;
            }
            12 | 45 => {
                let mut n = names(rest);
                let (name, new_name) = (n.next().unwrap_or_default(), n.next().unwrap_or_default());
                let flags = if h.opcode == 45 { u32_at(a, 8) } else { 0 };
                let op = Op::Rename { from: h.ino, name, to: u64_at(a, 0), new_name, flags, time: now() };
                self.change(&mut *self.lock_for_change()?, op)?;
            }
            13 => {
                let ino = u64_at(a, 0);
                let mut t = self.lock_for_change()?;
                self.change(&mut t, Op::Link { ino, parent: h.ino, name: name(), time: now() })?;
                self.entry(&mut t, ino, out)?;
            }
            // "Not implemented" tells the kernel to open files without asking again.
            14 => return Err(ENOSYS),
            27 if !self.opts.read_only => return Err(ENOSYS),
            27 => {
                self.make_current()?;
                const KEEP_CACHE: u32 = 2;
                out.u64(0).u32(KEEP_CACHE).u32(0);
            }
            15 => {
                let (offset, size) = (u64_at(a, 8) as usize, u32_at(a, 16) as usize);
                let t = self.tree.lock().unwrap();
                let Body::File(d) = &t.get(h.ino)?.body else { return Err(EINVAL) };
                let end = offset.saturating_add(size).min(d.len());
                out.bytes(d.get(offset..end).unwrap_or_default());
            }
            16 => {
                let size = u32_at(a, 16);
                let data = rest.get(..size as usize).ok_or(EINVAL)?;
                let op = Op::Write { ino: h.ino, offset: u64_at(a, 8), data, time: now() };
                self.change(&mut *self.lock_for_change()?, op)?;
                out.u32(size).u32(0);
            }
            17 => {
                let files = self.tree.lock().unwrap().inodes.len() as u64;
                let free = 1u64 << 30; // blocks; the server's disk is the real limit
                out.u64(2 * free).u64(free).u64(free).u64(files + free).u64(free);
                out.u32(4096).u32(255).u32(4096).bytes(&[0; 28]);
            }
            18 | 29 => {}
            20 | 30 if self.opts.read_only => {}
            20 | 30 => self.log.sync()?,
            28 | 44 => self.readdir(h.ino, u64_at(a, 8), u32_at(a, 16) as usize, h.opcode == 44, out)?,
            35 => {
                self.create(h, name(), S_IFREG | u32_at(a, 4) & 0o7777, 0, b"", out)?;
                const KEEP_CACHE: u32 = 2;
                out.u64(0).u32(KEEP_CACHE).u32(0);
            }
            38 => {
                if !self.opts.read_only {
                    self.log.sync()?;
                }
            }
            43 | 51 => return Err(EOPNOTSUPP), // fallocate, tmpfile: callers have a fallback
            _ => return Err(ENOSYS),
        }
        Ok(())
    }

    /// Handles requests that get no reply. Returns true if this was one.
    fn no_reply(&self, h: &In, body: &[u8]) -> bool {
        match h.opcode {
            2 => self.tree.lock().unwrap().forget(h.ino, u64_at(body, 0)),
            42 => {
                let mut t = self.tree.lock().unwrap();
                let n = u32_at(body, 0) as usize;
                body[8..].chunks_exact(16).take(n).for_each(|f| t.forget(u64_at(f, 0), u64_at(f, 8)));
            }
            36 => {} // interrupt: every wait here is bounded
            _ => return false,
        }
        true
    }

    // ---- Transports

    /// Agrees on features with the kernel. Returns whether io_uring is on.
    fn init(&self) -> io::Result<bool> {
        const ASYNC_READ: u64 = 1;
        const BIG_WRITES: u64 = 1 << 5;
        const READDIRPLUS: u64 = 1 << 13;
        const READDIRPLUS_AUTO: u64 = 1 << 14;
        const WRITEBACK_CACHE: u64 = 1 << 16;
        const NO_OPEN: u64 = 1 << 17;
        const PARALLEL_DIROPS: u64 = 1 << 18;
        const MAX_PAGES: u64 = 1 << 22;
        const CACHE_SYMLINKS: u64 = 1 << 23;
        const NO_OPENDIR: u64 = 1 << 24;
        const EXPLICIT_INVAL_DATA: u64 = 1 << 25;
        const INIT_EXT: u64 = 1 << 30;
        const OVER_IO_URING: u64 = 1 << 41;

        let mut b = vec![0; MAX_WRITE + 4096];
        let n = (&self.dev).read(&mut b)?;
        let h = In::parse(&b);
        if h.opcode != 26 || n < IN_HEADER + 16 {
            return Err(io::Error::other("the kernel didn't start with INIT"));
        }
        let a = &b[IN_HEADER..];
        let (major, minor, mut offered) = (u32_at(a, 0), u32_at(a, 4), u32_at(a, 12) as u64);
        if major != 7 || minor < 31 {
            return Err(io::Error::other(format!("unsupported FUSE version {major}.{minor}")));
        }
        if offered & INIT_EXT != 0 {
            offered |= (u32_at(a, 16) as u64) << 32;
        }
        let mut want = ASYNC_READ | BIG_WRITES | READDIRPLUS | READDIRPLUS_AUTO | NO_OPEN | PARALLEL_DIROPS
            | MAX_PAGES | CACHE_SYMLINKS | EXPLICIT_INVAL_DATA | INIT_EXT;
        if !self.opts.read_only {
            want |= NO_OPENDIR;
        }
        if self.opts.writeback {
            want |= WRITEBACK_CACHE;
        }
        if self.opts.uring {
            want |= OVER_IO_URING;
        }
        let flags = want & offered;
        let mut buf = [0; 64];
        let mut out = Out { buf: &mut buf, len: 0 };
        out.u32(7).u32(minor.min(42)).u32(u32_at(a, 8)).u32(flags as u32).u32(64 | 48 << 16);
        out.u32(MAX_WRITE as u32).u32(1).u32((MAX_WRITE / 4096) as u32).u32((flags >> 32) as u32);
        self.reply(h.unique, 0, &buf)?;
        Ok(flags & OVER_IO_URING != 0)
    }

    fn reply(&self, unique: u64, error: i32, body: &[u8]) -> io::Result<()> {
        let mut h = [0; OUT_HEADER];
        h[0..4].copy_from_slice(&((OUT_HEADER + body.len()) as u32).to_le_bytes());
        h[4..8].copy_from_slice(&(-error).to_le_bytes());
        h[8..16].copy_from_slice(&unique.to_le_bytes());
        match (&self.dev).write_vectored(&[IoSlice::new(&h), IoSlice::new(body)]) {
            Err(e) if e.raw_os_error() != Some(ENOENT) => Err(e), // ENOENT: the caller was interrupted
            _ => Ok(()),
        }
    }

    fn serve_device(&self) -> io::Result<()> {
        let mut b = vec![0; MAX_WRITE + 4096];
        let mut reply = vec![0; MAX_WRITE];
        loop {
            let n = match (&self.dev).read(&mut b) {
                Ok(n) => n,
                Err(e) if matches!(e.raw_os_error(), Some(ENOENT | 4 | 11)) => continue,
                Err(e) if e.raw_os_error() == Some(19) => return Ok(()), // unmounted
                Err(e) => return Err(e),
            };
            let h = In::parse(&b);
            let body = &b[IN_HEADER..n];
            if self.no_reply(&h, body) {
                continue;
            }
            let (fixed, rest) = body.split_at(fixed_size(h.opcode).min(body.len()));
            let mut out = Out { buf: &mut reply, len: 0 };
            let r = self.answer(&h, fixed, rest, &mut out);
            let len = if r.is_ok() { out.len } else { 0 };
            self.reply(h.unique, r.err().unwrap_or(0), &reply[..len])?;
        }
    }

    fn serve_uring(&self, queue: usize) -> io::Result<()> {
        const REGISTER: u32 = 1;
        const COMMIT_AND_FETCH: u32 = 2;
        const HEADERS: usize = 288; // struct fuse_uring_req_header
        const RING_PART: usize = 256;
        const NOT_CONNECTED: i32 = -107;

        sys::pin_to_cpu(queue);
        let mut ring = Ring::new()?;
        // u64s, so that the kernel's structures are aligned.
        let mut headers = vec![0u64; HEADERS / 8];
        let mut payload = vec![0u8; MAX_WRITE];
        let mut request = Vec::with_capacity(MAX_WRITE);
        let iov: [u64; 4] = [headers.as_mut_ptr() as u64, HEADERS as u64, payload.as_mut_ptr() as u64, MAX_WRITE as u64];
        let (mut op, mut commit) = (REGISTER, 0u64);
        loop {
            let mut cmd = [0u8; 24];
            cmd[8..16].copy_from_slice(&commit.to_le_bytes());
            cmd[16..18].copy_from_slice(&(queue as u16).to_le_bytes());
            // SAFETY: `iov` and both buffers outlive the call, and nothing else touches them meanwhile.
            match unsafe { ring.command(self.dev.as_raw_fd(), op, iov.as_ptr() as u64, 2, &cmd)? } {
                0 => {}
                NOT_CONNECTED | -103 => return Ok(()), // unmounted
                e if e == -4 || e == -11 => continue,
                e => return Err(io::Error::from_raw_os_error(-e)),
            }
            // SAFETY: `headers` holds HEADERS initialised bytes and is only used through `head` until the next call.
            let head = unsafe { std::slice::from_raw_parts_mut(headers.as_mut_ptr().cast::<u8>(), HEADERS) };
            let h = In::parse(head);
            commit = u64_at(head, RING_PART + 8);
            let size = u32_at(head, RING_PART + 16) as usize;
            let mut fixed = [0; 128];
            fixed.copy_from_slice(&head[128..256]);
            // The reply goes in the same buffer, so move the request out of the way.
            request.clear();
            request.extend_from_slice(&payload[..size.min(MAX_WRITE)]);
            let mut out = Out { buf: &mut payload, len: 0 };
            let r = self.answer(&h, &fixed, &request, &mut out);
            let len = if r.is_ok() { out.len } else { 0 };
            head[0..4].copy_from_slice(&((OUT_HEADER + len) as u32).to_le_bytes());
            head[4..8].copy_from_slice(&(-r.err().unwrap_or(0)).to_le_bytes());
            head[8..16].copy_from_slice(&h.unique.to_le_bytes());
            head[RING_PART + 16..RING_PART + 20].copy_from_slice(&(len as u32).to_le_bytes());
            op = COMMIT_AND_FETCH;
        }
    }
}

/// Mounts the workspace and serves it until it is unmounted.
pub fn run(server: &str, opts: Options) -> io::Result<()> {
    let mut conn = TcpStream::connect(server)?;
    conn.set_nodelay(true)?;
    send(&mut conn, HELLO, !opts.read_only as u64)?;
    let mut from_server = io::BufReader::with_capacity(1 << 20, conn.try_clone()?);
    let (mut tree, mut buf) = (Tree::new(), Vec::new());
    let batch = loop {
        let h = read_message(&mut from_server, &mut buf)?;
        match h.kind {
            LOG => replay(&mut tree, &buf[HEADER..], |_| {}).map_err(io::Error::other)?,
            READY => break h.arg,
            _ => return Err(io::Error::other("unexpected message while loading")),
        }
    };
    let dev = File::options().read(true).write(true).open("/dev/fuse")?;
    sys::mount_fuse(&opts.dir, dev.as_raw_fd(), opts.read_only)?;
    let fs = Arc::new(Fs {
        tree: Mutex::new(tree),
        log: Log::new(batch),
        dev,
        fresh: Mutex::default(),
        fresh_changed: Condvar::new(),
        next_barrier: AtomicU64::new(0),
        to_server: Mutex::new(conn.try_clone()?),
        opts,
    });
    if fs.opts.read_only {
        let f = fs.clone();
        std::thread::spawn(move || f.run_reader(from_server));
        let f = fs.clone();
        std::thread::spawn(move || {
            while f.renew().is_ok() {
                std::thread::sleep(QUIET_LEASE / 3);
            }
        });
    } else {
        let f = fs.clone();
        std::thread::spawn(move || f.log.run_receiver(from_server));
        let f = fs.clone();
        std::thread::spawn(move || f.log.run_sender(conn, || f.tree.lock().unwrap()));
    }
    let result = fs.init().and_then(|uring| {
        if fs.opts.uring && !uring {
            eprintln!("cfs: no io_uring here (needs Linux 6.14 and fuse.enable_uring=Y); using /dev/fuse");
        }
        let mut workers = Vec::new();
        if uring {
            for queue in 0..sys::possible_cpus() {
                for _ in 0..fs.opts.threads {
                    let f = fs.clone();
                    workers.push(std::thread::spawn(move || f.serve_uring(queue)));
                }
            }
        }
        // With io_uring, "forget" still comes this way.
        for _ in 0..if uring { 1 } else { fs.opts.threads * 2 } {
            let f = fs.clone();
            workers.push(std::thread::spawn(move || f.serve_device()));
        }
        workers.into_iter().try_for_each(|w| w.join().expect("worker panicked"))
    });
    sys::unmount(&fs.opts.dir);
    if !fs.opts.read_only && fs.log.sync().is_err() {
        return Err(io::Error::other("the last changes were not saved"));
    }
    result
}
