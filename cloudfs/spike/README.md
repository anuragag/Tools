# Spike: which waits hurt coding agents?

**Superseded for FUSE overhead by [the prototype](../m0/RESULTS.md).**

**This is not a filesystem.** It mounts a FUSE passthrough over a local folder and sleeps where a protocol would wait for a server. It lets real `git`, `npm` and SQLite show whether a protocol is fast enough before anyone builds it.

| Mode | What waits |
|---|---|
| `disk` | Nothing; no FUSE. Local VM disk |
| `fuse` | Nothing; shows FUSE overhead. Backed by memory, like the two below |
| `workspace` | Only `fsync` (PLAN.md section 4, one owner) |
| `roundtrip` | Every create, rename, delete, attribute change, uncached lookup, and close after writing (revision 3, and directories in shared mode) |

## Results

| test | disk | fuse | workspace | roundtrip |
|---|---:|---:|---:|---:|
| git clone, durable (s) | 0.41 (0.38-0.47) | 3.07 (2.45-3.26) | 2.86 (2.71-3.1) | 55.34 (54.82-55.86) |
| git status (s) | 0.02 (0.02-0.16) | 0.14 (0.12-0.18) | 0.12 (0.12-0.22) | 0.12 (0.12-0.13) |
| git checkout old (s) | 0.96 (0.84-0.96) | 2.78 (2.43-2.86) | 2.71 (2.64-2.86) | 57.47 (57.08-57.86) |
| rm -rf repo (s) | 0.63 (0.59-0.71) | 0.86 (0.86-0.95) | 0.85 (0.84-0.9) | 26.71 (26.6-26.82) |
| npm ci, durable (s) | 9.41 (8.55-10.1) | 12.19 (11.82-13.23) | 13.22 (13.0-14.05) | 69.29 (68.99-69.59) |
| rm -rf node_modules (s) | 1.95 (1.69-2.03) | 1.94 (1.84-1.99) | 2.15 (2.13-2.24) | 62.16 (62.01-62.32) |
| sqlite 10,000 commits FULL (s) | 1.20 (1.0-1.3) | 1.70 (1.4-1.7) | 25.00 (25.0-25.1) | 24.45 (24.4-24.5) |
| sqlite 10,000 commits NORMAL (s) | 0.10 (0.1-0.1) | 1.20 (1.1-1.3) | 1.30 (1.3-1.4) | 1.30 (1.3-1.3) |
| save 256 KiB, 1 thread (p50, p99 ms) | 0.8 / 3.3 | 0.7 / 1.4 | 3.4 / 6.8 | 11.5 / 17.1 |
| create small file, 16 threads (p50, p99 ms) | 1.4 / 4.1 | 1.9 / 7.2 | 2.0 / 6.2 | 4.9 / 9.4 |
| grep 4,000 files, cold, per-file fetch (s) | 0.04 (0.04-0.05) | 0.74 (0.7-0.83) | 8.82 (8.82-8.86) | 11.97 (11.93-12.01) |
| grep 4,000 files, warm, per-file fetch (s) | 0.04 (0.04-0.05) | 0.60 (0.58-0.66) | 0.60 (0.58-0.62) | 0.53 (0.48-0.58) |
| grep 4,000 files, cold, streamed (s) | - | - | 1.20 (1.18-1.23) | 4.54 (4.54-4.55) |
| grep 4,000 files, warm, streamed (s) | - | - | 0.57 (0.57-0.58) | 0.54 (0.51-0.58) |

Median (range). December 2026, 4-core cloud VM, Linux 6.18. `disk`, `fuse` and `workspace` ran three times, `roundtrip` twice. SQLite ran 2,000 commits; the figure is scaled to 10,000.

## What it shows

- **Local ownership is essential.** Compared with `roundtrip`, clone is about 20× faster, `npm ci` 5× and deleting `node_modules` 29×.
- **With ownership, waiting for the network adds little** except at `fsync`. SQLite with `FULL` sync goes from 1.7 s to 25 s.
- **FUSE is the remaining problem.** With no waits at all, `npm ci` takes 1.3× local disk, checkout 2.9×, clone 7× and a warm `grep` about 15×.
- **Streaming whole directories makes the first `grep` about 7× faster.**

## Why real results will be worse

- **No client work is simulated:** no log encoding, checksums, encryption, network sends or local index. Some of that is significant.
- **Delays are assumptions** from [the model](../model/latency_model.py): commit 1.7 ms median and 4.5 ms p99, read 0.6 and 2.0 ms, with the leader in the client's AZ. Across AZs the commit is about 2.7 ms, so SQLite `FULL` would take about 35 s.
- **Link speeds are assumptions:** 400 MB/s for the background log and 800 MB/s for reads.
- **Sending the name index is free** in the streamed `grep`, and the 256 MiB limit on unsent data isn't enforced.
- **`fsync` doesn't flush the local disk** outside `disk` mode, so compare saves between FUSE modes only.
- **The repository is synthetic:** 7,260 npm files and two commits, so a small history. Archil's React test has 1.1 GB.
- **Nothing here tests sharing** between two machines.

Waits also overshoot by about 0.1-0.2 ms, which slightly penalises us.

## Run it

Needs Linux, root, `/dev/fuse`, Go, Node, git and about 3 GB of free disk and memory.

```sh
D=/path/to/scratch; mkdir -p $D && export npm_config_cache=$D/npm-cache
go build -o $D/spike .
(cd $D && npx -y create-next-app@15.5.4 app --ts --eslint --tailwind --app --src-dir \
   --no-turbopack --import-alias '@/*' --use-npm --skip-install --disable-git --yes)
(cd $D/app && npm install --package-lock-only)
mkdir $D/prime && cp $D/app/package*.json $D/prime && (cd $D/prime && npm ci)
python3 bench.py prepare $D
python3 bench.py run $D $D/spike /dev/shm/spk workspace     # about 45 s; roundtrip takes 6 min
python3 bench.py run $D $D/spike $D/work disk
```

`run` deletes its work folder (`/dev/shm/spk`, `$D/work`) before and after.
