/* What stands on the table. One unit is one tile of the board, about 22 mm. */
'use strict';
const TOP = -.62; // the table surface; the tiles sit in a tray on it
const lin3 = h => Models.col(h);

function bakeInto(out, geo, mat, kind) { // append a mesh, in world space, to a growing list of triangles
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, nm = new THREE.Matrix3().getNormalMatrix(mat), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mat); out.p.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); out.n.push(v.x, v.y, v.z); if (c) out.c.push(c.getX(i), c.getY(i), c.getZ(i)); else out.c.push(1, 1, 1); out.k.push(kind); }
}
function fused(o) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(o.k, 1)); return g;
}
const bag = () => ({ p: [], n: [], c: [], k: [] });

/* A real position from the game, played out by its own AI, frozen as painted miniatures. */
function match(seed) {
  const K = Object.keys(Engine.TRIBES), start = seed % 6; let best = null, most = -1;
  for (let t = 0; t < 4; t++) {
    const s = Engine.newGame({ seed: seed * 13 + t * 101, size: 11, map: t % 2 ? 'lakes' : 'mainland', players: [0, 1, 3].map(i => ({ tribe: K[(start + i + t) % 6], level: 'normal' })) });
    for (let g = 0; g < 60 && s.turn < 17 && s.winner < 0; g++) { AI.playTurn(s, 'normal'); const v = new Set(s.units.map(u => u.type + u.p)).size * 2 + s.units.length * .5 + s.players.filter(p => p.alive).length * 3 + s.units.filter(u => u.type === 'giant').length * 5; if (s.turn > 9 && v > most) { most = v; best = Engine.load(Engine.save(s)); } }
  }
  return best;
}
function miniature(out, u, tribe, x, y, z, yaw, tilt, base) {
  const m = { unit: new THREE.MeshBasicMaterial(), line: new THREE.MeshBasicMaterial() }, a = new Units.Actor(u, tribe, m, false), w = a.wide || .6; a.update(0, u.id * .7, { still: true, idle: true, facing: yaw });
  a.g.rotation.set(tilt || 0, yaw, 0, 'YXZ'); const r = Math.min(.47, Math.max(.27, w * .5)), h = base ? .055 : 0; a.g.position.set(x, y, z); a.rig.position.y += h; a.g.updateMatrixWorld(true);
  for (const o of a.meshes) bakeInto(out, o.geometry, o.matrixWorld, 1);
  if (base) { const g = new THREE.LatheGeometry([[0, 0], [r, 0], [r * 1.015, .012], [r * .95, h * .92], [r * .92, h], [0, h]].map(q => new THREE.Vector2(q[0] + 1e-4, q[1])), 40), M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(a.g.rotation), new THREE.Vector3(1, 1, 1)), c = lin3(Engine.TRIBES[tribe].color), n = g.attributes.position.count, C = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const top = g.attributes.position.getY(i) > h * .8 ? .75 : .32; C.set([c.r * top, c.g * top, c.b * top], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); bakeInto(out, g, M, 1); }
}
function boardOf(s) {
  const solid = bag(), water = [], n = s.size, c = (n - 1) / 2, like = { s, n, viewer: -1, seen: () => true }, M = new THREE.Matrix4();
  for (let i = 0; i < n * n; i++) {
    const o = Board.prototype.sig.call(like, i), x = i % n - c, z = ((i / n) | 0) - c, b = Models.buildTile(o); M.makeTranslation(x, 0, z);
    if (b.solid) bakeInto(solid, b.solid, M, 0); if (b.water) { const g = Models.waterGeo(b.water); g.translate(x, 0, z); water.push(g); }
  }
  for (const u of s.units) { const t = s.ter[u.pos], x = u.pos % n - c, z = ((u.pos / n) | 0) - c, tribe = Engine.tribeOf(s, u.p), y = t === Engine.T.MOUNTAIN ? .2 : s.cat[u.pos] >= 0 ? .19 : Models.LEVEL(t); let f = null, k = 99; for (const v of s.units) if (v.p !== u.p) { const d = Engine.dist(n, u.pos, v.pos); if (d < k) { k = d; f = v; } } const yaw = f && k < 5 ? Math.atan2(f.pos % n - c - x, ((f.pos / n) | 0) - c - z) : .8 + (Models.noise(u.id) - .5) * 1.6; miniature(solid, u, tribe, x, y, z, k < 3 ? yaw : yaw * .5 + .35, 0, true); }
  const W = new THREE.BufferGeometry(); for (const [k, m] of [['position', 3], ['normal', 3], ['uv', 2], ['land', 4], ['diag', 4], ['deep', 1]]) { const all = []; for (const g of water) for (const v of g.attributes[k].array) all.push(v); W.setAttribute(k, new THREE.Float32BufferAttribute(all, m)); }
  return { solid: fused(solid), water: water.length ? W : null };
}

const lathe = (pts, n = 72) => new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(q[0] + 1e-4, q[1])), n);
function soft(w, h, d, r = .06, s = 4) { // a box with rounded edges
  const g = new THREE.BoxGeometry(w, h, d, s * 2 + 1, s * 2 + 1, s * 2 + 1), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), q = new THREE.Vector3(), H = [w / 2, h / 2, d / 2];
  for (let i = 0; i < p.count; i++) { const f = (x, e) => { const k = Math.round((x / e * .5 + .5) * (s * 2 + 1)); return k <= s ? -e + r * (1 - Math.cos(k / s * Math.PI / 2)) : e - r * (1 - Math.cos((s * 2 + 1 - k) / s * Math.PI / 2)); }; v.set(f(p.getX(i), H[0]), f(p.getY(i), H[1]), f(p.getZ(i), H[2])); q.set(Math.max(-H[0] + r, Math.min(H[0] - r, v.x)), Math.max(-H[1] + r, Math.min(H[1] - r, v.y)), Math.max(-H[2] + r, Math.min(H[2] - r, v.z))); const e = v.clone().sub(q); if (e.lengthSq() < 1e-9) { p.setXYZ(i, v.x, v.y, v.z); continue; } e.normalize(); p.setXYZ(i, q.x + e.x * r, q.y + e.y * r, q.z + e.z * r); n.setXYZ(i, e.x, e.y, e.z); }
  return g;
}
function painted(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; }

function props(sc, mat, add) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // table, and the tray the tiles sit in
  add(new THREE.PlaneGeometry(84, 60).rotateX(-Math.PI / 2), mat('table'), 6, TOP, 4); add(new THREE.BoxGeometry(84, 1.6, 60), mat('plain', { color: '#2a160c', roughness: .5 }), 6, TOP - .82, 4);
  for (const [x, z, w, d] of [[0, -6.05, 13.2, 1.1], [0, 6.05, 13.2, 1.1], [-6.05, 0, 1.1, 13.2], [6.05, 0, 1.1, 13.2]]) { const q = w > d, L = 13.2, g = soft(q ? L : 1.02, .86, q ? 1.02 : L, .13, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = q ? p.getZ(i) * Math.sign(z) : p.getX(i) * Math.sign(x), lim = 6.05 + a; if (q) p.setX(i, Math.max(-lim, Math.min(lim, p.getX(i)))); else p.setZ(i, Math.max(-lim, Math.min(lim, p.getZ(i)))); } add(g, mat('frame'), x, TOP + .43, z); }
  add(new THREE.BoxGeometry(11.2, .1, 11.2), mat('plain', { color: '#150b06', roughness: .8 }), 0, TOP + .05, 0);
  // brass corners with a screw in each
  for (const a of [-1, 1]) for (const b of [-1, 1]) { add(lathe([[0, .05], [.13, .045], [.17, .02], [.175, 0]], 32), mat('metal', { color: '#dda850' }), a * 6.1, TOP + .86, b * 6.1); }

  // coffee
  const M = V(-9.4, TOP, 5.8), cream = mat('glaze', { color: '#dcd2bd' });
  add(lathe([[0, .10], [1.2, .10], [1.35, .15], [2.35, .30], [2.62, .42], [2.66, .47], [2.58, .47], [2.3, .38], [1.3, .24], [1.15, .2], [0, .2]].map(([x, y]) => [x, y - .1])), cream, M.x, M.y, M.z);
  add(lathe([[0, .14], [1.0, .14], [1.08, .2], [1.12, .3], [1.5, .75], [1.66, 1.4], [1.70, 2.3], [1.73, 2.62], [1.68, 2.68], [1.61, 2.64], [1.58, 2.3], [1.54, 1.4], [1.38, .8], [1.0, .42], [0, .4]]), cream, M.x, M.y, M.z);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[1.55, 2.2, 0], [2.1, 2.34, 0], [2.52, 2.0, 0], [2.48, 1.45, 0], [2.05, 1.02, 0], [1.5, .98, 0]].map(p => V(...p))), 48, .17, 16), cream, M.x, M.y, M.z).rotation.y = 2.3;
  add(new THREE.CircleGeometry(1.6, 64).rotateX(-Math.PI / 2), mat('coffee', {}, { time: 1 }), M.x, M.y + 2.28, M.z);
  { const s = new THREE.Group(); s.position.set(M.x + .6, M.y + .33, M.z + 1.95); s.rotation.set(0, -.35, -.02); sc.add(s); const st = mat('metal', { color: '#cfcac2' }), h = add(new THREE.SphereGeometry(.36, 28, 16), st, 1.35, .02, 0, s); h.scale.set(1.5, .22, 1); const t = add(new THREE.CylinderGeometry(.055, .085, 2.6, 14).rotateZ(Math.PI / 2), st, -.4, .05, 0, s); t.scale.y = .7; }

  // candle on a brass dish
  const C = V(-8.6, TOP, -6.6), brass = mat('metal', { color: '#d9a04c' });
  add(lathe([[0, 0], [1.55, 0], [1.75, .05], [2.05, .28], [2.1, .36], [2.04, .37], [1.7, .14], [1.5, .1], [0, .1]]), brass, C.x, C.y, C.z); add(new THREE.TorusGeometry(.42, .08, 14, 36), brass, C.x + 2.36, C.y + .34, C.z + .2).rotation.set(.35, .1, 0);
  const wax = mat('wax', { color: '#e6d3ab' }, { top: C.y + 3.5 }), cg = lathe([[0, .1], [1.08, .1], [1.12, .2], [1.1, 1.6], [1.12, 3.0], [1.1, 3.38], [1.02, 3.5], [.9, 3.46], [.62, 3.26], [0, 3.2]], 90), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), a = Math.atan2(z, x), k = 1 + (Models.noise(Math.round(a * 14)) - .5) * .012 + .02 * Math.sin(a * 3 + y); cp.setXYZ(i, x * k, y + (y > 3.3 ? .07 * Math.sin(a * 2 + 1) : 0), z * k); } cg.computeVertexNormals(); add(cg, wax, C.x, C.y, C.z);
  for (const [a, l, r] of [[.6, 1.7, .13], [.95, .9, .1], [2.9, 2.3, .14], [4.4, 1.2, .11]]) { const g = new THREE.CapsuleGeometry(r, l, 6, 14); add(g, wax, C.x + Math.cos(a) * 1.1, C.y + 3.4 - l / 2, C.z + Math.sin(a) * 1.1); const d = add(new THREE.SphereGeometry(r * 1.35, 16, 12), wax, C.x + Math.cos(a) * 1.13, C.y + 3.35 - l, C.z + Math.sin(a) * 1.13); d.scale.y = 1.3; }
  add(new THREE.CylinderGeometry(.035, .045, .5, 8), mat('plain', { color: '#171210', roughness: 1 }), C.x, C.y + 3.44, C.z).rotation.z = .1;

  // books
  const covers = [['#5b1f1c', 'THE TIDEWROUGHT', 8.6, 1.25, 6.0], ['#1f3d38', 'A FIELD GUIDE TO MUSHROOMS', 8.0, .95, 5.6], ['#c7a24a', 'ON WINNING', 6.9, .8, 4.9]]; let by = TOP; const B = V(9.6, 0, -8.3);
  covers.forEach(([c, name, w, h, d], i) => {
    const g = new THREE.Group(); g.position.set(B.x + (i - 1) * .25, by, B.z + i * .15); g.rotation.y = [-.42, -.3, -.56][i]; sc.add(g); const cloth = mat('cloth', { color: c }), page = mat('pages', { color: '#d9cba9' });
    add(soft(w, .1, d, .04, 3), cloth, 0, .05, 0, g); add(soft(w, .1, d, .04, 3), cloth, 0, h - .05, 0, g); const sp = add(new THREE.CylinderGeometry(h / 2, h / 2, w, 28, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), cloth, 0, h / 2, d / 2 - .06, g); sp.scale.z = .42; sp.rotation.x = Math.PI; sp.rotation.set(0, 0, 0); add(new THREE.BoxGeometry(w - .28, h - .2, d - .22), page, 0, h / 2, -.06, g);
    const t = painted(1024, 128, (x, W, H) => { x.fillStyle = c; x.fillRect(0, 0, W, H); x.fillStyle = i === 2 ? '#3a2a10' : '#dcbf72'; x.font = '600 58px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.letterSpacing = '6px'; x.fillText(name, W / 2, H / 2 + 3); for (const q of [40, 56, W - 40, W - 56]) x.fillRect(q, 8, 3, H - 16); });
    const lb = new THREE.CylinderGeometry(h / 2 + .006, h / 2 + .006, w * .86, 28, 1, true, Math.PI * -.32, Math.PI * .64), uv = lb.attributes.uv; for (let k = 0; k < uv.count; k++) { const u = uv.getX(k), v = uv.getY(k); uv.setXY(k, v, 1 - u); } lb.rotateZ(-Math.PI / 2); const lm = add(lb, mat('cloth', { map: t, color: '#fff' }), 0, h / 2, d / 2 - .055, g); lm.scale.z = .42; by += h;
  });

  // dice, coins, and pieces waiting for their turn
  const die = (x, z, ry, top, c) => { const g = new THREE.Group(); g.position.set(x, TOP + .4, z); g.rotation.y = ry; sc.add(g); const q = new THREE.Group(); g.add(q); q.rotation.set(...top); add(soft(.8, .8, .8, .13, 6), mat('plain', { color: c, roughness: .22 }), 0, 0, 0, q); const pip = mat('plain', { color: '#17110d', roughness: .5 }), P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] }, F = [[1, V(0, 1, 0)], [6, V(0, -1, 0)], [2, V(0, 0, 1)], [5, V(0, 0, -1)], [3, V(1, 0, 0)], [4, V(-1, 0, 0)]]; for (const [n, d] of F) for (const [a, b] of P[n]) { const o = add(new THREE.SphereGeometry(.078, 14, 10), pip, 0, 0, 0, q), u = d.y ? V(1, 0, 0) : V(0, 1, 0), w = d.clone().cross(u); o.position.copy(d).multiplyScalar(.385).addScaledVector(u, a * .2).addScaledVector(w, b * .2); o.scale.set(d.x ? .3 : 1, d.y ? .3 : 1, d.z ? .3 : 1); } };
  die(4.3, 9.3, .5, [0, 0, 0], '#d8cbb0'); die(5.7, 8.7, 1.1, [Math.PI / 2, 0, 0], '#7d1f1a');
  const gold = mat('metal', { color: '#f2b454' }), coin = r => { const g = lathe([[0, .1], [r * .8, .1], [r * .84, .125], [r * .97, .125], [r, .11], [r, .02], [r * .97, .005], [0, 0]], 64); return g; }, star = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .13 : .3; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 2 }).rotateX(-Math.PI / 2); })();
  const put = (x, y, z, r, tx = 0, tz = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(tx, r, tz); sc.add(g); add(coin(.56), gold, 0, 0, 0, g); add(star, gold, 0, .1, 0, g); };
  for (let i = 0; i < 6; i++) put(8.3 + Math.sin(i * 2.1) * .06, TOP + i * .128, 3.1 + Math.cos(i * 1.7) * .06, i * .9); for (let i = 0; i < 3; i++) put(9.5 + Math.sin(i * 3) * .07, TOP + i * .128, 3.9, i * 1.3); put(8.5, TOP, 5.0, .4); put(9.85, TOP + .27, 5.02, 1.1, .02, .48); put(10.4, TOP, 5.05, 2);

  // the rules, and a pencil
  const sheet = painted(1024, 1400, (x, W, H) => {
    x.fillStyle = '#efe5cd'; x.fillRect(0, 0, W, H); x.fillStyle = '#2b211a'; x.textAlign = 'center'; x.font = '700 104px Georgia, serif'; x.fillText('Tessera', W / 2, 170); x.font = 'italic 38px Georgia, serif'; x.fillText('six tribes, one small world', W / 2, 232); x.fillRect(130, 275, W - 260, 3); x.fillRect(130, 283, W - 260, 1);
    const T = Object.values(Engine.TRIBES); x.textAlign = 'left'; T.forEach((t, i) => { const X = 130 + (i % 2) * 400, Y = 360 + (i / 2 | 0) * 210; x.fillStyle = t.color; x.beginPath(); x.arc(X + 22, Y - 12, 20, 0, 7); x.fill(); x.fillStyle = '#2b211a'; x.font = '700 36px Georgia, serif'; x.fillText(t.name, X + 56, Y); x.font = '25px Georgia, serif'; const w = (t.passive[0] + ': ' + t.passive[1]).split(' '); let l = '', y = Y + 40; for (const q of w) { if (x.measureText(l + q).width > 350) { x.fillText(l, X, y); y += 32; l = ''; if (y > Y + 145) { break; } } l += q + ' '; } if (l && y <= Y + 145) x.fillText(l, X, y); });
    x.fillRect(130, 985, W - 260, 2); x.font = '700 34px Georgia, serif'; x.fillText('Soldiers', 130, 1045); x.font = '27px Georgia, serif'; Object.values(Engine.UNITS).filter(u => u.cost > 1 && u.cost < 9).forEach((u, i) => { const X = 130 + (i % 2) * 400, Y = 1095 + (i / 2 | 0) * 44; x.fillText(u.name, X, Y); x.fillText(`${u.cost} stars`, X + 210, Y); }); });
  const pg = new THREE.PlaneGeometry(6.4, 8.7, 40, 50).rotateX(-Math.PI / 2), pp = pg.attributes.position; for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), z = pp.getZ(i), e = Math.max(0, x / 3.2) * Math.max(0, z / 4.35); pp.setY(i, .02 + Math.pow(e, 2.4) * .75 + Math.max(0, -x / 3.2 - .6) * .22 + .03 * Math.sin(z * 1.1 + x * .6)); } pg.computeVertexNormals(); const pm = add(pg, mat('paper', { map: sheet, color: '#fff', side: THREE.DoubleSide }), -2.6, TOP, 12.4); pm.rotation.y = .2;
  { const g = new THREE.Group(); g.position.set(2.6, TOP + .19, 12.6); g.rotation.set(0, 1.12, 0); sc.add(g); const w = mat('plain', { color: '#c8952c', roughness: .32 }), X = (r1, r2, l, x, m, n = 6) => { const o = add(new THREE.CylinderGeometry(r1, r2, l, n).rotateZ(-Math.PI / 2), m, x, 0, 0, g); return o; }; X(.17, .17, 5.6, 0, w); X(.05, .17, .55, 3.07, mat('plain', { color: '#d9b588', roughness: .8 }), 24); X(.004, .05, .17, 3.43, mat('plain', { color: '#1b1a1c', roughness: .4 }), 16); X(.18, .18, .42, -3.0, mat('metal', { color: '#b9b4aa' }), 28); X(.17, .17, .42, -3.4, mat('plain', { color: '#b4594f', roughness: .85 }), 28); }
}
/* pieces beside the board: taken, waiting, or knocked over */
function strays(seed) {
  const K = Object.keys(Engine.TRIBES), o = bag(), T = k => K[(seed + k) % 6], u = (id, type, kills = 0) => ({ id: id + seed, type, vet: 0, kills, hp: 10, max: 10 });
  miniature(o, u(3, 'knight', 1), T(2), 7.9, TOP, 8.2, -.5, 0, true); miniature(o, u(5, 'archer'), T(2), 9.3, TOP, 8.9, -.9, 0, true); miniature(o, u(7, 'giant'), T(4), 10.9, TOP, .4, -1.0, 0, true); miniature(o, u(9, 'sword', 1), T(4), 8.6, TOP, -.7, -.7, 0, true); miniature(o, u(4, 'rider'), T(5), -8.4, TOP, .6, 1.1, 0, true); miniature(o, u(6, 'defender'), T(5), -9.3, TOP, -1.2, 1.3, 0, true);
  miniature(o, u(8, 'warrior'), T(1), 6.4, TOP + .27, 10.9, 2.2, -Math.PI / 2, true); return fused(o);
}
