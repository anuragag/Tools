//! The log server: makes the owner's batches durable and passes them to readers.
//!
//! One workspace, one machine. Replication, S3, encryption and authentication
//! are not here yet, so it must only listen on a private address.

use std::collections::HashMap;
use std::fs::{File, OpenOptions};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::log::*;

const GROUP: usize = 8 << 20;

struct Shared {
    log_path: String,
    commit_delay: Duration,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    len: u64, // durable bytes in the log file
    batch: u64,
    owner: Option<TcpStream>,
    owner_id: u64,
    quiet: bool,
    recalling: u64,         // number of the recall in progress, or 0
    recalls: u64,
    recall_waits: Vec<u64>, // readers that haven't confirmed it
    leases: HashMap<u64, Instant>, // when each reader last got leave to rely on "quiet"
    readers: HashMap<u64, Sender<Arc<Vec<u8>>>>,
    barriers: Vec<(u64, u64)>, // reader, its barrier number
    next_id: u64,
}

impl State {
    fn tell_owner(&mut self, kind: u32, arg: u64) {
        if let Some(o) = &mut self.owner {
            let _ = send(o, kind, arg);
        }
    }

    fn tell_reader(&self, id: u64, kind: u32, arg: u64) {
        if let Some(r) = self.readers.get(&id) {
            let _ = r.send(Arc::new(header(kind, arg, &[]).to_vec()));
        }
    }

    fn finish_recall(&mut self) {
        if self.recalling != 0 && self.recall_waits.is_empty() {
            self.recalling = 0;
            self.quiet = false;
            self.leases.clear();
            self.tell_owner(RECALLED, 0);
        }
    }
}

/// Length and last batch number of the valid part of a log. Anything after the
/// first damaged or incomplete batch was never confirmed.
pub fn scan(path: &str, mut each: impl FnMut(&[u8]) -> Result<(), String>) -> io::Result<(u64, u64)> {
    let mut r = BufReader::with_capacity(1 << 20, File::open(path)?);
    let (mut len, mut batch, mut buf) = (0, 0, Vec::new());
    while let Ok(h) = read_message(&mut r, &mut buf) {
        if h.kind != LOG || h.arg != batch + 1 {
            break;
        }
        each(&buf[HEADER..]).map_err(io::Error::other)?;
        batch = h.arg;
        len += buf.len() as u64;
    }
    Ok((len, batch))
}

pub fn run(listen: &str, log_path: &str, commit_delay: Duration) -> io::Result<()> {
    let file = OpenOptions::new().create(true).truncate(false).read(true).write(true).open(log_path)?;
    let (len, batch) = scan(log_path, |_| Ok(()))?;
    if file.metadata()?.len() != len {
        eprintln!("cfs server: dropping an incomplete batch at the end of the log");
        file.set_len(len)?;
    }
    file.sync_all()?;
    let state = Mutex::new(State { len, batch, next_id: 1, ..State::default() });
    let shared = Arc::new(Shared { log_path: log_path.into(), commit_delay, state });
    for conn in TcpListener::bind(listen)?.incoming() {
        let (conn, shared) = (conn?, shared.clone());
        std::thread::spawn(move || {
            let _ = conn.set_nodelay(true);
            if let Err(e) = serve(conn, &shared) {
                if e.kind() != io::ErrorKind::UnexpectedEof {
                    eprintln!("cfs server: {e}");
                }
            }
        });
    }
    Ok(())
}

fn serve(conn: TcpStream, sh: &Arc<Shared>) -> io::Result<()> {
    let mut r = BufReader::with_capacity(1 << 20, conn.try_clone()?);
    let mut buf = Vec::new();
    let hello = read_message(&mut r, &mut buf)?;
    if hello.kind != HELLO {
        return Err(io::Error::other("expected HELLO"));
    }
    if hello.arg == 1 { serve_owner(conn, r, sh) } else { serve_reader(conn, r, sh) }
}

fn serve_owner(mut conn: TcpStream, mut r: BufReader<TcpStream>, sh: &Arc<Shared>) -> io::Result<()> {
    let id = {
        let mut s = sh.state.lock().unwrap();
        if s.owner.is_some() {
            return Err(io::Error::other("refused a second owner"));
        }
        // The previous owner's readers may still be relying on "quiet".
        while let Some(end) = s.leases.values().max().map(|t| *t + QUIET_LEASE + QUIET_MARGIN) {
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() {
                s.leases.clear();
                break;
            }
            drop(s);
            std::thread::sleep(left);
            s = sh.state.lock().unwrap();
            if s.owner.is_some() {
                return Err(io::Error::other("refused a second owner"));
            }
        }
        s.owner = Some(conn.try_clone()?);
        s.owner_id = s.next_id;
        s.next_id += 1;
        s.owner_id
    };
    let result = (|| {
        let (len, batch) = {
            let s = sh.state.lock().unwrap();
            (s.len, s.batch)
        };
        io::copy(&mut File::open(&sh.log_path)?.take(len), &mut conn)?;
        send(&mut conn, READY, batch)?;
        {
            let mut s = sh.state.lock().unwrap();
            let n = s.readers.len() as u64;
            s.tell_owner(READERS, n);
        }
        own(&mut r, sh)
    })();
    let mut s = sh.state.lock().unwrap();
    if s.owner_id == id {
        s.owner = None;
        s.quiet = false;
        s.recalling = 0;
        s.recall_waits.clear();
        // Readers' leases, if any, stay valid: nothing can change without an owner,
        // and the next one can't until they have run out (see serve_owner).
        // Nothing more can come, so readers get the last durable state.
        for (reader, n) in std::mem::take(&mut s.barriers) {
            s.tell_reader(reader, BARRIER_DONE, n);
        }
    }
    result
}

/// Receives batches, saving as many at once as have already arrived.
fn own(r: &mut BufReader<TcpStream>, sh: &Arc<Shared>) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).open(&sh.log_path)?;
    file.seek(SeekFrom::End(0))?;
    let mut msg = Vec::new();
    loop {
        let mut group = Vec::new();
        let mut last = sh.state.lock().unwrap().batch;
        let mut control = None;
        loop {
            let h = read_message(r, &mut msg)?;
            if h.kind != LOG {
                control = Some(h);
                break;
            }
            if h.arg != last + 1 {
                return Err(io::Error::other("batch out of order"));
            }
            last = h.arg;
            if group.is_empty() {
                std::mem::swap(&mut group, &mut msg);
            } else {
                group.extend_from_slice(&msg);
            }
            if r.buffer().len() < HEADER || group.len() >= GROUP {
                break;
            }
        }
        if !group.is_empty() {
            file.write_all(&group)?;
            file.sync_data()?;
            if !sh.commit_delay.is_zero() {
                std::thread::sleep(sh.commit_delay);
            }
            let mut s = sh.state.lock().unwrap();
            s.len += group.len() as u64;
            s.batch = last;
            s.tell_owner(ACK, last);
            if !s.readers.is_empty() {
                let group = Arc::new(group);
                s.readers.values().for_each(|q| drop(q.send(group.clone())));
            }
        }
        let Some(h) = control else { continue };
        let mut s = sh.state.lock().unwrap();
        match h.kind {
            // The owner has sent everything it had when it was asked, and the
            // code above has already queued that for the reader.
            SYNCED => {
                let (reader, n) = (h.arg >> 32, h.arg & 0xffff_ffff);
                if let Some(i) = s.barriers.iter().position(|b| *b == (reader, n)) {
                    s.barriers.swap_remove(i);
                    s.tell_reader(reader, BARRIER_DONE, n);
                }
            }
            QUIET => {
                s.quiet = true;
                s.recall_waits.clear();
                s.readers.keys().for_each(|id| s.tell_reader(*id, QUIET, 0));
            }
            CHANGING => {
                s.recalls += 1;
                s.recalling = s.recalls;
                s.recall_waits = s.leases.keys().copied().collect();
                s.readers.keys().for_each(|id| s.tell_reader(*id, CHANGING, 0));
                s.finish_recall();
                // A reader that doesn't answer can't rely on its lease for long.
                let end = s.leases.values().max().map(|t| *t + QUIET_LEASE + QUIET_MARGIN);
                if let (Some(end), true) = (end, s.recalling != 0) {
                    let (sh, this) = (sh.clone(), s.recalling);
                    std::thread::spawn(move || {
                        std::thread::sleep(end.saturating_duration_since(Instant::now()));
                        let mut s = sh.state.lock().unwrap();
                        if s.recalling == this {
                            s.recall_waits.clear();
                            s.finish_recall();
                        }
                    });
                }
            }
            _ => return Err(io::Error::other("unexpected message from owner")),
        }
    }
}

fn serve_reader(conn: TcpStream, mut r: BufReader<TcpStream>, sh: &Shared) -> io::Result<()> {
    let (tx, rx) = channel::<Arc<Vec<u8>>>();
    let (id, len, batch) = {
        let mut s = sh.state.lock().unwrap();
        let id = s.next_id;
        s.next_id += 1;
        s.readers.insert(id, tx);
        let n = s.readers.len() as u64;
        s.tell_owner(READERS, n);
        // This reader starts without "quiet", so it asks each time until the next notice.
        (id, s.len, s.batch)
    };
    let mut out = conn.try_clone()?;
    let path = sh.log_path.clone();
    let writer = std::thread::spawn(move || {
        // The existing log first; batches committed meanwhile wait in the channel.
        let existing = File::open(path).and_then(|f| io::copy(&mut f.take(len), &mut out));
        if existing.is_err() || send(&mut out, READY, batch).is_err() {
            let _ = out.shutdown(std::net::Shutdown::Both);
            return;
        }
        for m in rx {
            if out.write_all(&m).is_err() {
                break;
            }
        }
        let _ = out.shutdown(std::net::Shutdown::Both);
    });
    let result = (|| {
        let mut buf = Vec::new();
        loop {
            let h = read_message(&mut r, &mut buf)?;
            let mut s = sh.state.lock().unwrap();
            match h.kind {
                BARRIER if s.owner.is_some() => {
                    s.barriers.push((id, h.arg));
                    s.tell_owner(BARRIER, id << 32 | h.arg);
                }
                BARRIER => s.tell_reader(id, BARRIER_DONE, h.arg),
                RENEW => {
                    if s.quiet && s.recalling == 0 {
                        s.leases.insert(id, Instant::now());
                        s.tell_reader(id, RENEW, h.arg);
                    }
                }
                RECALLED => {
                    s.recall_waits.retain(|w| *w != id);
                    s.finish_recall();
                }
                _ => return Err(io::Error::other("unexpected message from reader")),
            }
        }
    })();
    {
        let mut s = sh.state.lock().unwrap();
        s.readers.remove(&id);
        // Its lease stays: it may be cut off from us and still rely on it for a moment.
        s.barriers.retain(|b| b.0 != id);
        let n = s.readers.len() as u64;
        s.tell_owner(READERS, n);
    }
    let _ = writer.join();
    result
}
