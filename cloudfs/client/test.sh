#!/bin/bash
# End-to-end checks: file operations, crash recovery, a torn log, and a reader.
# Needs root. Works in a temporary folder.
set -eu
cfs=$(realpath "$(dirname "$0")/target/release/cfs")
w=$(mktemp -d) addr=127.0.0.1:${PORT:-7199} server= client=
mkdir "$w/m" "$w/r"
cleanup() { umount -l "$w/r" "$w/m" 2>/dev/null || true; kill $server 2>/dev/null || true; rm -rf "$w"; }
trap cleanup EXIT
serve() { "$cfs" server --listen $addr --log "$w/log" & server=$!; sleep .3; }
mnt() { "$cfs" mount --server $addr ${MOUNT_FLAGS:-} "$@" & client=$!; for _ in $(seq 100); do mountpoint -q "${!#}" && return; sleep .1; done; exit 1; }

serve; mnt "$w/m"; owner=$client
python3 - "$w/m" <<'P'
import errno, mmap, os, sys
os.chdir(sys.argv[1])
def fails(code, fn, *a):
    try: fn(*a)
    except OSError as e: assert e.errno == code, e; return
    raise AssertionError(f"{fn} {a} should have failed")
os.makedirs("a/b"); open("a/f", "w").write("one"); os.link("a/f", "a/g"); os.symlink("f", "a/s")
assert open("a/s").read() == "one" and os.stat("a/f").st_nlink == 2
fails(errno.EEXIST, os.mkdir, "a/b"); fails(errno.ENOTEMPTY, os.rmdir, "a"); fails(errno.EINVAL, os.rename, "a", "a/b/c")
open("x", "w").write("two"); os.rename("x", "a/f"); assert open("a/f").read() == "two" and open("a/g").read() == "one"
f = open("gone", "w+b"); os.unlink("gone"); f.write(b"still here"); f.seek(0); assert f.read() == b"still here"
fd = os.open("map", os.O_RDWR | os.O_CREAT); os.ftruncate(fd, 9000); m = mmap.mmap(fd, 9000); m[8999:] = b"z"; m.flush()
assert os.pread(fd, 2, 8998) == b"\0z"
os.mkdir("many"); [open(f"many/{i}", "w").close() for i in range(3000)]
for n, e in enumerate(os.scandir("many")):       # delete while listing, as rm -rf does
    if n % 2: os.unlink(e.path)
assert len(os.listdir("many")) == 1500
os.fsync(os.open(".", 0))
P
"$cfs" check --log "$w/log" "$w/m"; echo "ok: file operations"

mnt --read-only "$w/r"
python3 - "$w/m" "$w/r" <<'P'
import os, sys, time
a, b = sys.argv[1:]
for i in range(300):
    with open(f"{a}/hand", "w") as f: f.write(str(i) * 2000)
    with open(f"{b}/hand") as f: assert f.read() == str(i) * 2000, f"stale at {i}"
    if i % 100 == 0: time.sleep(.3)              # long enough to go quiet
    open(f"{a}/new{i}", "w").close(); assert f"new{i}" in os.listdir(b)
try: open(f"{b}/no", "w"); raise SystemExit("reader could write")
except OSError: pass
P
echo "ok: a reader sees every closed file"

reader=$client
timed() { python3 - "$@" <<'P'
import subprocess, sys, time
lo, hi, *cmd = sys.argv[1:]
s = time.time(); subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, timeout=30); s = time.time() - s
print(f"   {s:.2f} s: {cmd[0]}"); assert float(lo) <= s <= float(hi), f"expected {lo} to {hi} s"
P
}
sleep .6; ls "$w/r" >/dev/null; kill -STOP $reader; timed 0 1.5 touch "$w/m/p1"; kill -CONT $reader
sleep .3; test -e "$w/r/p1"; echo "ok: a paused reader delays the writer by about a second at most, and isn't stale after"
sleep .6; ls "$w/r" >/dev/null; kill -9 $reader; timed 0 1.5 touch "$w/m/p2"
umount -l "$w/r"; echo "ok: so does a killed reader"
mnt --read-only "$w/r"; touch "$w/m/p3"; kill -STOP $owner; timed 9 12 ls "$w/r"; timed 0 1 cat "$w/r/p2"; kill -CONT $owner
sleep .3; touch "$w/m/p4"; test -e "$w/r/p4"; umount "$w/r"
echo "ok: a paused writer delays readers once, then they get its last saved state"

python3 - "$w/m" > "$w/acked" 2>/dev/null <<'P' &
import os, sys
d = sys.argv[1] + "/n"; os.mkdir(d); i = 0
while True:
    with open(f"{d}/{i}", "w") as f:
        f.write(str(i) * 50); f.flush()
        if i % 100 == 99: os.fsync(f.fileno()); os.write(1, b"%d\n" % i)
    i += 1
P
sleep 1.5; kill -9 $owner; sleep .3; umount -l "$w/m"; mnt "$w/m"
python3 - "$w/m/n" "$w/acked" <<'P'
import os, sys
have, acked = sorted(map(int, os.listdir(sys.argv[1]))), int(open(sys.argv[2]).read().split()[-1])
assert have == list(range(len(have))) and have[-1] >= acked, "lost or out of order"
assert all(open(f"{sys.argv[1]}/{i}").read() == str(i) * 50 for i in have[:acked + 1])
P
echo "ok: killed client keeps everything it synced, with no gaps"

umount "$w/m"; sleep .3; kill $server; wait $server 2>/dev/null || true
truncate -s -5 "$w/log"; serve; mnt "$w/m"; "$cfs" check --log "$w/log" "$w/m"; umount "$w/m"
echo "ok: a torn log loses only its last batch"
