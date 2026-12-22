//! The few system calls the standard library doesn't offer, and io_uring.

use std::ffi::{c_char, c_int, c_long, c_ulong, c_void, CString};
use std::io;
use std::sync::atomic::{AtomicU32, Ordering};

extern "C" {
    fn syscall(n: c_long, ...) -> c_long;
    fn mmap(addr: *mut c_void, len: usize, prot: c_int, flags: c_int, fd: c_int, off: i64) -> *mut c_void;
    fn mount(src: *const c_char, dst: *const c_char, kind: *const c_char, flags: c_ulong, data: *const c_void) -> c_int;
    fn umount2(dst: *const c_char, flags: c_int) -> c_int;
    fn sched_setaffinity(pid: c_int, len: usize, set: *const u64) -> c_int;
}

fn check(r: c_long) -> io::Result<c_long> {
    if r < 0 { Err(io::Error::last_os_error()) } else { Ok(r) }
}

pub fn mount_fuse(dir: &str, fd: c_int, read_only: bool) -> io::Result<()> {
    let data = format!("fd={fd},rootmode=40000,user_id=0,group_id=0,default_permissions,allow_other");
    let (src, dst, kind, data) = (CString::new("cfs")?, CString::new(dir)?, CString::new("fuse.cfs")?, CString::new(data)?);
    let flags = 2 | 4 | read_only as c_ulong; // nosuid, nodev
    // SAFETY: all pointers are valid C strings.
    check(unsafe { mount(src.as_ptr(), dst.as_ptr(), kind.as_ptr(), flags, data.as_ptr().cast()) }.into()).map(drop)
}

/// Detaches the mount if we still have it; used on the way out.
pub fn unmount(dir: &str) {
    if let Ok(d) = CString::new(dir) {
        // SAFETY: valid C string. 2 is MNT_DETACH.
        unsafe { umount2(d.as_ptr(), 2) };
    }
}

pub fn pin_to_cpu(cpu: usize) {
    let mut set = [0u64; 16];
    if let Some(w) = set.get_mut(cpu / 64) {
        *w = 1 << (cpu % 64);
        // SAFETY: the set is as long as we say. Failure only costs speed.
        unsafe { sched_setaffinity(0, size_of_val(&set), set.as_ptr()) };
    }
}

/// How many queues the kernel expects: one per CPU that could exist.
pub fn possible_cpus() -> usize {
    std::fs::read_to_string("/sys/devices/system/cpu/possible")
        .ok()
        .and_then(|s| s.trim().rsplit(['-', ',']).next()?.parse::<usize>().ok())
        .map_or(1, |n| n + 1)
}

/// An io_uring with a single slot: one thread, one request at a time.
pub struct Ring {
    fd: c_int,
    sq_tail: *const AtomicU32,
    sq_array: *mut u32,
    sq_mask: u32,
    cq_head: *const AtomicU32,
    cq_tail: *const AtomicU32,
    cq_mask: u32,
    cqes: *const u8,
    sqes: *mut u8,
}

const SQE: usize = 128;

impl Ring {
    pub fn new() -> io::Result<Ring> {
        const SQE128: u32 = 1 << 10;
        let mut p = [0u32; 30]; // struct io_uring_params
        p[2] = SQE128;
        // SAFETY: the kernel fills in `p`, which has the size it expects.
        let fd = check(unsafe { syscall(425, 1 as c_long, p.as_mut_ptr()) })? as c_int;
        let (entries, features) = (p[0] as usize, p[5]);
        if features & 1 == 0 {
            return Err(io::Error::other("io_uring is too old"));
        }
        let (sq, cq) = (&p[10..20], &p[20..30]);
        let len = (sq[6] as usize + entries * 4).max(cq[5] as usize + p[1] as usize * 16);
        // SAFETY: offsets and sizes come from the kernel. The mappings last as long as the process.
        unsafe {
            let map = |len, off| {
                let m = mmap(std::ptr::null_mut(), len, 3, 0x8001, fd, off);
                if m as isize == -1 { Err(io::Error::last_os_error()) } else { Ok(m.cast::<u8>()) }
            };
            let ring = map(len, 0)?;
            let sqes = map(entries * SQE, 0x1000_0000)?;
            let at = |off: u32| ring.add(off as usize);
            Ok(Ring {
                fd,
                sq_tail: at(sq[1]).cast(),
                sq_mask: *at(sq[2]).cast::<u32>(),
                sq_array: at(sq[6]).cast(),
                cq_head: at(cq[0]).cast(),
                cq_tail: at(cq[1]).cast(),
                cq_mask: *at(cq[2]).cast::<u32>(),
                cqes: at(cq[5]),
                sqes,
            })
        }
    }

    /// Sends one command to a driver and waits for its completion.
    ///
    /// # Safety
    /// `addr` and `len` must describe memory the command may use until it completes.
    pub unsafe fn command(&mut self, fd: c_int, op: u32, addr: u64, len: u32, cmd: &[u8]) -> io::Result<i32> {
        const URING_CMD: u8 = 46;
        // SAFETY: we own the only slot, and the pointers come from `new`.
        unsafe {
            let tail = (*self.sq_tail).load(Ordering::Relaxed);
            let slot = tail & self.sq_mask;
            let mut e = [0u8; SQE];
            e[0] = URING_CMD;
            e[4..8].copy_from_slice(&fd.to_le_bytes());
            e[8..12].copy_from_slice(&op.to_le_bytes());
            e[16..24].copy_from_slice(&addr.to_le_bytes());
            e[24..28].copy_from_slice(&len.to_le_bytes());
            e[48..48 + cmd.len()].copy_from_slice(cmd);
            std::ptr::copy_nonoverlapping(e.as_ptr(), self.sqes.add(slot as usize * SQE), SQE);
            *self.sq_array.add(slot as usize) = slot;
            (*self.sq_tail).store(tail.wrapping_add(1), Ordering::Release);
            let mut submit = 1 as c_long;
            loop {
                // 1: wait for a completion.
                match check(syscall(426, self.fd as c_long, submit, 1 as c_long, 1 as c_long, 0 as c_long, 0 as c_long)) {
                    Ok(_) => submit = 0,
                    Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                    Err(e) => return Err(e),
                }
                let head = (*self.cq_head).load(Ordering::Relaxed);
                if head != (*self.cq_tail).load(Ordering::Acquire) {
                    let cqe = self.cqes.add((head & self.cq_mask) as usize * 16);
                    let res = *cqe.add(8).cast::<i32>();
                    (*self.cq_head).store(head.wrapping_add(1), Ordering::Release);
                    return Ok(res);
                }
            }
        }
    }
}
