#!/usr/bin/env python3
"""Monte Carlo latency budget for the cloudfs plan (see ../PLAN.md). Needs numpy.

A feasibility check, not a benchmark. Each hop is a lognormal fitted to a
(p50, p99) pair, tagged MEASURED (published; see PLAN.md references) or
ASSUMED (our guess, to be replaced by milestone M0 measurements).

Part 1 is an idle system. Part 2 adds open-loop arrivals, a FIFO queue on
every node, pauses that block a whole node, 128 KiB transfer time, a queue on
the leader's outgoing link, and in-order commit (a write is acknowledged only
after every earlier log entry is committed and applied).

NOT modelled: packet loss, lease recalls, foreground and background I/O
competing for one drive, small operations queued behind bulk transfers,
extra load from hedged reads.

Usage: python3 latency_model.py [--seconds S] [--seed N]
"""
import argparse
import math
from multiprocessing import Pool

import numpy as np

Z99 = 2.3263478740408408
SLO_MS = 10.0

# name: (p50 ms, p99 ms, provenance)
HOPS = {
    "fuse":        (0.03, 0.20, "ASSUMED  FUSE round trip incl. scheduling"),
    "rtt_same_az": (0.27, 0.80, "MEASURED p50 [BtrLog 6.2]; p99 ASSUMED"),
    "rtt_x_az":    (1.21, 2.50, "MEASURED p50 = 2x one-way [Classmethod Tokyo]; p99 ASSUMED (measured 1.34)"),
    "nvme_append": (0.05, 0.50, "ASSUMED  durable log append"),
    "nvme_read":   (0.10, 0.80, "ASSUMED  random read"),
    "server":      (0.10, 1.00, "ASSUMED  CPU, checksum, group-commit wait"),
    "s3_get":      (30.0, 100., "MEASURED approx. [Harada; topicpartition]"),
    "s3_put":      (40.0, 140., "MEASURED approx. [Harada; topicpartition]"),
    "express_get": (3.80, 8.00, "MEASURED p50 [Turso, 4 KB only]; p99 ASSUMED (measured 4)"),
    "express_put": (6.40, 9.00, "MEASURED p50 [Turso, 4 KB only]; p99 ASSUMED (measured 7)"),
    "fdb_read":    (0.60, 3.00, "p50 from FoundationDB docs; p99 ASSUMED"),
    "fdb_commit":  (3.50, 8.00, "docs 1.5-2.5 ms + one cross-AZ RTT; p99 ASSUMED"),
}
PAUSE_MS = (2.0, 30.0)       # ASSUMED uniform pause length
TRANSFER_MS = 0.21           # 128 KiB at a 5 Gbit/s single flow
EGRESS_MS = 2 * 128 * 1024 * 8 / 12.5e9 * 1000  # two follower copies, 12.5 Gbit/s NIC
HEDGE_MS = 3.0               # retry a read on a second replica after this long
IDLE_N = 400_000

rng = np.random.default_rng(1)


def hop(name, n):
    p50, p99, _ = HOPS[name]
    return rng.lognormal(math.log(p50), math.log(p99 / p50) / Z99, n)


# ---------- Part 1: idle system ----------

def append_quorum(n, followers=2):
    """Leader's own append and at least one follower's must be durable (2 of 3)."""
    acks = [hop("rtt_x_az", n) + hop("server", n) + hop("nvme_append", n)
            for _ in range(followers)]
    return np.maximum(hop("nvme_append", n), np.min(acks, axis=0))


def fsync(n, rtt="rtt_x_az", followers=2):
    return hop("fuse", n) + hop(rtt, n) + hop("server", n) + append_quorum(n, followers)


def read(n, rtt, backend=None):
    t = hop("fuse", n) + hop(rtt, n) + hop("server", n) + hop("nvme_read", n)
    return t + hop(backend, n) if backend else t


def direct(n, backend):
    return hop("fuse", n) + hop(backend, n)


def fdb_create(n):
    return (hop("fuse", n) + hop("rtt_same_az", n) + hop("server", n) + hop("fdb_read", n)
            + np.maximum(hop("fdb_read", n), hop("fdb_read", n)) + hop("fdb_commit", n))


def cold_open(n, rpcs, depth=8):
    return (sum(hop("fuse", n) for _ in range(depth))
            + sum(hop("rtt_x_az", n) + hop("server", n) for _ in range(rpcs)))


def idle_tables():
    n = IDLE_N
    print("\n### Idle system (no queueing, no pauses, small payloads)\n")
    print("| operation | p50 ms | p99 ms | p99 < 10 ms |\n|---|---:|---:|:-:|")
    for name, xs in (
        ("fsync, leader in client's AZ", fsync(n, "rtt_same_az")),
        ("fsync, leader in another AZ", fsync(n)),
        ("fsync, leader in another AZ, one replica down", fsync(n, followers=1)),
        ("fsync, direct PUT to S3 Express (one AZ)", direct(n, "express_put")),
        ("fsync, direct PUT to S3 Standard", direct(n, "s3_put")),
        ("read, NVMe, same AZ", read(n, "rtt_same_az")),
        ("read, NVMe, another AZ", read(n, "rtt_x_az")),
        ("read, S3 Express, server in client's AZ", read(n, "rtt_same_az", "express_get")),
        ("read, S3 Express, server in another AZ", read(n, "rtt_x_az", "express_get")),
        ("read, S3 Standard", read(n, "rtt_same_az", "s3_get")),
        ("create, one append to the volume log", fsync(n)),
        ("create, multi-AZ FoundationDB", fdb_create(n)),
        ("open at depth 8, one request per component", cold_open(n, 8)),
        ("open at depth 8, one request", cold_open(n, 1)),
    ):
        p50, p99 = np.percentile(xs, (50, 99))
        print(f"| {name} | {p50:.1f} | {p99:.1f} | {'yes' if p99 < SLO_MS else 'NO'} |")


# ---------- Part 2: under load ----------

def fifo(arrive, pause_every_s, horizon):
    """Finish time of each request at one FIFO server that also pauses."""
    n = len(arrive)
    service = hop("server", n)
    if pause_every_s:
        k = rng.poisson(horizon / 1000 / pause_every_s)
        arrive = np.concatenate([arrive, rng.uniform(0, horizon, k)])
        service = np.concatenate([service, rng.uniform(*PAUSE_MS, k)])
    order = np.argsort(arrive, kind="stable")
    a, s = arrive[order], service[order]
    total = np.cumsum(s)
    finish = np.empty(len(a))
    finish[order] = total + np.maximum.accumulate(a - (total - s))
    return finish[:n]


def mean_service():
    p50, p99, _ = HOPS["server"]
    return p50 * math.exp((math.log(p99 / p50) / Z99) ** 2 / 2)


def link(arrive):
    """Leader's outgoing link: FIFO with a fixed time per write."""
    order = np.argsort(arrive, kind="stable")
    total = EGRESS_MS * np.arange(1, len(arrive) + 1)
    out = np.empty(len(arrive))
    out[order] = total + np.maximum.accumulate(arrive[order] - (total - EGRESS_MS))
    return out


def arrivals(load, seconds):
    mean = mean_service()
    horizon = seconds * 1000.0
    return np.sort(rng.uniform(0, horizon, int(horizon * load / mean))), horizon


def loaded_fsync(load, pause, seconds, outage_ms=0, size=1.0):
    """size: payload as a fraction of 128 KiB."""
    t0, hz = arrivals(load, seconds)
    n = len(t0)
    way = lambda: hop("rtt_x_az", n) / 2
    at_leader = t0 + way() + TRANSFER_MS * size
    if outage_ms:     # one outage per simulated 5-minute window
        phase = at_leader % 300_000
        down = (phase > 60_000) & (phase < 60_000 + outage_ms)
        at_leader = np.where(down, at_leader - phase + 60_000 + outage_ms, at_leader)
    lead = fifo(at_leader, pause, hz)
    sent = link(lead) if size == 1.0 else lead
    acks = [fifo(sent + way(), pause, hz) + hop("nvme_append", n) + way() for _ in range(2)]
    durable = np.maximum(lead + hop("nvme_append", n), np.minimum(*acks))
    order = np.argsort(lead, kind="stable")          # log order
    commit = np.empty(n)
    commit[order] = np.maximum.accumulate(durable[order])
    return commit + way() + hop("fuse", n) - t0


def loaded_read(load, pause, seconds, miss=0.0, any_replica=False):
    t0, hz = arrivals(load, seconds)
    n = len(t0)

    def attempt(rtt, start):
        r = hop(rtt, n)
        return (fifo(start + r / 2, pause, hz) + hop("nvme_read", n) + TRANSFER_MS + r / 2) - t0

    if any_replica:   # nearest replica, then a second one after HEDGE_MS
        t = np.minimum(attempt("rtt_same_az", t0), attempt("rtt_x_az", t0 + HEDGE_MS))
    else:             # leader only
        t = attempt("rtt_x_az", t0)
    return t + hop("fuse", n) + (rng.random(n) < miss) * hop("s3_get", n)


def p99(xs):
    return f"{np.percentile(xs, 99):.1f}"


def write_row(job):
    seed, load, every, seconds = job
    global rng
    rng = np.random.default_rng(seed)
    return (load, every, np.percentile(loaded_fsync(load, every, seconds), 99),
            np.percentile(loaded_fsync(load, every, seconds, size=1 / 8), 99))


def read_row(job):
    seed, load, every, seconds = job
    global rng
    rng = np.random.default_rng(seed)
    row = [loaded_read(load, every, seconds)]
    row += [loaded_read(load, every, seconds, m, True) for m in (0, .003, .007)]
    return f"| {load:.0%} | {pause_label(every)} | " + " | ".join(map(p99, row)) + " |"


def outage_row(job):
    seed, ms, every, seconds = job
    global rng
    rng = np.random.default_rng(seed)
    cells = [np.mean(loaded_fsync(load, every, seconds, ms) > SLO_MS) for load in (.3, .5, .7)]
    return f"| {ms / 1000:g} s | {pause_label(every)} | " + " | ".join(f"{c:.2%}" for c in cells) + " |"


def pause_label(every):
    return f"one per {every} s" if every else "none"


def loaded_tables(seconds, seed):
    ops = 1000 / mean_service()
    print(f"\n100% load = {ops:,.0f} operations/s on one volume leader.")
    pauses = (0, 10, 5, 2)
    with Pool(4) as pool:
        jobs = [(seed + 1000 * k + i, load, every, seconds) for i, (load, every) in
                enumerate((l, e) for l in (.3, .5, .7) for e in pauses) for k in range(3)]
        rows = pool.map(write_row, jobs, chunksize=1)
        print(f"\n### fsync under load: p99 ms, range of 3 runs of {seconds} s each\n")
        print("| load | 2-30 ms pauses per node | 128 KiB | 16 KiB |\n|---:|---|---:|---:|")
        for i in range(0, len(rows), 3):
            g = rows[i:i + 3]
            c = [f"{min(x[k] for x in g):.1f}-{max(x[k] for x in g):.1f}" for k in (2, 3)]
            print(f"| {g[0][0]:.0%} | {pause_label(g[0][1])} | {c[0]} | {c[1]} |")

        print("\n### Reads under load: p99 ms, 128 KiB\n")
        print("| load | 2-30 ms pauses per node | leader only | any replica + hedge "
              "| same, 0.3% S3 misses | same, 0.7% S3 misses |\n|---:|---|---:|---:|---:|---:|")
        jobs = [(seed + 77 + i, load, every, seconds) for i, (load, every) in
                enumerate((l, e) for l in (.5, .7) for e in pauses)]
        print("\n".join(pool.map(read_row, jobs, chunksize=1)))

        print("\n### Share of 128 KiB fsyncs over 10 ms, with one leader outage per 5 minutes\n")
        print("| outage | 2-30 ms pauses per node | 30% load | 50% load | 70% load |\n|---:|---|---:|---:|---:|")
        jobs = [(seed + 99 + i, ms, 10, 600) for i, ms in enumerate((0, 250, 500, 1000, 3000))]
        print("\n".join(pool.map(outage_row, jobs, chunksize=1)))


def main():
    global rng
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=int, default=300)
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    rng = np.random.default_rng(a.seed)
    print("Generated by `python3 latency_model.py`. Model output, not measurements.")
    idle_tables()
    loaded_tables(a.seconds, a.seed)


if __name__ == "__main__":
    main()
