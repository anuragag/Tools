//! cfs: a workspace filesystem for coding agents. Measurement prototype; see
//! README.md for what is missing.

mod check;
mod fuse;
mod log;
mod server;
mod sys;
mod tree;

use std::time::Duration;

const USAGE: &str = "usage:
  cfs server --log FILE [--listen 127.0.0.1:7070] [--commit-us N]
  cfs mount [--server 127.0.0.1:7070] [--read-only] [--no-uring] [--writeback] [--threads N] DIR
  cfs check --log FILE DIR      compare a log with a folder";

struct Args {
    flags: Vec<(String, String)>,
    rest: Vec<String>,
}

impl Args {
    fn parse(args: impl Iterator<Item = String>) -> Option<Args> {
        const SWITCHES: [&str; 3] = ["--read-only", "--no-uring", "--writeback"];
        const VALUES: [&str; 5] = ["--log", "--listen", "--commit-us", "--server", "--threads"];
        let (mut flags, mut rest, mut args) = (Vec::new(), Vec::new(), args);
        while let Some(a) = args.next() {
            match a.as_str() {
                s if SWITCHES.contains(&s) => flags.push((a, String::new())),
                s if VALUES.contains(&s) => flags.push((a, args.next()?)),
                s if s.starts_with("--") => return None,
                _ => rest.push(a),
            }
        }
        Some(Args { flags, rest })
    }
    fn get(&self, name: &str) -> Option<&str> {
        self.flags.iter().find(|f| f.0 == name).map(|f| f.1.as_str())
    }
}

fn run() -> Option<Result<(), String>> {
    let mut argv = std::env::args().skip(1);
    let command = argv.next()?;
    let a = Args::parse(argv)?;
    let number = |name, default| a.get(name).map_or(Some(default), |v| v.parse::<u64>().ok());
    let result = match (command.as_str(), &a.rest[..]) {
        ("server", []) => {
            let delay = Duration::from_micros(number("--commit-us", 0)?);
            server::run(a.get("--listen").unwrap_or("127.0.0.1:7070"), a.get("--log")?, delay).map_err(|e| e.to_string())
        }
        ("mount", [dir]) => {
            let opts = fuse::Options {
                dir: dir.clone(),
                read_only: a.get("--read-only").is_some(),
                uring: a.get("--no-uring").is_none(),
                writeback: a.get("--writeback").is_some(),
                threads: number("--threads", 4)?.max(1) as usize,
            };
            fuse::run(a.get("--server").unwrap_or("127.0.0.1:7070"), opts).map_err(|e| e.to_string())
        }
        ("check", [dir]) => check::run(a.get("--log")?, dir),
        _ => return None,
    };
    Some(result)
}

fn main() {
    match run() {
        Some(Ok(())) => {}
        Some(Err(e)) => {
            eprintln!("cfs: {e}");
            std::process::exit(1);
        }
        None => {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
    }
}
