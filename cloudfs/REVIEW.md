# Review record

Seven independent reviews of [PLAN.md](PLAN.md), plus three follow-ups by the correctness judges, December 2026. Revision 4 re-aimed the plan at coding agents; its two judges and one follow-up are listed first.

**Who the judges were.** AI agents, each started fresh with its own brief. They didn't see each other's reports, and later judges weren't told about earlier rounds. They use the same model family as the author, so they may share its blind spots. **Have a storage engineer review sections 4 and 5 before M2.** Nobody has tested the design on real hardware.

## Revision 5: not reviewed

Revision 5 adds the prototype's measurements and the decision to build from scratch. **No judge has seen it, or the prototype's code.** The sharing rules that the prototype implements (barriers, quiet notices, leases) were reviewed on paper in revision 4.

## Revision 4: coding agents

Both judges said **approve with changes**; the evidence judge would fund only the 3-week measurement stage, and the plan now says the same.

| Judge | Scores out of 10 |
|---|---|
| Sharing and correctness | Correctness 5, failure handling 5, completeness 5, clarity 8 |
| Same judge, after fixes | Correctness 7, failure handling 7.5, completeness 7, clarity 8 |
| Evidence and competitiveness | Accuracy 8, fairness 6, competitive case 5, cost 5, delivery 6 (not re-scored after fixes) |

| Finding | Result |
|---|---|
| A normal handover could lock out a healthy writer | The owner stops, sends a final position, then releases |
| A `DONE` file could survive a crash that lost the results | A client commits its own log before any change the leader orders |
| Reading from a paused owner was undefined | Last commit served after 10 s; ownership stays |
| "An earlier point in time" was false with two writers | Promise narrowed to each agent's own history |
| A paused virtual machine could trust an old cache | Pause detection, with a test on each platform |
| Two agents could hold one lock; files open during a handover had two writers | Lock requests trigger handover; such files become shared |
| "Possibly half the cost of Archil" used a price large customers don't pay | Now "unknown"; payback added, and it is poor |
| Archil's sharing was described by its worst number | Its 1.2 ms open, usual ~1 s visibility and `archil pause` added |
| SpaceFS may already sell this combination | Its claims added; testing it is part of M0 |
| The gates could be talked past, and the spike hid that FUSE fails one | Numeric limits; the plan says the spike would fail today |

**Found by checking, not by a judge:** the spike's first runs waited up to 1 ms too long each time because of a timer problem. Those runs were discarded and repeated.

**Still open:** the last fixes (locks, open files, `mmap`) haven't been re-reviewed. The load from renewing 1 s leases is unknown. No product has been tested by us.

## Revisions 1-3: general filesystem

### Verdicts

All said **approve with changes**. Scores are out of 10.

| Judge | Revision | Scores |
|---|---|---|
| Correctness | 1 | Correctness 4, failure handling 3, completeness 4, testability 6 |
| Performance | 1 | Read target 5, write target 6, model 4, honesty 7 |
| Prior art | 1 | Citations 6, coverage 5, fairness 4, novelty 6 |
| Delivery and cost | 1 | Fit 7, delivery 4, cost 4, operability 2, clarity 8 |
| Correctness, again | 2 | Correctness 5, failure handling 6, completeness 7, testability 8 |
| Fresh judge, whole plan | 2 | Fit 8, soundness 7, evidence 7, prior art 7, delivery and cost 5, clarity 8 |
| Correctness, final | 3 | Correctness 7, failure handling 7, completeness 8, testability 8 |

Performance, prior art and cost were not re-scored after their revision 3 fixes.

### What changed because of them

| Finding | Judge | Result |
|---|---|---|
| Retry handling could lose acknowledged writes | Correctness | Session slots with stored replies |
| An old leader could overwrite the S3 recovery point or delete live data | Correctness | Unique names, conditional PUT, logged intents |
| Locks were undefined across failover | Correctness | Majority-confirmed leases, collected at election |
| A write could be acknowledged, then rejected (new in revision 2) | Correctness | Reply only after apply; cost added to the model |
| Any-replica reads could return old data (new in revision 2) | Correctness | Positions advance on each write; late replies discarded |
| The model assumed an idle system | Performance | Queues, node pauses, link limits and commit order added |
| A 3 s failover used up the whole error budget | Performance, delivery | 0.5 s target and a separate availability objective |
| `express` was promised but not supported by evidence | Three judges | Marked unproven, moved after v1 |
| Archil's published latencies were said not to exist | Prior art | Corrected; its slow write tail now counts as evidence against us |
| Closest products and research were missing | Prior art | FSx for OpenZFS, WEKA, objcache, LSVD and Assise added |
| No security, upgrade, backup or quota plan | Delivery | Section 9 |
| A working system arrived only at week 23 | Delivery | Thin slice at week 9, with two stop points |
| The go/no-go gate would fail by the plan's own numbers | Fresh | Promise and gate moved to 50% of saturation, with a minimum rate |
| Priced servers couldn't hold the data | Fresh | Seven nodes, not four; cloudfs now costs more than EFS or S3 Files |

### How the headline moved

| | Revision 1 | Revision 3 |
|---|---|---|
| Claim | "Achievable" | "Plausible but not yet proven" |
| Modelled `fsync` p99 | 3-5 ms, idle | 6-7 ms at 50% load; 8-12 ms at 70% with up to one pause per 5 s |
| Modelled read p99 | 2-3 ms, idle | 4-5 ms at 50% load |
| Cost against EFS or S3 Files | Not compared | About 25-35% more |
| Recommendation | Benchmark, then build in 41 weeks | Fund 9 weeks, then decide |

**Correction after the reviews:** the plan priced EFS only in Elastic mode, and no judge caught it. In Bursting mode the same workload costs about $4,700, roughly a third of cloudfs. Section 8 of the plan now shows both. **A later answer then recommended EFS on price. For coding agents that was wrong:** published tests show it is 5-55× slower than Archil.

### Advice not followed

- **Six replicas**, as BtrLog uses. Three are kept because only about 30 s of data is exposed; the reasoning is in section 7.
- **Cutting hard links and `fcntl` locks from v1.** Hard links cost little with one log, and SQLite needs the locks.

### Still open then

- The four lease rules added last have not been re-reviewed.
- Most tail latencies in the model are assumptions until M0.
- The workloads are guesses until there are traces.
- WEKA's latency, and prices for Archil, FSx and WEKA, were not checked.
- CephFS, Lustre, CubeFS, SeaweedFS and Alluxio were not compared in depth.
