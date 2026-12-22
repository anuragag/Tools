/* Procedural models: the geometry builder and all scenery. Characters live in units.js.
   A tile's props merge into one vertex-coloured mesh, so a 16x16 board stays at a few hundred draw calls.
   Shading comes from three things: real normals (bevelled boxes, smooth round shapes, faceted rock),
   ambient occlusion baked into the vertex colours, and a per-vertex sway weight for the wind. */
(function (root) {
'use strict';
const T = Engine.T, TAU = Math.PI * 2;

const BIOME = {
  ember: { grass: '#c08a63', alt: '#a9714f', lip: '#a86f4d', side: '#6a4038', deep: '#452a30', rock: '#5a4a52', rock2: '#453a44', cap: '#ff7a35', leaf: '#cf3f28', leaf2: '#f2842f', trunk: '#43302f', wall: '#ecd0ae', trim: '#5a3a34', roof: '#c93b24', roof2: '#a62c1c' },
  tide: { grass: '#f3dfa6', alt: '#e6cd8d', lip: '#e2c684', side: '#c79e66', deep: '#96703f', rock: '#86b0a6', rock2: '#668f8c', cap: '#f4fbf4', leaf: '#27a583', leaf2: '#58cd9a', trunk: '#a87a4c', wall: '#fff5e2', trim: '#d99a5e', roof: '#1f9fad', roof2: '#137987' },
  myco: { grass: '#9a86cc', alt: '#8572b8', lip: '#7f6cb4', side: '#58457f', deep: '#3a2d5c', rock: '#6a6297', rock2: '#524a7d', cap: '#dcc0f6', leaf: '#d9508f', leaf2: '#f28d5c', trunk: '#f3e6d6', wall: '#f6eae0', trim: '#c9a58c', roof: '#a552cb', roof2: '#7e36a4' },
  hour: { grass: '#efc765', alt: '#e0b04c', lip: '#dba946', side: '#b4763a', deep: '#7f4f2a', rock: '#cf7d50', rock2: '#ad5e3d', cap: '#f8dc9c', leaf: '#86a238', leaf2: '#aabf50', trunk: '#80563a', wall: '#fff2d6', trim: '#c98a3a', roof: '#d9931c', roof2: '#ad6d10' },
  zeph: { grass: '#d3e8e3', alt: '#bcd7d4', lip: '#f4fbfb', side: '#8aa6b6', deep: '#5f7a92', rock: '#93a4c2', rock2: '#7588ab', cap: '#ffffff', leaf: '#377b88', leaf2: '#5aa5a9', trunk: '#64586c', wall: '#ffffff', trim: '#a9bfe0', roof: '#4f86e8', roof2: '#3364bd' },
  gild: { grass: '#a3cb60', alt: '#8ab74d', lip: '#7fae45', side: '#84663e', deep: '#583f2b', rock: '#979a92', rock2: '#7a7d77', cap: '#f4f4ea', leaf: '#e58a2b', leaf2: '#e2bb3a', trunk: '#73502f', wall: '#fdf3e0', trim: '#8a5f3a', roof: '#3f9b57', roof2: '#2b7440' },
};

/* ---------- geometry builder ---------- */
const cols = {}, col = h => cols[h] || (cols[h] = new THREE.Color(h).convertSRGBToLinear());
const noise = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const lib = {};
function src(key, make, flat) {
  if (lib[key]) return lib[key]; let g = make(); if (g.index) g = g.toNonIndexed(); if (flat) g.computeVertexNormals();
  return lib[key] = { p: g.getAttribute('position').array, n: g.getAttribute('normal').array };
}
/* A box with rounded edges. Dimensions are baked in so the radius does not stretch. */
function bevelBox(w, h, d, r, s) {
  const segs = s * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, segs, segs, segs).toNonIndexed(), P = g.getAttribute('position'), N = g.getAttribute('normal'), hs = .5 / segs, v = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); m.copy(v); m.x -= Math.sign(m.x) * hs; m.y -= Math.sign(m.y) * hs; m.z -= Math.sign(m.z) * hs; m.normalize(); P.setXYZ(i, (w / 2 - r) * Math.sign(v.x) + m.x * r, (h / 2 - r) * Math.sign(v.y) + m.y * r + h / 2, (d / 2 - r) * Math.sign(v.z) + m.z * r); N.setXYZ(i, m.x, m.y, m.z); }
  return g;
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3(), ONE = [1, 1, 1];
class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.sway = 0; }
  add(g, color, x, y, z, s = ONE, rx = 0, ry = 0, rz = 0) {
    Q.setFromEuler(EU.set(rx, ry, rz, 'YXZ')); M.compose(P.set(x, y, z), Q, S.set(s[0], s[1], s[2])); const c = col(color), { p, n } = g;
    for (let i = 0; i < p.length; i += 3) {
      V.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(M); this.p.push(V.x, V.y, V.z); this.s.push(this.sway ? this.sway * Math.max(0, V.y) * 2 : 0);
      V.set(n[i] / s[0], n[i + 1] / s[1], n[i + 2] / s[2]).normalize().applyQuaternion(Q); this.n.push(V.x, V.y, V.z); this.c.push(c.r, c.g, c.b);
    }
    return this;
  }
  /* y is the bottom of box, cyl, cone, dome, roof; the centre of ball, disc, ring, tube */
  box(c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0, r) {
    const m = Math.min(w, h, d); r = Math.min(r === undefined ? .028 : r, m * .42);
    if (m < .022) return this.add(src('box', () => new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)), c, x, y, z, [w, h, d], rx, ry, rz);
    const k = v => v.toFixed(3), s = m > .09 ? 2 : 1; return this.add(src(['b', k(w), k(h), k(d), k(r)].join(), () => bevelBox(w, h, d, r, s)), c, x, y, z, ONE, rx, ry, rz);
  }
  slab(c, x, y, z, w, h, d, ry = 0) { return this.add(src('box', () => new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)), c, x, y, z, [w, h, d], 0, ry, 0); }
  cyl(c, x, y, z, r, h, n = 14, top = 1, rx = 0, ry = 0, rz = 0) { // edges get a small chamfer so they catch the light
    const b = Math.min(.28, .018 / r), v = Math.min(.45, .018 / h); return this.add(src(['cyl', n, top, b.toFixed(2), v.toFixed(2)].join(), () => new THREE.LatheGeometry([[0, 0], [1 - b, 0], [1, v], [top, 1 - v], [top * (1 - b), 1], [0, 1]].map(a => new THREE.Vector2(a[0] + 1e-4, a[1])), n)), c, x, y, z, [r, h, r], rx, ry, rz);
  }
  cone(c, x, y, z, r, h, n = 12, ry = 0, rx = 0, rz = 0) { return this.add(src('cone' + n, () => new THREE.LatheGeometry([[0, 0], [.9, 0], [1, .05], [.93, .13], [.1, .95], [0, 1]].map(a => new THREE.Vector2(a[0] + 1e-4, a[1])), n)), c, x, y, z, [r, h, r], rx, ry, rz); }
  ball(c, x, y, z, r, sy = 1, d = 2, sz = 1, rx = 0, ry = 0, rz = 0) { const s = d > 2 ? [22, 16] : d > 1 ? [14, 10] : d ? [10, 7] : [7, 5]; return this.add(src('ball' + d, () => new THREE.SphereGeometry(1, s[0], s[1])), c, x, y, z, [r, r * sy, r * sz], rx, ry, rz); }
  dome(c, x, y, z, r, h, rx = 0, rz = 0, sz = 1) { return this.add(src('dome', () => new THREE.LatheGeometry([[0, .06], [.86, .02], [.97, -.03], [1.02, .05], [.98, .22], [.86, .5], [.66, .76], [.36, .94], [0, 1]].map(a => new THREE.Vector2(a[0] + 1e-4, a[1])), 20)), c, x, y, z, [r, h, r * sz], rx, 0, rz); }
  ring(c, x, y, z, r, t = .1, rx = Math.PI / 2, ry = 0, rz = 0) { return this.add(src('ring' + t, () => new THREE.TorusGeometry(1, t, 8, 22)), c, x, y, z, [r, r, r], rx, ry, rz); }
  tube(c, pts, r, n = 8, seg = 10) { const k = 't' + pts.flat().map(v => v.toFixed(3)).join() + r; return this.add(src(k, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, n)), c, 0, 0, 0); }
  roof(c, x, y, z, w, h, d, ry = 0) { return this.add(src('roof', () => { const s = new THREE.Shape(); s.moveTo(-.5, 0); s.lineTo(-.5, .1); s.lineTo(0, 1); s.lineTo(.5, .1); s.lineTo(.5, 0); return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -.5); }, 1), c, x, y, z, [w, h, d], 0, ry, 0); }
  crag(x, z, r, h, seed, c1, c2, cap, line = .6) { // a faceted peak; faces above the line wear the cap colour
    const n = 7, lv = [[1, 0], [.78, .3], [.47, .62], [.2, .88]], pt = (i, k) => { i %= n; const j = noise(seed + i * 3.1 + k * 17), a = (i + (k % 2) * .5 + (j - .5) * .35) * TAU / n, R = lv[k][0] * r * (.86 + j * .28); return [x + Math.cos(a) * R, k ? (lv[k][1] + (j - .5) * .12) * h : -.02, z + Math.sin(a) * R]; }, top = [x + (noise(seed) - .5) * r * .2, h, z + (noise(seed + 1) - .5) * r * .2];
    const A = new THREE.Vector3(), B = new THREE.Vector3(), face = (a, b, c) => { const y = (a[1] + b[1] + c[1]) / 3 / h; A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); B.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); A.cross(B).normalize(); const k = col(cap && y > line ? cap : noise(seed + a[0] * 9 + c[2] * 5) > .5 ? c1 : c2), g = cap && y > line ? 1 : .8 + y * .35; for (const v of [a, b, c]) { this.p.push(...v); this.n.push(A.x, A.y, A.z); this.c.push(k.r * g, k.g * g, k.b * g); this.s.push(0); } };
    for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const a = pt(i, k), b = pt(i + 1, k), c = pt(i, k + 1), d = pt(i + 1, k + 1); if (k % 2) { face(a, d, b); face(a, c, d); } else { face(a, c, b); face(b, c, d); } }
    for (let i = 0; i < n; i++) face(pt(i, 3), top, pt(i + 1, 3)); return this;
  }
  shift(y) { for (let i = 1; i < this.p.length; i += 3) this.p[i] += y; return this; }
  merge(b, x = 0, y = 0, z = 0, k = 1) { for (let i = 0; i < b.p.length; i += 3) { this.p.push(b.p[i] * k + x, b.p[i + 1] * k + y, b.p[i + 2] * k + z); this.n.push(b.n[i], b.n[i + 1], b.n[i + 2]); this.c.push(b.c[i], b.c[i + 1], b.c[i + 2]); } this.s.push(...b.s); return this; }
  /* ao: how dark the foot of the model gets, and over what height it fades out */
  done(ao = 0, h = .16, floor = 0) {
    const g = new THREE.BufferGeometry(), c = this.c, p = this.p, n = this.n;
    if (ao) for (let i = 0; i < p.length; i += 3) { const y = Math.max(0, Math.min(1, (p[i + 1] - floor) / h)), k = (1 - ao * (1 - y) * (1 - y)) * (.93 + .07 * n[i + 1]); c[i] *= k; c[i + 1] *= k * (k > .97 ? 1 : .985); c[i + 2] *= Math.min(1, k * 1.04); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1)); g.computeBoundingSphere(); return g;
  }
}

/* ---------- scenery ---------- */
function tree(b, t, x, z, k, r) {
  const B = BIOME[t], a = r * TAU; b.sway = 1;
  if (t === 'ember') { b.cyl(B.trunk, x, 0, z, .034 * k, .2 * k, 7, .7); for (let i = 0; i < 3; i++) b.cone(['#a82f22', B.leaf, B.leaf2][i], x, (.11 + i * .13) * k, z, (.185 - i * .043) * k, (.26 - i * .015) * k, 9, a + i); }
  else if (t === 'tide') {
    const dx = Math.cos(a) * .09 * k, dz = Math.sin(a) * .09 * k, X = x + dx, Z = z + dz, H = .4 * k; for (let i = 0; i < 4; i++) b.cyl(i % 2 ? '#96693f' : B.trunk, x + dx * i * i / 16, H * i / 4, z + dz * i * i / 16, (.034 - i * .003) * k, H / 3.7, 7, .82, dz * i * .8, 0, -dx * i * .8);
    for (let i = 0; i < 7; i++) { const q = a + i * TAU / 7, c = i % 2 ? B.leaf : B.leaf2; b.ball(c, X + Math.sin(q) * .09 * k, H + .035 * k, Z + Math.cos(q) * .09 * k, .036 * k, .3, 0, 2.9, -.12, q).ball(c, X + Math.sin(q) * .185 * k, H - .012 * k, Z + Math.cos(q) * .185 * k, .028 * k, .3, 0, 2.6, .75, q); }
    b.ball('#7a4a2c', X + .03 * k, H, Z, .026 * k, 1, 0).ball('#7a4a2c', X - .02 * k, H, Z + .025 * k, .026 * k, 1, 0);
  } else if (t === 'myco') { const c = r > .5 ? B.leaf : B.leaf2, h = (.2 + r * .16) * k; b.cyl(B.trunk, x, 0, z, .05 * k, h, 9, .72); b.cyl('#e2cdb9', x, h - .035 * k, z, .1 * k, .035 * k, 12, 1.3); b.dome(c, x, h - .01, z, .175 * k, .15 * k); for (let i = 0; i < 4; i++) { const q = a + i * 1.7, R = (i % 2 ? .115 : .065) * k; b.ball('#fff6ea', x + Math.cos(q) * R, h + (i % 2 ? .092 : .13) * k, z + Math.sin(q) * R, .026 * k, .55, 0); } }
  else if (t === 'hour') { const lx = Math.cos(a) * .05 * k; b.cyl(B.trunk, x, 0, z, .03 * k, .3 * k, 7, .7, 0, 0, -.12).cyl(B.trunk, x + .02 * k, .16 * k, z, .016 * k, .15 * k, 6, .8, .3, a, .5); b.ball('#6f8a2e', x + lx, .31 * k, z, .2 * k, .3, 1).ball(B.leaf, x + lx * .5, .345 * k, z + .02 * k, .175 * k, .34, 1).ball(B.leaf2, x - lx * .4, .385 * k, z - .01, .115 * k, .36, 1); }
  else if (t === 'zeph') { b.cyl(B.trunk, x, 0, z, .026 * k, .14 * k, 7); for (let i = 0; i < 3; i++) { b.cone(i % 2 ? B.leaf2 : B.leaf, x, (.08 + i * .125) * k, z, (.145 - i * .03) * k, .22 * k, 9, a + i); b.cone('#f9ffff', x, (.163 + i * .125) * k, z, (.088 - i * .018) * k, .142 * k, 9, a + i); } }
  else { b.cyl(B.trunk, x, 0, z, .034 * k, .22 * k, 7, .75); const c = r > .45 ? B.leaf : B.leaf2, d = r > .45 ? '#c96c1c' : '#c79d26'; b.ball(d, x, .27 * k, z, .15 * k, .85, 1).ball(c, x + Math.cos(a) * .045 * k, .33 * k, z + Math.sin(a) * .045 * k, .125 * k, .92, 1).ball(c, x - Math.cos(a) * .07 * k, .29 * k, z - Math.sin(a) * .06 * k, .1 * k, .95, 1).ball(r > .45 ? '#f5a445' : '#f2d35e', x - .015 * k, .385 * k, z + .01 * k, .08 * k, .8, 1); }
  b.sway = 0;
}
function house(b, t, x, z, k, h, ry, lit) {
  const B = BIOME[t], w = .17 * k, f = (u, y, W, H, c) => b.box(c, x + Math.sin(ry) * w * .5 + Math.cos(ry) * u, y, z + Math.cos(ry) * w * .5 - Math.sin(ry) * u, W, H, .016, ry), roof = lit ? B.roof : B.roof2, win = '#ffd77a';
  if (t === 'ember') { b.cyl(B.wall, x, 0, z, w * .62, h, 10, .82); b.cyl(B.trim, x, h - .015, z, w * .62, .02, 10); b.cone(roof, x, h, z, w * .76, .17 * k, 10); b.cyl('#3a2a2a', x, h + .13 * k, z, .022 * k, .06 * k, 7); }
  else if (t === 'tide') { b.box(B.wall, x, 0, z, w, h, w, ry); b.box(B.trim, x, h - .012, z, w * 1.08, .022, w * 1.08, ry); b.dome(roof, x, h + .005, z, w * .56, .12 * k); b.ball('#ffd98a', x, h + .13 * k, z, .016 * k, 1, 0); }
  else if (t === 'myco') { b.cyl(B.wall, x, 0, z, w * .47, h, 10, .82); b.dome(roof, x, h - .015, z, w * .88, .14 * k); for (let i = 0; i < 3; i++) b.ball('#fff3e6', x + Math.cos(i * 2.1 + ry) * w * .55, h + .075 * k, z + Math.sin(i * 2.1 + ry) * w * .55, .016 * k, .6, 0); }
  else if (t === 'hour') { b.box(B.wall, x, 0, z, w, h, w, ry); b.box(roof, x, h, z, w * 1.12, .026, w * 1.12, ry); b.box(B.wall, x, h + .02, z, w * .58, .06 * k, w * .58, ry); b.dome(roof, x, h + .02 + .06 * k, z, w * .27, .05 * k); }
  else if (t === 'zeph') { b.cyl(B.wall, x, 0, z, w * .43, h * 1.25, 10, .88); b.cyl(B.trim, x, h * 1.25 - .02, z, w * .46, .022, 10); b.cone(roof, x, h * 1.25, z, w * .64, .22 * k, 10); }
  else { b.box(B.wall, x, 0, z, w, h, w * 1.15, ry); b.box(B.trim, x, h - .02, z, w * 1.05, .024, w * 1.2, ry); b.roof(roof, x, h, z, w * 1.28, .12 * k, w * 1.36, ry); b.box('#8d8178', x + Math.cos(ry) * w * .3, h + .02, z - Math.sin(ry) * w * .3, .034 * k, .1 * k, .034 * k, ry); }
  if (t !== 'myco') f(0, 0, .046 * k, .075 * k, '#5a3b33'); if (h > .13) f(t === 'gild' || t === 'hour' || t === 'tide' ? .05 * k : 0, h * .62, .03 * k, .034 * k, win);
}
function flag(b, color, x, y, z, k = 1) { b.cyl('#6a4a3a', x, y, z, .011, .24 * k, 6); b.ball('#ffd24a', x, y + .245 * k, z, .018, 1, 0); b.sway = .22; b.box(color, x + .075 * k, y + .14 * k, z, .14 * k, .09 * k, .014); b.sway = 0; }
function buildCity(b, c, tribe, occupied) {
  const B = BIOME[tribe], color = Engine.TRIBES[tribe].color; b.cyl('#cbbda6', 0, -.01, 0, .455, .03, 28, .98); b.cyl('#e6dac5', 0, .008, 0, .425, .026, 28, .99);
  const n = Math.min(3 + c.lvl * 2, occupied ? 7 : 12), tall = Math.min(.12 + c.lvl * .025, .3) * (occupied ? .55 : 1), m = Math.min(n, 7);
  for (let i = 0; i < n; i++) { const ring = occupied ? .36 : i < 7 ? .315 : .19, a = i < 7 ? i * TAU / m + .4 : (i - 7) * TAU / 5, r = noise(c.id * 9 + i); house(b, tribe, Math.cos(a) * ring, Math.sin(a) * ring, (occupied ? .62 : .8) + r * .22, tall * (.8 + r * .5) + (i >= 7 ? .1 : 0), -a + Math.PI / 2, r > .35); }
  if (occupied) { b.cyl(B.wall, 0, 0, 0, .19, .185, 18, .93); b.cyl(B.trim, 0, .165, 0, .195, .035, 18, .98); flag(b, color, -.2, .0, -.2, 2); }
  else if (c.capital) { const h = .34 + c.lvl * .03; b.cyl(B.wall, 0, 0, 0, .12, h, 16, .9); b.cyl(B.trim, 0, h * .55, 0, .118, .022, 16); b.cyl(B.roof2, 0, h - .01, 0, .135, .05, 16); for (let i = 0; i < 6; i++) b.box(B.wall, Math.cos(i * TAU / 6) * .115, h + .03, Math.sin(i * TAU / 6) * .115, .045, .04, .03, -i * TAU / 6 + Math.PI / 2); b.cone(B.roof, 0, h + .035, 0, .1, .19, 14); flag(b, color, 0, h + .2, 0, .95); for (let i = 0; i < 3; i++) b.box('#ffd77a', Math.cos(i * 2.1 + .5) * .108, h * .7, Math.sin(i * 2.1 + .5) * .108, .03, .05, .014, -i * 2.1 - .5 + Math.PI / 2); }
  else flag(b, color, 0, 0, 0, 1.9);
  if (c.workshop) { b.box('#8a6a4a', -.3, 0, .32, .13, .1, .1, .7); b.roof('#6a4a3a', -.3, .1, .32, .15, .06, .13, .7); b.cyl('#6a5a52', -.34, .08, .32, .022, .16, 8); }
  if (c.walls) for (let i = 0; i < 12; i++) { const a = i * TAU / 12; b.box('#b4afa5', Math.cos(a) * .458, 0, Math.sin(a) * .458, .238, .12, .05, -a + Math.PI / 2, 0, 0, .012); for (const s of [-.07, .07]) b.box('#c9c4b9', Math.cos(a) * .458 - Math.sin(a) * s, .11, Math.sin(a) * .458 + Math.cos(a) * s, .06, .04, .05, -a + Math.PI / 2, 0, 0, .01); if (i % 3 === 0) { const q = a + .26, X = Math.cos(q) * .465, Z = Math.sin(q) * .465; b.cyl('#c3bfb4', X, 0, Z, .055, .2, 12); b.cone(color, X, .2, Z, .062, .09, 12); } }
}
function animal(b, x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u, w) => [x + u * c + w * s, z - u * s + w * c], ell = (k, u, y, w, r, sy, sz) => { const [X, Z] = at(u, w); b.ball(k, X, y, Z, r, sy, 1, sz, 0, ry); }, leg = (u, w) => { const [X, Z] = at(u, w); b.cyl('#7a4a2c', X, 0, Z, .016, .1, 6, .8); };
  for (const [u, w] of [[.075, .035], [.075, -.035], [-.075, .035], [-.075, -.035]]) leg(u, w);
  ell('#a96a40', 0, .14, 0, .115, .55, .5); ell('#c98a5c', 0, .115, 0, .095, .45, .45); ell('#a96a40', .1, .2, 0, .042, 1.6, .9); ell('#b57748', .145, .265, 0, .055, .75, .72); ell('#3d2a24', .195, .26, 0, .014, 1, 1); ell('#241c22', .165, .28, .036, .01, 1.2, 1); ell('#241c22', .165, .28, -.036, .01, 1.2, 1); ell('#fff', -.115, .165, 0, .024, 1, 1);
  for (const w of [.028, -.028]) { const [X, Z] = at(.125, w), [U, W] = at(.1, w * 2.3), [G, H] = at(.15, w * 2.9); b.tube('#efe0c0', [[X, .3, Z], [U, .36, W], [U, .42, W]], .008, 5, 4).tube('#efe0c0', [[U, .35, W], [G, .39, H]], .007, 5, 3); }
}
function fishy(b, x, z, ry) { const c = Math.cos(ry), s = Math.sin(ry); b.ball('#ff9147', x, .035, z, .088, .62, 1, .5, 0, ry, .25).ball('#ffd3a0', x + c * .01, .022, z - s * .01, .07, .5, 1, .5, 0, ry, .25); b.cone('#ff7430', x - c * .14, .005, z + s * .14, .055, .1, 6, ry, 0, -Math.PI / 2 + .3); b.cone('#ffb47c', x, .075, z, .03, .06, 6); b.ball('#241c22', x + c * .06, .06, z - s * .06 + .03, .011, 1, 0); }

const LEVEL = t => t === T.OCEAN ? -.17 : t === T.SHALLOW ? -.13 : 0;
/* Ground is a 3x3 net of control colours blended smoothly, so biomes melt into each other instead of meeting at a seam. */
function ground(b, o) {
  const N = 8, B = BIOME[o.biome], ctl = o.blend.map(t => t ? col(BIOME[t].grass) : null), own = col(B.grass), alt = col(B.alt), mix = (a, w, k) => { let r = 0, g = 0, u = 0, n = 0; a.forEach((i, q) => { const c = ctl[i]; if (c) { r += c.r * w[q]; g += c.g * w[q]; u += c.b * w[q]; n += w[q]; } }); return n ? [r / n, g / n, u / n] : [own.r, own.g, own.b]; };
  const K = [mix([0, 1, 3, 4], [1, 1, 1, 1]), mix([1, 4], [1, 1]), mix([1, 2, 4, 5], [1, 1, 1, 1]), mix([3, 4], [1, 1]), [own.r, own.g, own.b], mix([4, 5], [1, 1]), mix([3, 4, 6, 7], [1, 1, 1, 1]), mix([4, 7], [1, 1]), mix([4, 5, 7, 8], [1, 1, 1, 1])];
  const at = (u, v) => { const U = u * 2, W = v * 2, i = Math.min(1, U | 0), j = Math.min(1, W | 0), f = U - i, g = W - j, q = [0, 1, 2].map(c => (K[j * 3 + i][c] * (1 - f) + K[j * 3 + i + 1][c] * f) * (1 - g) + (K[j * 3 + i + 3][c] * (1 - f) + K[j * 3 + i + 4][c] * f) * g); const X = o.x % o.n + u, Z = (o.x / o.n | 0) + v, m = (Math.sin(X * 2.3 + Math.sin(Z * 1.7) * 1.3) + Math.sin(Z * 2.9 + X * 1.1)) * .25 + .5, d = .22 * m, e = Math.min(u, v, 1 - u, 1 - v), k = ((o.x % o.n + (o.x / o.n | 0)) % 2 ? .965 : 1) * (e < .001 ? .93 : 1); return [q[0] * (1 - d) + alt.r * d, q[1] * (1 - d) + alt.g * d, q[2] * (1 - d) + alt.b * d].map(c => c * k); };
  const push = (u, v) => { b.p.push(u - .5, 0, v - .5); b.n.push(0, 1, 0); b.c.push(...at(u, v)); b.s.push(0); };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i / N, c = (i + 1) / N, d = j / N, e = (j + 1) / N; push(a, d); push(a, e); push(c, d); push(c, d); push(a, e); push(c, e); }
}
function lighthouse(b, lit) { b.cyl('#8f9aa0', 0, 0, 0, .3, .07, 14, .85); for (let i = 0; i < 4; i++) b.cyl(i % 2 ? '#e8503a' : '#fffaf0', 0, .06 + i * .13, 0, .16 - i * .017, .132, 18, .9); b.cyl('#5a4a52', 0, .58, 0, .135, .025, 18); b.cyl('#ffe88a', 0, .6, 0, .07, .11, 14); b.cone(lit, 0, .71, 0, .125, .13, 16); b.ball('#ffd23c', 0, .85, 0, .022, 1, 1); }
/* Temples grow a tier every three turns. */
function temple(b, o, glow) { const n = o.lvl || 1, h = o.ter === T.MOUNTAIN ? .34 : 0; if (h) b.cyl('#8d8f9c', 0, 0, .02, .34, h, 12, .85); b.cyl('#d9d2c2', 0, h, 0, .34, .05, 6).cyl('#efe8d8', 0, h + .05, 0, .27, .05, 6); let y = h + .1; for (let k = 0; k < n; k++) { const r = .19 - k * .028, t = .15 - k * .012; for (let i = 0; i < 6; i++) b.cyl('#fffaf0', Math.cos(i * TAU / 6) * r, y, Math.sin(i * TAU / 6) * r, .024 - k * .002, t, 8); b.cyl(glow, 0, y, 0, r * .55, t, 10); b.cyl(o.color, 0, y + t, 0, r + .05, .035, 6, .85); y += t + .035; } b.cone(o.color, 0, y, 0, .13, .12, 6); b.ball('#ffd23c', 0, y + .14, 0, .03, 1, 1); }
const MONS = { altar: 1, bazaar: 1, tomb: 1, gate: 1, fortune: 1, tower: 1, eye: 1 };
function monument(b, o) {
  const G = '#ffd23c', S = '#d3ccba', D = '#a59e8e', C = o.color, k = o.bld; b.slab(D, 0, 0, 0, .82, .045, .82).slab(S, 0, .045, 0, .7, .045, .7);
  if (k === 'altar') { for (const x of [-.22, .22]) for (const z of [-.22, .22]) b.cyl('#fffaf0', x, .09, z, .035, .3, 10); b.box(C, 0, .39, 0, .58, .04, .58).ball('#fffaf0', 0, .43, 0, .2, .7, 2); b.cyl(S, 0, .09, 0, .09, .1, 12); b.ball('#9fe8ff', 0, .24, 0, .06, 1, 1); }
  else if (k === 'bazaar') { b.box(S, 0, .09, 0, .56, .2, .4); for (let i = 0; i < 5; i++) b.box('#5a3b33', -.2 + i * .1, .1, .201, .055, .13, .01); for (const x of [-.18, 0, .18]) b.ball(x ? C : G, x, .29, 0, x ? .1 : .15, 1.1, 2).cone(G, x, x ? .38 : .44, 0, .015, .08, 6); }
  else if (k === 'tomb') { for (let i = 0; i < 4; i++) b.box(i % 2 ? '#e0b04c' : '#efc765', 0, .09 + i * .1, 0, .62 - i * .15, .1, .62 - i * .15); b.cone(G, 0, .49, 0, .1, .13, 4, Math.PI / 4); b.box('#4a3228', 0, .09, .312, .1, .12, .01); }
  else if (k === 'gate') { for (const x of [-.21, .21]) b.box('#8d3a34', x, .09, 0, .13, .46, .16).cone('#4a474f', x, .55, 0, .085, .14, 4, Math.PI / 4); b.box('#6e2a28', 0, .45, 0, .5, .1, .14).box(C, 0, .32, .02, .2, .14, .02); b.ball(G, 0, .5, .08, .045, 1, 1); }
  else if (k === 'fortune') { b.cyl('#5aa9e0', 0, .085, 0, .28, .015, 24).cyl(S, 0, .09, 0, .1, .1, 14).cyl(S, 0, .19, 0, .16, .03, 18, 1.1).cyl(S, 0, .22, 0, .045, .14, 10); b.ball(G, 0, .4, 0, .06, 1, 1); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .78; b.ball('#5d9a3c', Math.cos(a) * .36, .15, Math.sin(a) * .36, .075, 1, 1).ball('#ff7fa8', Math.cos(a) * .36, .21, Math.sin(a) * .36, .025, 1, 0); } }
  else if (k === 'tower') { for (let i = 0; i < 4; i++) b.cyl(i % 2 ? S : '#fffaf0', 0, .09 + i * .14, 0, .17 - i * .022, .13, 8, .95).cyl(C, 0, .215 + i * .14, 0, .2 - i * .022, .022, 8); b.ball('#9fe8ff', 0, .72, 0, .07, 1, 2).ring(G, 0, .72, 0, .1, .12); }
  else { b.cyl(S, 0, .09, 0, .12, .34, 6, .75); b.ball('#fffaf0', 0, .52, 0, .14, .85, 2).ball(C, .06, .52, .06, .075, 1, 1).ball('#241c22', .1, .53, .1, .032, 1, 1); for (let i = 0; i < 5; i++) b.cone(G, (i - 2) * .06, .64 - Math.abs(i - 2) * .02, 0, .018, .08, 5); }
}
function buildTile(o) {
  const b = new Build(), B = BIOME[o.biome], R = k => noise(o.x * 13.37 + k * 7.1), y = LEVEL(o.ter), out = { solid: null, water: null };
  if (o.ter === T.SHALLOW || o.ter === T.OCEAN) {
    out.water = { land: o.land, deep: o.deep, y }; if (o.edge.length) o.edge.forEach(([dx, dz]) => b.slab(o.ter === T.OCEAN ? '#1a5f8c' : '#2b8ca8', dx * .49, -.5, dz * .49, dx ? .02 : 1, .5 + y - .004, dz ? .02 : 1));
    const L = new Build(); if (o.res === 'fish') { fishy(L, -.14, .1, .6); fishy(L, .2, -.16, 2.4); }
    if (o.ter === T.SHALLOW && !o.res && !o.bld && R(3) > .55) { const x = (R(4) - .5) * .5, z = (R(5) - .5) * .5; if (R(6) > .5) { L.ball('#8f9aa0', x, -.015, z, .09, .6, 1).ball('#a7b2b6', x + .1, -.015, z + .05, .055, .6, 1); } else for (let i = 0; i < 3; i++) L.cyl('#4fb37a', x + i * .07 - .07, .004, z + (i % 2) * .08, .042, .01, 12); }
    if (o.res === 'star') { b.sway = 0; for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + .3; L.cone('#ffb43a', Math.cos(a) * .02, .03, Math.sin(a) * .02, .062, .19, 6, -a, 0, -Math.PI / 2); } L.ball('#ffd36a', 0, .035, 0, .068, .7, 1); for (let i = 0; i < 5; i++) L.ball('#ff8f3a', Math.cos(i * TAU / 5 + .3) * .095, .062, Math.sin(i * TAU / 5 + .3) * .095, .013, 1, 0); }
    if (o.bld === 'light') lighthouse(L, o.color); if (o.bld === 'wtemple') temple(L, o, '#8fe3e6'); if (MONS[o.bld]) monument(L, o);
    if (o.road) { const h = o.bridge ? 0 : Math.PI / 2; for (let i = 0; i < 9; i++) { const q = -.44 + i * .11; L.box(i % 2 ? '#b5875a' : '#a6784c', h ? q : 0, .1, h ? 0 : q, h ? .1 : .3, .03, h ? .3 : .1, 0, 0, 0, .006); } for (const s of [-.15, .15]) { L.box('#8a5f3a', h ? 0 : s, .13, h ? s : 0, h ? 1 : .025, .03, h ? .025 : 1); for (const q of [-.38, 0, .38]) L.cyl('#6e4a2e', h ? q : s, -.15, h ? s : q, .022, .36, 8); } }
    if (o.bld === 'port') { for (let i = 0; i < 6; i++) L.box(i % 2 ? '#b5875a' : '#a6784c', -.26 + i * .104, .045, 0, .097, .03, .26, 0, 0, 0, .008); for (let i = 0; i < 3; i++) L.box('#a6784c', 0, .045, .18 + i * .09, .2, .03, .083, 0, 0, 0, .008); for (const X of [-.28, .28]) for (const Z of [-.1, .1]) { L.cyl('#6e4a2e', X, -.15, Z, .026, .28, 8); L.ring('#e9dcc0', X, .09, Z, .03, .25); } house(L.merge(new Build()), 'gild', 0, 0, .001, .001, 0); L.box('#fdf3e0', .17, .07, 0, .18, .13, .16); L.roof(o.color, .17, .19, 0, .23, .09, .21); L.box('#8a5f3a', -.12, .075, .02, .09, .07, .08, .3).box('#c79a66', -.2, .075, -.05, .07, .06, .07, .8); flag(L, o.color, -.27, .1, .1, .8); }
    b.merge(L, 0, y, 0);
  } else {
    ground(b, o); b.slab(B.side, 0, -.3, 0, .998, .23, .998); b.slab(B.deep, 0, -.5, 0, 1, .21, 1); b.slab(B.lip, 0, -.075, 0, 1, .069, 1);
    if (!o.city) { const c = R(9); if (o.ter === T.FIELD && !o.bld) for (let i = 0; i < 4; i++) { const x = (R(i + 20) - .5) * .84, z = (R(i + 30) - .5) * .84; b.sway = .5; if (o.biome === 'gild' || o.biome === 'myco' || o.biome === 'zeph' || i > 2) for (let k = 0; k < 3; k++) b.cone(B.alt, x + k * .022 - .022, 0, z + (k % 2) * .015, .013, .05 + k % 2 * .022, 4, 0, 0, (k - 1) * -.35); b.sway = 0; if (i === 0 && c > .45) b.ball(B.rock, x + .06, .008, z, .035, .55, 0).ball(B.rock2, x + .11, .005, z + .03, .022, .6, 0); else if (i === 1 && c < .4) { b.cyl('#6f9a4a', x, 0, z + .05, .005, .05, 4); b.ball({ ember: '#ffc04a', tide: '#ff8f7a', myco: '#7ff0dc', hour: '#ff6f4f', zeph: '#7fa8ff', gild: '#ffffff' }[o.biome], x, .055, z + .05, .02, .6, 0); } } }
    if (o.road) { const p = '#e8b45a', q = '#b98440'; b.cyl(q, 0, -.004, 0, .085, .012, 16).cyl(p, 0, -.002, 0, .065, .016, 16); o.road.forEach(([dx, dz], i) => { const L = Math.hypot(dx, dz) * .5, a = Math.atan2(dx, dz); b.slab(q, dx * .25, 0, dz * .25, .115, .007 + i * .0004, L, a).slab(p, dx * .25, 0, dz * .25, .08, .012 + i * .0004, L, a); }); }
    if (o.ter === T.FOREST) {
      const spots = o.bld === 'hut' ? [[-.32, -.3], [.3, -.32], [.35, .2], [0, -.36]] : o.unit ? [[-.36, -.34], [.35, -.36], [.39, .12], [-.39, .1], [0, -.4]] : [[-.28, -.26], [.2, -.31], [.32, .14], [-.33, .2], [0, -.02], [.05, .33]].slice(0, o.res ? 4 : 6);
      spots.forEach(([x, z], i) => tree(b, o.biome, x + (R(i) - .5) * .1, z + (R(i + 8) - .5) * .1, (o.unit ? .46 : .78) + R(i + 3) * (o.unit ? .16 : .26), R(i + 14)));
    }
    if (o.ter === T.MOUNTAIN) {
      const h = .56 + R(1) * .22; if (o.unit) { b.crag(-.14, -.26, .36, h * .95, o.x * 3.3, B.rock, B.rock2, B.cap); b.cyl(B.rock2, .02, 0, .02, .36, .12, 8, .9, 0, .3).cyl(B.rock, .02, .1, .02, .3, .12, 8, .92); } else b.crag(-.03, -.05, .45, h, o.x * 3.3, B.rock, B.rock2, B.cap); b.crag(.25, .2, .25, h * .55, o.x * 5.1, B.rock2, B.rock, null); b.crag(-.29, .26, .19, h * .4, o.x * 7.7, B.rock2, B.rock, null); if (o.biome === 'ember' && !o.unit) b.ball('#ffd24a', -.03, h * .97, -.05, .035, .5, 0);
      if (o.res === 'ore' || o.bld === 'mine') for (let i = 0; i < 5; i++) b.add(src('gem', () => new THREE.OctahedronGeometry(1, 0), 1), i % 2 ? '#ffc93a' : '#fff0a8', -.16 + i * .09, .09 + (i % 2) * .08, .32 - Math.abs(i - 2) * .035, [.036, .055, .036], .2, i, .3 - i * .15);
    }
    if (o.res === 'game') { if (o.unit) { const A = new Build(); animal(A, 0, 0, .5 + R(6)); b.merge(A, -.3, 0, -.32, .62); } else animal(b, .02, .2, .5 + R(6)); } if (o.res === 'fruit') for (let i = 0; i < 2; i++) { const x = i ? .2 : -.18, z = i ? -.12 : .1; b.sway = .5; b.ball('#4f8a37', x, .09, z, .14, .8, 1).ball('#68a944', x + .05, .14, z + .03, .1, .85, 1).ball('#5d9a3c', x - .07, .12, z - .03, .09, .85, 1); for (let k = 0; k < 7; k++) b.ball('#ec2f5b', x + Math.cos(k * .95) * .125, .1 + (k % 3) * .045, z + Math.sin(k * .95) * .125, .03, 1, 0); b.sway = 0; }
    if (o.res === 'crop') { b.sway = .9; for (let i = 0; i < 16; i++) { const x = (i % 4 - 1.5) * .19 + R(i) * .05, z = ((i / 4 | 0) - 1.5) * .19 + R(i + 9) * .05, h = .15 + R(i + 2) * .06; b.cyl('#c9a53a', x, 0, z, .009, h, 5); b.ball('#f3cf55', x, h + .02, z, .024, 1.9, 0); } b.sway = 0; }
    if (o.bld === 'farm') { b.box('#8a5f3a', -.08, -.012, .08, .78, .03, .78, 0, 0, 0, .01); b.sway = .7; for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) b.ball(j % 2 ? '#f3cf55' : '#e2b53a', -.38 + i * .165, .065, -.22 + j * .1, .045, 1.35, 0); b.sway = 0; b.box('#c2452f', .28, 0, -.3, .24, .16, .2); b.box('#fff3dc', .28, 0, -.197, .09, .1, .014); b.roof('#efe6d6', .28, .155, -.3, .29, .11, .25); for (let i = 0; i < 4; i++) b.box('#c79a66', .4, 0, -.1 + i * .15, .02, .08, .02); b.box('#c79a66', .4, .05, .12, .014, .018, .5); }
    if (o.bld === 'mine') { b.box('#6e4a2e', -.13, 0, .36, .05, .2, .06).box('#6e4a2e', .11, 0, .36, .05, .2, .06).box('#8a5f3a', -.01, .19, .36, .34, .05, .08).box('#17141a', -.01, 0, .33, .18, .19, .05); for (const s of [-.04, .04]) b.box('#8d8f96', .26 + s, 0, .4, .012, .012, .22); b.box('#71747d', .26, .03, .4, .13, .08, .14); b.ball('#ffc93a', .26, .11, .4, .05, .6, 1); }
    if (o.bld === 'hut') { for (let i = 0; i < 4; i++) b.box(i % 2 ? '#a8764a' : '#b88555', -.05, i * .042, .12, .3, .04, .24, .4); b.box('#4a3228', -.002, 0, .235, .07, .11, .016, .4); b.roof(o.color, -.05, .165, .12, .36, .14, .31, .4); for (let i = 0; i < 3; i++) b.cyl('#c79a66', .2 + (i % 2) * .035, .03 + (i > 1 ? .055 : 0), .26 + i * .035 - (i > 1 ? .05 : 0), .032, .18, 10, 1, 0, .4, Math.PI / 2); }
    if (o.bld === 'mill') { b.cyl('#b4afa5', 0, 0, 0, .2, .06, 14); b.cyl('#fdf3e0', 0, .05, 0, .17, .39, 14, .68); b.cone(o.color, 0, .43, 0, .155, .16, 14); b.box('#5a3b33', 0, .05, .155, .07, .1, .02); b.ball('#6e4a2e', 0, .4, .16, .025, 1, 1); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .4, c = Math.cos(a), s = Math.sin(a); b.box('#8a5f3a', c * .15, .39 + s * .15, .175, .3, .016, .012, 0, 0, a); b.box('#fffaf0', c * .18 - s * .03, .37 + s * .18 + c * .03, .172, .2, .06, .01, 0, 0, a); } }
    if (o.bld === 'sawmill') { b.box('#a8764a', -.1, 0, -.05, .4, .2, .3); b.box('#5a3b33', -.1, 0, .1, .12, .13, .02); b.roof(o.color, -.1, .195, -.05, .48, .15, .38); b.cyl('#dfe4e9', .22, .16, .2, .13, .016, 20, 1, Math.PI / 2); b.ball('#6d6a72', .22, .16, .21, .02, 1, 0); b.cyl('#c79a66', .06, .05, .28, .045, .32, 10, 1, 0, 0, -Math.PI / 2); }
    if (o.bld === 'forge') { b.box('#7a7680', -.06, 0, 0, .38, .22, .34); b.roof(o.color, -.06, .215, 0, .46, .14, .42); b.box('#5f5b66', .2, 0, -.1, .13, .44, .13); b.box('#77737e', .2, .43, -.1, .16, .035, .16); b.box('#2a2226', -.06, 0, .172, .15, .14, .014); b.ball('#ff9a3c', -.06, .04, .18, .05, .8, 1); b.box('#4a474f', .24, 0, .26, .05, .06, .05).box('#5f5b66', .24, .055, .26, .15, .035, .07); }
    if (o.bld === 'light') lighthouse(b, o.color);
    if (o.bld === 'market') { b.slab('#e6dac5', 0, 0, 0, .8, .02, .8); [[-.2, -.18, '#e8503a'], [.2, -.16, '#2f9fd0'], [0, .2, '#f0b429']].forEach(([x, z, k]) => { b.box('#a8764a', x, .02, z, .26, .1, .17); for (const s of [-.11, .11]) b.cyl('#8a5f3a', x + s, .02, z + .07, .011, .27, 6); for (let i = 0; i < 5; i++) b.box(i % 2 ? '#fffaf0' : k, x - .12 + i * .06, .27, z + .01, .06, .02, .24, 0, .22); for (let i = 0; i < 4; i++) b.ball(['#ff7a3a', '#8bc34a', '#ffd23c', '#c86fd8'][i], x - .08 + i * .055, .135, z + .03, .026, 1, 0); }); for (let i = 0; i < Math.min(4, o.lvl || 0); i++) b.box('#c79a66', .34, .02 + (i > 1 ? .09 : 0), .2 + (i % 2) * .11, .1, .085, .1, i * .4); }
    if (o.bld === 'temple' || o.bld === 'ftemple' || o.bld === 'mtemple') temple(b, o, o.bld === 'ftemple' ? '#8fd06a' : o.bld === 'mtemple' ? '#c9d3ea' : '#ffd36a');
    if (MONS[o.bld]) monument(b, o);
    if (o.site === 1) { for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .5, x = Math.cos(a) * .27, z = Math.sin(a) * .27; b.cyl('#ecdcbd', x, 0, z, .105, .13, 12, .92); b.cone('#b07d4e', x, .12, z, .145, .16, 12); b.cyl('#8a5f3a', x, .27, z, .012, .04, 6); b.box('#5a3b33', x * .64, 0, z * .64, .05, .075, .02, -a - Math.PI / 2); } for (let i = 0; i < 6; i++) b.ball('#8f8a80', Math.cos(i * 1.05) * .065, .008, Math.sin(i * 1.05) * .065, .02, .8, 0); b.sway = 1.4; b.cone('#ff8a2c', 0, 0, 0, .045, .13, 8).cone('#ffd75a', 0, 0, .012, .026, .085, 8); b.sway = 0; }
    if (o.site === 2) { b.box('#b3ad9e', 0, -.01, 0, .74, .045, .74, .2, 0, 0, .012).box('#c6c0b1', 0, .025, 0, .6, .035, .6, .2, 0, 0, .012); for (const [x, z, h] of [[-.22, -.2, .42], [.2, -.24, .3], [.24, .2, .14], [-.22, .22, .24]]) { b.box('#cbc5b4', x, .05, z, .15, .035, .15); b.cyl('#e4dfd1', x, .08, z, .058, h, 12, .9); if (h > .25) b.box('#d6d0c0', x, .07 + h, z, .155, .04, .155); } b.cyl('#dcd7c8', .05, .085, .3, .05, .24, 10, 1, 0, .4, Math.PI / 2); b.add(src('gem', () => new THREE.OctahedronGeometry(1, 0), 1), '#6ff0dc', 0, .23, 0, [.065, .11, .065]); b.ball('#4f8a37', -.3, .02, .05, .05, .6, 0); }
    if (o.city) buildCity(b, o.city, o.cityTribe, o.unit);
  }
  (o.border || []).forEach(([dx, dz]) => { for (let i = 0; i < 7; i++) { const q = -.43 + i * .143; b.box(o.color, dx ? dx * .465 : q, y - .02, dz ? dz * .465 : q, dx ? .035 : .075, .095, dz ? .035 : .075); } b.slab(o.color, dx * .465, y - .02, dz * .465, dx ? .02 : 1, .04, dz ? .02 : 1); });
  if (b.p.length) out.solid = b.done(.34, .14, y); return out;
}
/* Which neighbours are land (for foam) and how deep the water is at each corner. */
function waterGeo({ land, deep, y }) {
  const p = [], uv = [], a = [], e = [], g = [], c = [[-.5, -.5, 0], [.5, -.5, 2], [-.5, .5, 6], [.5, .5, 8]], K = (i, j) => { let s = 0, n = 0; for (const [q, w] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) if (q >= 0 && w >= 0 && q < 3 && w < 3 && deep[w * 3 + q] >= 0) { s += deep[w * 3 + q]; n++; } return n ? s / n : deep[4]; };
  const N = 4; const at = (u, v) => { const D = [[K(1, 1), K(2, 1)], [K(1, 2), K(2, 2)]]; p.push(u - .5, y, v - .5); uv.push(u, v); a.push(land[1], land[5], land[7], land[3]); e.push(land[2], land[8], land[6], land[0]); g.push((D[0][0] * (1 - u) + D[0][1] * u) * (1 - v) + (D[1][0] * (1 - u) + D[1][1] * u) * v); };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const s = i / N, t = (i + 1) / N, q = j / N, w = (j + 1) / N; at(s, q); at(s, w); at(t, q); at(t, q); at(s, w); at(t, w); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('land', new THREE.Float32BufferAttribute(a, 4)); G.setAttribute('diag', new THREE.Float32BufferAttribute(e, 4)); G.setAttribute('deep', new THREE.Float32BufferAttribute(g, 1)); return G;
}
function buildCloud(x) {
  const b = new Build(), R = k => noise(x * 5.3 + k * 3.7); b.slab('#b9d3e2', 0, -.5, 0, 1, .52, 1); b.sway = .16;
  for (let i = 0; i < 4; i++) b.ball(i % 2 ? '#fbfeff' : '#eaf4fa', (i % 2 - .5) * .52 + (R(i) - .5) * .2, .06 + R(i + 9) * .08, ((i >> 1) - .5) * .52 + (R(i + 4) - .5) * .2, .33 + R(i + 6) * .1, .62, 1);
  b.ball('#ffffff', (R(14) - .5) * .3, .22, (R(15) - .5) * .3, .22 + R(16) * .08, .62, 1); return b.done(.3, .3, 0);
}
root.Models = { buildTile, buildCloud, waterGeo, BIOME, LEVEL, noise, col, Build, src };
})(self);
