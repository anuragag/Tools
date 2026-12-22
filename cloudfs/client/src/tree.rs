//! The index: every file, directory and link, held in memory.
//!
//! All changes go through `Tree::apply`, both when an agent makes them and when
//! a log is replayed, so a replayed log always gives the same tree.

use std::collections::{BTreeMap, HashMap};

use crate::log::Op;

pub const ROOT: u64 = 1;
pub const MAX_FILE: u64 = 8 << 30;
const MAX_NAME: usize = 255;

pub const S_IFMT: u32 = 0o170000;
pub const S_IFDIR: u32 = 0o040000;
pub const S_IFREG: u32 = 0o100000;
pub const S_IFLNK: u32 = 0o120000;

pub const EPERM: i32 = 1;
pub const ENOENT: i32 = 2;
pub const EIO: i32 = 5;
pub const EEXIST: i32 = 17;
pub const ENOTDIR: i32 = 20;
pub const EISDIR: i32 = 21;
pub const EINVAL: i32 = 22;
pub const EFBIG: i32 = 27;
pub const ENAMETOOLONG: i32 = 36;
pub const ENOTEMPTY: i32 = 39;
pub const ESTALE: i32 = 116;

pub type Result<T> = std::result::Result<T, i32>;

// Which fields a SetAttr changes; same bits as FUSE's FATTR_*.
pub const SET_MODE: u32 = 1;
pub const SET_UID: u32 = 2;
pub const SET_GID: u32 = 4;
pub const SET_SIZE: u32 = 8;
pub const SET_ATIME: u32 = 16;
pub const SET_MTIME: u32 = 32;

pub const RENAME_NOREPLACE: u32 = 1;
pub const RENAME_EXCHANGE: u32 = 2;

#[derive(Default)]
pub struct Dir {
    names: HashMap<Box<[u8]>, (u64, u64)>, // name -> (inode, position)
    order: BTreeMap<u64, Box<[u8]>>,       // position -> name; stable while entries come and go
    next: u64,
    pub parent: u64,
}

impl Dir {
    fn new(parent: u64) -> Dir {
        Dir { next: 3, parent, ..Dir::default() } // 1 and 2 are "." and ".."
    }

    pub fn get(&self, name: &[u8]) -> Option<u64> {
        self.names.get(name).map(|e| e.0)
    }

    fn insert(&mut self, name: &[u8], ino: u64) {
        let pos = self.next;
        self.next += 1;
        if let Some((_, old)) = self.names.insert(name.into(), (ino, pos)) {
            self.order.remove(&old);
        }
        self.order.insert(pos, name.into());
    }

    fn remove(&mut self, name: &[u8]) {
        if let Some((_, pos)) = self.names.remove(name) {
            self.order.remove(&pos);
        }
    }

    /// Entries after `pos`, as (position, name, inode).
    pub fn after(&self, pos: u64) -> impl Iterator<Item = (u64, &[u8], u64)> {
        self.order.range(pos + 1..).map(|(p, n)| (*p, &n[..], self.names[n].0))
    }
}

pub enum Body {
    File(Vec<u8>),
    Dir(Dir),
    Link(Vec<u8>),
    Special,
}

pub struct Inode {
    pub mode: u32,
    pub uid: u32,
    pub gid: u32,
    pub rdev: u32,
    pub nlink: u32,
    pub atime: u64, // nanoseconds
    pub mtime: u64,
    pub ctime: u64,
    pub body: Body,
    /// References held by this machine's kernel. Not part of the logged state.
    pub lookups: u64,
}

impl Inode {
    pub fn size(&self) -> u64 {
        match &self.body {
            Body::File(d) | Body::Link(d) => d.len() as u64,
            Body::Dir(d) => d.names.len() as u64,
            Body::Special => 0,
        }
    }
}

pub struct Tree {
    pub inodes: HashMap<u64, Inode>,
    pub next_ino: u64,
}

impl Tree {
    pub fn new() -> Tree {
        let root = Inode {
            mode: S_IFDIR | 0o755,
            uid: 0,
            gid: 0,
            rdev: 0,
            nlink: 2,
            atime: 0,
            mtime: 0,
            ctime: 0,
            body: Body::Dir(Dir::new(ROOT)),
            lookups: 1,
        };
        Tree { inodes: HashMap::from([(ROOT, root)]), next_ino: 2 }
    }

    pub fn get(&self, ino: u64) -> Result<&Inode> {
        self.inodes.get(&ino).ok_or(ESTALE)
    }

    fn get_mut(&mut self, ino: u64) -> Result<&mut Inode> {
        self.inodes.get_mut(&ino).ok_or(ESTALE)
    }

    pub fn dir(&self, ino: u64) -> Result<&Dir> {
        match &self.get(ino)?.body {
            Body::Dir(d) => Ok(d),
            _ => Err(ENOTDIR),
        }
    }

    fn dir_mut(&mut self, ino: u64) -> Result<&mut Dir> {
        match &mut self.get_mut(ino)?.body {
            Body::Dir(d) => Ok(d),
            _ => Err(ENOTDIR),
        }
    }

    pub fn lookup(&self, parent: u64, name: &[u8]) -> Result<u64> {
        if name.len() > MAX_NAME {
            return Err(ENAMETOOLONG);
        }
        self.dir(parent)?.get(name).ok_or(ENOENT)
    }

    fn is_dir(&self, ino: u64) -> bool {
        matches!(self.inodes.get(&ino), Some(Inode { body: Body::Dir(_), .. }))
    }

    /// A directory that can still take new entries.
    fn live_dir(&self, ino: u64) -> Result<&Dir> {
        if self.get(ino)?.nlink == 0 {
            return Err(ENOENT);
        }
        self.dir(ino)
    }

    fn free_if_unused(&mut self, ino: u64) {
        if let Some(i) = self.inodes.get(&ino) {
            if i.nlink == 0 && i.lookups == 0 {
                self.inodes.remove(&ino);
            }
        }
    }

    pub fn forget(&mut self, ino: u64, n: u64) {
        if let Some(i) = self.inodes.get_mut(&ino) {
            i.lookups = i.lookups.saturating_sub(n);
            self.free_if_unused(ino);
        }
    }

    fn touch(&mut self, ino: u64, t: u64) {
        if let Some(i) = self.inodes.get_mut(&ino) {
            i.mtime = t;
            i.ctime = t;
        }
    }

    fn adjust_links(&mut self, ino: u64, by: i32) {
        if let Some(i) = self.inodes.get_mut(&ino) {
            i.nlink = i.nlink.saturating_add_signed(by);
        }
    }

    /// Drops one name's claim on `ino`. A directory loses its own "." too.
    fn unlinked(&mut self, parent: u64, ino: u64, t: u64) {
        if self.is_dir(ino) {
            self.adjust_links(parent, -1);
            self.adjust_links(ino, -2);
        } else {
            self.adjust_links(ino, -1);
        }
        if let Some(i) = self.inodes.get_mut(&ino) {
            i.ctime = t;
        }
        self.free_if_unused(ino);
    }

    fn check_name(name: &[u8]) -> Result<()> {
        match name {
            b"" | b"." | b".." => Err(EINVAL),
            n if n.len() > MAX_NAME => Err(ENAMETOOLONG),
            n if n.contains(&b'/') || n.contains(&0) => Err(EINVAL),
            _ => Ok(()),
        }
    }

    /// Makes one change, or returns an error and changes nothing.
    pub fn apply(&mut self, op: &Op) -> Result<()> {
        match *op {
            Op::Create { parent, name, ino, mode, uid, gid, rdev, target, time } => {
                Self::check_name(name)?;
                if self.live_dir(parent)?.get(name).is_some() {
                    return Err(EEXIST);
                }
                if self.inodes.contains_key(&ino) {
                    return Err(EINVAL);
                }
                let (body, nlink) = match mode & S_IFMT {
                    S_IFDIR => (Body::Dir(Dir::new(parent)), 2),
                    S_IFREG => (Body::File(Vec::new()), 1),
                    S_IFLNK => (Body::Link(target.to_vec()), 1),
                    _ => (Body::Special, 1),
                };
                if nlink == 2 {
                    self.adjust_links(parent, 1);
                }
                let inode = Inode {
                    mode, uid, gid, rdev, nlink, body, atime: time, mtime: time, ctime: time, lookups: 0,
                };
                self.inodes.insert(ino, inode);
                self.dir_mut(parent)?.insert(name, ino);
                self.touch(parent, time);
                self.next_ino = self.next_ino.max(ino + 1);
            }
            Op::Link { ino, parent, name, time } => {
                Self::check_name(name)?;
                if self.is_dir(ino) {
                    return Err(EPERM);
                }
                if self.get(ino)?.nlink == 0 {
                    return Err(ENOENT);
                }
                if self.live_dir(parent)?.get(name).is_some() {
                    return Err(EEXIST);
                }
                self.dir_mut(parent)?.insert(name, ino);
                self.touch(parent, time);
                let i = self.get_mut(ino)?;
                i.nlink += 1;
                i.ctime = time;
            }
            Op::Unlink { parent, name, dir, time } => {
                let ino = self.lookup(parent, name)?;
                match (&self.get(ino)?.body, dir) {
                    (Body::Dir(d), true) if !d.names.is_empty() => return Err(ENOTEMPTY),
                    (Body::Dir(_), false) => return Err(EISDIR),
                    (Body::Dir(_), true) => {}
                    (_, true) => return Err(ENOTDIR),
                    _ => {}
                }
                self.dir_mut(parent)?.remove(name);
                self.touch(parent, time);
                self.unlinked(parent, ino, time);
            }
            Op::Rename { from, name, to, new_name, flags, time } => {
                self.rename(from, name, to, new_name, flags, time)?;
            }
            Op::SetAttr { ino, set, mode, uid, gid, size, atime, mtime, time } => {
                let i = self.get_mut(ino)?;
                if set & SET_SIZE != 0 {
                    match &mut i.body {
                        Body::File(_) if size > MAX_FILE => return Err(EFBIG),
                        Body::File(d) => d.resize(size as usize, 0),
                        Body::Dir(_) => return Err(EISDIR),
                        _ => return Err(EINVAL),
                    }
                    i.mtime = time;
                }
                if set & SET_MODE != 0 {
                    i.mode = i.mode & S_IFMT | mode & !S_IFMT;
                }
                if set & SET_UID != 0 {
                    i.uid = uid;
                }
                if set & SET_GID != 0 {
                    i.gid = gid;
                }
                if set & SET_ATIME != 0 {
                    i.atime = atime;
                }
                if set & SET_MTIME != 0 {
                    i.mtime = mtime;
                }
                i.ctime = time;
            }
            Op::Write { ino, offset, data, time } => {
                let i = self.get_mut(ino)?;
                let Body::File(d) = &mut i.body else { return Err(EINVAL) };
                let end = offset.checked_add(data.len() as u64).filter(|e| *e <= MAX_FILE).ok_or(EFBIG)? as usize;
                let offset = offset as usize;
                if offset == d.len() {
                    d.extend_from_slice(data);
                } else {
                    if end > d.len() {
                        d.resize(end, 0);
                    }
                    d[offset..end].copy_from_slice(data);
                }
                i.mtime = time;
                i.ctime = time;
            }
        }
        Ok(())
    }

    fn rename(&mut self, from: u64, name: &[u8], to: u64, new: &[u8], flags: u32, time: u64) -> Result<()> {
        Self::check_name(new)?;
        let ino = self.lookup(from, name)?;
        let old = self.live_dir(to)?.get(new);
        if flags & !(RENAME_NOREPLACE | RENAME_EXCHANGE) != 0 || flags == RENAME_NOREPLACE | RENAME_EXCHANGE {
            return Err(EINVAL);
        }
        // A directory can't move into itself or something below it.
        let below = |mut d: u64, top: u64| loop {
            if d == top {
                return true;
            }
            match self.dir(d) {
                Ok(p) if d != ROOT && p.parent != d => d = p.parent,
                _ => return false,
            }
        };
        if self.is_dir(ino) && below(to, ino) {
            return Err(EINVAL);
        }
        if flags == RENAME_EXCHANGE {
            let other = old.ok_or(ENOENT)?;
            if self.is_dir(other) && below(from, other) {
                return Err(EINVAL);
            }
            if other != ino {
                self.dir_mut(from)?.insert(name, other);
                self.dir_mut(to)?.insert(new, ino);
                self.moved_dir(ino, from, to);
                self.moved_dir(other, to, from);
            }
        } else {
            if let Some(old) = old {
                if flags == RENAME_NOREPLACE {
                    return Err(EEXIST);
                }
                if old == ino {
                    return Ok(()); // two names of one file: POSIX says do nothing
                }
                match (&self.get(old)?.body, self.is_dir(ino)) {
                    (Body::Dir(d), true) if !d.names.is_empty() => return Err(ENOTEMPTY),
                    (Body::Dir(_), false) => return Err(EISDIR),
                    (Body::Dir(_), true) => {}
                    (_, true) => return Err(ENOTDIR),
                    _ => {}
                }
                self.unlinked(to, old, time);
            }
            self.dir_mut(from)?.remove(name);
            self.dir_mut(to)?.insert(new, ino);
            self.moved_dir(ino, from, to);
        }
        self.touch(from, time);
        self.touch(to, time);
        if let Some(i) = self.inodes.get_mut(&ino) {
            i.ctime = time;
        }
        Ok(())
    }

    /// Fixes ".." and link counts after a directory changes parent.
    fn moved_dir(&mut self, ino: u64, from: u64, to: u64) {
        if from != to && self.is_dir(ino) {
            self.adjust_links(from, -1);
            self.adjust_links(to, 1);
            if let Ok(d) = self.dir_mut(ino) {
                d.parent = to;
            }
        }
    }
}
