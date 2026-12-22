# cloudfs: a shared filesystem on S3 for coding agents

Status: plan, revision 4. **No filesystem exists yet.** Numbers for our own design come from a [latency model](model/results.md) or from a [spike](spike/README.md) that runs real git and npm with simulated network waits. "cloudfs" is a working name. Reviews: [REVIEW.md](REVIEW.md).

## 1. Summary

**Goal:** a workspace for coding agents that matches Archil when one agent writes, and shares better when several do. Data ends up in S3.

**The main design choice: the agent that is writing owns the files it is working on.** Its changes take effect locally and stream to the servers in the background. Only `fsync`, `cloudfs sync` and other agents' reads wait for the network. Revision 3 made every file creation wait for a commit in two availability zones (AZs), which made a simulated `git clone` 20× slower and `npm ci` 5× slower.

| | Where we expect to stand against Archil | Evidence |
|---|---|---|
| One agent: git, npm, SQLite | About level, **if** we cut FUSE overhead | Spike: outside `fsync`, the network adds little, but FUSE makes `npm ci` 1.3× and `git clone` 7× slower than local disk |
| An agent writing while others read | Better: the writer keeps local speed, with no manual locks | Design only. SpaceFS also claims fast sharing |
| First `grep` in a workspace | Better: seconds, not 20 s | Spike, with an assumed network speed |
| Price, compute inside Archil | **Worse**, at least 2× | Section 8 |
| Price, compute elsewhere | Worse for small fleets, level at medium, unknown at large | Section 8 |

**Recommendation: fund the 3-week measurement stage only.** By default, buy Archil. Build only if you need open source you operate yourself, or sharing that stays fast without manual locks, and the measurements show a gap. **Price alone doesn't justify building.** The client also has to get faster: today's spike would fail the first gate (section 10).

**Don't use EFS for this.** An earlier answer suggested it on price. In published tests it is 5-55× slower than Archil on git and npm [4].

## 2. What agents do, and what we promise

### The workload

| Evidence | What it means for the design |
|---|---|
| One `npm ci` creates 18,000-20,000 files [4] | Creating a file can't wait for the network |
| Agents run 41× more file scans per active day than people, and spend 26× longer waiting on I/O (one university cluster) [21] | Names, sizes and small files must be local soon after mount |
| Tests take 44-73% of agents' shell time and package installs about 10% [22] | Reads during builds matter as much as installs |
| On EFS, cloning a 28,000-file repository took 10 minutes, against 10.5 s on EBS (independent user) [23] | Ordinary network filesystems don't work here |

Assumed usage, from you: **one agent writing most of the time**, with others sometimes reading the same tree or writing to it.

### Targets against Archil

Archil and EFS figures were run by Archil [4]. The EFS comparison used a c7gn.2xlarge; the other rows come from its durable-install and agent-workspace tests [24][27]. **Our targets are goals, not results.** The gate is to beat Archil with both run on the same machine.

| Task | EFS | Archil | Our target | What the spike says |
|---|---:|---:|---:|---|
| `npm ci`, ~20,000 files | 86 s | 7.6 s | ≤ 7.6 s | See next row |
| `npm ci` until durable, 18,602 files | - | 12.4 s (1.16× local disk) | ≤ 1.2× local disk | **Not there:** 1.4× |
| `git clone`, 7,260 files | 82 s | 9.8 s | ≤ 9.8 s | Waits add nothing measurable; not tested with a large history |
| `git status` | 2.6 s | 0.55 s | ≤ 0.55 s | 0.12 s, short history |
| `git checkout` changing ~8,000 files | 47 s | 1.06 s | ≤ 1.1 s | **Not there:** 2.7 s for 7,260 files |
| `rm -rf node_modules` | 83 s | 1.5 s | ≤ 1.5 s | 1.1× local disk |
| SQLite, 10,000 commits, `FULL` | 523 s | 23.9 s | ≤ 24 s | 25 s with the leader in the same AZ; about 35 s otherwise |
| SQLite, 10,000 commits, `NORMAL` | 443 s | 2.3 s | ≤ 2.3 s | 1.3 s |
| SQLite, 1M rows in one commit | 1.7 s | 11.0 s | ≤ 3 s | Not tested |
| Create a small file, 16 threads, p99 | - | 28 ms | < 10 ms | 6 ms |
| Save (write, `fsync`, rename), p99 | - | 15 ms | < 10 ms | 7 ms |
| `grep` 4,000 files, first time | - | 20 s | ≤ 2 s | 1.2 s |
| `grep` again | - | 0.24 s | ≤ 0.25 s | **Not there:** 0.57 s |
| `find` over 205,000 files, first time | - | 22 s | ≤ 3 s | Not tested |
| Sequential write | 590 MB/s | 194-501 MB/s | ≥ 600 MB/s | Not tested |
| Mount / checkpoint / branch, median | - | 50 / 13 / 33 ms | Match | Not tested |
| Second agent opens a new file by name | - | 1.2 ms [24] | < 10 ms p99 | Not tested |
| **Second agent finds a new name** in a folder it has already listed | - | Usually about 1 s; measured up to 30 s [24]; documented cache limit 5 min [29] | < 10 ms p99 | Not tested |
| **Writer's speed while another agent reads** | - | Local speed only with a manual lock [25] | Within 5% | Not tested |

Spike and Archil times come from different machines, disks, repositories and client versions, so treat every comparison here as indicative until M0. Archil's first-scan figures are single runs.

### Latency promise

p99 under 10 ms, measured at the system call, with client and servers in one region.

| Class | Operation | p99 |
|---|---|---|
| Local | `create`, `write`, `rename`, `close`, `stat` on files this agent owns | < 1 ms. Exception: with other agents attached, the first change after a quiet spell takes a few ms, or about 1 s if a reader has died |
| W | `fsync` with up to 128 KiB unsent | < 10 ms |
| R | Read up to 128 KiB from server NVMe | < 10 ms |
| Share | Another agent opens a file just closed by the owner, up to 128 KiB unsent | < 10 ms |
| Bulk | `fsync`, or another agent's first read, behind a large backlog such as an install | Backlog size ÷ link speed; no promise |
| Cold | Data only in S3 | No promise; goal < 150 ms |

W, R and Share apply up to 50% of measured saturation and at no less than 3,000 durable operations/s per volume, in at least 99.9% of 5-minute windows per month.

### What is safe when

- **`fsync` or `cloudfs sync` returned:** those changes survive the loss of any one node or AZ.
- **`close` returned:** visible to every other agent's next `open`, while the writer's machine is reachable. Durable shortly after: target 100 ms, longer during an install. Archil sends about once a second.
- **An agent's machine dies:** its changes not yet sent are lost, as are `mmap` changes not yet flushed with `msync`. What remains is everything that agent did up to some moment, in order, with no gaps. With several writers, each has its own moment, but anything another agent had already read is safe.
- **An agent's sandbox is paused and resumes:** it carries on if nobody else wrote to its files. If someone did, its unsent changes are kept as a separate branch, provided it resumes within 24 h.
- **`fsync` and `cloudfs sync`** cover changes made through this mount, not other agents' unsent changes.
- **Readers using `--watch`** can be behind by about 200 ms, and are told if they fall more than 2 s behind.

**Agent harnesses should run `cloudfs sync` after each tool call, and always before telling anyone outside**, such as before a `git push` or reporting success. It costs one commit, a few ms when little is unsent.

**Not in v1:** multi-region, NFS export, Windows and macOS, volumes spanning several leaders, clouds other than AWS.

## 3. Comparison with existing work

Vendor-run figures are marked V.

| System | Fit for coding agents |
|---|---|
| **Archil** [3][4][25] | V: closest to local disk on git and npm. Weak on first scans, `create` p99 and sharing. Closed source; usage-priced |
| **SpaceFS** [26] | V: builds nine projects in 10.9 min, against 21.8 for an unnamed competitor, 70.7 on EFS and 97.5 on S3 Files. **Also claims** changes reach every machine within milliseconds, many writers, and branches. If true, it already does what we propose |
| **Amazon S3 Files** [1][5] | V (Archil): `npm ci` until durable 71 s. Independent: clone of 28,000 files 9.5 min [23] |
| **Amazon EFS** [6] | As above; clone 10 min [23] |
| **JuiceFS** [10] | V (Archil): `npm ci` until durable 54 s in writeback mode, 162 s by default. Fast `find`, from an in-memory metadata store |
| **ZeroFS** [9] | Closest open source; one leader, S3 behind it. No agent benchmark found |
| **Local disk, plus git or snapshots to S3 after each turn** | Fastest and cheapest for one agent. V (Archil): `npm ci` 10.7 s on gp3. Sharing only by push and pull; slower to start on a new machine |
| **Archil in your own account** [3] | Same speed, enterprise contract, telemetry required, closed source |
| **Volumes from sandbox providers** (E2B, Daytona, Modal) | Not checked |
| **FSx for OpenZFS, WEKA** [7][8] | Mature; not tested on this workload |

**How Archil shares a disk** [25][29]:

- A lone client runs at local speed. When a second one mounts, even read-only, creates and renames go to the server for everyone.
- To stay fast, an agent takes a manual lock on a directory; others can't write there.
- The handoff itself is sound: the second client sees every file the first had closed. Later changes usually show within a second, but the docs advise clearing the reader's cache by hand.
- A paused sandbox that loses its ownership loses its unsent writes, unless `archil pause` was run first.

We aim to improve on the first two and on the unplanned pause.

### Research that informs the design

| Work | Lesson |
|---|---|
| **BtrLog** (VLDB 2026) [12] | Quorum NVMe log with S3 behind it, our server write path. One AZ: 79 µs p99 for small appends. It uses six nodes to survive losing an AZ plus one more; we use three (section 7) |
| **Assise** [17] | Client-local log with leases per subtree, our closest ancestor for ownership |
| **3FS** [13], **objcache** [15], **LSVD** [16] | Separate metadata store; Raft log over S3; log-structured cache over S3 |
| **Turso** [14] | 4 KB on S3 Express: PUT p99 7 ms, GET 4 ms |

**What is new:** no single technique. The combination is local speed that survives other agents attaching, and no lost work after an unplanned pause, in open source. SpaceFS may already offer the first part.

## 4. Architecture

```
 agent A (owner of the tree)              agent B (reading, or owning a subtree)
 +--------------------------+             +--------------------------+
 | FUSE client              |             | FUSE client              |
 | local index + page cache |             | local index + page cache |
 | ordered log of changes   |             | reads: nearest replica   |
 +------------+-------------+             +------------+-------------+
              | background stream                      |
 +------------v----------------------------------------v------+
 | volume = one Raft group, a replica in each of 3 AZs        |
 | leader: orders commits, tracks owners. All: log+index+cache|
 +------------+-----------------------------------------------+
              | background upload, by a follower
      +-------v---------------------+
      | S3: segments + checkpoints  |
      +-----------------------------+
```

A **volume** is one workspace. Many volumes share a cluster, and each leader runs in its agent's AZ where possible. An idle volume keeps only its S3 checkpoint and is loaded on the next mount.

### Ownership: one agent writing

1. Mounting grants the client ownership of the whole tree at once if nobody else has it.
2. The owner applies changes to its local index and page cache, and appends them to an **ordered log in memory**.
3. The log is sent every 50 ms or 1 MiB. The leader commits each batch whole and in order, so the stored state is always some earlier moment of the owner's state.
4. `fsync` sends everything logged so far and waits for the commit. It covers earlier changes too, so it is slow behind a large backlog. Unsent data is capped at 256 MiB; past that, writes slow down.

Several processes or subagents in one sandbox share one mount, so they see each other's writes immediately with none of the machinery below.

### Sharing: other agents see the writes

**Reading never takes ownership away.**

1. When B opens, stats or lists something A owns, the request goes to the leader.
2. The leader asks A for a **barrier**: A sends everything logged so far, the leader commits it, then answers B. B therefore sees every file A had closed. That is about two round trips plus a commit. A path that crosses several owners needs a barrier from each, requested in parallel.
3. Requests that arrive while a barrier is running share the next one, so B's scan can't flood A.
4. When A has sent everything and paused for 100 ms, it tells the leader the tree is **quiet**. B may then cache names and files under a 1 s lease that it keeps renewing. A must get an acknowledgement before its next change, which means recalling B's cache and one commit: a few ms, once per burst, and only while others are attached. If B has died, A waits up to about 1 s.
5. For scans over a tree that A is changing, B can mount with `--watch`: changes are pushed to it, with no barriers.
6. If A doesn't answer, B waits until A's 10 s lease has expired, then reads the last commit. A keeps ownership. An owner that answers but makes no progress for 10 s stops having its lease renewed, so the same happens.

**Writing moves ownership only where needed.**

7. When B writes in A's tree, the leader asks A to hand over the smallest directory containing the target. A sends its log first, then **stops changing that directory** while it sends the last few changes, reports its open files and locks there, and releases it. The leader then grants it to B. A keeps the rest. A file A still has open for writing becomes shared. B's first write waits for A's backlog.
8. If ownership of a directory moves more than 3 times in 10 s, it becomes **shared**: the leader orders each change and every one waits for a commit. It returns to normal after 10 s with a single writer. This is revision 3's behaviour, and the spike's `roundtrip` mode shows its cost.
9. A rename or hard link across two owners uses the same stop-and-release step on both sides, and the leader then does it.
10. Before any change that the leader orders, a client first commits its own earlier log. Otherwise a `DONE` file in a shared directory could survive a crash that lost the results it announces.
11. Two agents writing the same file: the last commit wins, as on a local disk. `flock` and `fcntl` locks work across agents; they stay local, and fast, while one agent owns the file. Another agent asking for a lock counts as a write, so it triggers a handover or takeover first.

**A file being visible isn't a merge.** For two agents editing the same code, give each a branch of the workspace and merge with git. Use the shared tree for handoffs, outputs and read-only review.

**Limits:** file watchers (`inotify`) don't reliably fire for another machine's changes; use polling mode. SQLite's WAL mode doesn't work across machines, because it needs shared memory.

### When the owner disappears

- **Nobody else writes:** nothing changes. The owner can resume hours later, and learns from the leader which of its batches were applied.
- **Someone else writes:** the leader waits until the owner's 10 s lease has expired, then ends **all** of that client's ownership, not just the directory wanted, and records its last commit.
- **The old owner wakes with unsent changes:** the leader refuses them. The client saves them as a **recovery branch** from the recorded commit, and the mount returns `EIO` until remounted. That commit is kept for 24 h; after that the changes are lost.
- **Any client that was paused** must check with the leader before trusting its cache or ownership. A paused virtual machine's clock may not have moved, so the client watches the VM generation ID and a clock that counts paused time. **This must be tested on each sandbox platform**; where neither works, the sandbox has to run `cloudfs pause` and `cloudfs resume`.

### Fast start

- **Names first.** Mount returns at once and streams a packed index of every name, size and time. `find`, `ls` and `git status` are then local.
- **Whole directories.** The third file opened in a directory fetches the rest of its small files in one stream. In the spike this cut a first `grep` from 8.8 s to 1.2 s, not counting the time to send the index.
- **Last session's files.** The previous session's list of files read is fetched in the background.
- **Shared bases.** Branches share unchanged data on servers, and clients on one host share a cache.

### Checkpoint and branch

A checkpoint asks every owner for a barrier, then names the log position after the last one. If an owner doesn't answer in time, the checkpoint fails unless the caller accepts one marked as missing that owner's latest changes. A branch is a new volume whose index starts from that position. Neither copies data. Branch before a risky step; drop the branch to undo it.

### Cutting FUSE overhead

The spike shows this, not the network, decides whether we match Archil. In order: serve requests over io_uring with a thread per core (in one trial, putting client and `git` on the same core halved clone and checkout time), skip flush calls that aren't needed, and use kernel passthrough for cached files. If that falls short, the fallback is a local NVMe filesystem with changes captured and streamed, which gives native speed but makes sharing harder.

### Server write path

Used for owner batches, `fsync`, and every change in a shared directory.

1. The client sends a batch to the leader on a **session slot** (section 5).
2. The leader assigns a log position, appends to its NVMe log and sends to both followers in parallel.
3. When two of three have it on NVMe, and all earlier entries are committed, the leader applies it.
4. It replies with the **result of applying it**, so an entry rejected for stale ownership is never reported as saved.
5. A follower packs data into immutable 4-16 MiB segments and uploads them.

Small operations and bulk transfers use separate connections, and bulk is cut into 128 KiB pieces.

**Limits of one leader:** each written byte leaves it twice, so an i7ie.3xlarge (12.5 Gbit/s baseline) carries at most about 0.8 GB/s of writes across all the volumes it leads.

### Server read path

1. Page cache, while the client owns the file or holds a lease.
2. NVMe on the **nearest replica**. The request carries the client's log position; a replica answers only if it has applied that far.
3. No answer in 3 ms: ask a second replica too. Late replies are discarded by lease generation.
4. On a miss, a ranged S3 GET, repeated if slow.

An embedded LSM tree on each replica holds inodes, directories and extent maps.

## 5. Correctness rules

Each rule is a TLA+ or simulation target before it is coded.

### Ownership rules, new in revision 4

| Rule | What it prevents |
|---|---|
| **Ownership is a log entry with a rising number**, checked when each batch is applied | A former owner's changes landing after a takeover |
| **To give up a directory, the owner stops changing it, then sends a final log position.** The grant or cross-owner rename commits only after that position | A healthy writer having its latest change refused |
| **Batches from one owner apply in order, each whole or not at all.** After one is refused, all later ones are too | Gaps in an agent's history |
| **A client commits its own log before any change ordered by the leader** | A later change surviving without an earlier one |
| **The default is "not quiet".** The leader skips the barrier only while it holds the owner's quiet notice at the current ownership number | Another agent missing a closed file |
| **The owner may not change anything after a quiet notice until the leader acknowledges.** The leader first recalls every cached view, or waits for it to expire | Another agent trusting a stale cached view |
| **After serving reads for an unreachable owner, the leader recalls those readers' caches before accepting that owner's log again** | The same, after a pause |
| **Quiet notices and their end are log entries** | A new leader skipping a barrier it needs |
| **Takeover after expiry ends the client's whole session** and logs its last commit as the branch point, which cleanup keeps for 24 h | Recovered changes overwriting newer work |
| **The ownership record holds the last applied batch number** | A resumed owner resending a batch or skipping one |
| **Each inode has one owner.** A hard link seen from two owners' trees makes that inode shared. Open files and locks are reported on release, and files the old owner has open for writing become shared | Two owners of one file; freeing a file still open elsewhere |
| **A file's data is flushed into the log before its `close` or `rename` is logged, and before a barrier.** A tree isn't quiet while a file in it can be changed through `mmap` or a kernel cache | Changes the client never saw |
| **A lock request from a non-owner is treated as a write** | Two agents holding one lock |
| **Replies to a cache recall list open files; deleted files that a paused owner has open are kept while its ownership record exists** | Freeing data still in use |

### Server rules

| Rule | What it prevents |
|---|---|
| **Sessions with slots** (as in NFSv4.1). Each slot has one operation in flight, and its last reply is replicated and checkpointed. Session expiry is itself a log entry | A retry being mistaken for a duplicate and lost; `create` returning EEXIST after its own success |
| **Reply only after commit and apply** | `fsync` succeeding for a write that is then rejected |
| **Write leases, and locks on files the client doesn't own, are log entries.** Their epoch is checked at apply | Late writes from an expired client |
| **Every grant and renewal needs a majority**, for read leases, write leases, locks and sessions alike. It counts only once a follower has confirmed it in the leader's current term. Followers keep read grants in memory | A deposed leader extending leases it no longer controls |
| **A new leader collects grants with its votes.** It recalls conflicting ones, or waits them out. A restarted or newly added replica doesn't vote for one lease period plus the drift margin | Two holders of one lease after failover |
| **Recalls name a lease generation**, and the client refuses any later-arriving grant at or below it | A delayed grant overtaking its own recall |
| **Clients refuse messages from an older term** than the newest they have seen | A delayed grant arriving after failover |
| **Lease time runs from when the client sent its request**, and servers wait 10 s plus a margin for clock drift | A client trusting a lease longer than the servers do. Clocks need a bounded rate, not synchronisation |
| **A read without a valid lease is confirmed by a quorum round** at the leader | Stale reads from a deposed leader |
| **S3 names are unique per upload attempt**: volume, incarnation, term, sequence, random ID. Written with `If-None-Match: *` | A stalled uploader overwriting newer data |
| **The checkpoint pointer moves only forward**, by conditional PUT, comparing incarnation first and then log position | An old leader, or a replica from before a restore, rolling it back |
| **A PUT that times out is unknown.** Read it back before retrying or truncating | Acting on a wrong guess |
| **Upload and delete intents are log entries.** Delete only after a newer checkpoint is published and a grace period passes | Garbage collection removing live or in-flight segments |
| **Log truncation waits** for a published checkpoint that covers it | Data in neither the log nor S3 |
| **A replica that lost its disk rejoins with a new ID** as a non-voting learner | An empty node voting away acknowledged data |
| **Restoring from S3 is an operator action** that raises the volume's incarnation number. Every message carries it, compared before term and position. A change voids all sessions, leases and unsent data | Old replicas or clients mixing two histories |
| **Open files are tracked per session** | Unlinking a file another client has open |

A client that loses a file lease without owning the file discards its dirty pages and returns `EIO` on the next `fsync`. Owners use a recovery branch instead.

## 6. Latency budget

p99 in ms, 128 KiB, client and leader in different AZs. 100% load is about 6,100 operations/s per volume in the model. Full output: [model/results.md](model/results.md).

| Load | Server pauses (2-30 ms each) | `fsync` | Read, 0.3% misses |
|---:|---|---:|---:|
| **50%** | **None** | **6.0-6.1** | **3.5** |
| **50%** | **One per 5 s** | **6.6-7.0** | **4.5** |
| 50% | One per 2 s | 11.0-11.5 | 5.0 |
| 70% | None | 7.9-8.0 | 4.7 |
| 70% | One per 5 s | 10.5-11.7 | 5.4 |
| 70% | One per 2 s | 17.4-18.4 | 5.7 |

`fsync` ranges are from three runs. Bold rows are the design point.

**Limits of the model.** Most hop tails are assumptions. It leaves out packet loss, lease recalls, drive contention and the extra load from hedged reads, all of which make things worse. Treating each server as a single queue is pessimistic.

**Consequences:**

- **Load:** we promise the target at 50% of saturation. At 70%, writes miss it with one pause every 5 s.
- **Pause budget:** at most one pause over 2 ms per node per 5 s. Hence Rust, pinned cores, rate-limited background I/O, and a separate drive for the log.
- **Failover budget:** at 50% load, a 0.5 s crash puts about 0.6% of a window's fsyncs over 10 ms, within the 1% allowed. A 1 s crash uses 0.9%, leaving no margin. The target is 0.5 s for a crash and 50 ms for a planned handover.

## 7. When things fail

| Event | Effect |
|---|---|
| One follower or its AZ fails | Service continues. One more failure stops the volume until a replica is rebuilt |
| Leader fails | Target 0.5 s stall, then normal service, except for files leased to a client that has also gone |
| An AZ fails with the leader and some clients in it | As above; changes to files those clients had cached wait about 10 s. Expect a bad window |
| Owner dies or is paused | Other agents' access to anything it owns, possibly the whole workspace, waits up to 10 s, then reads the last commit or takes over |
| Reader dies while caching a quiet tree | The writer's next change waits up to about 1 s |
| Leader fails during a handover | The directory stays stopped until the new leader finishes or cancels it from the log |
| Former owner's batches refused | Recovery branch; the mount returns `EIO` |
| Two replicas fail, disks intact | Volume stops, no loss |
| Two replicas lose their disks | Volume stops. Data since the last S3 checkpoint is at risk; the third replica may hold it, but can't prove it is complete |
| S3 unavailable | Writes continue while log space lasts; the data at risk grows |
| Log 70% full | Writes slowed, alert |
| Log 90% full | Writes wait for S3; after 60 s they return `ENOSPC` |

**Data at risk** is everything after the last published checkpoint: target 30 s, alert at 60 s. Instance storage survives a reboot or power failure but not a stop, termination or disk failure [18].

**Three replicas or six?** Three can't survive an AZ outage plus another disk loss. We accept that because the exposure is about 30 s of data rather than the whole volume. Six would double server and replication cost; it stays an option for volumes that need it.

**Replacing a node:** log and index first, making it a voter within minutes, then cache in the background at a capped rate.

## 8. Cost

us-east-1 list prices, 2026-12-22, on demand, before engineers. Script: [model/agent_fleet_cost.py](model/agent_fleet_cost.py).

### A fleet of coding agents

Assumed: 2 GB kept per workspace beyond shared bases, 3 GB on fast storage while open, and 1 GB read and 1 GB written over the network per session. **These are guesses; put in your own.**

| Monthly | Small | Medium | Large |
|---|---:|---:|---:|
| Workspaces kept / open on average / sessions per day | 1,000 / 100 / 200 | 10,000 / 1,000 / 2,000 | 100,000 / 10,000 / 20,000 |
| **Archil, compute inside Archil** | **$110** | **$1,100** | **$11,000** |
| Archil, compute elsewhere ($0.07/GB out) | $530 | $5,300 | $53,000 |
| cloudfs, no data reduction | $3,700 | $6,400 | $50,200 |
| cloudfs, data halved by compression and deduplication | $3,600 | $4,900 | $25,100 |
| EFS Elastic, 80% in Infrequent Access | $690 | $6,900 | $68,600 |

Compute is excluded everywhere; Archil's sandboxes cost $0.055 per vCPU-hour plus $0.02 per GiB-hour [28]. Archil's plan fees are also left out: a $500 minimum on Team, and about $1,000 more for 1,000 sandboxes at once.

**The large column isn't a fair test.** Past 25,000 workspaces Archil needs an enterprise contract, which isn't priced publicly and can remove the transfer charge. Get a quote before drawing conclusions.

- **Payback:** even at list price, the best saving is $28,000 a month, about $335,000 a year. That is small next to 7 engineer-years of building plus on-call.
- **cloudfs node counts cover capacity only.** If 1,000 open workspaces overload three nodes, it costs more.
- **Three servers are the floor**, about $3,400 a month, so small fleets should buy.
- **Copying writes to two other AZs is the largest cost at scale**: $24,000 of the $50,200. Deduplication helps most here, because installs write the same packages repeatedly. One-AZ replication would remove it, at the cost of losing the last 30 s if an AZ is lost.

### General file storage

The earlier example: 100 TB stored, 50 TB written and 100 TB read per month, 7.5 TB hot (1 TB = 1,024 GB for S3 and transfer).

| cloudfs, `auto` | Monthly |
|---|---:|
| 7 × i7ie.3xlarge: two per AZ so drives stay 70% full, plus a spare | $7,969 |
| S3 Standard, with 25% for dead space and checkpoints | $2,867 |
| Replication to two other AZs | $2,048 |
| Client writes to a leader in another AZ (two-thirds) | $683 |
| S3 requests | ~$50 |
| **Total** | **≈ $13,600** |

For the same work: EFS Bursting ≈ $4,700 (up to 35,000 read and 7,000 write IOPS), EFS Elastic ≈ $10,000, S3 Files ≈ $10,800, cloudfs with everything on NVMe ≈ $74,000. EFS is cheaper here because this example is bulk storage with modest traffic. That says nothing about agent work, where EFS is too slow.

### Making it cheaper

Each row includes the ones above it.

| Change | Monthly | What it costs you |
|---|---:|---|
| Starting point | $13,600 | |
| i8ge.3xlarge (Arm) instead of i7ie, no idle spare | $11,900 | Slower recovery: a replacement must be launched |
| One-year commitment, no upfront payment | $10,600 | Lock-in |
| Compress on the client, **if data shrinks 1.5×**: 3 nodes instead of 6 | $6,300 | Client CPU; nothing gained on media or already-compressed files |
| Leader in the writers' AZ; half of S3 data in Infrequent Access | $5,400 | Works only if each volume's writers share an AZ; retrieval and early-deletion fees |
| Three-year commitment instead of one | $4,500 | Longer lock-in |

Without compression, the same steps on a one-year commitment reach about $9,300.

## 9. Security and operations

- **Access:** mutual TLS with short-lived certificates tied to cloud identity; per-volume read or write grants. The server enforces POSIX permissions but trusts the client host's user IDs, as NFS does without Kerberos.
- **Encryption:** TLS in transit; per-volume keys wrapped by KMS for NVMe and S3.
- **Tenancy:** per-volume limits on capacity, ops/s and bandwidth, so one volume can't use another's latency budget.
- **Upgrades:** one replica at a time with planned leader handover. Log and disk formats support the previous version.
- **Snapshots:** a retained checkpoint. Garbage collection respects it. Restores are tested weekly.
- **Alerts:** all-read p99, miss rate, pauses per node, checkpoint age, log fullness, replicas below three.
- **Object store needs:** conditional PUT, ranged GET, strong read-after-write. Other stores with these may work; v1 tests only AWS.

## 10. Delivery

Estimates for five storage engineers. They are guesses until the thin slice is done. Building takes about 7 engineer-years before on-call.

| Stage | Weeks | Done when |
|---|---:|---|
| **M0 Measure** | 3 | Archil, SpaceFS, S3 Files and local gp3 run on one machine type: section 2 tests, [agent-fs-bench](https://github.com/l05k/agent-fs-bench), and a replay of your agents' sessions. **New test: one agent runs `npm ci` while another scans the same tree.** A quote from Archil. FUSE overhead with io_uring measured. Real percentiles for every assumed delay |
| **Go/no-go 1** | | Name who decides before M0 starts. **Stop** if any product, while another agent reads, keeps the writer within 10% of its solo speed and shows new names within 1 s, unless open source is a firm requirement. **Stop or switch to the local-filesystem fallback** if FUSE alone costs more than 1.1× local gp3 on `npm ci` (the spike today: 1.3×) |
| **M1 Thin slice** | 6 | One owner with a background log, `fsync`, three-AZ commit, a second agent reading through barriers. No S3 cleanup, no ownership moves. In parallel, one engineer tries the same on ZeroFS (check its AGPL or commercial licence) |
| **Go/no-go 2** | | On the same machine: no slower than Archil on `npm ci`, clone, checkout, status, both SQLite tests and first `grep`; `fsync` and Share p99 < 8 ms for 24 h at 50% of saturation; the writer loses under 5% with a reader attached, and stalls under 1.5 s when that reader is killed. Otherwise stop |
| **M2 Log, sessions, ownership** | 14 | Section 5 rules modelled; simulation finds no violations; ownership moves, shared directories, recovery branches and replica replacement work |
| **M3 Filesystem and fast start** | 18 | pjdfstest and generic xfstests pass, with deviations listed; two-client Jepsen-style tests pass; first `grep` and `find` targets met |
| **M4 S3 tier, checkpoint, branch** | 14 | Cleanup, restore, idle volumes unloaded. Jepsen repeated with S3 faults, paused clients, clock skew and wiped disks |
| **M5 Operations** | 12 | Section 9 complete; 1,000 open workspaces on three nodes |
| **M6 Pilot** | 12 | Real agents for 30 days with weekly node kills; targets met in ≥ 99.9% of windows |

That is 79 weeks with no slack. Plan for 18-24 months. An agent-only release could follow M4 with a small group of users.

**Tools:** Rust, `openraft` or `raft-rs`, RocksDB, `fuser`, io_uring, TLA+.

## 11. Main risks

| Risk | How we find out | Response |
|---|---|---|
| FUSE overhead keeps us behind Archil | M0, first week | Local filesystem with captured changes, or stop |
| Archil or SpaceFS already shares well enough, or improves | Both go/no-go points | Buy |
| Sharing rules have a bug that hides or loses writes | Models, simulation, Jepsen | Ship single-owner first; treat others as `--watch` readers |
| B's reads slow A down | M1, writer-with-reader test | Default to `--watch` |
| Agents skip `cloudfs sync` before telling the outside world | Pilot | Call it from the harness, not the prompt |
| Write tail misses 10 ms | M1 gate | One-AZ mode, looser target, or stop |
| Too many volumes per node | M5 | Fewer replicas awake for idle volumes |

## References

Measured by others:
1. R. Harada, S3 Files from Lambda, July 2026, ap-northeast-1, 100 samples per test: https://builder.aws.com/content/2zfBu6Br5Z46ZaFsNrGfPtswmsX/testing-read-and-write-performance-with-s3-files-from-aws-lambda
2. S3 latency benchmark, 500 KB, eu-north-1, 100 samples, March 2025: https://topicpartition.io/misc/AWS-S3-PUT-latency-benchmark

Products and projects:

3. Archil performance, October 2026: https://docs.archil.com/details/performance.md and running it in your own account: https://docs.archil.com/reference/byoc.md
4. Archil benchmarks. Against EFS: https://docs.archil.com/details/comparison.md. Durable installs and agent workspace: see 24 and 27
5. S3 Files performance: https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-files-performance.html
6. EFS performance: https://docs.aws.amazon.com/efs/latest/ug/performance.html
7. FSx for OpenZFS Intelligent-Tiering: https://docs.aws.amazon.com/fsx/latest/OpenZFSGuide/performance-intelligent-tiering.html
8. WEKA data storage: https://docs.weka.io/weka-system-overview/data-storage
9. ZeroFS, including high availability: https://github.com/Barre/ZeroFS
10. JuiceFS, its own comparison with ZeroFS: https://juicefs.com/docs/community/comparison/juicefs_vs_zerofs
11. Mountpoint semantics: https://github.com/awslabs/mountpoint-s3/blob/main/doc/SEMANTICS.md

Research and components:

12. Kuschewski et al., BtrLog, PVLDB 19(10), 2026: https://vldb.org/pvldb/vol19/p2894-kuschewski.pdf
13. 3FS design notes: https://github.com/deepseek-ai/3FS/blob/main/docs/design_notes.md
14. Turso on S3 Express: https://aws.amazon.com/blogs/storage/how-turso-built-a-transactional-database-using-amazon-s3-express-one-zone/
15. objcache: https://arxiv.org/pdf/2309.01399
16. LSVD, EuroSys 2022: https://doi.org/10.1145/3492321.3524271
17. Assise, OSDI 2020: https://www.usenix.org/conference/osdi20/presentation/anderson
18. Instance store lifetime: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-store-lifetime.html

Model inputs only:

19. Latency between Tokyo AZs, one-way p50 604 µs, p99 671 µs: https://dev.classmethod.jp/articles/tokyo-osaka-az-latency/
20. FoundationDB performance: https://apple.github.io/foundationdb/performance.html

Coding-agent workloads:

21. AgentTax, file-system load from agents on a university cluster: https://arxiv.org/pdf/2612.22614
22. AgentCgroup, resource use of coding agents: https://arxiv.org/pdf/2602.09345
23. Falconer, S3 Files for agents, May 2026: https://falconer.com/notes/how-falconer-powers-agents-with-aws-s3-files/
24. Archil against S3 Files, two mounts: https://archil.com/compare/amazon-s3-files
25. Archil, sharing disks: https://docs.archil.com/concepts/sharing-disks.md
26. SpaceFS: https://spacefs.com/
27. Archil against JuiceFS, durable installs: https://archil.com/compare/juicefs
28. Archil billing: https://docs.archil.com/administration/billing.md
29. Archil consistency and cache times: https://docs.archil.com/details/consistency.md
