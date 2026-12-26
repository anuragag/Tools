#!/usr/bin/env python3
"""Build assets/athlete.js and assets/skin.jpg from MakeHuman's CC0 base mesh.

Usage: build_athlete.py <mpfb2 data dir>
The data directory ships inside the PyPI wheel "anny" at anny/data/mpfb2.
Needs numpy, scipy and pillow. Only needed to change the athlete's body.
"""
import base64, gzip, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy import sparse

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "assets"
HEIGHT = 1.83

# ---------- base mesh
V, VT, F = [], [], {}
g = None
for line in open(SRC / "3dobjs/base.obj"):
    s = line.split()
    if not s: continue
    if s[0] == "v": V.append([float(x) for x in s[1:4]])
    elif s[0] == "vt": VT.append([float(x) for x in s[1:3]])
    elif s[0] == "g": g = s[1]
    elif s[0] == "f": F.setdefault(g, []).append([[int(y) - 1 for y in x.split("/")[:2]] for x in s[1:]])
V, VT = np.array(V), np.array(VT)

def target(name, w):
    for line in gzip.open(SRC / "targets/macrodetails" / f"{name}.target.gz", "rt"):
        s = line.split()
        if len(s) == 4 and s[0].isdigit(): V[int(s[0])] += w * np.array([float(x) for x in s[1:]])

for race in ("african", "asian", "caucasian"): target(f"{race}-male-young", 1 / 3)
MUSCLE = .62
target("universal-male-young-averagemuscle-averageweight", 1 - MUSCLE)
target("universal-male-young-maxmuscle-averageweight", MUSCLE)
target("proportions/male-young-maxmuscle-averageweight-idealproportions", .55)

body_ids = np.unique([v for f in F["body"] for v, _ in f])
lo, hi = V[body_ids, 1].min(), V[body_ids, 1].max()
V[:, 1] -= lo
V *= HEIGHT / (hi - lo)

# ---------- skeleton
rig = json.load(open(SRC / "rigs/standard/rig.game_engine.json"))
def cube(name): return V[np.unique([v for f in F[name] for v, _ in f])].mean(0)
def joint(d): return cube(d["cube_name"]) if d["strategy"] == "CUBE" else V[d["vertex_indices"]].mean(0)
order, todo = [], [k for k in rig if k != "Root"]
while todo:
    for k in list(todo):
        p = rig[k]["parent"]
        if p in ("", "Root") or p in order: order.append(k); todo.remove(k)
heads = {k: joint(rig[k]["head"]) for k in order}
tails = {k: joint(rig[k]["tail"]) for k in order}
bones = [[k, order.index(rig[k]["parent"]) if rig[k]["parent"] in order else -1, heads[k], tails[k]] for k in order]
W = np.zeros((len(V), len(order) + 4))
for k, l in json.load(open(SRC / "rigs/standard/weights.game_engine.json"))["weights"].items():
    if k in order:
        for i, w in l: W[i, order.index(k)] = w
# twist bones spread rotation along the limb, so skin does not collapse at the wrist and shoulder
n = len(order)
for j, (a, side) in enumerate([("lowerarm", "l"), ("lowerarm", "r"), ("upperarm", "l"), ("upperarm", "r")]):
    k = f"{a}_{side}"; b = order.index(k)
    ax = tails[k] - heads[k]; u = np.clip(((V - heads[k]) @ ax) / (ax @ ax), 0, 1)
    share = np.clip(u, 0, 1) if a == "lowerarm" else np.clip(1 - u, 0, 1)
    W[:, n + j] = W[:, b] * share; W[:, b] *= 1 - share
    bones.append([f"{a}_twist_{side}", b, heads[k], tails[k]])

# ---------- helpers
def adj(faces, count):
    e = np.array([[f[i], f[(i + 1) % len(f)]] for f in faces for i in range(len(f))])
    A = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (count, count)).tocsr()
    return ((A + A.T) > 0).astype(float)
def normals(P, faces):
    N = np.zeros_like(P)
    for f in faces:
        q = P[f]; c = np.cross(q[2] - q[0], (q[3] if len(f) > 3 else q[1]) - (q[1] if len(f) > 3 else q[0]))
        for i in f: N[i] += c
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
def smooth(P, A, k, mask=None):
    d = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
    for _ in range(k):
        Q = (A @ P) / d
        P = Q * .5 + P * .5 if mask is None else np.where(mask[:, None], Q * .5 + P * .5, P)
    return P
def subdivide(P, w, faces):
    """One Catmull-Clark step."""
    fc = np.array([P[f].mean(0) for f in faces]); fw = np.array([w[f].mean(0) for f in faces])
    edges, ef = {}, {}
    for fi, f in enumerate(faces):
        for i in range(len(f)):
            e = tuple(sorted((f[i], f[(i + 1) % len(f)]))); edges.setdefault(e, len(edges)); ef.setdefault(e, []).append(fi)
    nv, nf = len(P), len(faces); E = np.array(list(edges))
    ep, ew = np.zeros((len(E), 3)), (w[E[:, 0]] + w[E[:, 1]]) / 2
    fsum, fcnt = np.zeros_like(P), np.zeros(nv)
    for fi, f in enumerate(faces):
        for v in f: fsum[v] += fc[fi]; fcnt[v] += 1
    msum, mcnt = np.zeros_like(P), np.zeros(nv); bsum, bcnt = np.zeros_like(P), np.zeros(nv)
    for (e, i) in edges.items():
        a, b = e; mid = (P[a] + P[b]) / 2; fs = ef[e]
        ep[i] = (P[a] + P[b] + fc[fs[0]] + fc[fs[1]]) / 4 if len(fs) == 2 else mid
        for v in e: msum[v] += mid; mcnt[v] += 1
        if len(fs) == 1:
            for v in e: bsum[v] += mid; bcnt[v] += 1
    k = np.maximum(fcnt, 1)[:, None]
    Q = (fsum / k + 2 * msum / np.maximum(mcnt, 1)[:, None] + (k - 3) * P) / k
    bd = bcnt > 0; Q[bd] = (P[bd] * 2 + bsum[bd]) / 4
    out = []
    for fi, f in enumerate(faces):
        m = len(f)
        for i in range(m):
            out.append([f[i], nv + edges[tuple(sorted((f[i], f[(i + 1) % m])))], nv + len(E) + fi, nv + edges[tuple(sorted((f[i - 1], f[i])))]])
    return np.vstack([Q, ep, fc]), np.vstack([w, ew, fw]), out
def extract(faces):
    ids = np.unique([v for f in faces for v in f]); m = {v: i for i, v in enumerate(ids)}
    return ids, [[m[v] for v in f] for f in faces]
def shell(P, w, faces, t):
    """Fold the open border inward so cloth has a visible thickness."""
    cnt = {}
    for f in faces:
        for i in range(len(f)): cnt.setdefault(tuple(sorted((f[i], f[(i + 1) % len(f)]))), []).append((f[i], f[(i + 1) % len(f)]))
    border = [v[0] for v in cnt.values() if len(v) == 1]
    N = normals(P, faces); ids = sorted({x for e in border for x in e}); m = {v: len(P) + i for i, v in enumerate(ids)}
    up = np.zeros((len(ids), 3)); mid = P.mean(0)
    P2 = np.vstack([P, P[ids] - N[ids] * t]); w2 = np.vstack([w, w[ids]])
    return P2, w2, faces + [[b, a, m[a], m[b]] for a, b in border]

meshes = {}
def pack(name, P, w, faces, uv=None):
    N = normals(P, faces) if not isinstance(faces, tuple) else None
    tri = []
    for f in faces: tri += [f[0], f[1], f[2]] + ([f[0], f[2], f[3]] if len(f) == 4 else [])
    idx = np.argsort(-w, axis=1)[:, :4]; ww = np.take_along_axis(w, idx, 1)
    ww = ww / np.maximum(ww.sum(1, keepdims=True), 1e-9); q = np.floor(ww * 255 + .5); q[:, 0] += 255 - q.sum(1)
    b = lambda a, t: base64.b64encode(np.asarray(a).astype(t).tobytes()).decode()
    m = dict(p=b(np.round(P * 16000), "<i2"), n=b(np.round(N * 127), "i1"), si=b(idx, "u1"), sw=b(q, "u1"), i=b(tri, "<u2"))
    if uv is not None: m["uv"] = b(np.round(np.clip(uv, 0, 1) * 65535), "<u2")
    assert len(P) < 65536 and np.abs(P).max() < 2.04
    meshes[name] = m; print(name, len(P), "verts", len(tri) // 3, "tris")

H = lambda k: heads[k]
hip, knee, ankle = H("thigh_l")[1], H("calf_l")[1], H("foot_l")[1]
waist = H("spine_01")[1]
sh, el = H("upperarm_l"), H("lowerarm_l")
def along_arm(P):
    ax = el - sh; Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0]); return ((Q - sh) @ ax) / (ax @ ax)
SLEEVE, HEM = .58, knee + .085

# ---------- clothes, cut from MakeHuman's own body-suit helper so they follow the body
tights = [[v for v, _ in f] for f in F["helper-tights"]]
def pick(fn): return [f for f in tights if fn(V[f].mean(0), along_arm(V[f].mean(0)[None])[0])]
armish = lambda c: abs(c[0]) > sh[0] + .01
neck_y, neck_z = H("neck_01")[1], H("neck_01")[2]

f = pick(lambda c, u: c[1] > hip - .125 and (u < SLEEVE if armish(c) else (c[1] < neck_y - .075 or np.hypot(c[0], c[2] - neck_z) > .082 + .22 * max(c[2] - neck_z, 0))) and not (abs(c[0]) > .16 and c[1] < waist + .02 and False))
f = [q for q in f if not (V[q].mean(0)[1] < hip + .12 and abs(V[q].mean(0)[0]) > .26)]
ids, f = extract(f); P, w = V[ids].copy(), W[ids]; A = adj(f, len(ids)); N = normals(P, f)
P = smooth(P, A, 3)
u = along_arm(P); onarm = (np.abs(P[:, 0]) > sh[0] + .01)
loose = np.where(onarm, .010 + .016 * np.clip(u / SLEEVE, 0, 1), .011 + .013 * np.clip((sh[1] - .13 - P[:, 1]) / .3, 0, 1) * np.where(P[:, 2] > 0, .55, 1.25))
P = smooth(P + N * loose[:, None], A, 4)
P, w, f = subdivide(P, w, f); P[:, 1] = np.maximum(P[:, 1], hip - .075); P, w, f = shell(P, w, f, .012); pack("shirt", P, w, f)

f = pick(lambda c, u: HEM - .05 < c[1] < waist - .01 and abs(c[0]) < .27)
ids, f = extract(f); P, w = V[ids].copy(), W[ids]; A = adj(f, len(ids)); N = normals(P, f)
d = np.clip((hip - .09 - P[:, 1]) / (hip - .09 - HEM), 0, 1) ** .6
inner = np.clip(np.abs(P[:, 0]) / .05, .25, 1)
P = smooth(P + N * (.003 + .028 * d * inner)[:, None], A, 5)
P, w, f = subdivide(P, w, f); P[:, 1] = np.maximum(P[:, 1], HEM); P, w, f = shell(P, w, f, .01); pack("shorts", P, w, f)

f = pick(lambda c, u: ankle - .035 < c[1] < ankle + .12 and abs(c[0]) < .4)
ids, f = extract(f); P, w = V[ids].copy(), W[ids]; P += normals(P, f) * .005
P, w, f = subdivide(P, w, f); P, w, f = shell(P, w, f, .004); pack("socks", P, w, f)

f = pick(lambda c, u: c[1] < ankle + .034 and abs(c[0]) < .4)
ids, f = extract(f); P, w = V[ids].copy(), W[ids]; A = adj(f, len(ids)); N = normals(P, f)
P = smooth(P, A, 6); P += N * .0125
P[:, 1] = np.where(P[:, 1] < .035, P[:, 1] * .55 - .006, P[:, 1])
P, w, f = subdivide(P, w, f); P[:, 1] = np.maximum(P[:, 1], -.012); P, w, f = shell(P, w, f, .008); pack("shoes", P, w, f)

# ---------- skin, without what clothes hide
def hidden(c):
    u = along_arm(c[None])[0]
    if c[1] < ankle + .055: return True
    if abs(c[0]) > sh[0] + .01 and c[1] > waist: return u < SLEEVE - .13
    if abs(c[0]) > .27: return False
    return c[1] > HEM + .07 and (c[1] < neck_y - .10 or (c[1] < neck_y + .02 and np.hypot(c[0], c[2] - neck_z) > .112 + .22 * max(c[2] - neck_z, 0)))
fb = [q for q in F["body"] if not hidden(V[[v for v, _ in q]].mean(0))]
pairs = sorted({(v, t) for q in fb for v, t in q}); m = {p: i for i, p in enumerate(pairs)}
vi = np.array([p[0] for p in pairs]); ti = np.array([p[1] for p in pairs])
fs = [[m[(v, t)] for v, t in q] for q in fb]
allN = normals(V, [[v for v, _ in q] for q in F["body"]])
pack("skin", V[vi], W[vi], fs, np.c_[VT[ti][:, 0], 1 - VT[ti][:, 1]])
meshes["skin"]["n"] = base64.b64encode(np.round(allN[vi] * 127).astype("i1").tobytes()).decode()

# ---------- hair: a lifted copy of the scalp
eye_l = V[np.unique([v for q in F["helper-l-eye"] for v, _ in q])]; ec = eye_l.mean(0); er = np.ptp(eye_l[:, 1]) / 2
top = HEIGHT
def hairline(P):
    """> 0 inside the hair, in metres: forehead, temples, sideburns, nape."""
    y, z, x = P[..., 1], P[..., 2], np.abs(P[..., 0])
    front = ec[1] + .062 + .012 * np.clip((x - .035) / .03, 0, 1)
    ear = H("head")[2] + .022
    side = np.where(z < ear - .012, ec[1] - .052, np.where(z < ear + .022, ec[1] - .015, front))
    return y - side
bf = [[v for v, _ in q] for q in F["body"]]
hf = [q for q in bf if hairline(V[q].mean(0)) > 0 and V[q].mean(0)[1] > ec[1] - .07 and abs(V[q].mean(0)[0]) < .078 + .0 * V[q].mean(0)[1]]
ids, hf = extract(hf); P, w = V[ids].copy(), W[ids]; A = adj(hf, len(ids)); N = allN[ids]
P = smooth(P, A, 4) + N * (.004 + .011 * np.clip(hairline(P) / .05, 0, 1))[:, None]; P = smooth(P, A, 2)
P, w, hf = subdivide(P, w, hf); pack("hair", P, w, hf)

# ---------- skin texture, painted through a map from texture space to body position
S = 1024
pos = np.full((S, S, 3), np.nan)
for q in F["body"]:
    uv = np.array([[VT[t][0] * S, (1 - VT[t][1]) * S] for _, t in q]); p3 = V[[v for v, _ in q]]
    for tri in ([0, 1, 2], [0, 2, 3])[:len(q) - 2]:
        a, b, c = uv[tri]; x0, y0 = np.floor(uv[tri].min(0)).astype(int) - 1; x1, y1 = np.ceil(uv[tri].max(0)).astype(int) + 1
        X, Y = np.meshgrid(np.arange(max(x0, 0), min(x1, S)), np.arange(max(y0, 0), min(y1, S)))
        D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(D) < 1e-9 or X.size == 0: continue
        l0 = ((b[1] - c[1]) * (X + .5 - c[0]) + (c[0] - b[0]) * (Y + .5 - c[1])) / D
        l1 = ((c[1] - a[1]) * (X + .5 - c[0]) + (a[0] - c[0]) * (Y + .5 - c[1])) / D; l2 = 1 - l0 - l1
        ok = (l0 > -.08) & (l1 > -.08) & (l2 > -.08)
        pos[Y[ok], X[ok]] = l0[ok][:, None] * p3[tri[0]] + l1[ok][:, None] * p3[tri[1]] + l2[ok][:, None] * p3[tri[2]]
have = ~np.isnan(pos[..., 0]); P = np.nan_to_num(pos)
rng = np.random.default_rng(4)
def noise(r):
    a = np.asarray(Image.fromarray((rng.random((S, S)) * 255).astype("u1")).filter(ImageFilter.GaussianBlur(r)), float); return (a - a.mean()) / a.std()
def mask(n): return np.asarray(Image.open(SRC / "textures" / n).convert("L").resize((S, S)), float)[..., None] / 255
sm = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)[..., None]
base = np.array([198, 143, 112.])
img = np.tile(base, (S, S, 1)) + noise(1)[..., None] * 3 + noise(9)[..., None] * np.array([4, 3, 2.5])
face = sm(P[..., 1], neck_y + .05, neck_y + .1)
x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
def blob(cx, cy, r): return np.exp(-(((x - cx) / r) ** 2 + ((y - cy) / r) ** 2))[..., None] * face * (z > H("head")[2] + .03)[..., None]
img += blob(.045, ec[1] - .04, .022) * [10, -8, -8]                       # cheeks
img += blob(0, ec[1] - .045, .013) * [8, -8, -8]                          # nose
img += blob(ec[0], ec[1] - .012, .013) * [-16, -18, -14]                  # under the eyes
mouth = ec[1] - .073
beard = face * sm(-(y - (ec[1] - .046 - .25 * np.clip(x - .03, 0, 1) + .9 * np.clip(x - .048, 0, 1))), 0, .012) * sm(z, H("head")[2] - .005, H("head")[2] + .02)
img = img * (1 - .20 * beard) + np.array([70, 66, 68.]) * .20 * beard - beard * np.abs(noise(.7))[..., None] * 7
lips = mask("mpfb_lips.jpg"); img = img * (1 - lips * .55) + np.array([168, 92, 84.]) * lips * .55
img = img * (1 - .25 * mask("mpfb_fingernails.jpg")) + np.array([225, 180, 165.]) * .25 * mask("mpfb_fingernails.jpg")
bx = (x - .012) / .043; by = ec[1] + .0235 + .010 * np.sin(np.clip(bx, 0, 1) * 2.2) - .003
brow = ((bx > 0) & (bx < 1))[..., None] * face * np.exp(-((y - by) / (.0042 * (1.1 - .55 * np.clip(bx, 0, 1)))) ** 2)[..., None] * (z > H("head")[2] + .02)[..., None]
img = img * (1 - brow * .85) + np.array([44, 30, 24.]) * brow * .85
hl = sm(hairline(P), -.004, .012) * face * (x < .082)[..., None]
img = img * (1 - hl * .8) + np.array([42, 29, 23.]) * hl * .8
im = Image.fromarray(np.clip(img, 0, 255).astype("u1"))
im.save(OUT / "skin.jpg", quality=86)

out = dict(height=HEIGHT, eye=[*np.round(ec, 5), round(float(er), 5)],
           bones=[[k, p, [round(float(x), 5) for x in h], [round(float(x), 5) for x in t]] for k, p, h, t in bones], meshes=meshes)
b64 = base64.b64encode((OUT / "skin.jpg").read_bytes()).decode()
(OUT / "athlete.js").write_text("// Generated by tools/build_athlete.py from MakeHuman's CC0 base mesh. Do not edit.\nwindow.ATHLETE = " + json.dumps(out, separators=(",", ":")) + ";\nwindow.ATHLETE.skin = 'data:image/jpeg;base64," + b64 + "';\n")
(OUT / "skin.jpg").unlink()
print("athlete.js", (OUT / "athlete.js").stat().st_size // 1024, "KB")
