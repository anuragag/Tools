#!/usr/bin/env python3
"""Measure any mounted filesystem on coding-agent work (PLAN.md stage M0).

  fsbench.py prepare DATA                 build test data (see README.md)
  fsbench.py solo DATA DIR                one agent working in DIR
  fsbench.py share DATA DIR_A DIR_B       two mounts of the same filesystem

DIR must be an empty or missing folder on the filesystem under test. It is
deleted afterwards. Each run prints one JSON object.
"""
import argparse, json, os, random, shutil, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../spike"))
sys.dont_write_bytecode = True
from bench import pcts, prepare, sh, size, sqlite  # noqa: E402

NEEDLE = "ARCHIL_NEEDLE_7f3a"


def npm_ci(data, app):
    os.makedirs(app)
    for f in ("package.json", "package-lock.json"):
        shutil.copyfile(f"{data}/app/{f}", f"{app}/{f}")
    # A private copy of the cache index would be fairer still; reads are the same for all.
    sh("npm", "ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", cwd=app,
       env={**os.environ, "npm_config_cache": f"{data}/npm-cache"})


def count(path):
    return sum(len(f) for _, _, f in os.walk(path))


def solo(a):
    d, r = a.dir, {}
    os.makedirs(d, exist_ok=True)
    if os.listdir(d):
        raise SystemExit(f"{d} is not empty")
    want = a.tests.split(",")

    def settle():
        subprocess.run(a.sync or f"sync -f '{d}'", shell=True, check=True)

    def timed(name, fn, durable=False):
        settle()
        s = time.perf_counter()
        fn()
        if durable:
            r[name] = round(time.perf_counter() - s, 3)
            settle()
            name += ", until synced"
        r[name] = round(time.perf_counter() - s, 3)

    if "git" in want:
        repo = f"{d}/repo"
        timed("git clone", lambda: sh("git", "clone", "-q", "--no-hardlinks", f"{a.data}/repo.git", repo), True)
        if subprocess.run(["git", "status", "--porcelain"], cwd=repo, capture_output=True, check=True).stdout:
            raise SystemExit("clone differs from the repository")
        timed("git status", lambda: sh("git", "status", cwd=repo))
        timed("git checkout old", lambda: sh("git", "checkout", "-q", "old", cwd=repo))
        timed("rm -rf repo", lambda: sh("rm", "-rf", repo))
    if "npm" in want:
        timed("npm ci", lambda: npm_ci(a.data, f"{d}/app"), True)
        r["npm files"] = count(f"{d}/app/node_modules")
        timed("rm -rf node_modules", lambda: sh("rm", "-rf", f"{d}/app/node_modules"))
    if "sqlite" in want:
        os.makedirs(f"{d}/db")
        for mode in ("FULL", "NORMAL"):
            r[f"sqlite {mode}, ms per commit"] = round(sqlite(f"{d}/db", mode, a.commits) / a.commits * 1e3, 3)
    if "small" in want:
        os.makedirs(f"{d}/docs")
        body, lat = os.urandom(65536), []
        for i in range(a.saves):
            t = f"{d}/docs/.tmp{i}"
            s = time.perf_counter()
            with open(t, "wb", buffering=0) as f:
                for _ in range(4):
                    f.write(body)
                os.fsync(f.fileno())
            os.rename(t, f"{d}/docs/doc{i % 16}")
            lat.append(time.perf_counter() - s)
        r["save 256 KiB, p50/p99 ms"] = pcts(lat)
        rng = random.Random(1)
        for i in range(16):
            os.makedirs(f"{d}/small/{i}")

        def create(job):
            i, k = job
            s = time.perf_counter()
            with open(f"{d}/small/{i % 16}/{i}", "wb", buffering=0) as f:
                f.write(body[:k])
            return time.perf_counter() - s
        with ThreadPoolExecutor(16) as ex:
            r["create, 16 threads, p50/p99 ms"] = pcts(ex.map(create, [(i, size(rng)) for i in range(a.creates)]))
    if "scan" in want:
        shutil.copytree(f"{a.data}/ws", f"{d}/ws")
        settle()
        if a.remount:                       # empties the client's caches
            subprocess.run(a.remount, shell=True, check=True)
        for temp in (["first"] if a.remount else []) + ["repeat"]:
            if temp == "repeat":
                subprocess.run(["grep", "-rl", NEEDLE, f"{d}/ws"], stdout=subprocess.DEVNULL, check=True)
            s = time.perf_counter()
            subprocess.run(["grep", "-rl", NEEDLE, f"{d}/ws"], stdout=subprocess.DEVNULL, check=True)
            r[f"grep 4,000 files, {temp}"] = round(time.perf_counter() - s, 3)
    shutil.rmtree(d)
    return r


def share(a):
    """A writes, B reads the same folder through a different mount."""
    A, B, r = a.dir, a.dir_b, {}
    os.makedirs(f"{A}/v", exist_ok=True)
    end = time.time() + 60
    while not os.path.isdir(f"{B}/v"):
        if time.time() > end:
            raise SystemExit("B never saw A's folder: are these the same filesystem?")
        time.sleep(.05)

    def until(fn, limit=a.limit):
        s = time.perf_counter()
        while time.perf_counter() - s < limit:
            if fn():
                return time.perf_counter() - s
            time.sleep(.0002)
        return limit

    def there(p):
        try:
            os.stat(p)
            return True
        except FileNotFoundError:
            return False

    # 1. B keeps listing a folder. How long until a new name shows up?
    seen, late = [], 0
    for i in range(a.rounds):
        os.listdir(f"{B}/v")
        with open(f"{A}/v/list{i}", "w") as f:
            f.write("x")
        seen.append(until(lambda: f"list{i}" in os.listdir(f"{B}/v")))
        late += seen[-1] >= a.limit
        if late >= 3:
            break
    r["new name listed by B, p50/p99 ms"], r["never listed within limit"] = pcts(seen), late

    # 2. B has already looked for the name and not found it. How long until it does?
    seen, late = [], 0
    for i in range(a.rounds):
        there(f"{B}/v/miss{i}")
        with open(f"{A}/v/miss{i}", "w") as f:
            f.write("x")
        seen.append(until(lambda: there(f"{B}/v/miss{i}")))
        late += seen[-1] >= a.limit
        if late >= 3:
            break
    r["new name opened by B, p50/p99 ms"] = pcts(seen)

    # 3. Handoff: A rewrites and closes a file B has read. Is B's next open up to date?
    stale, lat = 0, []
    path = "v/handoff"
    for i in range(a.rounds * 5):
        with open(f"{A}/{path}", "w") as f:
            f.write(f"{i:08d}" * 512)
        s = time.perf_counter()
        try:
            with open(f"{B}/{path}") as f:
                ok = f.read() == f"{i:08d}" * 512
        except FileNotFoundError:
            ok = False
        lat.append(time.perf_counter() - s)
        stale += not ok
    r["handoff read by B, p50/p99 ms"], r["stale handoffs, %"] = pcts(lat), round(100 * stale / len(lat), 1)

    # 4. Does a reader slow the writer down?
    def install(name):
        s = time.perf_counter()
        npm_ci(a.data, f"{A}/{name}")
        t = round(time.perf_counter() - s, 2)
        sh("rm", "-rf", f"{A}/{name}")
        return t
    r["npm ci, B idle"] = install("idle")
    stop, scans = threading.Event(), [0]
    os.makedirs(f"{A}/busy-marker", exist_ok=True)

    def scan():
        while not stop.is_set():
            subprocess.run(["grep", "-rlI", NEEDLE, B], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            scans[0] += 1
    t = threading.Thread(target=scan)
    t.start()
    r["npm ci, B scanning"] = install("busy")
    stop.set()
    t.join()
    r["scans finished"] = scans[0]
    for n in os.listdir(A):
        shutil.rmtree(f"{A}/{n}")
    return r


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("cmd", choices=("prepare", "solo", "share"))
    p.add_argument("data")
    p.add_argument("dir", nargs="?")
    p.add_argument("dir_b", nargs="?")
    p.add_argument("--name", default="", help="label for the output")
    p.add_argument("--tests", default="git,npm,sqlite,small,scan")
    p.add_argument("--sync", help="shell command that makes DIR durable (default: sync -f DIR)")
    p.add_argument("--remount", help="shell command that unmounts and mounts again, to measure a first grep")
    p.add_argument("--commits", type=int, default=2000)
    p.add_argument("--saves", type=int, default=200)
    p.add_argument("--creates", type=int, default=4800)
    p.add_argument("--rounds", type=int, default=40)
    p.add_argument("--limit", type=float, default=10, help="seconds to wait for a name before giving up")
    a = p.parse_args()
    if a.cmd == "prepare":
        prepare(a.data)
    else:
        print(json.dumps({"name": a.name, "test": a.cmd, **(solo if a.cmd == "solo" else share)(a)}), flush=True)
