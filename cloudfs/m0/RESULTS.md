# M0 results so far

22 December 2026. One cloud VM: 4 cores, 15 GB memory, Linux 6.18. Client: the [from-scratch prototype](../client/README.md). Raw data: [results.jsonl](results.jsonl).

## Where M0 stands

| Question | Answer |
|---|---|
| Does FUSE overhead rule the design out? | **No.** With io_uring, `npm ci` until durable is 1.08× local disk; the limit was 1.1× |
| Can another agent see closed files at once, with no stale reads? | **Yes, on one machine.** 3,000 handoffs, none stale |
| Is that under 10 ms at p99? | **Borderline:** 8.5, 9.5 and 10.7 ms in three runs. The gate is 8 ms |
| Does a reader slow the writer? | Not measurably: 9.7 s for `npm ci` with or without a reader scanning |
| Three-AZ `fsync` latency | **Not measured.** Needs AWS |
| Comparison with Archil on the same machine | **Not measured.** Needs AWS and an Archil account |
| Your agents' real sessions | **Not measured.** Needs recordings |

## One agent

Median and range of three runs. Both cfs columns include a log flushed to disk and an added 1.7 ms per commit, to imitate copying to other zones.

| | Local disk | cfs, io_uring | cfs, `/dev/fuse` |
|---|---:|---:|---:|
| `npm ci`, 18,453 files, until durable (s) | 8.35 (8.09-9.38) | **9.00** (7.88-9.53) | 10.8 (9.87-11.7) |
| `rm -rf node_modules` (s) | 1.69 (1.69-1.69) | **0.71** (0.68-0.82) | 1.50 (1.39-1.69) |
| `git clone`, 7,260 files, until durable (s) | 0.35 (0.35-0.39) | **0.76** (0.71-0.81) | 2.13 (1.91-2.18) |
| `git checkout`, 7,260 files change (s) | 0.80 (0.77-1.07) | **0.97** (0.91-0.98) | 2.01 (2.00-2.43) |
| `git status` (s) | 0.12 (0.02-0.13) | **0.06** (0.02-0.12) | 0.05 (0.03-0.07) |
| Repeat `grep`, 4,000 files (s) | 0.044 | **0.071** | 0.192 |
| SQLite commit, `FULL` (ms) | 0.11 | **2.97** | 3.02 |
| SQLite commit, `NORMAL` (ms) | 0.014 | **0.051** | 0.143 |
| Save 256 KiB with `fsync`, p50 / p99 (ms) | 0.8 / 3.4 | **3.9 / 7.9** | 4.1 / 7.0 |
| Create a small file, 16 threads, p50 / p99 (ms) | 1.3 / 4.9 | **1.4 / 5.8** | 1.7 / 6.0 |

**Weak spots:** clone takes twice as long as local disk. SQLite with `FULL` sync would need about 30 s for 10,000 commits, against 24 s published for Archil.

## A writer and a reader

Two mounts on the same VM, with the same added delay. 200 rounds per row and 1,000 handoffs, three runs.

| | p50 | p99 |
|---|---:|---:|
| A new name appears in a folder the reader keeps listing (ms) | 4.2 | 6.8 |
| A name the reader had failed to find now opens (ms) | 4.1 | 6.8 |
| The writer rewrites a file, and the reader opens and reads it (ms) | 5.8 | 9.5 |

| Failure | Effect |
|---|---|
| Reader paused or killed | The writer's next change waits about 1 s |
| Writer paused | The reader waits 10 s once, about 0.1 s per step after that, and gets the last saved state |
| Writer killed | All synced files kept, no gaps in the rest |

A paused reader hung the writer completely in the first version. The renewable lease in the plan fixed it.

## Why real results could be worse

- **Everything ran on one VM**, so there was no real network, and client, server and tools shared 4 cores.
- **The prototype keeps all data in memory.** Local disk doesn't, which explains why some rows beat it. A cache on NVMe will cost something.
- **No encryption, replication or S3.**
- **The added delay is constant.** Real networks have slow outliers, and p99 depends on them.
- This VM's disk isn't EBS gp3, which the gate is defined against.
- First `grep` after mounting isn't measured, because the prototype loads the whole workspace at mount.
- io_uring for FUSE needs Linux 6.14 and `fuse.enable_uring=Y`, which many sandboxes won't have. Without it, `npm ci` is about 1.3× local disk.

The one-agent rows were taken just before the lease was added. It only runs when a reader is attached, and one repeat afterwards gave the same results within the ranges above, or close to them.

## Run it

[fsbench.py](fsbench.py) works on any mounted folder, so the same command can test Archil, EFS or local disk. Prepare the data as in the [spike](../spike/README.md), then:

```sh
python3 fsbench.py solo  DATA /mnt/x/test --name NAME >> results.jsonl
python3 fsbench.py share DATA /mnt/a /mnt/b --name NAME >> results.jsonl    # two mounts; empties /mnt/a
python3 summarize.py results.jsonl
```

`share` deletes everything in the first mount. Use an empty workspace.

## What the AWS part needs

- An account and a spending limit. Three i7ie.3xlarge servers cost about $4.70 an hour at list price, plus one or two client machines.
- Linux 6.14 or newer on the clients.
- An Archil account, for the comparison only. Nothing from it goes into cloudfs.
- Replication to three servers, which has to be written first.
