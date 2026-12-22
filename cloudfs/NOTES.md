# cloudfs: notes, next steps, and how it beats Archil

As of 22 December 2026. Start here. Details: [plan](PLAN.md), [measurements](m0/RESULTS.md), [prototype](client/README.md), [reviews](REVIEW.md).

## In short

cloudfs is a shared workspace for coding agents. **It isn't better than Archil today:** Archil is a finished product, and cloudfs is a single-server prototype. It could be better in three ways that matter to agents: **sharing without slowing the writer, never losing work when a sandbox is paused, and being open and self-run.** The first has early measurements behind it, and the second isn't built.

## What would make it better than Archil

Archil's figures are its own published ones, from different machines. Ours come from one VM, with simulated copying to other zones.

| Advantage | Archil | cloudfs | Evidence so far |
|---|---|---|---|
| **The writer stays fast while others are attached** | Creates and renames go to the server once a second client mounts, unless an agent takes a manual lock that stops others writing there | No lock needed. `npm ci` took about 9.7 s with or without a reader scanning | Measured, both mounts on one machine |
| **Others find new files at once** | Usually about 1 s; up to 30 s measured, and cached listings can last 5 min | 4 ms median, 7 ms p99; 3,000 handoffs, none stale | Measured, one machine |
| **No work lost in an unplanned pause** | Unsent writes are lost if another client takes over, unless `archil pause` was run first | Unsent work is kept as a separate branch for 24 h | **Design only** |
| **Open source, and you run it** | Closed; self-hosting needs an enterprise contract and telemetry | No third-party packages in the client or server | True of the prototype |
| **Fast first scan of a workspace** | 20 s to `grep` 4,000 files, 22 s to `find` 205,000 | Targets: 2 s and 3 s | `grep` took 1.2 s in a simulation; `find` untested |
| **See and undo what one tool call changed** | Checkpoints and branches, taken when asked | Every change is already in an ordered log, so `cfs diff` and `cfs undo` need no planning ahead | **Design only** |
| **Steadier small writes** | Create p99 28 ms, save p99 15 ms | 6 ms and 8 ms | Measured, but not on the same machine |

**The most convincing demo:** one agent runs `npm ci` while another searches the same folder, on both systems, on the same machines. We found no published result for this from anyone.

### Where Archil is ahead

| | Archil | cloudfs |
|---|---|---|
| Maturity | In production, copies data across zones, stores to S3 | One server, no replication, no S3 |
| Several writers | Works | One writer only so far |
| Checkpoints and branches | 13 ms and 33 ms | Not built |
| Opening a file just written by another client | 1.2 ms | 4 ms median |
| SQLite, 10,000 fully synced commits | 24 s | About 30 s |
| Price, with compute inside Archil | From $0.20/GiB-month active and $0.025/GB-month stored | At least 2× more, by our estimate |

## Decisions made

- **Open source is required.** Archil and SpaceFS are speed references, not options to buy.
- **Built from scratch**, to suit agents and limit supply-chain risk. Encryption is the proposed exception: use the operating system's OpenSSL.
- **One writer is the normal case**, but agents should see each other's changes.
- **The writer owns its files.** Changes are local and stream in the background; only `fsync` and other agents' reads wait.
- **EFS is ruled out:** 5-55× slower than Archil on git and npm in published tests.

## What we learned

- **Waiting for the network on every change is fatal.** In simulation, `git clone` took 55 s that way and 2.9 s with local ownership.
- **FUSE overhead is solvable.** io_uring cut `git clone` from 2.1 s to 0.8 s. It needs Linux 6.14 and an administrator's setting; without them `npm ci` is about 1.3× local disk instead of 1.08×.
- **Handoffs are borderline:** p99 was 8.5-10.7 ms in three runs, against a promise of 10 ms and a gate of 8 ms.
- **Paused machines are the hard case.** A paused reader froze the writer until readers got a lease that expires after 1 s.
- **Check surprising numbers.** A timer error inflated the first simulation; those runs were thrown away.

## Next steps

**1. Can start now**

- [ ] Get handoff p99 under 8 ms. First suspect: one open may ask the writer twice whether the copy is current.
- [ ] Copy the log to three servers, with leader changes. Model the protocol in TLA+ before writing it.
- [ ] Cut `fsync` time, so that SQLite `FULL` beats 24 s.
- [ ] Recovery branch after a pause. It is the clearest difference from Archil.
- [ ] Load names first and contents on demand, then measure a real first `grep` and `find`.
- [ ] Independent review of the prototype code and plan revision 5. Neither has had one.

**2. Needs you**

- [ ] AWS account and spending limit. Three servers cost about $4.70 an hour, plus one or two clients.
- [ ] Archil account, for the comparison only.
- [ ] Which sandbox platform your agents use, and its Linux version.
- [ ] A few recorded agent sessions to replay.
- [ ] A licence for cloudfs. The repository's MIT licence names the Slack Digest Tool.

**3. Then measure on AWS, and decide**

| Result | Decision |
|---|---|
| `fsync` and handoff p99 under 8 ms across zones at 50% load, and `npm ci` within 1.1× of local gp3 | Build the thin slice (M1) |
| Only the cross-zone `fsync` or handoff misses | Use one zone, or loosen the promise |
| No faster than Archil in the shared `npm ci` test | The speed case is gone. Continue only for open source and self-hosting |

**4. Later:** several writers, S3 storage, checkpoints, branches, undo, encryption, operations, and a 30-day pilot. The whole build is estimated at 87 weeks for five engineers, and lower cost doesn't justify it on its own.
