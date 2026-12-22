# cfs: measurement prototype

A small, working version of the design in [PLAN.md](../PLAN.md), written from scratch in about 2,000 lines of Rust with **no third-party packages**. It exists to measure the design. **Don't keep data you care about in it.**

## What works

- A FUSE filesystem over io_uring, or `/dev/fuse` where io_uring isn't available. git, npm and SQLite run on it.
- One owner whose changes are local, logged in order and streamed in the background. `fsync` waits until the server has the log on disk.
- Read-only mounts that see every file the owner has closed.
- Recovery: remounting replays the log. A batch is applied whole or not at all.

## What's missing

- **One server, no replication and no S3.** Losing its disk loses the workspace.
- **No encryption or authentication.** It listens on `127.0.0.1` by default; don't expose it.
- **Only one writer.** Moving ownership between agents isn't built.
- **Everything is held in memory**, on the client and each reader, and the log is never trimmed. Mounting replays the whole log.
- If the server stops, the owner's mount returns errors until it is remounted.
- No extended attributes, `fallocate` or locks between machines.
- Needs root to mount.

## Use

```sh
cargo build --release --offline
echo Y | sudo tee /sys/module/fuse/parameters/enable_uring    # Linux 6.14 or newer; optional
cfs=target/release/cfs

$cfs server --log /var/tmp/workspace.log &
sudo $cfs mount /mnt/agent &                  # the writer
sudo $cfs mount --read-only /mnt/reader &     # as many as you like
$cfs check --log /var/tmp/workspace.log /mnt/agent    # does the log match the folder?
sudo umount /mnt/agent
```

To make everything durable, `fsync` any file or folder in the mount. `server --commit-us 1700` adds a delay to each commit, to imitate copying to other zones.

## Code

| File | What it does |
|---|---|
| `tree.rs` | The index. Every change, live or replayed, goes through `Tree::apply` |
| `log.rs` | Record format, messages, checksums and the background sender |
| `fuse.rs` | Kernel requests, both transports, and how readers stay current |
| `server.rs` | Durable log, and passing changes to readers |
| `sys.rs` | Raw system calls and io_uring; nearly all `unsafe` code is here |
| `check.rs` | Compares a log with a folder |
