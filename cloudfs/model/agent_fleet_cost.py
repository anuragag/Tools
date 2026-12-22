#!/usr/bin/env python3
"""Monthly cost of a fleet of coding-agent workspaces. Every input is a guess to
replace with your own numbers. us-east-1 list prices, December 2026, on demand.
"""
import math

HOURS = 730
NODE = 7969 / 7          # i7ie.3xlarge per month, as in PLAN.md section 8
NODE_GB = 7500 * 0.70    # drive size, kept 70% full
S3 = 0.023               # Standard, per GB
CROSS_AZ = 0.02          # per GB, both directions


def fleet(stored, active, sessions, read, written, hot=3, unique=2, shrink=1.0):
    """stored/active: workspaces kept / open on average. sessions: per day.
    read/written: GB per session crossing the network. hot: GB on fast storage
    per open workspace. unique: GB kept per workspace beyond shared bases.
    shrink: how much compression and deduplication reduce cloudfs bytes."""
    r, w = sessions * 30 * read, sessions * 30 * written
    kept = stored * unique
    archil = kept * 0.025 + active * hot * 0.20
    nodes = max(3, 3 * math.ceil(active * hot / shrink / NODE_GB))
    return {
        "Archil, compute inside Archil": archil,
        "Archil, compute elsewhere": archil + r * 0.07,
        f"cloudfs, {nodes} nodes": nodes * NODE + kept / shrink * 1.25 * S3 + w / shrink * 2 * CROSS_AZ,
        "EFS Elastic, all Standard": kept * 0.30 + r * 0.03 + w * 0.06,
        "EFS Elastic, 80% Infrequent Access": kept * (.2 * .30 + .8 * .016) + r * 0.03 + w * 0.06,
    }


if __name__ == "__main__":
    small = dict(stored=1_000, active=100, sessions=200, read=1, written=1)
    medium = dict(stored=10_000, active=1_000, sessions=2_000, read=1, written=1)
    large = dict(stored=100_000, active=10_000, sessions=20_000, read=1, written=1)
    for name, f in (("small", small), ("medium", medium), ("large", large)):
        for shrink in (1.0, 2.0):
            print(f"{name}: {f}, shrink {shrink}")
            for k, v in fleet(**f, shrink=shrink).items():
                print(f"  {k:36} ${v:>9,.0f}")
