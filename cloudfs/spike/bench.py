#!/usr/bin/env python3
"""Time agent-style file work on the latency spike. Needs root and /dev/fuse.

Workloads follow Archil's published method where possible
(https://docs.archil.com/reference/benchmarks/file-systems.md). The git
repository is synthetic: 7,260 files taken from the npm tree.

  bench.py prepare DATA                          (after building DATA/app and DATA/npm-cache)
  bench.py run DATA SPIKE_BINARY WORKDIR MODE    prints one JSON object
MODE: disk (no FUSE) | fuse | roundtrip | workspace
"""
import json, math, os, random, shutil, sqlite3, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

GIT = ["git", "-c", "user.name=b", "-c", "user.email=b@example.com", "-c", "gc.auto=0"]


def sh(*cmd, cwd=None, env=None):
    subprocess.run(cmd, cwd=cwd, env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def size(rng):
    return int(min(65535, max(256, math.exp(rng.gauss(math.log(10240), 1.0)))))


def prepare(data):
    rng = random.Random(42)
    src, repo = f"{data}/prime/node_modules", f"{data}/repo"
    shutil.rmtree(repo, ignore_errors=True)
    shutil.rmtree(f"{data}/repo.git", ignore_errors=True)
    files = sorted(os.path.join(d, f) for d, _, fs in os.walk(src) for f in fs
                   if not os.path.islink(os.path.join(d, f)))
    files = [f for f in files if os.path.getsize(f) < 65536]
    rng.shuffle(files)
    picked = files[:7260]
    for old in (True, False):     # old version of every file, then the current one
        for f in picked:
            out = f"{repo}/{os.path.relpath(f, src)}"
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(f, "rb") as i, open(out, "wb") as o:
                o.write(i.read() + (b"\n// old\n" if old else b""))
        if old:
            sh(*GIT, "init", "-q", repo)
        sh(*GIT, "add", "-Af", ".", cwd=repo)
        sh(*GIT, "commit", "-qm", "old" if old else "new", cwd=repo)
        if old:
            sh(*GIT, "tag", "old", cwd=repo)
    sh("git", "clone", "-q", "--bare", repo, f"{data}/repo.git")
    sh("git", "gc", "-q", cwd=f"{data}/repo.git")
    shutil.rmtree(f"{data}/ws", ignore_errors=True)
    words = b"revenue forecast agent workspace import def return class value index total data ".split()
    text = b" ".join(rng.choice(words) for _ in range(1_500_000))
    for i in range(4000):
        area = ("src", "out", "reports", "scratch", "data")[i % 5]
        p = f"{data}/ws/{area}/s{(i // 5) % 20:02d}/f{i:05d}.py"
        os.makedirs(os.path.dirname(p), exist_ok=True)
        n = size(rng)
        o = rng.randrange(len(text) - n)
        with open(p, "wb") as f:
            f.write(text[o:o + n] + (b"ARCHIL_NEEDLE_7f3a" if rng.random() < .005 else b""))


class Mount:
    def __init__(self, binary, work, mode, *flags):
        self.mode, self.back, self.mnt = mode, f"{work}/back", f"{work}/mnt"
        os.makedirs(self.back, exist_ok=True)
        os.makedirs(self.mnt, exist_ok=True)
        self.proc = None
        if mode == "disk":
            self.mnt = self.back
            return
        self.proc = subprocess.Popen([binary, "-mode", mode, *flags, self.back, self.mnt])
        while not os.path.ismount(self.mnt):
            time.sleep(.01)

    def sync(self):
        """Wait until everything written so far is durable."""
        if self.mode == "disk":
            return sh("sync", "-f", self.mnt)
        fd = os.open(f"{self.mnt}/.sync", os.O_CREAT | os.O_WRONLY)
        os.fsync(fd)
        os.close(fd)

    def close(self):
        if self.proc:
            subprocess.run(["umount", self.mnt], check=True)
            self.proc.wait()


def pcts(xs):
    xs = sorted(xs)
    return [round(xs[len(xs) // 2] * 1e3, 2), round(xs[int(len(xs) * .99)] * 1e3, 2)]


def sqlite(d, sync, n):
    c = sqlite3.connect(f"{d}/{sync}.db", isolation_level=None)
    c.execute("PRAGMA journal_mode=WAL")
    c.execute(f"PRAGMA synchronous={sync}")
    c.execute("CREATE TABLE t(id INTEGER PRIMARY KEY, a INTEGER, b TEXT)")
    s = time.perf_counter()
    for i in range(n):
        c.execute("INSERT INTO t(a, b) VALUES (?, ?)", (i, "x" * 100))
    e = time.perf_counter() - s
    c.close()
    return e


def run(data, binary, work, mode):
    r = {"mode": mode}
    shutil.rmtree(work, ignore_errors=True)
    m = Mount(binary, work, mode)

    def timed(name, fn, durable=False):
        s = time.perf_counter()
        fn()
        if durable:
            m.sync()
        r[name] = round(time.perf_counter() - s, 2)
        if not durable:
            m.sync()

    repo, app = f"{m.mnt}/repo", f"{m.mnt}/app"
    timed("git clone, durable (s)", lambda: sh("git", "clone", "-q", "--no-hardlinks", f"{data}/repo.git", repo), True)
    if subprocess.run(["git", "status", "--porcelain"], cwd=repo, capture_output=True).stdout:
        raise SystemExit("clone does not match the repository")
    timed("git status (s)", lambda: sh("git", "status", cwd=repo))
    timed("git checkout old (s)", lambda: sh("git", "checkout", "-q", "old", cwd=repo))
    timed("rm -rf repo (s)", lambda: sh("rm", "-rf", repo))
    os.makedirs(app)
    for f in ("package.json", "package-lock.json"):
        shutil.copy(f"{data}/app/{f}", app)
    env = {**os.environ, "npm_config_cache": f"{data}/npm-cache"}
    timed("npm ci, durable (s)", lambda: sh("npm", "ci", "--prefer-offline", "--ignore-scripts", "--no-audit",
                                              "--no-fund", cwd=app, env=env), True)
    timed("rm -rf node_modules (s)", lambda: sh("rm", "-rf", f"{app}/node_modules"))

    os.makedirs(f"{m.mnt}/db")
    n = 2000                      # Archil uses 10,000; scaled up in the output
    r["sqlite 10k txn FULL (s, x5)"] = round(5 * sqlite(f"{m.mnt}/db", "FULL", n), 1)
    r["sqlite 10k txn NORMAL (s, x5)"] = round(5 * sqlite(f"{m.mnt}/db", "NORMAL", n), 1)

    os.makedirs(f"{m.mnt}/docs")
    lat, body = [], os.urandom(65536)
    for i in range(200):
        s, t = time.perf_counter(), f"{m.mnt}/docs/.tmp{i}"
        with open(t, "wb", buffering=0) as f:
            for _ in range(4):
                f.write(body)
            os.fsync(f.fileno())
        os.rename(t, f"{m.mnt}/docs/doc{i % 16}")
        lat.append(time.perf_counter() - s)
    r["save 256 KiB, 1 thread (p50, p99 ms)"] = pcts(lat)

    rng = random.Random(1)
    jobs = [(i, size(rng)) for i in range(4800)]
    for i in range(16):
        os.makedirs(f"{m.mnt}/small/{i}")

    def create(job):
        i, k = job
        s = time.perf_counter()
        with open(f"{m.mnt}/small/{i % 16}/{i}", "wb", buffering=0) as f:
            f.write(body[:k])
        return time.perf_counter() - s
    with ThreadPoolExecutor(16) as ex:
        r["create small file, 16 threads (p50, p99 ms)"] = pcts(list(ex.map(create, jobs)))
    m.close()

    shutil.copytree(f"{data}/ws", f"{m.back}/ws")
    for label, flags in (("per-file fetch", ["-cold"]), ("streamed", ["-cold", "-prefetch"])):
        if mode in ("disk", "fuse") and label == "streamed":
            continue
        m = Mount(binary, work, mode, *(flags if mode not in ("disk", "fuse") else []))
        for temp in ("cold", "warm"):
            s = time.perf_counter()
            subprocess.run(["grep", "-rl", "ARCHIL_NEEDLE_7f3a", f"{m.mnt}/ws"], stdout=subprocess.DEVNULL)
            r[f"grep 4,000 files, {temp}, {label} (s)"] = round(time.perf_counter() - s, 2)
        m.close()
    shutil.rmtree(work)
    return r


if __name__ == "__main__":
    if sys.argv[1] == "prepare":
        prepare(sys.argv[2])
    else:
        print(json.dumps(run(*sys.argv[2:6])))
