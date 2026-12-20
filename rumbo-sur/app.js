import * as T from './three.module.min.js';
import { STOPS, PLACES, ROAD } from './data.js';
import { GEO, declination } from './geo.js';
import { build, dot, mat, C, box, cyl, cone, ball } from './models.js';
import { photo } from './photos.js';
import { PLAN } from './plan.js';

/* ---------- basics ---------- */
const $ = id => document.getElementById(id);
const RAD = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const stopOf = id => STOPS.find(s => s.id === id);
const placeOf = id => PLACES.find(p => p.id === id);
const icons = PLACES.filter(p => !p.stop);

const KEY = 'rumbo-sur-1';
const S = { stamps: {}, told: {}, seen: {}, stop: '', opt: { speak: false, wiki: true } };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* storage can be missing */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* keep going */ } };

// Inside another page (such as a Claude artifact) GPS, camera and compass are blocked.
const pol = document.permissionsPolicy || document.featurePolicy;
const framed = self !== top;
const inClaude = !!self.claude?.use || /claude/.test(location.hostname);
const BOXED = inClaude || (framed && (pol ? !(pol.allowsFeature('geolocation') && pol.allowsFeature('camera')) : true));

function dist(a, b) { const s = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(s)); }
function bearing(a, b) { const d = (b.lon - a.lon) * RAD, y = Math.sin(d) * Math.cos(b.lat * RAD), x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(d); return (Math.atan2(y, x) / RAD + 360) % 360; }
const fmt = m => m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : m < 10000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 1000).toLocaleString('en-US') + ' km';
const WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const wind = b => WIND[Math.round(b / 45) % 8];
const turn = (a, b) => ((b - a + 540) % 360) - 180;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const defStop = () => stopOf(S.stop) || stopOf((PLAN.find(p => p[0] === today()) || [])[1]) || STOPS[1];
const nearestStop = p => STOPS.reduce((a, s) => { const d = dist(p, s); return d < a.d ? { s, d } : a; }, { d: 1e12 });

let view = 'map', scene = 'world', stop = null;
let me = null;          // {lat, lon, acc, speed, live|demo|here}
let wiki = [];          // places looked up on Wikipedia
let toastT;
function toast(t, ms = 1600) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }

/* ---------- renderer ---------- */
// Without 3D support the names, cards, GPS guide and stamps still work; only the toys are missing.
let no3d = false, R;
try { R = new T.WebGLRenderer({ canvas: $('gl'), antialias: true, alpha: true, powerPreference: 'low-power' }); } catch { no3d = true; R = { shadowMap: {}, info: { render: {} }, setPixelRatio() {}, setSize() {}, render() {} }; }
R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.8));
R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
const SC = new T.Scene(), cam = new T.PerspectiveCamera(38, 1, 0.5, 900);
const hemi = new T.HemisphereLight(0xffffff, 0x8fa9a0, 1.9), key = new T.DirectionalLight(0xfff3dc, 2.3);
key.position.set(-40, 70, 30); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.06;
Object.assign(key.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 180 });
SC.add(hemi, key, key.target);
const dark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; };
function theme() { const d = dark(); SC.background = new T.Color(d ? 0x0c232c : 0x173c49); hemi.intensity = d ? 0.8 : 1.35; key.intensity = d ? 1.25 : 1.95; halo.color.set(d ? 0x15323d : 0x234f5e); }
const halo = new T.MeshBasicMaterial({ color: 0x2595a6 });
theme(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
const themeWatch = new MutationObserver(theme); themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ---------- labels ---------- */
let labs = [];
// One of the stop's own places stands for the stop
const HERO = { igu: 'falls', bue: 'obelisco', col: 'suspiros', cht: 'fitz', cal: 'moreno', tdp: 'cuernos', puq: 'magdalena', scl: 'costanera', air: 'upsala' };
// Shows the real photo; without signal it falls back to the small copy, then to the scale model
// Photos load four at a time, newest first, and try again later when Wikimedia asks us to slow down
const wants = []; let busyPics = 0;
function feed() {
  while (busyPics < 4 && wants.length) {
    const j = wants.pop(), { img, url } = j; if (img._want !== url) continue; busyPics++;
    const end = () => { img.onload = img.onerror = null; clearTimeout(j.t); busyPics--; feed(); };
    img.onload = () => end(); img.onerror = () => { end(); if (img._want !== url) return; img.removeAttribute('src'); if (j.n < 4 && navigator.onLine !== false) setTimeout(() => { if (img._want === url) { j.n++; wants.push(j); feed(); } }, [900, 2500, 6000, 12000][j.n] * (0.8 + Math.random() * 0.5)); else j.fail(); };
    j.t = setTimeout(end, 15000); img.src = url; if (img.complete && img.naturalWidth) img.onload?.();
  }
}
const load = (img, url, fail) => { img._want = url; wants.push({ img, url, fail, n: 0 }); feed(); };
const seen = 'IntersectionObserver' in self ? new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target._go?.(); } }), { rootMargin: '200px' }) : null;
function setPhoto(img, p, small, later) {
  const model = () => { img._want = null; const m = pic(p.model || 'monument'); img.classList.add('model'); if (m) img.src = m; else img.removeAttribute('src'); };
  const f = BOXED ? null : p.img ? { src: p.img, page: p.imgPage } : photo(p.id, small); img.classList.remove('model'); img.draggable = false; img.style.objectPosition = f?.top != null ? `50% ${f.top}%` : '';
  if (!f) { model(); return null; }
  const go = () => load(img, f.src, small || p.img ? model : () => load(img, photo(p.id, true).src, model));
  if (!later) img.removeAttribute('src'); if (later && seen) { img._go = go; seen.observe(img); } else go(); return f;
}
function label(text, cls, pos, pr, fn, small, p) { const b = document.createElement('button'); b.className = 'lab ' + cls; if (p) { const i = document.createElement('img'); i.alt = ''; setPhoto(i, p, true); b.append(i); } { const t = document.createElement('span'); t.textContent = text; b.append(t); if (small && p && cls === 'pin') { const d = document.createElement('small'); d.textContent = small; t.append(d); small = ''; } } if (small) { const s = document.createElement('small'); s.textContent = small; b.append(s); } if (fn) b.onclick = fn; else b.tabIndex = -1; $('labels').append(b); const l = { el: b, pos, pr, w: 0 }; labs.push(l); return l; }
function clearLabs() { labs.forEach(l => l.el.remove()); labs = []; }
const v3 = new T.Vector3();
function drawLabels(c, W, H) {
  const top = view === 'lens' ? -30 : 118, used = [];
  labs.sort((a, b) => b.pr - a.pr);
  for (const l of labs) {
    if (!l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
    v3.copy(l.pos).project(c);
    let x = (v3.x + 1) / 2 * W - (l.right ? -14 : l.w / 2), y = (1 - v3.y) / 2 * H - (l.right ? l.h / 2 - (l.dy || 0) : l.mid ? l.mid() : 0); const onto = v3.z < 1 && x > -l.w && x < W && y > top && y < H;
    let ok = onto && (!l.when || l.when());
    if (ok && l.pr < 9) { x = clamp(x, 4, W - l.w - 4); ok = !used.some(u => x < u[0] + u[2] + 3 && x + l.w + 3 > u[0] && y < u[1] + u[3] + 2 && y + l.h + 2 > u[1]); }
    if (ok) { used.push([x, y, l.w, l.h]); l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
    const vis = ok ? 'visible' : 'hidden'; if (l.v !== vis) { l.v = vis; l.el.style.visibility = vis; }
  }
}

/* ---------- the continent ---------- */
const MS = 3, LAND = 2.1;
const mx = lon => (lon + 62) * MS, mz = lat => -(Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) / RAD + 30) * MS;
const world = new T.Group(); SC.add(world);
const ticks = { world: [], isle: [] };
const COL = { Argentina: 0xd9cdae, Chile: 0xc4b18f, Uruguay: 0xc3c9a2, Brazil: 0xa3b690, Paraguay: 0xc9c096, Bolivia: 0xd0c2a0, Peru: 0xbfb28e, Ecuador: 0xaab98d, Colombia: 0xb4c09a, Venezuela: 0xa7b88f, Guyana: 0xb6c29b, Suriname: 0xa3b48b, France: 0xb1bd96 };
const seat = (g, m, lat, lon, s) => { m.position.set(mx(lon), LAND, mz(lat)); m.scale.setScalar(s); g.add(m); return m; };
const worldSpots = [];
function flock(g, list, n, r, y, arr) {
  const b = new T.Group(); ball(b, 0.16, C.black, 0, 0, 0, 0.8, 0.7, 2.4); const w = [-1, 1].map(k => { const a = new T.Group(); b.add(a); box(a, 0.95, 0.05, 0.36, C.black, k * 0.5, 0, 0); box(a, 0.3, 0.05, 0.3, C.white, k * 0.4, 0.03, 0.02); return a; }); ball(b, 0.1, C.white, 0, 0.02, 0.36);
  g.add(b); arr.push(t => { const a = t * 0.22 + n; b.position.set(list[0] + Math.cos(a) * r, y + Math.sin(t * 0.5 + n), list[1] + Math.sin(a) * r); b.rotation.y = -a; const f = Math.max(0, Math.sin(t * 0.7 + n)) * Math.sin(t * 7) * 0.35; w[0].rotation.z = -0.12 - f; w[1].rotation.z = 0.12 + f; });
  return b;
}
(function makeWorld() {
  for (const [name, rings] of Object.entries(GEO)) {
    const g = new T.Group(); g.userData.country = name === 'France' ? 'French Guiana' : name;
    for (const r of rings) {
      let a = 0, x0 = 1e9, x1 = -1e9; r.forEach(([x, y], i) => { const n = r[(i + 1) % r.length]; a += x * n[1] - n[0] * y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); });
      const big = Math.abs(a) > 3, sh = new T.Shape(r.slice(0, -1).map(([x, y]) => new T.Vector2(mx(x), -mz(y))));
      const geo = new T.ExtrudeGeometry(sh, big ? { depth: LAND - 0.35, bevelThickness: 0.35, bevelSize: 0.3, bevelOffset: -0.34, bevelSegments: 1 } : { depth: LAND - 0.5, bevelEnabled: false });
      const m = new T.Mesh(geo, new T.MeshLambertMaterial({ color: COL[name] || 0xbfc7bd })); m.rotation.x = -Math.PI / 2; g.add(m);
      if (big) { const h = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.02, bevelThickness: 0.01, bevelSize: 0.1, bevelOffset: 1.5, bevelSegments: 1 }), halo); h.rotation.x = -Math.PI / 2; h.position.y = -0.25; h.raycast = () => {}; world.add(h); }
    }
    world.add(g);
  }
  // Andes: a ridge of toy peaks along the real line of the range
  const ridge = [[9, -73], [5, -75.6], [0, -78.2], [-5, -78.8], [-9.3, -77.6], [-13.2, -73], [-16, -69.5], [-19, -68.3], [-23, -67.6], [-27, -68.7], [-31, -70], [-34, -70.2], [-38, -71.2], [-42, -71.9], [-46, -72.9], [-48.4, -73.1]];
  const pts = []; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < ridge.length - 1; i++) for (let j = 0; j < 11; j++) { const k = (j + rnd()) / 11, la = ridge[i][0] + (ridge[i + 1][0] - ridge[i][0]) * k, lo = ridge[i][1] + (ridge[i + 1][1] - ridge[i][1]) * k; pts.push([mx(lo + (rnd() - 0.5) * 1.5), mz(la), 0.8 + rnd() * 0.9, 1.5 + rnd() * 2.2]); }
  const clear = p => ![...STOPS, ...icons].some(s => Math.hypot(mx(s.lon) - p[0], mz(s.lat) - p[1]) < 2.2), ok = pts.filter(clear);
  const im = new T.InstancedMesh(new T.ConeGeometry(1, 1, 6), new T.MeshLambertMaterial({ color: 0xa39d94, flatShading: true }), ok.length), sn = new T.InstancedMesh(new T.ConeGeometry(0.42, 0.42, 6), new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), ok.length), M = new T.Matrix4(), q = new T.Quaternion();
  ok.forEach(([x, z, r, h], i) => { q.setFromAxisAngle(new T.Vector3(0, 1, 0), i); M.compose(new T.Vector3(x, LAND + h / 2, z), q, new T.Vector3(r, h, r)); im.setMatrixAt(i, M); M.compose(new T.Vector3(x, LAND + h * 0.795, z), q, new T.Vector3(r, h, r)); sn.setMatrixAt(i, M); });
  world.add(im, sn);
  const tr = []; for (let i = 0; i < 190; i++) { const la = -13 + rnd() * 14, lo = -72 + rnd() * 20; tr.push([mx(lo), mz(la), 0.5 + rnd() * 0.6]); } for (let i = 0; i < 12; i++) tr.push([mx(-54.6 + rnd() * 1.6), mz(-27.4 + rnd() * 1.1), 0.4]);
  const tm = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), new T.MeshLambertMaterial({ color: 0x82997a, flatShading: true }), tr.length); tr.forEach(([x, z, s], i) => { M.compose(new T.Vector3(x, LAND + s * 0.7, z), q, new T.Vector3(s, s, s)); tm.setMatrixAt(i, M); }); world.add(tm);
  // stops, the rest of the continent, and the red thread between stops
  const size = { igu: 0.85, bue: 0.62, col: 0.34, cht: 0.6, cal: 0.55, tdp: 0.55, puq: 0.62, scl: 0.72 };
  for (const s of STOPS) { const m = seat(world, build(s.model), s.lat, s.lon, size[s.id]); if (s.id === 'col') m.position.x += 1.5; m.userData.stop = s.id; if (m.userData.tick) ticks.world.push(m.userData.tick); worldSpots.push({ s, m }); }
  for (const p of icons) { const m = seat(world, build(p.model), p.lat, p.lon, p.id === 'aconcagua' ? 0.6 : 0.85); m.userData.place = p.id; if (m.userData.tick) ticks.world.push(m.userData.tick); worldSpots.push({ p, m }); }
  const path = STOPS.filter(s => !s.side), V = s => new T.Vector3(mx(s.lon), LAND + 0.3, mz(s.lat)), curves = [];
  for (let i = 0; i < path.length - 1; i++) { const a = V(path[i]), b = V(path[i + 1]), d = a.distanceTo(b), air = path[i + 1].by === 'air', c = new T.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(new T.Vector3(air ? 0 : 0.8, air ? Math.min(16, d * 0.5) : 0.7, 0)), b); curves.push([c, air, d]); const m = new T.Mesh(new T.TubeGeometry(c, 26, 0.2, 6), new T.MeshBasicMaterial({ color: 0xc2412a })); m.raycast = () => {}; world.add(m); }
  const pl = new T.Group(); ball(pl, 0.3, C.white, 0, 0, 0, 1, 1, 3); box(pl, 2.6, 0.08, 0.5, C.red, 0, -0.04, 0); box(pl, 0.9, 0.06, 0.3, C.red, 0, 0, -0.8); box(pl, 0.07, 0.5, 0.3, C.red, 0, 0, -0.8); world.add(pl); pl.scale.setScalar(0.9);
  const air = curves.filter(c => c[1]), tot = air.reduce((s, c) => s + c[2] + 14, 0);
  ticks.world.push(t => { let k = (t * 4.5) % tot; for (const [c, , d] of air) { if (k < d + 14) { const u = clamp(k / d, 0, 1); pl.visible = k < d; pl.position.copy(c.getPoint(u)); pl.position.y += 0.35; pl.lookAt(c.getPoint(Math.min(1, u + 0.02)).add(new T.Vector3(0, 0.35, 0))); break; } k -= d + 14; } });
  flock(world, [mx(-73), mz(-45)], 0, 5, 9, ticks.world); flock(world, [mx(-70.5), mz(-30)], 2, 5, 9, ticks.world);
  const bt = build('ship'); bt.scale.setScalar(0.8); bt.children[0].visible = false; world.add(bt); ticks.world.push(bt.userData.tick, t => { const a = t * 0.05; bt.position.set(mx(-58) + Math.cos(a) * 12, 0, mz(-44.5) + Math.sin(a) * 7); bt.rotation.y = -a - Math.PI / 2; });
})();
const LANDS = [['Argentina', -35.8, -65.5], ['Brazil', -14, -49.5], ['Peru', -8.2, -74.6], ['Bolivia', -17.2, -63.6], ['Colombia', 3.6, -71.6], ['Venezuela', 7.6, -65.2], ['Paraguay', -23, -59.2], ['Uruguay', -32.8, -55.8], ['Chile', -27, -70.2], ['Ecuador', -1.8, -77.2]];

/* ---------- a stop, as a toy island ---------- */
const GROUND = {
  jungle: { top: 0x6fae55, rivers: [[[-25.60, -54.18], [-25.70, -54.36], [-25.687, -54.445], [-25.62, -54.5], [-25.5925, -54.593], [-25.70, -54.66], [-25.95, -54.63], [-26.7, -54.6]], [[-25.36, -54.6], [-25.5, -54.61], [-25.5925, -54.593]]], rc: 0x2f7f99, trees: [0, 360, 5, 40, 230, 0x3f9b57] },
  city: { top: 0xd8d3c4, water: [[-52, 43], [-42, 23], [-26, 19], [0, 15.5], [45, 15.5], [85, 17], [118, 18], [140, 25], [150, 43]], wc: 0x2f7f99, blocks: 210, trees: [290, 350, 8, 24, 34, 0x3f9b57] },
  port: { top: 0xb9c77d, water: [[165, 43], [172, 40], [195, 30], [240, 27], [280, 30], [305, 38], [318, 43]], wc: 0x2f7f99, trees: [0, 170, 10, 38, 50, 0x3f9b57], houses: [10, 150, 14, 36, 34] },
  andes: { top: 0xcdb56c, peaks: [215, 345, 26, 40, 34], ice: [[225, 43], [235, 35], [270, 33], [305, 36], [315, 43]], rivers: [[[-48.2, -72.9], [-49.1, -72.86], [-49.325, -72.87], [-49.45, -72.75], [-49.5833, -72.5]]], rc: 0x2f7f99, trees: [200, 330, 8, 26, 70, 0x7ba04a] },
  ice: { top: 0xd3bd78, water: [[285, 43], [285, 25], [262, 23], [250, 14], [270, 10], [320, 7], [20, 8], [60, 15], [75, 43]], wc: 0x2f7f99, ice: [[205, 43], [215, 30], [240, 26], [262, 29], [283, 43]], peaks: [180, 235, 30, 40, 16], trees: [100, 220, 12, 36, 40, 0x7ba04a] },
  steppe: { top: 0xd1bb74, water: [[168, 43], [172, 33], [190, 25], [215, 24], [232, 30], [238, 43]], wc: 0x2f7f99, ice: [[285, 43], [292, 35], [315, 33], [325, 43]], peaks: [325, 370, 33, 40, 14], trees: [60, 200, 10, 38, 55, 0x9aa651] },
  strait: { top: 0xb7b86b, water: [[-10, 43], [-14, 26], [-12, 17], [15, 13], [70, 21], [115, 20], [160, 16], [176, 18], [172, 26], [165, 43]], wc: 0x2f7f99, houses: [235, 340, 7, 18, 40], trees: [190, 345, 14, 39, 80, 0x6c9a45] },
  valley: { top: 0xcfc9a6, blocks: 190, peaks: [25, 130, 32, 40, 30], rivers: [[[-33.36, -70.48], [-33.414, -70.6], [-33.4315, -70.645], [-33.43, -70.69], [-33.45, -70.78]]], rc: 0x2f7f99, trees: [150, 320, 12, 38, 60, 0x4d9a52] }
};
let isle = null;
function makeIsle(s) {
  const g = new T.Group(), cfg = GROUND[s.ground], ps = PLACES.filter(p => p.stop === s.id), dm = Math.max(...ps.map(p => dist(s, p))), RR = clamp(9 + ps.length * 1.15, 15, 33), kr = RR / 33;
  const proj = p => { const d = dist(s, p), b = bearing(s, p) * RAD, r = RR * Math.sqrt(Math.min(6, d / dm)); return [Math.sin(b) * r, -Math.cos(b) * r]; };
  const at = ps.map(p => proj(p)), home = at.map(a => a.slice());
  for (let k = 0; k < 160; k++) { for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) { let dx = at[i][0] - at[j][0], dz = at[i][1] - at[j][1], d = Math.hypot(dx, dz) || 0.01; if (d < 7.7) { const f = (7.7 - d) / d / 2; if (d < 0.1) dx = 0.1; at[i][0] += dx * f; at[i][1] += dz * f; at[j][0] -= dx * f; at[j][1] -= dz * f; } } at.forEach((a, i) => { a[0] += (home[i][0] - a[0]) * 0.02; a[1] += (home[i][1] - a[1]) * 0.02; const r = Math.hypot(a[0], a[1]); if (r > 36) { a[0] *= 36 / r; a[1] *= 36 / r; } }); }
  // the same squeeze for the traveller, nudged like the nearest toys were
  const spot = p => { const a = proj(p); let w = 0, x = 0, z = 0; ps.forEach((q, i) => { const k = 1 / (dist(p, q) + 60) ** 2; w += k; x += (at[i][0] - home[i][0]) * k; z += (at[i][1] - home[i][1]) * k; }); a[0] += x / w; a[1] += z / w; const r = Math.hypot(a[0], a[1]); if (r > 39) { a[0] *= 39 / r; a[1] *= 39 / r; } return a; };
  const base = cyl(g, 42, 41.4, 2.2, 0xf4f1ea, 0, -2.2, 0, 72); cyl(g, 41, 41, 0.3, 0x8f9699, 0, -2.5, 0, 72); cyl(g, 41.4, 41.4, 0.24, cfg.top, 0, -0.14, 0, 72); base.userData.base = 1;
  const polys = [];
  const poly = (pol, c, y) => { const P = pol.map(([b, q]) => { const r = q > 42 ? 41.2 : q * kr; return [Math.sin(b * RAD) * r, -Math.cos(b * RAD) * r]; }); let a = pol[pol.length - 1][0], e = pol[0][0]; while (a < e) a += 360; while (a > e + 360) a -= 360; const n = 20; for (let i = 1; i < n; i++) { const t = (a + (e - a) * i / n) * RAD; P.push([Math.sin(t) * 41.2, -Math.cos(t) * 41.2]); } const m = new T.Mesh(new T.ShapeGeometry(new T.Shape(P.map(([x, z]) => new T.Vector2(x, -z)))), mat(c)); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; g.add(m); polys.push(P); };
  const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  if (cfg.water) poly(cfg.water, cfg.wc, 0.13);
  if (cfg.ice) poly(cfg.ice, 0xe3f4fa, 0.16);
  const riv = []; (cfg.rivers || []).forEach(r => { const c = new T.CatmullRomCurve3(r.map(([lat, lon]) => { const a = proj({ lat, lon }), k = Math.hypot(a[0], a[1]); return new T.Vector3(a[0] * Math.min(1, 40.5 / k), 0, a[1] * Math.min(1, 40.5 / k)); })), q = c.getSpacedPoints(60), V = [], I = []; q.forEach((p, i) => { const n = q[Math.min(60, i + 1)].clone().sub(q[Math.max(0, i - 1)]).normalize(); V.push(p.x - n.z * 1.5, 0.14, p.z + n.x * 1.5, p.x + n.z * 1.5, 0.14, p.z - n.x * 1.5); if (i < 60) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); riv.push(p); }); const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(V, 3)); b.setIndex(I); b.computeVertexNormals(); const M = mat(cfg.rc).clone(); M.side = T.DoubleSide; const m = new T.Mesh(b, M); m.receiveShadow = true; g.add(m); });
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const free = (x, z, r) => !at.some(a => Math.hypot(a[0] - x, a[1] - z) < 2.9 + r) && !polys.some(P => inside(P, x, z)) && !riv.some(p => Math.hypot(p.x - x, p.z - z) < 1.9 + r * 0.5);
  const inst = (geo, c, list) => { if (!list.length) return; const m = new T.InstancedMesh(geo, mat(c), list.length), M = new T.Matrix4(), q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0); list.forEach(([x, y, z, a, b, d, r], i) => { q.setFromAxisAngle(Y, r || 0); M.compose(new T.Vector3(x, y, z), q, new T.Vector3(a, b, d)); m.setMatrixAt(i, M); }); m.castShadow = m.receiveShadow = true; m.raycast = () => {}; g.add(m); };
  const spread = ([b0, b1, r0, r1, n], pad) => { const o = []; for (let i = 0; i < n * 2 && o.length < n; i++) { const b = (b0 + rnd() * (b1 - b0)) * RAD, r = r0 + Math.sqrt(rnd()) * (r1 - r0), x = Math.sin(b) * r, z = -Math.cos(b) * r; if (free(x, z, pad)) o.push([x, z]); } return o; };
  const sph = new T.SphereGeometry(1, 8, 6), cub = new T.BoxGeometry(1, 1, 1), con = new T.ConeGeometry(1, 1, 6), rod = new T.CylinderGeometry(0.16, 0.2, 1, 5);
  if (cfg.trees) { const l = spread(cfg.trees, 0.2).map(([x, z]) => [x, z, 0.45 + rnd() * 0.5]); inst(sph, cfg.trees[5], l.map(([x, z, k]) => [x, k * 1.5 + 0.1, z, k, k * 1.15, k])); inst(rod, C.brown, l.map(([x, z, k]) => [x, k * 0.4, z, k, k, k])); }
  if (cfg.blocks) { const l = []; for (let i = -24; i <= 24; i++) for (let j = -24; j <= 24; j++) { const x = i * 1.62 + (i % 4 ? 0 : 0.3), z = j * 1.62, r = Math.hypot(x, z); if (r < 36 && rnd() < 0.42 - r * 0.005 && free(x, z, 0.5) && l.length < cfg.blocks) l.push([x, z, 0.5 + rnd() * (r < 16 ? 2 : 1)]); } [0xf0eadb, 0xc9bfae, 0xe6cfae].forEach((c, k) => inst(cub, c, l.filter((_, i) => i % 3 === k).map(([x, z, h]) => [x, h / 2 + 0.1, z, 1.15, h, 1.15]))); }
  if (cfg.houses) { const l = spread(cfg.houses, 0.4).map(([x, z]) => [x, z, rnd() * 3]); inst(cub, 0xf2ead9, l.map(([x, z, r]) => [x, 0.45, z, 1, 0.7, 0.85, r])); [0xe4352b, 0x2466b0, 0x2d8f8a].forEach((c, k) => inst(new T.ConeGeometry(0.85, 0.6, 4, 1, false, 0.785), c, l.filter((_, i) => i % 3 === k).map(([x, z, r]) => [x, 1.08, z, 1, 1, 0.9, r]))); }
  if (cfg.peaks) { const keep = polys.splice(0), l = spread(cfg.peaks, 0.6).map(([x, z]) => [x, z, 1.6 + rnd() * 1.6, 3 + rnd() * 4.5]); polys.push(...keep); inst(con, 0x85817f, l.map(([x, z, r, h]) => [x, h / 2, z, r, h, r, x])); inst(new T.ConeGeometry(0.4, 0.4, 6), 0xffffff, l.map(([x, z, r, h]) => [x, h * 0.805, z, r, h, r, x])); }
  ticks.isle = [];
  const toys = ps.map((p, i) => { const m = build(p.model); m.position.set(at[i][0], 0.1, at[i][1]); m.rotation.y = -at[i][0] * 0.006; m.userData.place = p.id; g.add(m); if (m.userData.tick) ticks.isle.push(m.userData.tick); return { p, m, pos: new T.Vector3(at[i][0], -0.2, at[i][1] + 2.6) }; });
  if ('andes ice steppe valley'.includes(s.ground)) { flock(g, [-14, -12], 0, 8, 11, ticks.isle); flock(g, [10, -16], 2.5, 6, 13, ticks.isle); }
  // north arrow on the rim
  const n = new T.Group(); cone(n, 0.9, 2.2, C.red, 0, 0, 0, 3).rotation.x = -Math.PI / 2; n.position.set(0, 0.3, -43.6); g.add(n);
  const fit = () => { const X = at.map(a => a[0]), Z = at.map(a => a[1]), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), asp = innerWidth / innerHeight, t = Math.tan(19 * RAD); return { x: (x0 + x1) / 2, z: (z0 + z1) / 2 + 2, d: clamp(Math.max((x1 - x0 + 7) / (2 * t * asp), (z1 - z0 + 14) / (2 * t * (innerWidth < 820 ? 0.8 : 1))), 52, 138) }; };
  return { s, g, toys, spot, n, fit };
}

/* ---------- camera moves ---------- */
const now = { x: 0, z: 0, d: 120, a: 0, e: 55, up: 0 }, to = { ...now };
const home = () => scene === 'world' ? (innerWidth < innerHeight ? { x: mx(-65), z: mz(-41.8), d: 205, a: 0, e: 62 } : { x: mx(-64), z: mz(-43), d: 215, a: 0, e: 62 }) : { ...isle.fit(), a: 0, e: 49 };
const go = (o, snap) => { Object.assign(to, o); if (snap || calm) Object.assign(now, to); };
const ease = (dt) => { const k = 1 - Math.exp(-dt * 6); for (const i in now) now[i] += (to[i] - now[i]) * k; };
function aim(W, H) {
  const e = now.e * RAD, a = now.a * RAD, y = scene === 'world' ? LAND : 0.5;
  cam.position.set(now.x + Math.sin(a) * Math.cos(e) * now.d, y + Math.sin(e) * now.d, now.z + Math.cos(a) * Math.cos(e) * now.d); cam.lookAt(now.x, y, now.z);
  cam.aspect = W / H; cam.setViewOffset(W, H, 0, now.up, W, H);
}
const lim = () => { if (scene === 'world') { to.x = clamp(to.x, -60, 85); to.z = clamp(to.z, -125, 112); to.d = clamp(to.d, 26, 330); } else { to.x = clamp(to.x, -38, 38); to.z = clamp(to.z, -38, 38); to.d = clamp(to.d, 18, 150); } to.e = clamp(to.e, 20, 85); };
const pads = new Map(); let moved = 0, pinch = null, downT = 0;
const gl = $('gl');
gl.addEventListener('pointerdown', e => { gl.setPointerCapture(e.pointerId); pads.set(e.pointerId, [e.clientX, e.clientY]); if (pads.size === 1) { moved = 0; downT = performance.now(); } pinch = null; });
gl.addEventListener('pointermove', e => {
  const p = pads.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); pads.set(e.pointerId, [e.clientX, e.clientY]);
  if (view === 'lens') { lensDrag(dx, dy); return; }
  if (pads.size === 1) { const k = now.d * 0.0012 * (800 / innerHeight) * 0.75, a = now.a * RAD, dz = dy / Math.sin(now.e * RAD); to.x -= (dx * Math.cos(a) + dz * Math.sin(a)) * k; to.z -= (-dx * Math.sin(a) + dz * Math.cos(a)) * k; }
  else if (pads.size === 2) { const [a, b] = [...pads.values()], n = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), r: Math.atan2(b[1] - a[1], b[0] - a[0]), y: (a[1] + b[1]) / 2 }; if (pinch) { to.d *= pinch.d / n.d; let t = n.r - pinch.r; if (t > Math.PI) t -= TAU; if (t < -Math.PI) t += TAU; to.a += t / RAD; to.e += (n.y - pinch.y) * 0.12; } pinch = n; }
  lim();
});
const up = e => { const one = pads.size === 1; pads.delete(e.pointerId); pinch = null; if (one && e.type === 'pointerup' && moved < 10 && performance.now() - downT < 450) tap(e.clientX, e.clientY); };
gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up);
gl.addEventListener('wheel', e => { e.preventDefault(); if (view === 'lens') return; to.d *= Math.exp(e.deltaY * 0.0012); lim(); }, { passive: false });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('big').hidden) $('big').hidden = true; else if (!$('sheet').hidden) $('sheet').hidden = true; else closeCard(); } const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k && /BODY|CANVAS/.test(document.activeElement.tagName)) { if (view === 'lens') lensDrag(-k[0] * 30, -k[1] * 20); else { to.x += k[0] * now.d * 0.06; to.z += k[1] * now.d * 0.06; lim(); } } });

const acts = [];
function play(g) { if (acts.some(a => a.g === g)) return; acts.push({ g, t: 0, y: g.position.y, r: g.rotation.y }); if (g.userData.calve) g.userData.calve(); }
function stepActs(dt) { for (let i = acts.length - 1; i >= 0; i--) { const a = acts[i], L = a.g.userData.tapLen || (a.g.userData.tap ? 1.8 : 0.9); a.t += dt; const end = a.t >= L; if (a.g.userData.tap) a.g.userData.tap(Math.min(a.t, L)); else { const k = Math.min(1, a.t / L); a.g.position.y = a.y + Math.sin(k * Math.PI) * 2 * a.g.scale.y; a.g.rotation.y = a.r + k * TAU; } if (end) { a.g.position.y = a.y; a.g.rotation.y = a.r; acts.splice(i, 1); } } return acts.length; }
const ray = new T.Raycaster();
function tap(x, y) {
  if (view === 'lens') return; const c = cam, root = scene === 'world' ? world : isle.g;
  ray.setFromCamera(new T.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), c);
  for (const h of ray.intersectObject(root, true)) { let o = h.object; while (o && !o.userData.place && !o.userData.stop && !o.userData.country && !o.userData.wiki && o !== root) o = o.parent; if (!o || o === root) { if (h.object.userData.base) return; continue; }
    const u = o.userData; if (u.place || u.wiki) { play(o); const p = u.wiki || placeOf(u.place); frameToy(o); openPlace(p); } else if (u.stop) { play(o); openStop(u.stop); } else { play(o); toast(u.country); }
    return; }
}
function frameToy(o) { const h = innerHeight; go({ x: o.position.x, z: o.position.z, d: scene === 'world' ? Math.min(to.d, 60) : Math.min(to.d, 46) }); void h; }

/* ---------- moving between continent and stops ---------- */
const meWorld = dot(), meIsle = dot(); meWorld.visible = meIsle.visible = false; meWorld.scale.setScalar(2); meIsle.scale.setScalar(1.25); world.add(meWorld); ticks.world.push(meWorld.userData.tick);
function worldLabels() {
  clearLabs();
  for (const { s, p, m } of worldSpots) { const pos = new T.Vector3(m.position.x, LAND, m.position.z + (s ? 2.6 * m.scale.x : 2.6)); if (s) { const l = label(s.name, 'stop', pos, s.side ? 4 : 6, () => openStop(s.id), '', { id: HERO[s.id], model: s.model }); if (s.lat < -45) { l.right = 1; l.dy = { cht: -12, cal: -3, tdp: 9, puq: 6 }[s.id] || 0; pos.z = m.position.z; } if (s.side) l.when = () => now.d < 90; } else label(p.name, '', pos, 2, () => { play(m); frameToy(m); openPlace(p); }, '', p).when = () => now.d < 240; }
  for (const [n, la, lo] of LANDS) label(n, 'land', new T.Vector3(mx(lo), LAND, mz(la)), 1).when = () => now.d > 62 && now.d < 260;
}
function isleLabels() { clearLabs(); for (const t of isle.toys) { const l = label(t.p.name, '', t.pos, 3, () => { play(t.m); frameToy(t.m); openPlace(t.p); }, '', t.p); l.id = t.p.id; } }
function swap(fn) { if (calm) { fn(); return; } $('veil').classList.add('on'); setTimeout(() => { fn(); $('veil').classList.remove('on'); }, 290); }
function openStop(id, quiet) {
  const s = stopOf(id); if (view !== 'map') setView('map'); if (stop === s && scene === 'isle') { go(home()); return; }
  closeCard(); stop = s; S.stop = id; save(); rail();
  const w = worldSpots.find(o => o.s === s); if (scene === 'world') go({ x: w.m.position.x, z: w.m.position.z, d: 30 });
  swap(() => { if (isle) { SC.remove(isle.g); isle.g.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); } isle = makeIsle(s); SC.add(isle.g); meIsle.parent?.remove(meIsle); isle.g.add(meIsle); scene = 'isle'; world.visible = false; Object.assign(now, home(), { d: home().d * 1.35, a: -24 }); go(home()); R.shadowMap.needsUpdate = true; isleLabels(); heads(); puck(); if (!quiet && !me) intro(s); });
}
function openWorld() { closeCard(); stop = null; rail(); if (scene === 'world') { go(home()); heads(); return; } swap(() => { scene = 'world'; world.visible = true; if (isle) { SC.remove(isle.g); isle = null; } Object.assign(now, home(), { d: 70 }); go(home()); worldLabels(); heads(); puck(); }); }
function puck() {
  if (me) { meWorld.visible = true; meWorld.position.set(mx(me.lon), LAND + 1.5, mz(me.lat)); if (isle) { const near = dist(me, isle.s) < 160000; meIsle.visible = near; if (near) { const a = isle.spot(me); meIsle.position.set(a[0], 1.6, a[1] + 1.4); } } }
  else meWorld.visible = meIsle.visible = false;
}

/* ---------- header and rail ---------- */
function rail() {
  const t = PLAN.find(p => p[0] === today());
  $('rail').replaceChildren(...[{ name: 'Whole route' }, ...STOPS].map(s => { const b = document.createElement('button'); b.textContent = s.name + (t && t[1] === s.id ? ' (today)' : ''); b.className = (s.side ? 'side ' : '') + ((stop?.id || undefined) === s.id ? 'on' : ''); b.onclick = () => s.id ? openStop(s.id) : openWorld(); return b; }));
  const on = $('rail').querySelector('.on'); if (on) $('rail').scrollTo({ left: on.offsetLeft - innerWidth / 2 + on.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth' });
}
const PTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function heads() {
  if (view === 'lens') return;
  const t = PLAN.find(p => p[0] === today());
  $('title').textContent = stop ? stop.name : 'Rumbo Sur'; $('title').style.fontSize = stop && stop.name.length > 13 ? '23px' : '';
  $('sub').textContent = t && (!stop || stop.id === t[1]) ? 'Today: ' + t[2] : stop ? (me && dist(me, stop) > 60000 ? `${stop.country}, ${fmt(dist(me, stop))} from you` : stop.country + ', not to scale') : 'Argentina, Uruguay and Chile';
}

/* ---------- cards ---------- */
let cur = null, factAt = 0, lastTouch = 0;
let tr;
const pics = {};
function pic(kind) {
  if (no3d) return ''; if (pics[kind]) return pics[kind];
  try {
    if (!tr) { const c = document.createElement('canvas'); tr = { r: new T.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true }), s: new T.Scene(), c: new T.PerspectiveCamera(26, 1, 0.1, 100) }; tr.r.setSize(240, 240, false); const k = new T.DirectionalLight(0xfff3dc, 2.4); k.position.set(-3, 6, 5); tr.s.add(new T.HemisphereLight(0xffffff, 0x9fb8b0, 2), k); }
    const m = build(kind), b = new T.Box3().setFromObject(m), ce = b.getCenter(new T.Vector3()), r = b.getBoundingSphere(new T.Sphere()).radius; tr.s.add(m); m.userData.tick?.(0.6);
    tr.c.position.set(ce.x + r * 1.9, ce.y + r * 1.7, ce.z + r * 3.4); tr.c.lookAt(ce); tr.r.render(tr.s, tr.c); tr.s.remove(m); return pics[kind] = tr.r.domElement.toDataURL('image/png');
  } catch { return pics[kind] = ''; }
}
const btn = (t, icon, fn, id) => { const b = document.createElement('button'); if (icon) b.innerHTML = `<svg class="i"><use href="#${icon}"/></svg>`; b.append(t); if (id) b.id = id; b.onclick = fn; return b; };
function paint(o) { // {title, where, fact, look, acts, p: whose photo, near}
  $('name').textContent = o.title; $('wheret').textContent = o.where || ''; $('where').hidden = !o.where; $('fact').textContent = o.fact; $('look').hidden = !o.look;
  if (o.look) { const b = document.createElement('b'); b.textContent = 'Look for: '; $('look').replaceChildren(b, o.look); }
  $('hero').hidden = !o.p; const c = $('credit'); c.replaceChildren();
  if (o.p) { const f = setPhoto($('pic'), o.p); $('pic').alt = o.p.name || o.title; if (f?.page) { const l = document.createElement('a'); l.href = f.page; l.target = '_blank'; l.rel = 'noopener'; l.textContent = f.by ? `Photo: ${f.by}, ${f.licence}` : 'Photo: Wikimedia Commons'; c.append(l); } }
  $('card').classList.toggle('near', !!o.near); $('acts').replaceChildren(...o.acts);
  if ($('card').hidden) { $('card').hidden = false; $('card').classList.remove('in'); void $('card').offsetWidth; $('card').classList.add('in'); }
  $('card').scrollTop = 0;
}
$('pic').onclick = () => { if ($('pic').classList.contains('model')) return; const b = $('big'); b.children[0].src = $('pic').src; b.children[0].alt = $('pic').alt; b.children[1].replaceChildren(...[...$('credit').childNodes].map(n => n.cloneNode(true))); b.hidden = false; b.children[2].focus(); };
$('big').onclick = e => { if (e.target.tagName !== 'A') $('big').hidden = true; };
function whereText(p) { const from = me; if (!from) return p.stop ? stopOf(p.stop).country : 'South America'; const d = dist(from, p); if (d < 25) return 'You are here'; return `${fmt(d)} ${wind(bearing(from, p))}${p.approx ? ', roughly' : ''}`; }
const day = ts => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function openPlace(p, near) {
  if (cur !== p) { factAt = p.facts.length > 1 ? (S.seen[p.id] || 0) % p.facts.length : 0; } cur = p; S.seen[p.id] = factAt + 1; save();
  labs.forEach(l => { if (l.id) { const on = l.id === p.id; l.el.classList.toggle('sel', on); l.pr = on ? 9 : 3; } });
  const d = me ? dist(me, p) : null, a = [];
  if (p.facts.length > 1) a.push(btn(`Next ${factAt + 1}/${p.facts.length}`, 'more', () => { lastTouch = Date.now(); held = performance.now() + 9000; factAt = (factAt + 1) % p.facts.length; openPlace(p, near); hush(); }, 'next'));
  a.push(btn('Listen', 'say', () => speak(p.name + '. ' + p.facts[factAt] + (p.look ? ' Look for: ' + p.look : ''))));
  if (view === 'map') a.push(btn('Point', 'compass', () => setView('lens', p)));
  if (!p.wiki) { const v = btn(S.stamps[p.id] ? 'Visited' : 'Mark visited', 'check', () => { if (!S.stamps[p.id]) stamp(p); else { delete S.stamps[p.id]; save(); } openPlace(p, near); }); if (S.stamps[p.id]) v.className = 'done'; a.push(v); }
  if (!me?.live && view === 'map' && !p.wiki) a.push(btn('Stand here', 'stand', () => { stopDemo(); me = { lat: p.lat, lon: p.lon, here: p.name }; puck(); liveText(); toast('Standing at ' + p.name); openPlace(p); }));
  if (p.url) a.push(btn('Wikipedia', 'link', () => { const l = document.createElement('a'); l.href = p.url; l.target = '_blank'; l.rel = 'noopener'; l.click(); }));
  paint({ title: p.name, where: near && d > 25 ? `${fmt(d)} ${wind(bearing(me, p))} of you` : whereText(p), fact: p.facts[factAt], look: p.look, p, acts: a, near });
}
function say(title, text, p, more) { cur = null; paint({ title, fact: text, p, acts: [...(more || []), btn('Listen', 'say', () => speak(text))] }); }
function roadCard(k, title) { const l = ROAD[k], i = (S.seen['r-' + k] || 0) % l.length; S.seen['r-' + k] = i + 1; save(); const s = stopOf(k); say(title || (k === 'air' ? 'From the window' : 'Around ' + s.name), l[i], placeOf(HERO[k]), [btn('Next', 'more', () => { lastTouch = Date.now(); roadCard(k, title); }, 'next')]); return l[i]; }
function intro(s) { roadCard(s.id); }
function closeCard() { $('card').hidden = true; cur = null; hush(); labs.forEach(l => { if (l.id) { l.el.classList.remove('sel'); l.pr = 3; } }); }
$('close').onclick = () => { held = performance.now() + 2500; closeCard(); };
$('card').addEventListener('pointerdown', () => { lastTouch = Date.now(); held = performance.now() + 9000; });

/* ---------- voice, chime, stamps ---------- */
let tts = null, sample = null, ac;
if (window.claude?.use) { claude.use('tts').then(t => { tts = t; }).catch(() => {}); claude.use('sample').then(async s => { if (s && (await s.limits()).images) { sample = s; $('snap').hidden = false; } }).catch(() => {}); }
function speak(t) { hush(); if (tts) { tts.speak(t.slice(0, 1900), { language: 'en' }).catch(() => {}); return; } if (self.speechSynthesis) { const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 0.98; speechSynthesis.speak(u); } else toast('No voice on this device'); }
function hush() { try { tts?.stop(); } catch { /* not speaking */ } self.speechSynthesis?.cancel(); }
function chime(n = [659, 880]) { try { ac = ac || new AudioContext(); ac.resume(); n.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.13; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.55); }); } catch { /* silent is fine */ } }
const buzz = p => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
function stamp(p) { if (S.stamps[p.id]) return; S.stamps[p.id] = Date.now(); save(); chime([523, 659, 784, 1047]); buzz([40, 60, 90]); toast(`Visited: ${p.name}`, 2200); const t = isle?.toys.find(o => o.p === p); if (t) play(t.m); }

/* ---------- live guide ---------- */
let later = null, watch = null, wake = null, lastTell = 0, lastRoad = null, first = true, demo = null, lastWiki = null;
function liveText() { const b = $('live'); b.className = me?.live ? 'on' : demo ? 'demo' : ''; $('livet').textContent = me?.live ? 'Live' : demo ? 'Stop demo' : watch !== null ? 'Finding you' : 'Start live guide'; }
async function lock() { try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && watch !== null) lock(); });
function startLive() {
  stopDemo(); if (BOXED || !navigator.geolocation) { guideSheet(); return; }
  if (!isSecureContext) { guideSheet('This page needs a secure https address before the phone will share GPS, camera or compass.'); return; }
  first = true; lock(); chime([660]);
  watch = navigator.geolocation.watchPosition(g => {
    const c = g.coords, q = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, live: true, t: g.timestamp, speed: c.speed };
    if (q.speed == null && me?.live) { const dt = (q.t - me.t) / 1000; q.speed = dt > 1 ? dist(me, q) / dt : me.speed || 0; }
    moveTo(q);
  }, e => {
    if (e.code === 1) { stopLive(); guideSheet('Location is blocked for this site. Allow it in the browser’s site settings, then start again.'); } else if (!me?.live) toast('Still looking for GPS. Step outside if you can.', 2600);
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  liveText();
}
function stopLive() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; me = null; wake?.release?.(); wake = null; puck(); liveText(); heads(); }
function moveTo(q) {
  const was = me; me = q; puck(); liveText();
  if (first) { first = false; lastRoad = { lat: q.lat, lon: q.lon, t: Date.now() }; const n = nearestStop(q); if (n.d < 120000 && view === 'map' && stop !== n.s) openStop(n.s.id, true); else if (n.d >= 120000 && view === 'map') { if (scene === 'isle') openWorld(); go({ x: mx(q.lon), z: mz(q.lat), d: 60 }); } if (view !== 'map' && n.d < 120000) later = n.s.id; setTimeout(() => tell(true), 900); } else tell();
  if (cur && !$('card').hidden) { $('wheret').textContent = whereText(cur); }
  if (!was || dist(was, q) > 15) pinsDirty = true;
  heads(); lookup();
}
// Decides whether to interrupt with something interesting
function tell(force) {
  if (!me || view === 'stamps' || game || !$('sheet').hidden) return;
  const t = Date.now(), reading = !$('card').hidden && t - lastTouch < 14000; if (!force && (reading || t - lastTell < (me.demo ? 2500 : 22000))) return;
  const all = [...PLACES, ...wiki].map(p => ({ p, d: dist(me, p) })).filter(o => o.d < o.p.r && (me.acc || 0) < Math.max(o.p.r * 1.5, 250) && !(t - (S.told[o.p.id] || 0) < (me.demo ? 60e3 : 12 * 3600e3)) && !(me.demo && demo?.said.has(o.p.id))).sort((a, b) => a.d / a.p.r - b.d / b.p.r);
  if (all.length) { const { p } = all[0]; lastTell = t; if (me.live) { S.told[p.id] = t; save(); if (!p.wiki) stamp(p); } else demo?.said.add(p.id); announce(() => { if (isle) { const o = isle.toys.find(k => k.p === p); if (o && view === 'map') { play(o.m); frameToy(o.m); } } openPlace(p, true); return p.name + '. ' + p.facts[factAt]; }); return; }
  if (me.demo) return;
  const air = me.speed > 75, car = me.speed > 8, gap = air ? 8 * 60e3 : car ? 5 * 60e3 : 1e12;
  if (force || t - lastRoad.t > gap) { const n = nearestStop(me); lastRoad = { t }; lastTell = t; if (air) announce(() => roadCard('air')); else if (n.d < 400000) announce(() => roadCard(n.s.id, n.d < 15000 ? 'You are in ' + n.s.name : 'On the road')); else if (force) announce(() => { const c = PLACES.map(p => ({ p, d: dist(me, p) })).sort((a, b) => a.d - b.d)[0]; say('You are on the map', `The closest place I know is ${c.p.name}, ${fmt(c.d)} to the ${wind(bearing(me, c.p))}. Leave this open and I will speak up as you get near things.`); return ''; }); }
}
function announce(fn) { if (view === 'lens') { held = performance.now() + 7000; } const t = fn(); chime(); buzz(60); if (S.opt.speak && t) speak(t); }
// Anything else around you, from Wikipedia. Needs signal; results are kept for later.
try { wiki = JSON.parse(localStorage.getItem(KEY + '-wiki') || '[]'); } catch { wiki = []; }
async function lookup() {
  if (!S.opt.wiki || !me?.live || BOXED || me.speed > 60 || navigator.onLine === false) return; if (lastWiki && (dist(lastWiki, me) < 400 || Date.now() - lastWiki.t < 20000)) return; lastWiki = { lat: me.lat, lon: me.lon, t: Date.now() };
  try {
    const u = `https://en.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${me.lat.toFixed(3)}%7C${me.lon.toFixed(3)}&ggsradius=6000&ggslimit=20&prop=coordinates%7Cextracts%7Cinfo%7Cpageimages&piprop=thumbnail%7Cname&pithumbsize=500&pilimit=20&inprop=url&exintro=1&explaintext=1&exsentences=3&exlimit=20&colimit=20&format=json&formatversion=2&origin=*`;
    const j = await (await fetch(u)).json(), got = (j.query?.pages || []).filter(p => p.coordinates && p.extract?.length > 60).map(p => ({ id: 'w' + p.pageid, wiki: true, name: p.title, lat: p.coordinates[0].lat, lon: p.coordinates[0].lon, r: 130, model: 'monument', facts: [p.extract.length > 420 ? p.extract.slice(0, 417).replace(/\s\S*$/, '') + '…' : p.extract], look: '', url: p.canonicalurl || p.fullurl, img: p.thumbnail?.source, imgPage: p.pageimage && 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(p.pageimage) })).filter(p => !PLACES.some(q => q.name === p.name || dist(p, q) < 90));
    const m = new Map([...wiki, ...got].map(p => [p.id, p])); wiki = [...m.values()].slice(-160); pinsDirty = true; try { localStorage.setItem(KEY + '-wiki', JSON.stringify(wiki)); } catch { /* full */ }
  } catch { /* offline: built-in places still work */ }
}
function startDemo() {
  stopLive(); const s = stop || defStop(); if (view !== 'map') setView('map'); const run = () => {
    const left = isle.toys.map(t => t.p).slice(), seq = [left.shift()]; while (left.length) { const c = seq[seq.length - 1]; left.sort((a, b) => dist(c, a) - dist(c, b)); seq.push(left.shift()); }
    demo = { seq, i: 0, k: 0, said: new Set(), hold: 0 }; me = { lat: seq[0].lat + 0.004, lon: seq[0].lon + 0.004, demo: true, speed: 1 }; $('card').hidden = true; lastTell = 0; lastTouch = 0; liveText(); puck();
  };
  if (stop === s && isle) run(); else { openStop(s.id, true); setTimeout(run, calm ? 30 : 420); }
}
function stopDemo() { if (!demo) return; demo = null; me = null; puck(); liveText(); heads(); }
function stepDemo(dt) {
  if (!demo || view === 'stamps') return; const reading = !$('card').hidden && Date.now() - lastTouch < 9000; if (reading) return; if (demo.hold > 0) { demo.hold -= dt; return; }
  const b = demo.seq[demo.i]; if (!b) { stopDemo(); say('That was the demo', 'With live guide on, your own GPS does the walking. Cards pop up by themselves when you get close.'); return; }
  const d = dist(me, b), st = Math.max(d, 400) * dt * 0.9, k = Math.min(1, st / Math.max(d, 1)); me.lat += (b.lat - me.lat) * k; me.lon += (b.lon - me.lon) * k; puck(); pinsDirty = true; const n = demo.said.size; if (d < b.r) tell(); if (demo.said.size > n) demo.hold = 5.5; if (d < 12) { demo.i++; }
}
$('live').onclick = () => demo ? stopDemo() : watch !== null || me?.live ? guideSheet() : BOXED ? guideSheet() : startLive();

/* ---------- sheet ---------- */
function guideSheet(msg) {
  const b = $('sheetin'); b.replaceChildren(); const h = document.createElement('h2'), p = document.createElement('p'); const on = watch !== null;
  h.textContent = on ? 'Live guide is on' : 'Live guide'; p.textContent = msg || (BOXED ? 'GPS, camera and compass are blocked inside Claude. They switch on when this app is opened from its own web address. Until then, take the demo walk to see how it behaves, or tap any place and choose “Stand here”.' : on ? 'Keep this screen open, and facts will pop up as you move. The browser pauses GPS when the phone is locked or you switch apps.' : 'Your position stays on this phone.');
  b.append(h, p);
  const opt = (k, t) => { const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'checkbox'; i.id = 'opt-' + k; i.checked = S.opt[k]; i.onchange = () => { S.opt[k] = i.checked; save(); if (k === 'speak' && i.checked) speak('I will read new facts aloud.'); }; s.textContent = t; l.append(i, s); b.append(l); };
  opt('speak', 'Read new facts aloud'); if (!BOXED) opt('wiki', 'Also look up places around me on Wikipedia (sends it my rough location)');
  const add = (t, fn, c) => { const x = document.createElement('button'); x.textContent = t; x.className = c || ''; x.onclick = () => { $('sheet').hidden = true; fn(); }; b.append(x); return x; };
  if (!on && !BOXED && !msg) add('Start', startLive, 'go');
  if (!BOXED && 'caches' in self) { const x = document.createElement('button'); x.textContent = S.saved ? 'Photos are saved for offline use' : 'Save all photos for offline use (about 15 MB)'; x.onclick = () => keepPhotos(x); b.append(x); }
  add(`Take a demo walk in ${(stop || defStop()).name}`, startDemo, BOXED ? 'go' : '');
  if (on) add('Turn live guide off', stopLive); add('Close', () => {}); if (window.claude?.use) b.append(document.createElement('claude-share')); $('sheet').hidden = false; b.querySelector('button').focus({ preventScroll: true });
}
async function keepPhotos(x) {
  const q = PLACES.flatMap(p => [photo(p.id, true).src, ...(p.stop ? [photo(p.id).src] : [])]), n = q.length; let done = 0, bad = 0; x.disabled = true;
  try { navigator.storage?.persist?.(); const c = await caches.open('rumbo-photos'); const work = async () => { while (q.length) { const u = q.shift(); try { for (let k = 0; !await c.match(u); k++) { const r = await fetch(u, { mode: 'cors' }).catch(() => null); if (r?.ok) { await c.put(u, r); break; } if (k > 4) throw 0; await new Promise(z => setTimeout(z, 1500 * 2 ** k)); } } catch { bad++; } x.textContent = `Saving photos: ${++done} of ${n}`; } }; await Promise.all([work(), work()]); } catch { bad = n; }
  x.disabled = false; S.saved = bad === 0; save(); x.textContent = bad === 0 ? 'Photos are saved for offline use' : `${n - bad} of ${n} photos saved. Tap to try the rest again`;
}
$('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').hidden = true; };

/* ---------- lens ---------- */
const AR = new T.Scene(), eye = new T.PerspectiveCamera(62, 1, 0.1, 200), pins = new T.Group(), back = new T.Group(); AR.add(new T.HemisphereLight(0xffffff, 0xa9bdb6, 2.2), pins, back);
{ const k = new T.DirectionalLight(0xfff3dc, 2); k.position.set(-4, 9, 4); AR.add(k);
  const skyG = new T.SphereGeometry(90, 24, 16), col = [], a = new T.Color(0x6d97a8), b = new T.Color(0xe6ebe6), pa = skyG.attributes.position; for (let i = 0; i < pa.count; i++) { const c = b.clone().lerp(a, clamp(pa.getY(i) / 60, 0, 1)); col.push(c.r, c.g, c.b); } skyG.setAttribute('color', new T.Float32BufferAttribute(col, 3)); const sk = new T.Mesh(skyG, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })); sk.raycast = () => {}; back.add(sk);
  const gr = new T.Mesh(new T.CircleGeometry(88, 40), new T.MeshLambertMaterial({ color: 0xb9b196 })); gr.rotation.x = -Math.PI / 2; gr.position.y = -2.2; gr.raycast = () => {}; back.add(gr);
  let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 46; i++) { const t = i / 46 * TAU + rnd() * 0.1, west = Math.max(0, -Math.sin(t)), h = 3 + rnd() * 4 + west * 12; const m = cone(back, 4 + rnd() * 4, h, west > 0.4 ? 0x7d8a94 : 0x8a9a80, Math.sin(t) * 74, -2.2, -Math.cos(t) * 74, 6); m.raycast = () => {}; if (west > 0.5) { const s = cone(back, 2, h * 0.3, C.snow, Math.sin(t) * 73, h * 0.72 - 2.2, -Math.cos(t) * 73, 6); s.raycast = () => {}; } } }
let held = 0, focusPin = null, pinsDirty = true, range = null, yaw = 0, pitch = 4, calib = 0, ori = null, oriT = 0, pinList = [], game = null, stream = null, trueHeading = 0, noCompass = false;
const qT = new T.Quaternion(), eu = new T.Euler(), qX = new T.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), qZ = new T.Quaternion(), zee = new T.Vector3(0, 0, 1);
const standing = () => me || (() => { const s = stop || defStop(), p = PLACES.find(q => q.stop === s.id); return { lat: p.lat, lon: p.lon, here: p.name, guess: true }; })();
let iosOff = null;
function onOri(e) {
  if (e.alpha == null) return; if (e.type === 'deviceorientation' && ori?.abs) return;
  let al = e.alpha, abs = e.type === 'deviceorientationabsolute' || e.absolute;
  if (e.webkitCompassHeading != null) { const o = ((360 - e.webkitCompassHeading) - e.alpha + 540) % 360 - 180; iosOff = iosOff == null ? o : iosOff + turn(iosOff, o) * 0.06; al += iosOff; abs = true; }
  ori = { a: al, b: e.beta, g: e.gamma, abs }; oriT = performance.now(); noCompass = !abs;
}
const lensDrag = (dx, dy) => { const k = eye.fov / innerHeight; if (ori && performance.now() - oriT < 1500) calib = turn(0, calib - dx * k); else { yaw = (yaw - dx * k + 360) % 360; pitch = clamp(pitch + dy * k, -35, 50); } };
async function camOn() {
  if (BOXED || !navigator.mediaDevices?.getUserMedia) return false;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); if (view !== 'lens') { camOff(); return false; } $('cam').srcObject = stream; $('cam').hidden = false; await $('cam').play(); return true; } catch (e) { toast(e.name === 'NotAllowedError' ? 'Camera is blocked. Showing a drawn landscape instead.' : 'No camera found', 2600); return false; }
}
function camOff() { stream?.getTracks().forEach(t => t.stop()); stream = null; $('cam').hidden = true; $('cam').srcObject = null; }
async function lensOn(target) {
  clearLabs(); pinsDirty = true; focusPin = null; held = 0; $('photo').hidden = true; back.visible = true; SC.visible = true;
  const at = standing(); if (target) { yaw = bearing(at, target); pitch = 4; range = dist(at, target) < 3000 ? 3 : dist(at, target) < 80000 && target.stop ? 80 : 0; if (!pinsFor(range).some(o => o.p === target)) range = 0; } else if (range === null) range = [3, 80].find(r => pinsFor(r).length > 2) ?? 0;
  setRange(range); if (!target) { const f = pinsFor(range)[0]; if (f && !ori) yaw = f.b; }
  if (!BOXED) { try { if (self.DeviceOrientationEvent?.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch { /* drag still works */ } addEventListener('deviceorientationabsolute', onOri); addEventListener('deviceorientation', onOri); if (await camOn()) back.visible = false; if (!me && watch === null) startLive(); setTimeout(() => { if (view === 'lens' && !ori) toast('No compass signal. Drag to look around.', 2400); else if (view === 'lens' && noCompass) toast('No north reading. Drag sideways to line the pins up.', 3000); }, 2500); }
}
function lensOff() { camOff(); removeEventListener('deviceorientationabsolute', onOri); removeEventListener('deviceorientation', onOri); ori = null; iosOff = null; endGame(); }
function pinsFor(r) { const at = standing(), far = r === 0, src = far ? [...icons, ...STOPS.filter(s => !s.side).map(s => ({ ...PLACES.find(p => p.stop === s.id && (p.model === s.model || p.id === s.id)) || PLACES.find(p => p.stop === s.id), _s: s }))].map(p => p._s ? placeOf(p.id) : p) : [...PLACES, ...wiki]; const o = src.map(p => ({ p, d: dist(at, p), b: bearing(at, p) })).filter(x => x.d > 28 && (far ? x.d > 30000 : x.d < r * 1000)).sort((a, b) => a.d - b.d); return far ? o : o.slice(0, 12); }
function setRange(r) { range = r; pinsDirty = true; focusPin = null; document.querySelectorAll('#range button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.r === r)); }
document.querySelectorAll('#range button').forEach(b => { b.onclick = () => { setRange(+b.dataset.r); if (!pinsFor(range).length) toast('Nothing known within ' + b.textContent, 1800); }; });
const poles = new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }), foot = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: T.DoubleSide }), footG = new T.RingGeometry(0.16, 0.24, 24);
function layPins() {
  pinsDirty = false; clearLabs(); pins.traverse(o => { if (o.isLine) o.geometry.dispose(); }); pins.clear(); const rows = []; pinList = (game ? (game.done ? [game.o] : []) : pinsFor(range)).map((o, i) => {
    let lv = 0; while (rows.some(r => r[1] === lv && Math.abs(turn(r[0], o.b)) < 11)) lv++; rows.push([o.b, lv]); const x = Math.sin(o.b * RAD) * 13, z = -Math.cos(o.b * RAD) * 13, y = lv * 2.9, m = new T.Group();
    m.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(x, -2.1, z), new T.Vector3(x, y, z)]), poles)); const f = new T.Mesh(footG, foot); f.rotation.x = -Math.PI / 2; f.position.set(x, -2.1, z); m.add(f); pins.add(m);
    const l = label(o.p.name, 'pin', new T.Vector3(x, y, z), 8 - i * 0.1, () => { focusPin = o.p; held = performance.now() + 9000; openPlace(o.p); }, fmt(o.d), o.p); l.mid = () => l.el.classList.contains('sel') ? 48 : 37; l.when = () => lv < 3 || o.p === focusPin;
    return { ...o, m, l, lv, f: 0, rest: new T.Vector3(x, y, z), front: new T.Vector3(x * 0.8, 0, z * 0.8) };
  });
  PTS.forEach((t, i) => { const b = i * 45 * RAD; label(t, 'card', new T.Vector3(Math.sin(b) * 30, -4.6, -Math.cos(b) * 30), 7.5 - (i % 2) * 7); });
  const lg = Math.max(1, ...pinList.map(o => Math.log10(o.d))), sm = Math.min(...pinList.map(o => Math.log10(o.d)), lg - 0.5); $('dots').innerHTML = pinList.map(o => { const r = 12 + 30 * (Math.log10(o.d) - sm) / (lg - sm); return `<circle cx="${(Math.sin(o.b * RAD) * r).toFixed(1)}" cy="${(-Math.cos(o.b * RAD) * r).toFixed(1)}" r="3.200" fill="#fff"/>`; }).join('') + '<path d="M0-47l4 8h-8Z" fill="#fff"/>';
}
const fw = new T.Vector3();
function lensFrame(W, H, t) {
  if (pinsDirty && performance.now() > held - 6000) layPins();
  const live = ori && performance.now() - oriT < 1500; eye.aspect = W / H; eye.fov = W < H ? 62 : 42; $('cam').hidden || (eye.fov = W < H ? 64 : 40);
  if (live) { const at = standing(), al = (ori.a - declination(at.lat, at.lon) - calib) * RAD, so = (screen.orientation?.angle ?? self.orientation ?? 0) * RAD; eu.set(ori.b * RAD, al, -ori.g * RAD, 'YXZ'); qT.setFromEuler(eu).multiply(qX).multiply(qZ.setFromAxisAngle(zee, -so)); eye.quaternion.slerp(qT, 0.22); }
  else { eu.set(pitch * RAD, -yaw * RAD, 0, 'YXZ'); qT.setFromEuler(eu); eye.quaternion.slerp(qT, calm ? 1 : 0.35); }
  eye.setViewOffset(W, H, 0, H * 0.1, W, H); // puts straight ahead on the reticle, above the card
  eye.updateMatrixWorld(); fw.set(0, 0, -1).applyQuaternion(eye.quaternion); trueHeading = (Math.atan2(fw.x, -fw.z) / RAD + 360) % 360;
  const tilt = Math.asin(clamp(fw.y, -1, 1)) / RAD; let best = null, bd = 11; for (const o of pinList) { const a = Math.abs(turn(trueHeading, o.b)) + Math.abs(Math.atan2(o.rest.y, 13) / RAD - tilt) * 0.12; if (a < bd) { bd = a; best = o; } } // direction counts most, height breaks ties
  $('reticle').classList.toggle('hit', !!best);
  if (best && !game && performance.now() > held && focusPin !== best.p) { focusPin = best.p; buzz(15); openPlace(best.p); }
  for (const o of pinList) { const on = o.p === focusPin; if (o.on !== on) { o.on = on; o.l.el.classList.toggle('sel', on); o.l.w = 0; } o.l.pr = on ? 9 : 5 - o.d / 1e9; o.f += ((on ? 1 : 0) - o.f) * (calm ? 1 : 0.16); o.m.visible = o.lv < 3 && !on; o.l.pos.lerpVectors(o.rest, o.front, o.f); }
  $('dots').setAttribute('transform', `rotate(${(-trueHeading).toFixed(1)})`);
  const at = standing(); $('title').style.fontSize = ''; $('title').textContent = `${PTS[Math.round(trueHeading / 45) % 8]} ${Math.round(trueHeading) % 360}°`;
  const st = game ? 'No pins, no cheating' : at.live ? `GPS good to ${fmt(at.acc || 10)}` : at.demo ? 'Demo walk' : `Standing at ${at.here}`; if ($('sub').textContent !== st) $('sub').textContent = st;
  R.render(AR, eye); drawLabels(eye, W, H);
}
/* which way? */
function gameRound() { const at = standing(), pool = pinsFor(0).filter(o => o.d > 150000 && o.p.id !== game?.o.p.id), o = pool[Math.random() * pool.length | 0]; game = { o, done: false, n: game?.n || 0, sum: game?.sum || 0 }; void at; closeCard(); pinsDirty = true; held = 0; $('game').hidden = false; $('gq').textContent = `Which way is ${o.p.name}?`; $('gt').textContent = `It is ${fmt(o.d)} from here. Point at it, then lock it in.`; $('gb').replaceChildren(btn('That way', 0, gameLock, 'next'), btn('Stop', 0, () => { endGame(); })); $('gb').firstChild.className = 'go'; $('gb').lastChild.className = 'alt'; }
function gameLock() { const off = Math.round(Math.abs(turn(trueHeading, game.o.b))); game.done = true; game.n++; game.sum += off; pinsDirty = true; $('gq').textContent = off <= 8 ? `Spot on, ${off}° off` : off <= 25 ? `Close, ${off}° off` : off <= 70 ? `${off}° off` : `${off}° off. Magellan got lost too.`; $('gt').textContent = `${game.o.p.name} is to the ${wind(game.o.b)}. ${game.n > 1 ? `Average after ${game.n} tries: ${Math.round(game.sum / game.n)}°.` : game.o.p.facts[0]}`; $('gb').firstChild.replaceWith(btn('Next one', 0, gameRound, 'next')); $('gb').firstChild.className = 'go'; if (off <= 25) { chime([523, 659, 784]); buzz([30, 40, 60]); } if (!ori) yaw = game.o.b; }
function endGame() { game = null; $('game').hidden = true; pinsDirty = true; }
$('guess').onclick = () => { setRange(0); gameRound(); };
/* ask Claude about a photo (only offered inside Claude) */
$('snap').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0]; $('file').value = ''; if (!f || !sample) return; held = performance.now() + 6e5; focusPin = null;
  try {
    const im = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); $('photo').src = c.toDataURL('image/jpeg', 0.85); $('photo').hidden = false; back.visible = false; pins.visible = false; clearLabs(); pinList = []; pinsDirty = false;
    const done = btn('Back to lens', 'lensi', () => { $('photo').hidden = true; back.visible = true; pins.visible = true; held = 0; pinsDirty = true; closeCard(); }, 'next'); const at = standing(); say('Looking at your photo', 'One moment.', null, [done]);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)), s = nearestStop(at).s;
    const a = await sample(`A family with children aged 6 to 13 is travelling in South America, probably near ${s.name}, ${s.country}. Their photo is attached. Identify the landmark, landscape, animal, plant, sign or object that matters most in it. Do not identify people. If you are not sure, say so and give your best guess with the reason. Reply in plain text with no markdown: line 1 is only the name of the thing (under 40 characters). Then at most 70 words with two surprising, accurate facts, and one detail to look for.`, { images: [blob], onText: ({ text }) => { const [h, ...b] = text.split('\n'); $('name').textContent = h.slice(0, 60); $('fact').textContent = b.join(' ').trim() || 'One moment.'; } });
    const [h, ...b] = a.text.trim().split('\n'), body = b.join(' ').trim(); $('name').textContent = h.slice(0, 60); $('fact').textContent = body; $('acts').replaceChildren(done, btn('Listen', 'say', () => speak(h + '. ' + body)));
  } catch (e) { $('name').textContent = 'No answer this time'; $('fact').textContent = e?.code === 'rate_limited' ? 'Too many questions in a row. Wait a minute and try again.' : e?.code === 'not_granted' ? 'Claude was not allowed to look at the photo. Allow it when asked, then try again.' : 'The photo could not be read. Try another one.'; }
};

/* ---------- places ---------- */
function show(q) { setView('map'); const near = q.stop ? stop?.id === q.stop && isle : scene === 'world', wait = near ? 0 : calm ? 30 : 420; if (!near) { if (q.stop) openStop(q.stop, true); else openWorld(); } setTimeout(() => { const t = q.stop ? isle?.toys.find(o => o.p === q) : worldSpots.find(o => o.p === q); if (!t) return; play(t.m); if (q.stop) frameToy(t.m); else go({ x: t.m.position.x, z: t.m.position.z, d: 55 }); openPlace(q); }, wait); }
function drawStamps() {
  const el = $('stamps'), n = Object.keys(S.stamps).length, all = PLACES.length, h = document.createElement('h1'), p = document.createElement('p'), bar = document.createElement('div'), fill = document.createElement('i'); h.textContent = 'Places'; p.textContent = n ? `${n} of ${all} visited` : 'Places are ticked off by themselves when GPS brings you close. You can also mark them yourself.'; bar.id = 'bar'; fill.style.width = n / all * 100 + '%'; bar.append(fill); el.replaceChildren(h, p, bar);
  for (const s of [...STOPS, { id: null, name: 'Rest of the continent' }]) {
    const ps = PLACES.filter(q => q.stop === s.id), h2 = document.createElement('h2'), c = document.createElement('span'), g = document.createElement('div'), got = ps.filter(q => S.stamps[q.id]).length; h2.textContent = s.name; c.textContent = got ? `${got} of ${ps.length} visited` : `${ps.length} places`; h2.append(c); g.className = 'sheet';
    for (const q of ps) { const b = document.createElement('button'), im = document.createElement('img'), t = document.createElement('span'); b.className = 'tile'; im.alt = ''; setPhoto(im, q, true, true); t.textContent = q.name; b.append(im, t); if (S.stamps[q.id]) { const d = document.createElement('em'); d.innerHTML = '<svg class="i"><use href="#check"/></svg>'; d.append(day(S.stamps[q.id])); b.append(d); } b.onclick = () => show(q); g.append(b); }
    el.append(h2, g);
  }
}
addEventListener('claude:export', e => e.detail?.setRows?.('#stamps', PLACES.map(p => ({ Place: p.name, Stop: p.stop ? stopOf(p.stop).name : 'Continent', Facts: p.facts.join(' '), 'Look for': p.look, Visited: S.stamps[p.id] ? day(S.stamps[p.id]) : '' }))));

/* ---------- views ---------- */
function setView(v, target) {
  if (view === 'lens' && v !== 'lens') lensOff(); const was = view; view = v; closeCard();
  document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === v));
  $('lens').hidden = v !== 'lens'; $('card').classList.toggle('aim', v === 'lens'); $('stamps').hidden = v !== 'stamps'; $('top').hidden = v === 'stamps'; $('rail').hidden = v !== 'map'; $('labels').hidden = v === 'stamps';
  $('live').hidden = v === 'lens'; $('top').classList.toggle('clear', v === 'lens'); pins.visible = true; $('photo').hidden = true; $('big').hidden = true;
  if (v === 'lens') lensOn(target); else if (v === 'stamps') drawStamps(); else if (was !== 'map') { if (scene === 'world') worldLabels(); else isleLabels(); R.shadowMap.needsUpdate = true; heads(); puck(); if (later && !target) { const l = later; later = null; openStop(l, true); } }
}
document.querySelectorAll('#nav button').forEach(b => { b.onclick = () => { if (b.dataset.v !== view) setView(b.dataset.v); }; });

/* ---------- loop ---------- */
let W = 0, H = 0, last = 0, clock = 0;
function size() { W = innerWidth; H = innerHeight; R.setSize(W, H, false); labs.forEach(l => { l.w = 0; }); }
addEventListener('resize', size); size();
function frame(ts) {
  requestAnimationFrame(frame); if (document.hidden || view === 'stamps') { last = ts; return; }
  const gap = view === 'lens' || pads.size || acts.length ? 14 : 30; if (ts - last < gap) return; const dt = Math.min(0.1, (ts - last) / 1000); last = ts; if (!calm) clock += dt;
  stepDemo(dt); const busy = stepActs(calm ? 9 : dt);
  if (view === 'lens') { lensFrame(W, H, clock); return; }
  to.up = $('card').hidden || W >= 1180 ? 0 : $('card').offsetHeight * 0.5; ease(dt); aim(W, H);
  ticks[scene].forEach(f => f(clock)); if (scene === 'world') { const k = clamp(now.d / 95, 0.75, 1.9); for (const { s, m } of worldSpots) { const b = m.userData.base0 || (m.userData.base0 = m.scale.x); m.scale.setScalar(b * (s && s.lat < -45 ? Math.min(k, 1.15) : s?.side ? 1 : k)); } } if (scene === 'isle' && meIsle.visible) { meIsle.userData.tick(clock); } if (busy && scene === 'isle') R.shadowMap.needsUpdate = true;
  R.render(SC, cam); drawLabels(cam, W, H);
}

rail(); worldLabels(); go(home(), true); now.d *= 1.35; document.querySelector('#nav button').setAttribute('aria-current', true); heads();
if (S.opt.speak === undefined) S.opt.speak = false;
requestAnimationFrame(frame);
if (no3d) toast('No 3D in this browser. Names, facts and GPS still work.', 4500);
if (!framed && !BOXED && 'serviceWorker' in navigator && isSecureContext && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(() => {});
// Small handle for testing from the console
self.rumbo = { get state() { return { view, scene, stop: stop?.id, me, focus: focusPin?.name, heading: trueHeading, pins: pinList.map(o => [o.p.name, Math.round(o.b), Math.round(o.d)]), wiki: wiki.length, stamps: Object.keys(S.stamps), card: $('card').hidden ? null : $('name').textContent, cam: { ...now }, calls: R.info.render.calls, tris: R.info.render.triangles }; }, setView, openStop, openWorld, go };
