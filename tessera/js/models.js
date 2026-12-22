/* Procedural low-poly models. Each tile, unit or prop is merged into one vertex-coloured geometry,
   so a whole 16x16 board stays at a few hundred draw calls. */
(function (root) {
'use strict';
const T = Engine.T, TAU = Math.PI * 2;

const BIOME = {
  ember: { grass: '#b98a63', alt: '#a87852', side: '#6b4334', rock: '#4f4247', rock2: '#3c3238', cap: '#ff7a35', leaf: '#d9482b', leaf2: '#f08a35', trunk: '#3a2a2a', wall: '#e8c9a4', roof: '#c23a22' },
  tide: { grass: '#f0dca0', alt: '#e4cb88', side: '#c49a62', rock: '#7fa8a0', rock2: '#628c88', cap: '#f4fbf4', leaf: '#2fae8a', leaf2: '#5bcf9c', trunk: '#a87a4c', wall: '#fff3dc', roof: '#1597a5' },
  myco: { grass: '#8f7fc0', alt: '#8071b2', side: '#54427e', rock: '#5d5786', rock2: '#474171', cap: '#d8b8f4', leaf: '#d1508f', leaf2: '#ee8a5a', trunk: '#f1e3d3', wall: '#f3e6dc', roof: '#a04fc4' },
  hour: { grass: '#ecc25f', alt: '#e0b04c', side: '#b0752f', rock: '#c9764a', rock2: '#ab5c3a', cap: '#f8dc9c', leaf: '#8fa63a', leaf2: '#a9bd4e', trunk: '#7c5230', wall: '#fff0cf', roof: '#d18a12' },
  zeph: { grass: '#c9e2dc', alt: '#b7d5d0', side: '#7f9fb0', rock: '#8c9dbb', rock2: '#7284a6', cap: '#ffffff', leaf: '#3f7f8c', leaf2: '#56a0a6', trunk: '#5d5468', wall: '#ffffff', roof: '#4f86e8' },
  gild: { grass: '#9cc65a', alt: '#8cb84e', side: '#7b6038', rock: '#8d8f86', rock2: '#74766f', cap: '#f2f2e8', leaf: '#e08a2c', leaf2: '#d8b83a', trunk: '#6e4a2e', wall: '#fbf0dc', roof: '#3f9b57' },
};
const SKIN = { ember: '#8d5a44', tide: '#5fb5a8', myco: '#f1e3d3', hour: '#b87848', zeph: '#e8c4a8', gild: '#d9a67c' };

/* ---------- geometry builder ---------- */
const cols = {}; const col = h => cols[h] || (cols[h] = new THREE.Color(h).convertSRGBToLinear());
const raw = g => (g.index ? g.toNonIndexed() : g).getAttribute('position').array;
const shapes = {}; const shape = (k, f) => shapes[k] || (shapes[k] = raw(f()));
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3();
class Build {
  constructor() { this.p = []; this.c = []; }
  add(src, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    M.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz)); const c = col(color);
    for (let i = 0; i < src.length; i += 3) { V.set(src[i], src[i + 1], src[i + 2]).applyMatrix4(M); this.p.push(V.x, V.y, V.z); this.c.push(c.r, c.g, c.b); }
    return this;
  }
  /* y is always the bottom of the shape for box, cyl and cone; the centre for ball */
  box(c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) { return this.add(shape('box', () => new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)), c, x, y, z, w, h, d, rx, ry, rz); }
  cyl(c, x, y, z, r, h, n = 8, top = 1, rx = 0, ry = 0, rz = 0) { return this.add(shape('cyl' + n + '_' + top, () => new THREE.CylinderGeometry(top, 1, 1, n).translate(0, .5, 0)), c, x, y, z, r, h, r, rx, ry, rz); }
  cone(c, x, y, z, r, h, n = 7, ry = 0, rx = 0, rz = 0) { return this.add(shape('cone' + n, () => new THREE.ConeGeometry(1, 1, n).translate(0, .5, 0)), c, x, y, z, r, h, r, rx, ry, rz); }
  ball(c, x, y, z, r, sy = 1, d = 1, ry = 0) { return this.add(shape('ico' + d, () => new THREE.IcosahedronGeometry(1, d)), c, x, y, z, r, r * sy, r, 0, ry, 0); }
  dome(c, x, y, z, r, h) { return this.add(shape('dome', () => new THREE.SphereGeometry(1, 9, 4, 0, TAU, 0, Math.PI / 2)), c, x, y, z, r, h, r); }
  ring(c, x, y, z, r, t = .1, rx = Math.PI / 2, ry = 0) { return this.add(shape('ring' + t, () => new THREE.TorusGeometry(1, t, 5, 14)), c, x, y, z, r, r, r, rx, ry, 0); }
  roof(c, x, y, z, w, h, d, ry = 0) { return this.add(shape('roof', () => { const g = new THREE.CylinderGeometry(.5774, .5774, 1, 3).rotateX(Math.PI / 2).rotateZ(0); g.rotateZ(Math.PI); g.computeBoundingBox(); const b = g.boundingBox; if (Math.abs(b.max.y) < Math.abs(b.min.y)) g.rotateZ(Math.PI); g.computeBoundingBox(); const k = g.boundingBox; return g.translate(-(k.max.x + k.min.x) / 2, -k.min.y, 0).scale(1 / (k.max.x - k.min.x), 1 / (k.max.y - k.min.y), 1); }), c, x, y, z, w, h, d, 0, ry, 0); }
  done() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const noise = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/* ---------- scenery ---------- */
function tree(b, t, x, z, k, r) {
  const B = BIOME[t], a = r * TAU;
  if (t === 'ember') { b.cyl(B.trunk, x, 0, z, .035 * k, .2 * k, 5); b.cone(B.leaf, x, .13 * k, z, .17 * k, .26 * k, 6, a).cone(B.leaf2, x, .28 * k, z, .12 * k, .24 * k, 6, a + .5); }
  else if (t === 'tide') {
    b.cyl(B.trunk, x, 0, z, .03 * k, .4 * k, 5, .7, .12 * Math.cos(a), 0, .12 * Math.sin(a)); const X = x - Math.sin(a) * .045 * k, Z = z + Math.cos(a) * .045 * k;
    for (let i = 0; i < 6; i++) b.box(i % 2 ? B.leaf : B.leaf2, X, .38 * k, Z, .055 * k, .018, .24 * k, a + i * TAU / 6, .55, 0), b.p.length;
    b.ball('#8a5a34', X, .37 * k, Z, .035 * k, 1, 0);
  } else if (t === 'myco') { const c = r > .5 ? B.leaf : B.leaf2, h = (.2 + r * .16) * k; b.cyl(B.trunk, x, 0, z, .045 * k, h, 6, .75); b.dome(c, x, h - .02, z, .17 * k, .15 * k); for (let i = 0; i < 3; i++) b.ball('#fff3e6', x + Math.cos(a + i * 2.1) * .1 * k, h + .07 * k, z + Math.sin(a + i * 2.1) * .1 * k, .025 * k, .7, 0); }
  else if (t === 'hour') { b.cyl(B.trunk, x, 0, z, .028 * k, .26 * k, 5, .8, .08); b.ball(B.leaf, x, .3 * k, z, .19 * k, .34, 1, a).ball(B.leaf2, x + .05 * k, .36 * k, z, .12 * k, .4, 1, a); }
  else if (t === 'zeph') { b.cyl(B.trunk, x, 0, z, .025 * k, .14 * k, 5); b.cone(B.leaf, x, .09 * k, z, .13 * k, .26 * k, 6, a).cone(B.leaf2, x, .23 * k, z, .1 * k, .24 * k, 6, a).cone('#f7ffff', x, .37 * k, z, .06 * k, .16 * k, 6, a); }
  else { b.cyl(B.trunk, x, 0, z, .035 * k, .2 * k, 5); b.ball(r > .45 ? B.leaf : B.leaf2, x, .29 * k, z, .15 * k, 1.05, 1, a); }
}
function house(b, t, x, z, k, h, ry) {
  const B = BIOME[t], w = .17 * k;
  if (t === 'ember') { b.cyl(B.wall, x, 0, z, w * .62, h, 6, .8, 0, ry); b.cone(B.roof, x, h, z, w * .72, .16 * k, 6, ry); }
  else if (t === 'tide') { b.box(B.wall, x, 0, z, w, h, w, ry); b.dome(B.roof, x, h, z, w * .6, .12 * k); }
  else if (t === 'myco') { b.cyl(B.wall, x, 0, z, w * .45, h, 7, .8); b.dome(B.roof, x, h - .02, z, w * .85, .13 * k); }
  else if (t === 'hour') { b.box(B.wall, x, 0, z, w, h, w, ry); b.box(B.roof, x, h, z, w * 1.12, .03, w * 1.12, ry); b.box(B.wall, x, h + .03, z, w * .55, .05 * k, w * .55, ry); }
  else if (t === 'zeph') { b.cyl(B.wall, x, 0, z, w * .42, h * 1.25, 7, .85); b.cone(B.roof, x, h * 1.25, z, w * .62, .2 * k, 7); }
  else { b.box(B.wall, x, 0, z, w, h, w * 1.15, ry); b.roof(B.roof, x, h, z, w * 1.2, .11 * k, w * 1.3, ry); }
  if (t !== 'myco') b.box('#4a3a3a', x + Math.sin(ry) * w * .5, 0, z + Math.cos(ry) * w * .5, .045 * k, .075 * k, .02, ry);
}
function buildCity(b, c, tribe) {
  const B = BIOME[tribe], color = Engine.TRIBES[tribe].color; b.cyl('#d9cdb8', 0, 0, 0, .44, .035, 12, .97);
  const n = Math.min(3 + c.lvl * 2, 12), tall = Math.min(.12 + c.lvl * .025, .3);
  for (let i = 0; i < n; i++) { const ring = i < 7 ? .32 : .19, a = i < 7 ? i * TAU / Math.min(n, 7) + .4 : (i - 7) * TAU / 5, r = noise(c.id * 9 + i); house(b, tribe, Math.cos(a) * ring, Math.sin(a) * ring, .8 + r * .25, tall * (.8 + r * .5) + (i >= 7 ? .1 : 0), -a + Math.PI / 2); }
  if (c.capital) { const h = .34 + c.lvl * .03; b.cyl(B.wall, 0, 0, 0, .115, h, 8, .9); b.cyl(B.roof, 0, h, 0, .14, .04, 8); b.cone(B.roof, 0, h + .04, 0, .11, .17, 8); b.cyl('#5a4a42', 0, h + .18, 0, .01, .22, 4); b.box(color, .075, h + .29, 0, .14, .09, .015); }
  else { b.cyl('#5a4a42', 0, 0, 0, .012, .5, 4); b.box(color, .07, .39, 0, .13, .09, .015); }
  if (c.workshop) { b.box('#8a6a4a', -.3, 0, .32, .13, .1, .1, .7); b.cyl('#6a5a52', -.33, .08, .32, .022, .14, 5); }
  if (c.walls) for (let i = 0; i < 12; i++) { const a = i * TAU / 12; b.box('#a9a59c', Math.cos(a) * .455, 0, Math.sin(a) * .455, .235, .13, .045, -a + Math.PI / 2); if (i % 3 === 0) b.cyl('#c3bfb4', Math.cos(a + .26) * .46, 0, Math.sin(a + .26) * .46, .05, .2, 6); }
}
function animal(b, x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u, w) => [x + u * c + w * s, z - u * s + w * c];
  const box = (k, u, y, w, a, h, d) => { const [X, Z] = at(u, w); b.box(k, X, y, Z, a, h, d, ry); };
  box('#9a5f38', 0, .08, 0, .2, .1, .09); box('#9a5f38', .11, .13, 0, .06, .12, .06); box('#b57748', .145, .2, 0, .1, .065, .065);
  for (const [u, w] of [[.07, .03], [.07, -.03], [-.07, .03], [-.07, -.03]]) box('#6e4226', u, 0, w, .025, .09, .025);
  box('#f3e2c4', -.1, .13, 0, .03, .04, .04); box('#e9d7b4', .12, .26, .03, .015, .08, .015); box('#e9d7b4', .12, .26, -.03, .015, .08, .015);
}
function fishy(b, x, z, ry) { const c = Math.cos(ry), s = Math.sin(ry); b.ball('#ff9d5c', x, .03, z, .085, .62, 1, ry); b.cone('#ff8040', x - c * .15, .03, z + s * .15, .055, .09, 4, ry, 0, -Math.PI / 2); b.cone('#ffb47c', x, .06, z, .03, .06, 4); b.ring('#e8fbff', x, -.02, z, .15, .05); }

const LEVEL = t => t === T.OCEAN ? -.2 : t === T.SHALLOW ? -.13 : 0;
/* o: everything about a tile that shows. x = tile index, used as a noise seed. */
function buildTile(o) {
  const b = new Build(), B = BIOME[o.biome], R = k => noise(o.x * 13.37 + k * 7.1), y = LEVEL(o.ter);
  if (o.ter === T.SHALLOW || o.ter === T.OCEAN) {
    const deep = o.ter === T.OCEAN; b.box(deep ? '#175f8c' : '#2f9fb8', 0, -.5, 0, 1, .5 + y, 1); b.box(deep ? '#2580ab' : '#45b2c4', (R(1) - .5) * .3, y - .008, (R(2) - .5) * .3, .3 + R(3) * .3, .012, .05); b.box(deep ? '#2580ab' : '#5cc0cd', (R(4) - .5) * .4, y - .008, .25 - R(5) * .5, .18, .013, .04);
    (o.shore || []).forEach(([dx, dz]) => b.box('#dff6ee', dx * .47, y - .004, dz * .47, dx ? .06 : 1, .012, dz ? .06 : 1));
    const L = new Build(); if (o.res === 'fish') { fishy(L, -.14, .1, .6); fishy(L, .2, -.16, 2.4); }
    if (o.bld === 'port') { L.box('#a87a4c', 0, .02, 0, .62, .05, .24); L.box('#8f6540', 0, .02, .2, .2, .05, .3); for (const X of [-.28, .28]) for (const Z of [-.1, .1]) L.cyl('#6e4a2e', X, -.15, Z, .025, .26, 5); L.box(o.color, .2, .07, 0, .16, .13, .16); L.roof('#fff3dc', .2, .2, 0, .2, .08, .2); }
    for (let i = 1; i < L.p.length; i += 3) L.p[i] += y; b.p.push(...L.p); b.c.push(...L.c);
  } else {
    const top = R(9) > .5 ? B.grass : B.alt; b.box(B.side, 0, -.5, 0, 1, .42, 1); b.box(top, 0, -.08, 0, 1, .08, 1);
    if (o.ter === T.FIELD && !o.city) for (let i = 0; i < 3; i++) b.box(R(9) > .5 ? B.alt : B.grass, (R(i + 20) - .5) * .8, 0, (R(i + 30) - .5) * .8, .1 + R(i) * .12, .006, .08 + R(i + 5) * .1);
    if (o.road) { b.cyl('#d8c49a', 0, .002, 0, .13, .014, 8); o.road.forEach(([dx, dz]) => { const L = Math.hypot(dx, dz) * .5; b.box('#d8c49a', dx * .25, .002, dz * .25, .17, .012, L, Math.atan2(dx, dz)); }); }
    if (o.ter === T.FOREST) {
      const spots = o.bld === 'hut' ? [[-.3, -.28], [.3, -.3], [.32, .2]] : o.unit ? [[-.34, -.32], [.33, -.34], [.36, .3], [-.36, .28]] : [[-.28, -.26], [.2, -.31], [.32, .14], [-.33, .2], [0, -.02], [.05, .33]].slice(0, o.res ? 4 : 6);
      spots.forEach(([x, z], i) => tree(b, o.biome, x + (R(i) - .5) * .1, z + (R(i + 8) - .5) * .1, (o.unit ? .75 : .95) + R(i + 3) * .35, R(i + 14)));
    }
    if (o.ter === T.MOUNTAIN) {
      const h = .52 + R(1) * .2, n = 5 + (R(2) * 3 | 0); b.cone(B.rock, -.03, 0, -.04, .46, h, n, R(3) * 6); b.cone(B.cap, -.03, h * .64, -.04, .178, h * .38, n, R(3) * 6); b.cone(B.rock2, .24, 0, .2, .27, h * .55, 5, R(4) * 6); b.cone(B.rock2, -.28, 0, .25, .2, h * .38, 5, R(5) * 6);
      if (o.res === 'ore' || o.bld === 'mine') for (let i = 0; i < 4; i++) b.ball(i % 2 ? '#ffd24a' : '#fff0a8', -.12 + i * .1, .1 + (i % 2) * .07, .3 - Math.abs(i - 1.5) * .04, .045, 1.2, 0, i);
    }
    if (o.res === 'game') animal(b, .02, .2, .5 + R(6)); if (o.res === 'fruit') for (let i = 0; i < 2; i++) { const x = i ? .2 : -.18, z = i ? -.12 : .1; b.ball('#5d9a3c', x, .1, z, .15, .85, 1, i); for (let k = 0; k < 5; k++) b.ball('#e8315a', x + Math.cos(k * 1.3) * .12, .13 + (k % 2) * .06, z + Math.sin(k * 1.3) * .12, .035, 1, 0); }
    if (o.res === 'crop') for (let i = 0; i < 9; i++) { const x = (i % 3 - 1) * .24 + R(i) * .06, z = ((i / 3 | 0) - 1) * .24 + R(i + 9) * .06; b.cone('#e9c33c', x, 0, z, .055, .2, 5, 0).ball('#fbe58a', x, .19, z, .035, 1.5, 0); }
    if (o.bld === 'farm') { for (let i = 0; i < 5; i++) b.box(i % 2 ? '#f0cf4a' : '#d9ad34', -.36 + i * .18, 0, .06, .13, .09, .74); b.box('#c2452f', .24, 0, -.3, .24, .16, .2); b.roof('#fff3dc', .24, .16, -.3, .27, .1, .24); }
    if (o.bld === 'mine') { b.box('#6e4a2e', -.12, 0, .33, .05, .2, .06).box('#6e4a2e', .1, 0, .33, .05, .2, .06).box('#8a5f3a', -.01, .19, .33, .32, .05, .08).box('#1d1a20', -.01, 0, .3, .18, .19, .05).box('#8d8f96', .26, .03, .38, .14, .08, .1); }
    if (o.bld === 'hut') { b.box('#a8764a', -.05, 0, .12, .28, .16, .22, .4); b.roof(o.color, -.05, .16, .12, .32, .13, .27, .4); b.cyl('#c79a66', -.28, .04, .34, .04, .2, 6, 1, 0, 0, Math.PI / 2 + .01); }
    if (o.bld === 'mill') { b.cyl('#fbf0dc', 0, 0, 0, .17, .42, 8, .7); b.cone(o.color, 0, .42, 0, .16, .15, 8); for (let i = 0; i < 4; i++) b.box('#fff', Math.cos(i * TAU / 4 + .4) * .15, .4 + Math.sin(i * TAU / 4 + .4) * .15, .17, .3, .06, .015, 0, 0, i * TAU / 4 + .4); }
    if (o.bld === 'sawmill') { b.box('#a8764a', -.1, 0, -.05, .4, .2, .3); b.roof(o.color, -.1, .2, -.05, .45, .14, .35); b.cyl('#cfd4da', .22, .16, .18, .13, .02, 12, 1, Math.PI / 2); b.box('#c79a66', .2, 0, .24, .34, .08, .1); }
    if (o.bld === 'forge') { b.box('#6d6a72', -.06, 0, 0, .38, .22, .34); b.roof(o.color, -.06, .22, 0, .43, .13, .39); b.box('#55525a', .2, 0, -.1, .12, .46, .12); b.box('#ff8a35', -.06, 0, .175, .12, .12, .02); }
    if (o.site === 1) { for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .5; b.cyl('#ead9b8', Math.cos(a) * .27, 0, Math.sin(a) * .27, .105, .12, 7, .9); b.cone('#a8764a', Math.cos(a) * .27, .12, Math.sin(a) * .27, .14, .15, 7); } b.cyl('#6e4a2e', 0, 0, 0, .06, .03, 6); b.cone('#ff9a3c', 0, .02, 0, .04, .12, 5); }
    if (o.site === 2) { b.box('#b9b4a6', 0, 0, 0, .7, .05, .7, .2); for (const [x, z, h] of [[-.24, -.2, .42], [.22, -.24, .3], [.26, .2, .14], [-.22, .24, .24]]) { b.cyl('#dcd7c8', x, .05, z, .065, h, 7, .9); if (h > .25) b.box('#cbc5b4', x, .05 + h, z, .17, .04, .17); } b.ball('#7ff0dc', 0, .2, 0, .07, 1.5, 0); }
    if (o.city) buildCity(b, o.city, o.cityTribe);
  }
  (o.border || []).forEach(([dx, dz]) => b.box(o.color, dx * .465, y - .01, dz * .465, dx ? .05 : 1, .04, dz ? .05 : 1));
  return b.done();
}
function buildCloud(x) {
  const b = new Build(), R = k => noise(x * 5.3 + k * 3.7); b.box('#cfe3ea', 0, -.5, 0, 1, .56, 1);
  for (let i = 0; i < 4; i++) b.ball(i % 2 ? '#e6f2f6' : '#d9eaf1', (i % 2 - .5) * .52 + (R(i) - .5) * .2, .08 + R(i + 9) * .08, ((i >> 1) - .5) * .52 + (R(i + 4) - .5) * .2, .3 + R(i + 6) * .1, .6, 1, R(i) * 6);
  return b.done();
}

/* ---------- units ---------- */
function hat(b, t, y, k = 1, z = 0) {
  const c = Engine.TRIBES[t].color;
  if (t === 'ember') { for (let i = -1; i <= 1; i++) b.cone(i ? '#ff8a35' : c, i * .05 * k, y + .04 * k, z - .01, .045 * k, (.17 - Math.abs(i) * .05) * k, 5, 0, 0, -i * .35); b.cyl('#3a2a2a', 0, y + .015 * k, z, .108 * k, .035 * k, 8); }
  else if (t === 'tide') { b.dome(c, 0, y + .01 * k, z, .112 * k, .09 * k); b.box('#ff9d5c', 0, y + .06 * k, z, .02 * k, .13 * k, .17 * k); }
  else if (t === 'myco') { b.dome(c, 0, y - .01 * k, z, .2 * k, .15 * k); for (let i = 0; i < 5; i++) b.ball('#fff3e6', Math.cos(i * 1.26) * .13 * k, y + .08 * k, z + Math.sin(i * 1.26) * .13 * k, .027 * k, .7, 0); }
  else if (t === 'hour') { b.cyl('#fff0cf', 0, y, z, .115 * k, .07 * k, 8, .95); b.cyl(c, 0, y + .1 * k, z, .1 * k, .025 * k, 12, 1, 0, 0, 0); b.cyl(c, 0, y + .06 * k, z, .1 * k, .05 * k, 4, .3); b.box('#4a3a3a', .02 * k, y + .125 * k, z, .07 * k, .012 * k, .014 * k); }
  else if (t === 'zeph') { b.cone(c, 0, y + .01 * k, z - .02 * k, .115 * k, .2 * k, 7, 0, -.35); b.box('#fff', .1 * k, y + .03 * k, z - .02 * k, .015, .17 * k, .06 * k, 0, -.4, -.5).box('#fff', -.1 * k, y + .03 * k, z - .02 * k, .015, .17 * k, .06 * k, 0, -.4, .5); }
  else { b.cyl(c, 0, y + .02 * k, z, .19 * k, .025 * k, 10); b.cyl(c, 0, y + .04 * k, z, .1 * k, .09 * k, 8, .85); b.cyl('#ffd24a', 0, y + .045 * k, z, .104 * k, .025 * k, 8); b.cone('#fff', .1 * k, y + .05 * k, z - .02, .025 * k, .17 * k, 4, 0, -.3, -.4); }
}
function body(b, t, y = 0, k = 1, z = 0, armour) {
  const c = Engine.TRIBES[t].color, s = SKIN[t]; b.cyl(armour || c, 0, y + .06 * k, z, .125 * k, .21 * k, 8, .72); b.cyl('#3d3340', 0, y + .12 * k, z, .121 * k, .035 * k, 8, .98);
  b.box('#4a3a3a', -.055 * k, y, z + .01, .07 * k, .07 * k, .1 * k).box('#4a3a3a', .055 * k, y, z + .01, .07 * k, .07 * k, .1 * k);
  b.ball(s, 0, y + .36 * k, z, .118 * k, .95, 1); b.ball('#241c22', -.042 * k, y + .37 * k, z + .106 * k, .018 * k, 1.3, 0).ball('#241c22', .042 * k, y + .37 * k, z + .106 * k, .018 * k, 1.3, 0);
  b.ball(s, -.14 * k, y + .19 * k, z + .05 * k, .035 * k, 1, 0).ball(s, .14 * k, y + .19 * k, z + .05 * k, .035 * k, 1, 0); hat(b, t, y + .42 * k, k, z);
}
const sword = (b, x, y, z, k = 1) => b.box('#e9eef2', x, y + .04 * k, z, .035 * k, .27 * k, .015, 0, .25).box('#c9973a', x, y + .03 * k, z, .1 * k, .022 * k, .03, 0, .25);
function giant(b, t) {
  const c = Engine.TRIBES[t].color, eye = (x, y, z, r) => b.ball('#fff', x, y, z, r, 1, 1).ball('#1d1a20', x, y, z + r * .75, r * .55, 1, 0);
  if (t === 'ember') { b.cyl('#4f4247', -.13, 0, 0, .09, .2, 6).cyl('#4f4247', .13, 0, 0, .09, .2, 6); b.cyl('#3c3238', 0, .16, 0, .2, .36, 7, 1.25); b.box('#ff7a35', 0, .26, .19, .16, .14, .05).box('#ffc04a', 0, .3, .21, .07, .07, .04); b.ball('#4f4247', 0, .64, 0, .15, .9, 1); b.ball('#ffc04a', -.06, .66, .13, .028, 1, 0).ball('#ffc04a', .06, .66, .13, .028, 1, 0); for (const s of [-1, 1]) b.cyl('#4f4247', s * .3, .14, .04, .075, .34, 6, 1.2); for (let i = 0; i < 5; i++) b.cone(i % 2 ? '#ffc04a' : c, (i - 2) * .06, .72, -.02, .06, .24 - Math.abs(i - 2) * .05, 5, 0, 0, (2 - i) * .2); }
  else if (t === 'tide') { b.ball(c, 0, .3, 0, .3, .85, 1); b.ball('#d8f5ea', 0, .24, .09, .24, .8, 1); b.cone('#ff9d5c', 0, .5, -.08, .08, .26, 4, 0, -.4); for (const s of [-1, 1]) { b.ball(c, s * .31, .16, .08, .13, .45, 1); eye(s * .11, .42, .22, .05); } b.box('#1c5560', 0, .25, .32, .2, .025, .03); b.cone(c, 0, .16, -.26, .13, .34, 5, 0, -1.4); for (let i = 0; i < 4; i++) b.cone('#fff', -.075 + i * .05, .22, .325, .016, .035, 4); }
  else if (t === 'myco') { b.cyl('#f1e3d3', 0, 0, 0, .22, .42, 9, .8); b.dome(c, 0, .4, 0, .42, .32); for (let i = 0; i < 7; i++) b.ball('#fff3e6', Math.cos(i * .9) * .28, .59, Math.sin(i * .9) * .28, .05, .7, 0); eye(-.08, .28, .17, .04); eye(.08, .28, .17, .04); b.box('#8a5a5a', 0, .15, .19, .1, .02, .03); b.ball('#f1e3d3', -.25, .16, .06, .07, 1.3, 1).ball('#f1e3d3', .25, .16, .06, .07, 1.3, 1); }
  else if (t === 'hour') { b.box('#c9764a', -.13, 0, 0, .13, .18, .16).box('#c9764a', .13, 0, 0, .13, .18, .16); b.box('#fff0cf', 0, .16, 0, .44, .44, .26); b.cyl(c, 0, .39, .12, .17, .04, 14, 1, Math.PI / 2); b.cyl('#fffaf0', 0, .39, .14, .14, .03, 14, 1, Math.PI / 2); b.box('#4a3a3a', 0, .385, .175, .02, .11, .015).box('#4a3a3a', .035, .385, .175, .08, .02, .015); b.box(c, 0, .6, 0, .5, .05, .32); b.cone('#c9764a', 0, .65, 0, .24, .22, 4, Math.PI / 4); b.box('#c9764a', -.29, .18, .02, .1, .32, .13).box('#c9764a', .29, .18, .02, .1, .32, .13); }
  else if (t === 'zeph') { b.ball('#fff', 0, .34, 0, .2, 1.05, 1); b.ball(c, 0, .36, -.05, .2, 1.05, 1); for (const s of [-1, 1]) { b.box(c, s * .32, .38, -.02, .36, .04, .24, 0, 0, s * .4).box('#fff', s * .52, .47, -.04, .16, .03, .18, 0, 0, s * .4); b.cyl('#f0a83c', s * .08, 0, .03, .022, .16, 5); b.box('#f0a83c', s * .08, 0, .06, .07, .02, .1); } b.ball('#fff', 0, .6, .07, .12, 1, 1); b.cone('#f0a83c', 0, .59, .17, .045, .14, 5, 0, Math.PI / 2 + .2); eye(-.055, .63, .16, .03); eye(.055, .63, .16, .03); for (let i = -1; i <= 1; i++) b.cone(c, i * .04, .68, .02, .03, .15, 4, 0, -.5, -i * .3); }
  else { b.box('#5d6068', -.13, 0, 0, .13, .16, .18).box('#5d6068', .13, 0, 0, .13, .16, .18); b.box(c, 0, .14, 0, .5, .46, .34); b.box('#ffd24a', 0, .13, 0, .53, .05, .37).box('#ffd24a', 0, .56, 0, .53, .05, .37); b.cyl('#cfd4da', 0, .36, .16, .13, .05, 12, 1, Math.PI / 2); b.box('#5d6068', 0, .35, .22, .2, .025, .02).box('#5d6068', 0, .262, .22, .025, .2, .02); eye(-.15, .53, .17, .04); eye(.15, .53, .17, .04); b.cyl('#5d6068', -.32, .16, .03, .06, .3, 6).cyl('#5d6068', .32, .16, .03, .06, .3, 6); for (let i = 0; i < 4; i++) b.cyl('#ffd24a', -.12 + i * .08, .61, (i % 2) * .08 - .04, .06, .03 + (i % 3) * .03, 8); }
}
function buildUnit(type, t, boat, vet) {
  const b = new Build(), c = Engine.TRIBES[t].color; let y = 0;
  if (boat) { b.box('#a8764a', 0, -.04, 0, .3, .13, .5); b.cone('#a8764a', 0, -.04, .25, .19, .2, 4, Math.PI / 4, Math.PI / 2); b.box('#8a5f3a', 0, .08, 0, .34, .035, .54); b.cyl('#6e4a2e', 0, .08, -.12, .015, .52, 5); b.box('#fff7e6', 0, .26, -.1, .34, .28, .02, 0, .1); b.box(c, 0, .36, -.085, .345, .08, .02, 0, .1); const k = new Build(); body(k, t, 0, .72); for (let i = 0; i < k.p.length; i += 3) b.p.push(k.p[i], k.p[i + 1] + .1, k.p[i + 2] + .1); b.c.push(...k.c); return b.done(); }
  if (type === 'giant') { giant(b, t); return b.done(); }
  if (type === 'spore') { b.cyl('#f1e3d3', 0, 0, 0, .085, .17, 7, .85); b.dome('#ee8a5a', 0, .15, 0, .17, .14); b.ball('#241c22', -.03, .1, .078, .015, 1.3, 0).ball('#241c22', .03, .1, .078, .015, 1.3, 0); for (let i = 0; i < 4; i++) b.ball('#fff3e6', Math.cos(i * 1.6) * .1, .24, Math.sin(i * 1.6) * .1, .022, .7, 0); return b.done(); }
  if (type === 'catapult') { b.box('#8a5f3a', -.13, .09, 0, .05, .07, .46).box('#8a5f3a', .13, .09, 0, .05, .07, .46).box('#6e4a2e', 0, .1, -.12, .3, .05, .05).box('#6e4a2e', 0, .1, .15, .3, .05, .05); for (const s of [-1, 1]) for (const z of [-.15, .15]) b.cyl('#5a4030', s * .16, .09, z, .09, .04, 9, 1, 0, 0, -s * Math.PI / 2); b.box('#a8764a', -.12, .12, .02, .04, .26, .05).box('#a8764a', .12, .12, .02, .04, .26, .05); b.box('#c79a66', 0, .3, -.02, .045, .045, .52, 0, .5); b.ball('#8d8f96', 0, .52, -.23, .075, 1, 0); const k = new Build(); body(k, t, 0, .7); for (let i = 0; i < k.p.length; i += 3) b.p.push(k.p[i] + .28, k.p[i + 1], k.p[i + 2] - .1); b.c.push(...k.c); return b.done(); }
  if (type === 'rider' || type === 'knight') {
    const m = { ember: '#5a3a38', tide: '#2f7f8c', myco: '#e8b05a', hour: '#d9a860', zeph: '#f4f7fb', gild: '#7a4e30' }[t], kn = type === 'knight'; y = .2;
    b.box(m, 0, .13, 0, .17, .16, .4); b.box(m, 0, .22, .2, .1, .2, .11, 0, .3); b.box(m, 0, .36, .29, .1, .1, .19); for (const s of [-1, 1]) for (const z of [-.14, .14]) b.box('#3d3340', s * .06, 0, z, .05, .15, .055); b.box('#3d3340', 0, .2, -.23, .045, .05, .16, 0, .7); b.box('#241c22', -.053, .41, .32, .008, .025, .025).box('#241c22', .053, .41, .32, .008, .025, .025);
    b.box(kn ? '#e9eef2' : c, 0, .14, -.02, .19, .13, .2); body(b, t, y, .85, -.03, kn ? '#cfd6de' : 0);
    if (kn) { b.cyl('#c79a66', .15, .3, .02, .016, .62, 5, 1, Math.PI / 2 - .25); b.cone('#e9eef2', .15, .44, .6, .035, .12, 5, 0, Math.PI / 2 - .25); b.box(c, -.15, .26, .05, .03, .18, .14); } else sword(b, .14, .38, .04, .9);
    if (vet) b.ball('#ffd24a', 0, .86, -.03, .04, 1, 0); return b.done();
  }
  const heavy = type === 'sword' || type === 'defender'; body(b, t, 0, heavy ? 1.12 : 1, 0, type === 'sword' ? '#cfd6de' : 0);
  if (type === 'warrior') { b.cyl('#c79a66', .15, .02, .07, .014, .5, 5); b.cone('#e9eef2', .15, .52, .07, .035, .11, 4); b.cyl(c, -.15, .19, .09, .09, .025, 8, 1, Math.PI / 2); b.ball('#ffd24a', -.15, .19, .12, .03, 1, 0); }
  if (type === 'archer') { b.ring('#8a5f3a', .17, .24, .07, .15, .1, 0, Math.PI / 2); b.box('#f7f2e4', .17, .1, .02, .006, .28, .006); b.cyl('#8a5f3a', -.07, .2, -.12, .04, .19, 6, 1, .2); b.cone('#fff', -.07, .4, -.15, .035, .07, 4); }
  if (type === 'sword') { sword(b, .18, .17, .08, 1.35); b.box(c, -.17, .1, .1, .17, .2, .03); b.box('#ffd24a', -.17, .18, .12, .05, .05, .02); }
  if (type === 'defender') { b.box(c, 0, .03, .19, .34, .32, .045); b.box('#e9eef2', 0, .02, .18, .38, .035, .055).box('#e9eef2', 0, .33, .18, .38, .035, .055); b.box('#ffd24a', 0, .14, .215, .09, .1, .02, 0, 0, 0); }
  if (vet) b.ball('#ffd24a', 0, .74, 0, .045, 1, 0);
  return b.done();
}
root.Models = { buildTile, buildCloud, buildUnit, BIOME, LEVEL, noise, col, Build };
})(self);
