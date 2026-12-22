#!/usr/bin/env python3
"""Turn fsbench.py output into tables: summarize.py FILE.jsonl"""
import json, statistics, sys

rows = [json.loads(line) for line in open(sys.argv[1])]


def cell(vals):
    if not vals:
        return "-"
    if isinstance(vals[0], list):
        return " / ".join(f"{statistics.median(v[i] for v in vals):.1f}" for i in (0, 1))
    return f"{statistics.median(vals):.3g} ({min(vals):.3g}-{max(vals):.3g})"


for test in ("solo", "share"):
    names = list(dict.fromkeys(r["name"] for r in rows if r["test"] == test))
    keys = list(dict.fromkeys(k for r in rows if r["test"] == test for k in r if k not in ("name", "test")))
    if names:
        print(f"| {test} | " + " | ".join(names) + " |\n|---|" + "---:|" * len(names))
        for k in keys:
            print(f"| {k} | " + " | ".join(
                cell([r[k] for r in rows if r["test"] == test and r["name"] == n and k in r]) for n in names) + " |")
        print()
