//! Replays a log and compares the result with a real folder.

use std::fs;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use crate::log::replay;
use crate::server::scan;
use crate::tree::{Body, Tree, ROOT};

pub fn run(log: &str, dir: &str) -> Result<(), String> {
    let mut tree = Tree::new();
    scan(log, |batch| replay(&mut tree, batch, |_| {})).map_err(|e| e.to_string())?;
    let (mut files, mut problems) = (0, Vec::new());
    compare(&tree, ROOT, Path::new(dir), &mut files, &mut problems).map_err(|e| e.to_string())?;
    problems.iter().take(20).for_each(|p| eprintln!("{p}"));
    if problems.is_empty() {
        println!("{files} entries match");
        Ok(())
    } else {
        Err(format!("{} differences in {files} entries", problems.len()))
    }
}

fn compare(tree: &Tree, ino: u64, path: &Path, files: &mut u64, bad: &mut Vec<String>) -> std::io::Result<()> {
    let dir = tree.dir(ino).expect("a directory");
    let mut there = 0;
    for e in fs::read_dir(path)? {
        let e = e?;
        there += 1;
        *files += 1;
        let (name, p) = (e.file_name(), e.path());
        let Some(child) = dir.get(name.as_bytes()) else {
            bad.push(format!("not in the log: {}", p.display()));
            continue;
        };
        let (i, m) = (tree.get(child).expect("an inode"), fs::symlink_metadata(&p)?);
        let mtime = m.mtime() as u64 * 1_000_000_000 + m.mtime_nsec() as u64;
        let same = match &i.body {
            Body::Dir(_) => true,
            Body::File(d) => i.size() == m.size() && fs::read(&p)? == *d,
            Body::Link(t) => fs::read_link(&p)?.as_os_str().as_bytes() == t,
            Body::Special => true,
        };
        if !same || (i.mode, i.uid, i.gid, i.nlink as u64) != (m.mode(), m.uid(), m.gid(), m.nlink()) || i.mtime != mtime {
            bad.push(format!("differs: {}", p.display()));
        }
        if m.is_dir() {
            compare(tree, child, &p, files, bad)?;
        }
    }
    let logged = dir.after(0).count();
    if logged != there {
        bad.push(format!("{}: {logged} in the log, {there} in the folder", path.display()));
    }
    Ok(())
}
