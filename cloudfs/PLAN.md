# cloudfs: a network filesystem on S3 with p99 latency under 10 ms

Status: plan, revision 3, after two rounds of independent review ([REVIEW.md](REVIEW.md)). No filesystem code exists. Every latency figure for our own design comes from a [model](model/latency_model.py), not a benchmark. "cloudfs" is a working name.

## 1. Summary

**Under 10 ms at p99 is plausible but not yet proven, and only if S3 stays off the request path.** Small requests to S3 Standard take 25-54 ms (GET) or 38-70 ms (PUT) at the median, and 40-137 ms at p99 [1][2].

| | How it works | Modelled p99 at 50% load | Confidence |
|---|---|---:|---|
| **Reads** | From NVMe on any of three replicas; a slow one is bypassed | 4-5 ms | Good, if about 0.3% of reads or fewer go to S3 |
| **Writes** | Acknowledged once on NVMe in two availability zones (AZs); copied to S3 later | 6-7 ms | **Unproven.** Fails if servers pause every 2 s, or near 70% load |
| **Metadata** | Same replicated log as the data | As writes | Unproven, same reason |

**Recommendation: fund the first 9 weeks only, then decide.** They measure the unknowns, benchmark existing products, and test the write path on real hardware.

**Cost is not a reason to build.** At list prices, S3 Files costs about 20% less than our default setup, and EFS 27-66% less depending on its billing mode (section 8). Archil already sells a similar design. Building makes sense only if you need at least one of these:

- a p99 you can commit to and tune, at a load you define;
- open source that you operate yourself, with no vendor telemetry;
- control over the durability and placement of unsent data.

## 2. What we promise

### Latency

Measured at the client's system call, with clients and servers in one region. Targets apply up to **50% of measured saturation, and at no less than 3,000 durable operations/s per volume**, so they can't be met by quietly shrinking the load.

| Class | Operation | p99 |
|---|---|---|
| W | `fsync`, `O_SYNC` write or `close`, up to 128 KiB dirty | < 10 ms |
| R | Read up to 128 KiB from NVMe | < 10 ms |
| M | `open`, `stat`, `create`, `unlink`, `rename`, `readdir` (first 1,000 entries) | < 10 ms |
| Bulk | Reads or `fsync` over 128 KiB | Throughput goal, no latency promise |
| Cold | Read that goes to S3 Standard | No promise; goal < 150 ms |

Two objectives, because one hides the other:

1. **Steady state:** each 5-minute window meets the table.
2. **Availability:** at least 99.9% of windows in a month do, counting failures, upgrades and lease recalls. That allows 8 bad windows.

To keep the numbers honest, buffered `write()` calls and page-cache hits are reported separately. We also publish p99 over **all** reads up to 128 KiB, including cold ones.

### Residency: which reads can meet the target

| Policy | Where data lives | Read target | Status |
|---|---|---|---|
| `resident` | All on NVMe, and S3 | Always | Costly at scale (section 8) |
| `auto` | S3, with an NVMe cache | Best effort: plan for ≤ 0.3% misses, alert at 0.5%, target lost near 1% | Default |
| `express` | S3 Express, NVMe cache | **Unproven.** 9-10 ms modelled when idle, from 4 KB measurements | After v1 |

### Reference workloads

M0 replaces these guesses with traces.

- **A, small files:** builds, home directories. 4-64 KiB, 70% reads, working set 5% of data.
- **B, sync-heavy:** logs, SQLite. 4-16 KiB, `fsync` after most writes.
- **C, analytics:** 1 MiB+ scans. Falls in the bulk class and must not disturb A and B.

### Semantics

- After `fsync` or `close` returns, data survives the loss of any one node or any one AZ, and any later `open` anywhere sees it (close-to-open).
- Without `fsync`, a client crash loses that client's unsent writes.
- If a client is suspended past its lease, already-cached or `mmap`ed pages can be stale until it reopens the file. The kernel serves them without asking us.
- Supported: atomic rename, hard links, symlinks, xattrs, `flock` and byte-range `fcntl` locks (SQLite needs them), unlink while open.
- `stat` on a file another client is writing asks that client for the current size. If it has died, the answer can take 10 s.
- The bucket holds our packed format. S3 tools can't read files from it directly.

**Not in v1:** multi-region, NFS export, Windows and macOS, volumes spanning several leaders, `express`, clouds other than AWS.

## 3. Comparison with existing work

Vendor-run figures are marked V. Rows in this first table come from different tests and can't be compared with each other.

### Systems you could use instead

| System | When a write is durable | Published latency | Against our target |
|---|---|---|---|
| **Archil** [3][4] | `fsync` commits across AZs; S3 later | V: 4 KiB `O_SYNC` write 2.0 ms p50, 8.2 ms **p95**. 4 KiB uncached read 0.75 ms p95. | Closest match. Managed only, though it can run in your account |
| **Amazon S3 Files** [1][5] | On EFS-based storage; S3 after ~60 s | 64 KiB fsync 15.3 ms p99, reads 2.4-2.7 ms p99 (100 samples, from Lambda). 16 MiB reads of new files 5.3 s p99 | Reads pass, fsync doesn't in this test |
| **Amazon EFS** [6] | Across AZs | V: ~1 ms reads, ~2.7 ms writes, "best-case" | No p99 published |
| **FSx for OpenZFS** [7] | SSD write log, then a cheaper elastic tier | V: sub-ms cached reads; tens of ms uncached | Same tiering. Confirm multi-AZ with this tier |
| **WEKA** [8] | SSD, then object storage | Not checked | Mature; licensed |
| **ZeroFS** [9] | S3 flush. With a standby: also in a second node's memory | Not found | Closest open source. One leader, like us |
| **JuiceFS** [10] | After S3 upload; or on one client's disk in writeback mode | Default `fsync` includes an S3 PUT | Writeback loses data with the client |
| **Mountpoint for S3** [11] | S3 upload | S3 latency | No renames or random writes on general buckets |

### Same test, three systems

Run by Archil, so treat with care. p50 / p99 in ms [4].

| Test | Archil | S3 Files | JuiceFS + Redis |
|---|---:|---:|---:|
| Read small files, warm, 16 threads | 0.54 / 1.7 | 2.9 / 6.9 | 1.0 / 2.2 |
| Read small files, cold, 16 threads | 7.5 / 15 | 9.3 / 16 | 37 / 121 |
| Create, write, close, 16 threads | 0.9 / 28 | 11 / 25 | 31 / 72 |
| Save (write, fsync, rename), 1 thread | 8.2 / 15 | 30 / 50 | 41 / 131 |
| Save, 8 threads | 60 / 82 | 82 / 100 | 90 / 186 |

All three meet 10 ms at p99 for warm reads. **None does for writes.** A save is several operations, so it isn't a direct test of our `fsync` class, but M0 must run these tests.

### Research and components that inform the design

| Work | Lesson |
|---|---|
| **BtrLog** (VLDB 2026) [12] | Quorum NVMe log with S3 behind it, our write path without the filesystem. One AZ: 70 µs p50, 79 µs p99 for 128-byte appends at light load. Three AZs: 12% slower than EBS io2 at equal load. No multi-AZ p99 in the text |
| **BtrLog's replica choice** | It moves to **six** nodes so that losing an AZ plus one more node is survivable. We use three; see section 7 |
| **3FS** [13] | Metadata in FoundationDB, data on replicated NVMe. We differ: one log for both |
| **Turso** [14] | 4 KB on S3 Express: PUT p99 7 ms, GET p99 4 ms |
| **objcache** [15] | POSIX over S3 with a Raft log, but `fsync` waits for S3 |
| **LSVD** [16] | Log-structured cache over object storage, for virtual disks |
| **Assise** [17] | Client-local replicated NVM cache, sub-second failover |

**What this says about our target:**

- **For:** reads are proven by several products. BtrLog shows the log itself can be very fast.
- **Against:** Archil's design is similar, and its 4 KiB sync writes already take 8.2 ms at p95. Our model says 6-7 ms at p99 for larger writes. A real system disagreeing with a model is a reason to doubt the model.

**What is new:** no single technique. The goal is an open, self-operated system with a committed p99 at a stated load.

## 4. Architecture

```
 application
     | system calls
 +---v-------------------+
 | client (Rust, FUSE)   |  page cache, leases, sessions, hedged reads
 +---+--------------+----+
     | writes       | reads: nearest replica first
 +---v------------+ | +-----------------+   +-----------------+
 | leader (AZ a)  |-+>| replica (AZ b)  |   | replica (AZ c)  |
 | log+index+cache|-->| log+index+cache |   | log+index+cache |
 |  NVMe          |---------------------|-->|                 |
 +----------------+   +-------+---------+   +-----------------+
                              | background upload, by a follower
                      +-------v---------------------+
                      | S3: segments + checkpoints  |
                      +-----------------------------+
```

A **volume** is one Raft group: three replicas in three AZs. A cluster hosts many volumes, and a small separate Raft group assigns them to nodes.

**One leader per volume** avoids cross-shard transactions. It also caps a volume's throughput: each written byte leaves the leader twice, so an i7ie.3xlarge (12.5 Gbit/s baseline) carries about 0.8 GB/s of writes at most. At the 3,000 operations/s floor, 128 KiB writes use half of that.

**One log for data and metadata** means `fsync` needs no second system, and `create` is a single append. With FoundationDB for metadata, a create needs several round trips; the model gives 11 ms p99, though from assumed tails.

### Write path

1. The client sends extents to the leader on a **session slot** (section 5).
2. The leader assigns a log position, appends to its NVMe log and sends to both followers in parallel.
3. When two of three have the record on NVMe, and all earlier entries are committed, the leader applies it.
4. It replies with the **result of applying it**, so an entry rejected for a stale lease is never reported as saved.
5. A follower packs extents into immutable 4-16 MiB segments and uploads them.

Small operations and bulk transfers use separate connections, and bulk is cut into 128 KiB pieces. Otherwise a 4 MiB flush ahead of a small `fsync` would add about 7 ms.

A client never has two writes to overlapping ranges in flight. `fsync` waits for every earlier write on all connections, then sends a final commit record with size and mtime.

### Read path

1. Page cache, while the client holds a lease on the file.
2. NVMe on the **nearest replica**. The request carries the lease's log position, advanced by every write this client has had acknowledged. A replica answers only if it has applied that far. While the lease holds, nobody else can change the file.
3. If there is no answer in 3 ms, ask a second replica too. Replies are tagged with the lease's generation, and late ones are discarded. Before giving up a lease, the client waits for or cancels its reads in progress.
4. On a miss, a ranged S3 GET, repeated if slow.

Reading from any replica matters more than any other choice here. At 50% load with a pause every 2 s, leader-only reads have a p99 of about 9 ms; this scheme gives about 5 ms. At 70% load it is 14 ms against 5-6 ms. It also avoids most cross-AZ read traffic.

A replica that fills its cache from S3 tells the others, so a failover doesn't start cold.

### Metadata

An embedded LSM tree on each replica holds inodes, directories and extent maps. `open` sends the whole path in one request; one request per component would take about 15 ms at depth 8.

## 5. Correctness rules

The reviewers broke revisions 1 and 2 here. Each rule is a TLA+ or simulation target before it is coded. The last four they asked for (majority for every renewal, recall generations, new voters abstaining, incarnation in every message) are included but have not been re-reviewed.

| Rule | What it prevents |
|---|---|
| **Sessions with slots** (as in NFSv4.1). Each slot has one operation in flight, and its last reply is replicated and checkpointed. Session expiry is itself a log entry | A retry being mistaken for a duplicate and lost; `create` returning EEXIST after its own success |
| **Reply only after commit and apply** | `fsync` succeeding for a write that is then rejected |
| **Write leases and locks are log entries.** Their epoch is checked at apply | Late writes from an expired client |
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

A client that loses its lease discards dirty pages and returns `EIO` on the next `fsync`.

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
| Client with a lease or lock dies | Conflicting access to those files waits about 10 s |
| Two replicas fail, disks intact | Volume stops, no loss |
| Two replicas lose their disks | Volume stops. Data since the last S3 checkpoint is at risk; the third replica may hold it, but can't prove it is complete |
| S3 unavailable | Writes continue while log space lasts; the data at risk grows |
| Log 70% full | Writes slowed, alert |
| Log 90% full | Writes wait for S3; after 60 s they return `ENOSPC` |

**Data at risk** is everything after the last published checkpoint: target 30 s, alert at 60 s. Instance storage survives a reboot or power failure but not a stop, termination or disk failure [18].

**Three replicas or six?** Three can't survive an AZ outage plus another disk loss. We accept that because the exposure is about 30 s of data rather than the whole volume. Six would double server and replication cost; it stays an option for volumes that need it.

**Replacing a node:** log and index first, making it a voter within minutes, then cache in the background at a capped rate.

## 8. Cost

us-east-1 list prices, 2026-12-22, on demand, before engineers. 100 TB stored, 50 TB written and 100 TB read per month, 7.5 TB hot (1 TB = 1,024 GB for S3 and transfer).

| cloudfs, `auto` | Monthly |
|---|---:|
| 7 × i7ie.3xlarge: two per AZ so drives stay 70% full, plus a spare | $7,969 |
| S3 Standard, with 25% for dead space and checkpoints | $2,867 |
| Replication to two other AZs | $2,048 |
| Client writes to a leader in another AZ (two-thirds) | $683 |
| S3 requests | ~$50 |
| **Total** | **≈ $13,600** |

| Option | Monthly |
|---|---:|
| **EFS, Bursting throughput**, cold data in Infrequent Access | **≈ $4,700**, up to 35,000 read and 7,000 write IOPS |
| EFS, Elastic throughput, cold data in Infrequent Access | ≈ $10,000 |
| S3 Files, 7.5 TB on fast storage | ≈ $10,800 |
| **cloudfs `auto`** | **≈ $13,600** |
| cloudfs `express` | ≈ $25,000 |
| EFS, all Standard | ≈ $36,900 |
| cloudfs `resident` (60 nodes) | ≈ $74,000 |

Reserved instances would cut our server cost. EFS figures omit small charges for moving and reading cold data, and rise with many files under 128 KB. Archil, FSx and WEKA are not priced; M0 gets quotes. Building takes about 7 engineer-years before on-call.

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

So cloudfs can beat EFS Elastic, but only matches EFS Bursting at the very end of the list, before engineers. Bursting suits this example because its traffic averages about 33 MiB/s metered, against an included 375 MiB/s. The cost case for cloudfs therefore needs traffic or IOPS beyond Bursting, plus compressible data.

## 9. Security and operations

- **Access:** mutual TLS with short-lived certificates tied to cloud identity; per-volume read or write grants. The server enforces POSIX permissions but trusts the client host's user IDs, as NFS does without Kerberos.
- **Encryption:** TLS in transit; per-volume keys wrapped by KMS for NVMe and S3.
- **Tenancy:** per-volume limits on capacity, ops/s and bandwidth, so one volume can't use another's latency budget.
- **Upgrades:** one replica at a time with planned leader handover. Log and disk formats support the previous version.
- **Snapshots:** a retained checkpoint. Garbage collection respects it. Restores are tested weekly.
- **Alerts:** all-read p99, miss rate, pauses per node, checkpoint age, log fullness, replicas below three.
- **Object store needs:** conditional PUT, ranged GET, strong read-after-write. Other stores with these may work; v1 tests only AWS.

## 10. Delivery

Estimates for five storage engineers. They are guesses until the thin slice is done.

| Stage | Weeks | Done when |
|---|---:|---|
| **M0 Measure** | 3 | Real percentiles for every assumed hop, including drive pauses while nearly full. Traces give your miss rate. Archil, S3 Files, EFS and FSx tested on workloads A and B and the section 3 tests |
| **Go/no-go 1** | | Stop if a product meets the target and none of the section 1 reasons applies |
| **M1 Thin slice** | 6 | Create, write, `fsync` and read over FUSE; three-AZ log; naive S3 upload; one failover. In parallel, a one-engineer trial of adding a durable multi-AZ log to ZeroFS (check its AGPL or commercial licence) |
| **Go/no-go 2** | | Write p99 < 8 ms for 24 h at 50% of saturation and ≥ 3,000 operations/s on one volume, with the drive 80% full and background work running (the model says 6-7 ms). Otherwise change the target or stop |
| **M2 Log and sessions** | 12 | Section 5 rules modelled; simulation finds no violations; replica replacement works |
| **M3 Filesystem** | 18 | pjdfstest and the generic xfstests pass, with deviations listed; Jepsen-style tests pass |
| **M4 S3 tier** | 12 | Checkpoints, garbage collection, restore. Jepsen repeated with S3 faults, process pauses, clock skew and wiped disks |
| **M5 Operations** | 12 | Section 9 complete; upgrades and node replacement under load |
| **M6 Pilot** | 12 | One real workload for 30 days: steady-state target met outside failures and ≥ 99.9% of windows overall with weekly node kills |

That is 75 weeks with no slack. Plan for 18-24 months.

**Tools:** Rust, `openraft` or `raft-rs`, RocksDB, `fuser`, io_uring, TLA+.

## 11. Main risks

| Risk | How we find out | Response |
|---|---|---|
| Write tail misses 10 ms | M1 gate | Single-AZ mode, more leaders per node, a looser target, or stop |
| Too many cache misses | M0 traces | `resident` for hot volumes, larger cache |
| Data loss from a protocol bug | Models, simulation, Jepsen | Delayed deletion, snapshots |
| One leader is too small | M0 throughput numbers | More volumes; splitting is a later project |
| A product overtakes this | Both go/no-go points | Buy |

## References

Measured by others:
1. R. Harada, S3 Files from Lambda, July 2026, ap-northeast-1, 100 samples per test: https://builder.aws.com/content/2zfBu6Br5Z46ZaFsNrGfPtswmsX/testing-read-and-write-performance-with-s3-files-from-aws-lambda
2. S3 latency benchmark, 500 KB, eu-north-1, 100 samples, March 2025: https://topicpartition.io/misc/AWS-S3-PUT-latency-benchmark

Products and projects:

3. Archil performance, October 2026: https://docs.archil.com/details/performance.md and running it in your own account: https://docs.archil.com/reference/byoc.md
4. Archil comparison: https://docs.archil.com/details/comparison.md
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
