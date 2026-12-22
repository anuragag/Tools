//! The ordered log of changes: encoding, and the client's background sender.

use std::collections::VecDeque;
use std::io::{self, Read, Write};
use std::net::TcpStream;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

use crate::tree::{Tree, EIO, ESTALE};

/// One change. Times are nanoseconds since 1970 and are part of the change, so
/// replay is exact.
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Op<'a> {
    Create { parent: u64, name: &'a [u8], ino: u64, mode: u32, uid: u32, gid: u32, rdev: u32, target: &'a [u8], time: u64 },
    Link { ino: u64, parent: u64, name: &'a [u8], time: u64 },
    Unlink { parent: u64, name: &'a [u8], dir: bool, time: u64 },
    Rename { from: u64, name: &'a [u8], to: u64, new_name: &'a [u8], flags: u32, time: u64 },
    SetAttr { ino: u64, set: u32, mode: u32, uid: u32, gid: u32, size: u64, atime: u64, mtime: u64, time: u64 },
    Write { ino: u64, offset: u64, data: &'a [u8], time: u64 },
}

struct Enc<'a>(&'a mut Vec<u8>);

impl Enc<'_> {
    fn u32(&mut self, v: u32) -> &mut Self {
        self.0.extend_from_slice(&v.to_le_bytes());
        self
    }
    fn u64(&mut self, v: u64) -> &mut Self {
        self.0.extend_from_slice(&v.to_le_bytes());
        self
    }
    fn bytes(&mut self, b: &[u8]) -> &mut Self {
        self.u32(b.len() as u32);
        self.0.extend_from_slice(b);
        self
    }
}

struct Dec<'a>(&'a [u8]);

impl<'a> Dec<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        if self.0.len() < n {
            return None;
        }
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        Some(a)
    }
    fn u32(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }
    fn u64(&mut self) -> Option<u64> {
        Some(u64::from_le_bytes(self.take(8)?.try_into().ok()?))
    }
    fn bytes(&mut self) -> Option<&'a [u8]> {
        let n = self.u32()? as usize;
        self.take(n)
    }
}

impl<'a> Op<'a> {
    pub fn encode(&self, out: &mut Vec<u8>) {
        let mut e = Enc(out);
        match *self {
            Op::Create { parent, name, ino, mode, uid, gid, rdev, target, time } => {
                e.u32(1).u64(parent).bytes(name).u64(ino).u32(mode).u32(uid).u32(gid).u32(rdev).bytes(target).u64(time)
            }
            Op::Link { ino, parent, name, time } => e.u32(2).u64(ino).u64(parent).bytes(name).u64(time),
            Op::Unlink { parent, name, dir, time } => e.u32(3).u64(parent).bytes(name).u32(dir as u32).u64(time),
            Op::Rename { from, name, to, new_name, flags, time } => {
                e.u32(4).u64(from).bytes(name).u64(to).bytes(new_name).u32(flags).u64(time)
            }
            Op::SetAttr { ino, set, mode, uid, gid, size, atime, mtime, time } => {
                e.u32(5).u64(ino).u32(set).u32(mode).u32(uid).u32(gid).u64(size).u64(atime).u64(mtime).u64(time)
            }
            Op::Write { ino, offset, data, time } => e.u32(6).u64(ino).u64(offset).u64(time).bytes(data),
        };
    }

    fn decode(d: &mut Dec<'a>) -> Option<Op<'a>> {
        Some(match d.u32()? {
            1 => Op::Create {
                parent: d.u64()?,
                name: d.bytes()?,
                ino: d.u64()?,
                mode: d.u32()?,
                uid: d.u32()?,
                gid: d.u32()?,
                rdev: d.u32()?,
                target: d.bytes()?,
                time: d.u64()?,
            },
            2 => Op::Link { ino: d.u64()?, parent: d.u64()?, name: d.bytes()?, time: d.u64()? },
            3 => Op::Unlink { parent: d.u64()?, name: d.bytes()?, dir: d.u32()? != 0, time: d.u64()? },
            4 => Op::Rename {
                from: d.u64()?,
                name: d.bytes()?,
                to: d.u64()?,
                new_name: d.bytes()?,
                flags: d.u32()?,
                time: d.u64()?,
            },
            5 => Op::SetAttr {
                ino: d.u64()?,
                set: d.u32()?,
                mode: d.u32()?,
                uid: d.u32()?,
                gid: d.u32()?,
                size: d.u64()?,
                atime: d.u64()?,
                mtime: d.u64()?,
                time: d.u64()?,
            },
            6 => {
                let (ino, offset, time) = (d.u64()?, d.u64()?, d.u64()?);
                Op::Write { ino, offset, time, data: d.bytes()? }
            }
            _ => return None,
        })
    }
}

/// Applies a batch. `seen` is called for each change that took effect.
pub fn replay(tree: &mut Tree, mut batch: &[u8], mut seen: impl FnMut(&Op)) -> Result<(), String> {
    while !batch.is_empty() {
        let mut d = Dec(batch);
        let op = Op::decode(&mut d).ok_or("malformed record")?;
        batch = d.0;
        match tree.apply(&op) {
            Ok(()) => seen(&op),
            // The owner may go on using a file after deleting it. Nobody else can see that.
            Err(ESTALE) if matches!(op, Op::Write { .. } | Op::SetAttr { .. }) => {}
            Err(e) => return Err(format!("error {e} applying {op:.200?}")),
        }
    }
    Ok(())
}

// ---- Messages between client and server: a 24-byte header, then the payload.

pub const HELLO: u32 = 1; // client: arg 1 to own the workspace, 0 to read it
pub const LOG: u32 = 2; // a batch; arg is its number. The same bytes go in the log file
pub const READY: u32 = 3; // server: the existing log has been sent
pub const ACK: u32 = 4; // server: every batch up to arg is durable
pub const BARRIER: u32 = 5; // reader asks, server passes it to the owner
pub const SYNCED: u32 = 6; // owner: everything before barrier arg has been sent
pub const BARRIER_DONE: u32 = 7;
pub const READERS: u32 = 8; // server tells the owner how many readers there are
pub const QUIET: u32 = 9; // owner: no changes until I ask
pub const CHANGING: u32 = 10; // owner asks to change again; server passes it to readers
pub const RECALLED: u32 = 11; // reader, then server: nobody relies on "quiet" any more

pub const RENEW: u32 = 12; // reader asks to rely on "quiet"; server echoes arg if it may

/// How long a reader may rely on "quiet", counted from when it asked. The
/// server counts from when it heard, plus a margin, so it always waits longer.
pub const QUIET_LEASE: Duration = Duration::from_secs(1);
pub const QUIET_MARGIN: Duration = Duration::from_millis(200);

pub const HEADER: usize = 24;
const MAX_PAYLOAD: u32 = 1 << 30;

pub struct Head {
    pub kind: u32,
    pub len: u32,
    pub arg: u64,
    crc: u32,
}

pub fn header(kind: u32, arg: u64, payload: &[u8]) -> [u8; HEADER] {
    let mut h = [0; HEADER];
    h[0..4].copy_from_slice(&kind.to_le_bytes());
    h[4..8].copy_from_slice(&(payload.len() as u32).to_le_bytes());
    h[8..16].copy_from_slice(&arg.to_le_bytes());
    h[16..20].copy_from_slice(&crc32c(payload).to_le_bytes());
    let own = crc32c(&h[..20]);
    h[20..24].copy_from_slice(&own.to_le_bytes());
    h
}

pub fn parse_header(h: &[u8; HEADER]) -> Option<Head> {
    let u = |i: usize| u32::from_le_bytes(h[i..i + 4].try_into().unwrap());
    let head = Head { kind: u(0), len: u(4), arg: u64::from_le_bytes(h[8..16].try_into().unwrap()), crc: u(16) };
    (u(20) == crc32c(&h[..20]) && head.len <= MAX_PAYLOAD).then_some(head)
}

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

/// Reads one message. `buf` gets the header and payload, ready to forward.
pub fn read_message(r: &mut impl Read, buf: &mut Vec<u8>) -> io::Result<Head> {
    let mut h = [0; HEADER];
    r.read_exact(&mut h)?;
    let head = parse_header(&h).ok_or_else(|| bad("damaged header"))?;
    buf.clear();
    buf.extend_from_slice(&h);
    if r.take(head.len as u64).read_to_end(buf)? != head.len as usize {
        return Err(io::ErrorKind::UnexpectedEof.into());
    }
    if crc32c(&buf[HEADER..]) != head.crc {
        return Err(bad("damaged payload"));
    }
    Ok(head)
}

pub fn send(w: &mut impl Write, kind: u32, arg: u64) -> io::Result<()> {
    w.write_all(&header(kind, arg, &[]))
}

/// CRC-32C, using the processor's instruction where there is one.
pub fn crc32c(data: &[u8]) -> u32 {
    #[cfg(target_arch = "x86_64")]
    if std::arch::is_x86_feature_detected!("sse4.2") {
        // SAFETY: the instruction is available.
        return unsafe { crc32c_sse42(data) };
    }
    crc32c_slow(data)
}

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "sse4.2")]
unsafe fn crc32c_sse42(data: &[u8]) -> u32 {
    use std::arch::x86_64::{_mm_crc32_u64, _mm_crc32_u8};
    let mut crc = !0u32 as u64;
    let mut words = data.chunks_exact(8);
    for w in &mut words {
        crc = _mm_crc32_u64(crc, u64::from_le_bytes(w.try_into().unwrap()));
    }
    words.remainder().iter().fold(crc as u32, |c, b| _mm_crc32_u8(c, *b)) ^ !0
}

fn crc32c_slow(data: &[u8]) -> u32 {
    !data.iter().fold(!0u32, |crc, b| {
        (0..8).fold(crc ^ *b as u32, |c, _| if c & 1 != 0 { c >> 1 ^ 0x82f6_3b78 } else { c >> 1 })
    })
}

// ---- The owner's sender.

const SEND_AT: usize = 1 << 20;
const SEND_EVERY: Duration = Duration::from_millis(50);
const MAX_UNSENT: u64 = 256 << 20;
const QUIET_AFTER: Duration = Duration::from_millis(100);

#[derive(Default)]
struct State {
    buf: Vec<u8>,
    first: Option<Instant>, // when the oldest unsent change was made
    last: Option<Instant>,
    logged: u64, // bytes appended, sent and confirmed since the start
    durable: u64,
    in_flight: VecDeque<(u64, u64)>, // batch number, value of `logged` at its end
    batch: u64,
    flush: bool,
    barriers: Vec<u64>,
    readers: u64,
    quiet: bool,
    asked: bool, // CHANGING sent, RECALLED not yet back
    dead: bool,
}

pub struct Log {
    state: Mutex<State>,
    wake_sender: Condvar,
    progress: Condvar,
}

impl Log {
    pub fn new(last_batch: u64) -> Log {
        Log {
            state: Mutex::new(State { batch: last_batch, ..State::default() }),
            wake_sender: Condvar::new(),
            progress: Condvar::new(),
        }
    }

    /// Call with the tree locked, so that the log has the order of the changes.
    pub fn append(&self, op: &Op) {
        let mut s = self.state.lock().unwrap();
        debug_assert!(!s.quiet);
        let before = s.buf.len();
        op.encode(&mut s.buf);
        s.logged += (s.buf.len() - before) as u64;
        let now = Instant::now();
        s.last = Some(now);
        let first = s.first.is_none();
        if first {
            s.first = Some(now);
        }
        if first || before < SEND_AT && s.buf.len() >= SEND_AT {
            self.wake_sender.notify_one();
        }
    }

    /// Waits while too much is unsent. Call without the tree locked.
    pub fn throttle(&self) {
        let mut s = self.state.lock().unwrap();
        while s.logged - s.durable > MAX_UNSENT && !s.dead {
            s = self.progress.wait(s).unwrap();
        }
    }

    /// Returns once everything logged so far is durable.
    pub fn sync(&self) -> Result<(), i32> {
        let mut s = self.state.lock().unwrap();
        let target = s.logged;
        while s.durable < target {
            if s.dead {
                return Err(EIO);
            }
            s.flush = true;
            self.wake_sender.notify_one();
            s = self.progress.wait(s).unwrap();
        }
        if s.dead { Err(EIO) } else { Ok(()) }
    }

    pub fn is_quiet(&self) -> bool {
        self.state.lock().unwrap().quiet
    }

    /// Asks readers to stop relying on "quiet", and waits until they have.
    pub fn leave_quiet(&self) -> Result<(), i32> {
        let mut s = self.state.lock().unwrap();
        while s.quiet {
            if s.dead {
                return Err(EIO);
            }
            if !s.asked {
                s.asked = true;
                self.wake_sender.notify_one();
            }
            s = self.progress.wait(s).unwrap();
        }
        Ok(())
    }

    pub fn is_dead(&self) -> bool {
        self.state.lock().unwrap().dead
    }

    fn die(&self, why: &str) {
        let mut s = self.state.lock().unwrap();
        if !s.dead {
            eprintln!("cfs: lost the server ({why}); changes are no longer saved");
        }
        s.dead = true;
        self.progress.notify_all();
        self.wake_sender.notify_all();
    }

    /// Sends batches until the connection fails. `lock_tree` stops changes
    /// while "quiet" is decided.
    pub fn run_sender<G>(&self, mut w: TcpStream, lock_tree: impl Fn() -> G) {
        let mut asked_sent = false;
        loop {
            let mut s = self.state.lock().unwrap();
            let (batch, end, number, barriers, ask) = loop {
                if s.dead {
                    return;
                }
                let due = s.first.map(|t| SEND_EVERY.saturating_sub(t.elapsed()));
                let ask = s.asked && !asked_sent;
                if ask || !s.barriers.is_empty() || s.flush || s.buf.len() >= SEND_AT || due == Some(Duration::ZERO) {
                    let batch = std::mem::take(&mut s.buf);
                    s.first = None;
                    s.flush = false;
                    let end = s.logged;
                    if !batch.is_empty() {
                        s.batch += 1;
                        let n = s.batch;
                        s.in_flight.push_back((n, end));
                    }
                    break (batch, end, s.batch, std::mem::take(&mut s.barriers), ask);
                }
                // Nothing to send. Offer "quiet" if a reader could use it.
                let idle = s.last.map_or(QUIET_AFTER, |t| t.elapsed());
                let can = s.readers > 0 && !s.quiet && s.first.is_none();
                if can && idle >= QUIET_AFTER && s.durable == s.logged {
                    drop(s);
                    let _tree = lock_tree();
                    s = self.state.lock().unwrap();
                    if s.first.is_none() && s.durable == s.logged && s.barriers.is_empty() && !s.dead {
                        s.quiet = true;
                        asked_sent = false;
                        if let Err(e) = send(&mut w, QUIET, 0) {
                            drop(s);
                            return self.die(&e.to_string());
                        }
                    }
                    continue;
                }
                let wait = due.unwrap_or(if can { QUIET_AFTER.saturating_sub(idle).max(Duration::from_millis(1)) } else { Duration::from_secs(3600) });
                s = self.wake_sender.wait_timeout(s, wait).unwrap().0;
            };
            let _ = end;
            drop(s);
            let mut go = || -> io::Result<()> {
                if ask {
                    asked_sent = true;
                    send(&mut w, CHANGING, 0)?;
                }
                if !batch.is_empty() {
                    w.write_all(&header(LOG, number, &batch))?;
                    w.write_all(&batch)?;
                }
                barriers.iter().try_for_each(|b| send(&mut w, SYNCED, *b))
            };
            if let Err(e) = go() {
                return self.die(&e.to_string());
            }
        }
    }

    /// Handles the server's replies until the connection fails.
    pub fn run_receiver(&self, mut r: impl Read) {
        let mut buf = Vec::new();
        loop {
            let head = match read_message(&mut r, &mut buf) {
                Ok(h) => h,
                Err(e) => return self.die(&e.to_string()),
            };
            let mut s = self.state.lock().unwrap();
            match head.kind {
                ACK => {
                    while s.in_flight.front().is_some_and(|b| b.0 <= head.arg) {
                        s.durable = s.in_flight.pop_front().unwrap().1;
                    }
                    self.progress.notify_all();
                }
                BARRIER => s.barriers.push(head.arg),
                READERS => s.readers = head.arg,
                RECALLED => {
                    s.quiet = false;
                    s.asked = false;
                    s.last = Some(Instant::now());
                    self.progress.notify_all();
                }
                _ => {}
            }
            self.wake_sender.notify_one();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc_matches_the_published_check_value() {
        assert_eq!(crc32c(b"123456789"), 0xe306_9283);
        assert_eq!(crc32c_slow(b"123456789"), 0xe306_9283);
    }

    #[test]
    fn records_survive_a_round_trip_and_truncation_is_caught() {
        let ops = [
            Op::Create { parent: 1, name: b"a", ino: 2, mode: 0o100644, uid: 3, gid: 4, rdev: 5, target: b"", time: 6 },
            Op::Link { ino: 2, parent: 1, name: b"b", time: 7 },
            Op::Unlink { parent: 1, name: b"b", dir: false, time: 8 },
            Op::Rename { from: 1, name: b"a", to: 1, new_name: b"c", flags: 0, time: 9 },
            Op::SetAttr { ino: 2, set: 63, mode: 1, uid: 2, gid: 3, size: 4, atime: 5, mtime: 6, time: 7 },
            Op::Write { ino: 2, offset: 1, data: b"xyz", time: 8 },
        ];
        for op in ops {
            let mut buf = Vec::new();
            op.encode(&mut buf);
            assert_eq!(Op::decode(&mut Dec(&buf)), Some(op));
            for cut in 0..buf.len() {
                assert_eq!(Op::decode(&mut Dec(&buf[..cut])), None);
            }
        }
    }
}
