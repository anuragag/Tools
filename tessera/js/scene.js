/* The three.js board: draws a game state, plays events as animation, and turns taps into tiles. */
(function (root) {
'use strict';
const T = Engine.T, { buildTile, buildCloud, buildUnit, LEVEL } = Models;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BIG = 1.32; // units are drawn a little larger than life so they read at a distance
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

class Board {
  constructor(canvas, labels) {
    this.canvas = canvas; this.labels = labels;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.outputEncoding = THREE.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(26, 1, 1, 120);
    sc.add(new THREE.HemisphereLight('#d8ecff', '#a87a68', .62)); const sun = this.sun = new THREE.DirectionalLight('#fff0d4', .92); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; sc.add(sun, sun.target);
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); this.spent = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: '#8a8794' });
    this.tiles = []; this.units = new Map(); this.marks = []; this.fx = []; this.tags = new Map(); this.geo = new Map(); this.look = new THREE.Vector3(); this.want = new THREE.Vector3(); this.yaw = this.wantYaw = Math.PI / 4; this.zoom = this.wantZoom = 20; this.pitch = .86; this.speed = 1; this.orbit = false; this.on = {};
    this.ray = new THREE.Raycaster(); this.controls(); const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas.parentElement); this.resize();
    this.clock = performance.now(); const loop = n => { requestAnimationFrame(loop); const dt = Math.min(.05, (n - this.clock) / 1000); this.clock = n; this.frame(dt, n / 1000); }; requestAnimationFrame(loop);
  }
  resize() { const e = this.canvas.parentElement, w = e.clientWidth || 1, h = e.clientHeight || 1; this.w = w; this.h = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  /* ----- state ----- */
  reset(s, viewer) { // viewer: whose fog applies, or -1 for none
    for (const t of this.tiles) if (t.m) { this.sc.remove(t.m); t.m.geometry.dispose(); } for (const u of this.units.values()) this.sc.remove(u.m); for (const e of this.tags.values()) e.remove(); for (const f of this.fx) { if (f.o) this.sc.remove(f.o); if (f.el) f.el.remove(); f.end && f.end(); }
    this.units.clear(); this.tags.clear(); this.fx = []; this.mark([]); this.s = s; this.viewer = viewer; this.n = s.size; this.tiles = s.ter.map(() => ({ sig: '', m: null })); this.fresh = true;
    if (this.base) this.sc.remove(this.base); this.base = new THREE.Mesh(new THREE.BoxGeometry(this.n + .5, .5, this.n + .5), new THREE.MeshLambertMaterial({ color: Models.col('#3b2b4a') })); this.base.position.y = -.74; this.base.receiveShadow = true; this.sc.add(this.base);
    const d = this.n * .62; Object.assign(this.sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: 60 }); this.sun.shadow.camera.updateProjectionMatrix(); this.sun.position.set(-12, 22, 7);
    this.sync(); this.fresh = false;
  }
  seen(i) { return this.viewer < 0 || !!this.s.players[this.viewer].seen[i]; }
  xz(i) { const c = (this.n - 1) / 2; return [i % this.n - c, ((i / this.n) | 0) - c]; }
  top(i) { const t = this.s.ter[i]; return t === T.MOUNTAIN ? .3 : LEVEL(t); }
  sig(i) {
    const s = this.s; if (!this.seen(i)) return '?'; const n = this.n, x = i % n, y = (i / n) | 0, o = Engine.tileOwner(s, i), c = Engine.cityAt(s, i), at = (X, Y) => X < 0 || Y < 0 || X >= n || Y >= n ? -9 : Y * n + X;
    const D = [[0, -1], [1, 0], [0, 1], [-1, 0]], border = o < 0 ? [] : D.filter(([a, b]) => { const j = at(x + a, y + b); return j === -9 || Engine.tileOwner(s, j) !== o; });
    const wet = s.ter[i] === T.SHALLOW, shore = wet ? D.filter(([a, b]) => { const j = at(x + a, y + b); return j !== -9 && this.seen(j) && !Engine.isWater(s.ter[j]); }) : [];
    const road = s.road[i] || c ? [[0, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]].filter(([a, b]) => { const j = at(x + a, y + b); return j !== -9 && (s.road[j] || s.cat[j] >= 0); }) : null;
    return { x: i, ter: s.ter[i], biome: s.biome[i], res: s.res[i], bld: s.bld[i], site: s.site[i], unit: !!s.uat[i], road: s.road[i] ? road : null, border, shore, color: o >= 0 ? Engine.TRIBES[s.players[o].tribe].color : '#fff', city: c && { id: c.id, lvl: c.lvl, capital: c.capital, walls: c.walls, workshop: c.workshop }, cityTribe: c && s.players[c.p].tribe };
  }
  unitGeo(u, s) { const k = [u.type, Engine.tribeOf(s, u.p), Engine.afloat(s, u) ? 1 : 0, u.vet].join(); if (!this.geo.has(k)) this.geo.set(k, buildUnit(u.type, Engine.tribeOf(s, u.p), Engine.afloat(s, u), u.vet)); return [k, this.geo.get(k)]; }
  sync() {
    const s = this.s;
    for (let i = 0; i < s.ter.length; i++) {
      const o = this.sig(i), k = o === '?' ? o : JSON.stringify(o), t = this.tiles[i]; if (t.sig === k) continue;
      const g = o === '?' ? buildCloud(i) : buildTile(o), was = t.sig;
      if (t.m) { if (was === '?' && !this.fresh && !calm) { const m = t.m; this.fx.push({ o: m, t: 0, d: .45, run: k => { m.position.y = k * .9; m.scale.setScalar(Math.max(.01, 1 - k)); }, end: () => m.geometry.dispose() }); } else { this.sc.remove(t.m); t.m.geometry.dispose(); } }
      const [x, z] = this.xz(i); t.m = new THREE.Mesh(g, this.mat); t.m.position.set(x, 0, z); t.m.castShadow = o !== '?' && !Engine.isWater(s.ter[i]) || o === '?'; t.m.receiveShadow = true; this.sc.add(t.m); t.sig = k;
    }
    const live = new Set();
    for (const u of s.units) {
      if (!this.seen(u.pos)) continue; live.add(u.id); const [k, g] = this.unitGeo(u, s), [x, z] = this.xz(u.pos); let e = this.units.get(u.id);
      if (!e) { const m = new THREE.Mesh(g, this.mat); m.castShadow = true; m.scale.setScalar(BIG); m.rotation.y = this.yaw; e = { m, k, id: u.id }; this.units.set(u.id, e); this.sc.add(m); if (!this.fresh && !calm) { m.scale.setScalar(.01); this.fx.push({ t: 0, d: .3, run: q => m.scale.setScalar(BIG * Math.max(.01, ease(q) * (1 + .25 * Math.sin(q * Math.PI)))) }); } }
      if (e.k !== k) { e.k = k; e.m.geometry = g; } e.m.position.set(x, this.top(u.pos), z); e.pos = u.pos; const mine = u.p === s.cur && u.p === this.viewer; e.idle = mine && !(u.moved && u.acted); e.m.material = mine && u.moved && u.acted ? this.spent : this.mat;
    }
    for (const [id, e] of this.units) if (!live.has(id)) { this.sc.remove(e.m); this.units.delete(id); }
    this.tag();
  }
  /* ----- floating labels ----- */
  tag() {
    const s = this.s, live = new Set(); if (this.noTags) { for (const e of this.tags.values()) e.remove(); this.tags.clear(); return; }
    const put = (k, cls, pos, h, fill, sg) => { live.add(k); let e = this.tags.get(k); if (!e) { e = document.createElement('div'); this.labels.appendChild(e); this.tags.set(k, e); } e._pos = pos; e._h = h; if (e._sg !== sg) { e._sg = sg; e.className = cls; e.replaceChildren(); fill(e); } };
    for (const u of s.units) if (this.seen(u.pos)) {
      const m = this.units.get(u.id), f = this.hint && this.hint.get(u.id), c = Engine.TRIBES[s.players[u.p].tribe].color, st = (u.burn ? ' burn' : '') + (u.root ? ' root' : '');
      put('u' + u.id, 'hp' + st, m, u.type === 'giant' ? 1.25 : u.type === 'spore' ? .6 : 1, e => { e.style.background = c; e.textContent = u.hp; if (f) { const b = document.createElement('b'); b.textContent = f.kill ? 'KO' : '-' + f.dmg; e.appendChild(b); } }, [u.hp, u.p, st, f ? f.dmg + '/' + f.kill : ''].join());
    }
    for (const c of s.cities) if (this.seen(c.pos)) put('c' + c.id, 'plate', c.pos, -.05, e => {
      e.style.setProperty('--c', Engine.TRIBES[s.players[c.p].tribe].color); const n = document.createElement('span'); n.textContent = c.name; const l = document.createElement('i'); l.textContent = c.lvl; const p = document.createElement('u'); for (let i = 0; i <= c.lvl; i++) { const d = document.createElement('s'); if (i < c.pop) d.className = 'on'; p.appendChild(d); } e.append(l, n, p);
    }, [c.name, c.lvl, c.pop, c.p].join());
    for (const [k, e] of this.tags) if (!live.has(k)) { e.remove(); this.tags.delete(k); }
  }
  /* ----- markers ----- */
  mark(list) { // [{pos, kind}] kind: sel move hit power net
    for (const m of this.marks) this.sc.remove(m); const C = { sel: '#ffffff', move: '#ffffff', hit: '#ff3b3b', power: '#ffd23c', net: '#e48bff' };
    if (!this.mg) { this.mg = { sel: new THREE.RingGeometry(.6, .67, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), dot: new THREE.CircleGeometry(.15, 20).rotateX(-Math.PI / 2), ring: new THREE.RingGeometry(.34, .44, 28).rotateX(-Math.PI / 2) }; this.mm = {}; for (const k in C) this.mm[k] = new THREE.MeshBasicMaterial({ color: Models.col(C[k]), transparent: true, opacity: .92, depthTest: false, depthWrite: false }); }
    this.marks = list.map(({ pos, kind }) => { const m = new THREE.Mesh(kind === 'sel' ? this.mg.sel : kind === 'move' || kind === 'net' ? this.mg.dot : this.mg.ring, this.mm[kind]), [x, z] = this.xz(pos); m.position.set(x, (this.s.ter[pos] === T.MOUNTAIN ? .35 : LEVEL(this.s.ter[pos])) + .03, z); m.renderOrder = kind === 'sel' ? 1 : 2; m.kind = kind; this.sc.add(m); return m; });
  }
  /* ----- animation ----- */
  tween(d, run) { return new Promise(end => { d /= this.speed; if (d < .02) { run(1); return end(); } this.fx.push({ t: 0, d, run, end }); }); }
  float(pos, text, cls = '') { if (!this.seen(pos)) return; const el = document.createElement('div'); el.className = 'pop ' + cls; el.textContent = text; this.labels.appendChild(el); const f = { el, t: 0, d: 1.1, pos, h: .8, run: k => { f.h = .8 + k * .6; el.style.opacity = k > .6 ? (1 - k) / .4 : 1; } }; this.fx.push(f); }
  burst(pos, color, n = 10, up = 1) {
    if (!this.seen(pos) || calm) return; const [x, z] = this.xz(pos), g = this.bg || (this.bg = new THREE.IcosahedronGeometry(.055, 0)), m = new THREE.MeshBasicMaterial({ color: Models.col(color) });
    for (let i = 0; i < n; i++) { const o = new THREE.Mesh(g, m), a = Math.random() * 6.28, v = .5 + Math.random() * .7; this.sc.add(o); this.fx.push({ o, t: 0, d: .6 + Math.random() * .3, run: k => { o.position.set(x + Math.cos(a) * v * k, .25 + up * (1.6 * k - 2 * k * k), z + Math.sin(a) * v * k); o.scale.setScalar(Math.max(.01, 1.4 - k * 1.4)); } }); }
  }
  async play(ev) { // events from one action; the state has already moved on
    for (const e of ev) {
      const u = this.units.get(e.id);
      if (e.path && u) { // move, shove, tunnel, lift
        if (!e.path.some(i => this.seen(i))) continue; this.on.sound && this.on.sound(e.t === 'move' ? 'step' : 'whoosh');
        if (e.t === 'tunnel') { this.burst(e.path[0], '#e48bff'); const y = u.m.position.y; await this.tween(.2, k => u.m.position.y = y - k * .8); const [x, z] = this.xz(e.path[1]); this.burst(e.path[1], '#e48bff'); await this.tween(.2, k => u.m.position.set(x, this.top(e.path[1]) - .8 + k * .8, z)); continue; }
        for (let i = 1; i < e.path.length; i++) {
          const [ax, az] = this.xz(e.path[i - 1]), [bx, bz] = this.xz(e.path[i]), ay = this.top(e.path[i - 1]), by = this.top(e.path[i]), hop = e.t === 'lift' ? 1.6 : .16; if (e.t === 'move') u.m.rotation.y = Math.atan2(bx - ax, bz - az);
          await this.tween(e.t === 'lift' ? .5 : .15, k => u.m.position.set(ax + (bx - ax) * k, ay + (by - ay) * k + Math.sin(k * Math.PI) * hop, az + (bz - az) * k));
        }
      } else if (e.t === 'attack') {
        if (!this.seen(e.at)) continue; const d = this.units.get(e.target), [ax, az] = this.xz(e.from), [bx, bz] = this.xz(e.at); if (u) u.m.rotation.y = Math.atan2(bx - ax, bz - az);
        if (e.ranged && this.seen(e.from)) { const g = new THREE.Mesh(this.sg || (this.sg = new THREE.IcosahedronGeometry(.07, 0)), new THREE.MeshBasicMaterial({ color: '#3a2a2a' })); this.sc.add(g); const n = Math.hypot(bx - ax, bz - az); this.on.sound && this.on.sound('whoosh'); await this.tween(.13 * n, k => g.position.set(ax + (bx - ax) * k, .35 + Math.sin(k * Math.PI) * n * .3, az + (bz - az) * k)); this.sc.remove(g); }
        else if (u) { const p = u.m.position.clone(); await this.tween(.11, k => { u.m.position.x = p.x + (bx - ax) * .45 * k; u.m.position.z = p.z + (bz - az) * .45 * k; }); this.tween(.12, k => { u.m.position.x = p.x + (bx - ax) * .45 * (1 - k); u.m.position.z = p.z + (bz - az) * .45 * (1 - k); }); }
        this.on.sound && this.on.sound('hit'); this.float(e.at, '-' + e.dmg, 'bad'); this.burst(e.at, '#fff3d0', 7); if (d) this.tween(.18, k => d.m.rotation.z = Math.sin(k * Math.PI) * .35); await this.tween(.2, () => {});
        if (e.ret > 0) { this.float(e.from, '-' + e.ret, 'bad'); this.burst(e.from, '#fff3d0', 5); if (u) await this.tween(.16, k => u.m.rotation.z = -Math.sin(k * Math.PI) * .3); }
      } else if (e.t === 'die') { this.burst(e.pos, '#4a3a4a', 12); if (u) { this.on.sound && this.on.sound('die'); await this.tween(.2, k => u.m.scale.setScalar(BIG * Math.max(.01, 1 - k))); this.sc.remove(u.m); this.units.delete(e.id); } }
      else if (e.t === 'rewind') { if (this.seen(e.from)) { this.float(e.from, 'Rewind!', 'gold'); this.burst(e.from, '#ffd23c', 16); this.on.sound && this.on.sound('magic'); if (u) await this.tween(.4, k => { u.m.rotation.y += .5; u.m.scale.setScalar(BIG * Math.max(.01, 1 - k)); }); if (u) u.m.scale.setScalar(BIG); } }
      else if (e.t === 'power') { if (!this.seen(e.at)) continue; const c = { ember: '#ff8a35', tide: '#7fe6ee', myco: '#e48bff', hour: '#ffd23c', zeph: '#ffffff', gild: '#ffd23c' }[e.tribe]; this.float(e.at, Engine.TRIBES[e.tribe].power.name, 'gold'); this.burst(e.at, c, 26, 1.5); this.on.sound && this.on.sound('magic'); await this.tween(.35, () => {}); }
      else if (e.t === 'hurt') { this.float(e.pos, '-' + e.dmg, 'bad'); this.burst(e.pos, '#ff8a35', 6); await this.tween(.15, () => {}); }
      else if (e.t === 'heal') { this.float(e.pos, 'Rested', 'good'); }
      else if (e.t === 'turncoat') { this.float(e.pos, 'Turned!', 'gold'); }
      else if (e.t === 'capture') { if (this.seen(e.pos)) { this.burst(e.pos, Engine.TRIBES[this.s.players[e.p].tribe].color, 26, 1.6); this.on.sound && this.on.sound('win'); await this.tween(.25, () => {}); } }
      else if (e.t === 'work') { if (this.seen(e.at)) { this.on.sound && this.on.sound('build'); this.burst(e.at, '#f3e2c4', 6); } }
      else if (e.t === 'pop') { this.float(e.pos, '+' + e.n + ' population', 'good'); }
      else if (e.t === 'level') { if (this.seen(e.pos)) { this.burst(e.pos, '#ffd23c', 18, 1.4); this.on.sound && this.on.sound('level'); } }
    }
    this.sync();
  }
  /* ----- camera ----- */
  centre(i, now) { const [x, z] = this.xz(i); this.want.set(x, 0, z); if (now) this.look.copy(this.want); }
  onScreen(i) { const p = this.project(i, 0); return p.x > this.w * .12 && p.x < this.w * .88 && p.y > this.h * .16 && p.y < this.h * .72; }
  project(at, h) { let x, y, z; if (typeof at === 'number') { [x, z] = this.xz(at); y = this.top(at); } else ({ x, y, z } = at.m.position); const v = (this.v3 || (this.v3 = new THREE.Vector3())).set(x, y + h, z).project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h }; }
  frame(dt, now) {
    if (!this.s) return; const k = 1 - Math.pow(.0005, dt); if (this.orbit && !calm) this.wantYaw += dt * .06;
    this.look.lerp(this.want, k); this.yaw += (this.wantYaw - this.yaw) * k; this.zoom += (this.wantZoom - this.zoom) * k; const c = Math.cos(this.pitch) * this.zoom, narrow = Math.max(1, .95 / this.cam.aspect); this.cam.position.set(this.look.x + Math.sin(this.yaw) * c * narrow, Math.sin(this.pitch) * this.zoom * narrow, this.look.z + Math.cos(this.yaw) * c * narrow); this.cam.lookAt(this.look);
    if (this.shift) { this.cam.setViewOffset(this.w, this.h, -this.shift[0] * this.w, -this.shift[1] * this.h, this.w, this.h); } else if (this.cam.view) this.cam.clearViewOffset();
    this.cam.updateMatrixWorld();
    for (const f of this.fx.slice()) { f.t += dt; const q = Math.min(1, f.t / f.d); f.run(q); if (q >= 1) { this.fx.splice(this.fx.indexOf(f), 1); if (f.o) this.sc.remove(f.o); if (f.el) f.el.remove(); f.end && f.end(); } }
    if (!calm && !this.busy) for (const e of this.units.values()) if (e.pos !== undefined) e.m.position.y = this.top(e.pos) + (e.idle ? Math.abs(Math.sin(now * 3.2 + e.id)) * .05 : 0) + (Engine.isWater(this.s.ter[e.pos]) ? Math.sin(now * 1.6 + e.id) * .02 : 0);
    for (const m of this.marks) if (m.kind !== 'sel') m.scale.setScalar(1 + (calm ? 0 : Math.sin(now * 5) * .08));
    this.r.render(this.sc, this.cam);
    const place = (e, at, h) => { const p = this.project(at, h); e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%)`; }; for (const e of this.tags.values()) place(e, e._pos, e._h); for (const f of this.fx) if (f.el) place(f.el, f.pos, f.h);
    this.labels.classList.toggle('far', this.zoom * narrow > 27);
  }
  pick(cx, cy) {
    const b = this.canvas.getBoundingClientRect(); this.ray.setFromCamera({ x: (cx - b.left) / b.width * 2 - 1, y: 1 - (cy - b.top) / b.height * 2 }, this.cam);
    const h = this.ray.intersectObjects([...this.units.values()].map(e => e.m)); if (h[0]) for (const e of this.units.values()) if (e.m === h[0].object) return e.pos;
    const p = this.ray.ray.intersectPlane(this.pl || (this.pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)), this.hitv || (this.hitv = new THREE.Vector3())); if (!p) return -1; const c = (this.n - 1) / 2, x = Math.round(p.x + c), y = Math.round(p.z + c); return x < 0 || y < 0 || x >= this.n || y >= this.n ? -1 : y * this.n + x;
  }
  pan(dx, dy) { const k = this.zoom * Math.max(1, .95 / this.cam.aspect) * .46 / this.h, c = Math.cos(this.yaw), s = Math.sin(this.yaw), lim = this.n / 2; dy /= Math.sin(this.pitch); this.want.x = Math.max(-lim, Math.min(lim, this.want.x - (dx * c + dy * s) * k)); this.want.z = Math.max(-lim, Math.min(lim, this.want.z - (-dx * s + dy * c) * k)); this.look.copy(this.want); }
  setZoom(z) { this.wantZoom = Math.max(9, Math.min(this.n * 2.6, z)); }
  controls() {
    const el = this.canvas, pts = new Map(); let moved = 0, span = 0, ang = 0;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { try { el.setPointerCapture(e.pointerId); } catch (_) {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); if (pts.size === 1) moved = 0; span = 0; });
    el.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p || this.locked) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { moved = 99; const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), g = Math.atan2(a.y - b.y, a.x - b.x); if (span) { this.setZoom(this.wantZoom * span / d); let t = g - ang; if (t > 3) t -= 6.283; if (t < -3) t += 6.283; this.wantYaw += t; } span = d; ang = g; this.pan(dx / 2, dy / 2); }
      else if (moved > 7) { if (p.b === 2) this.wantYaw -= dx * .008; else this.pan(dx, dy); }
    });
    const up = e => { const p = pts.get(e.pointerId); pts.delete(e.pointerId); span = 0; if (p && moved <= 7 && e.type === 'pointerup' && p.b === 0 && this.on.tap && !this.locked) this.on.tap(this.pick(e.clientX, e.clientY)); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); if (!this.locked) this.setZoom(this.wantZoom * Math.exp(e.deltaY * .001)); }, { passive: false });
  }
}

/* Small rendered portraits for buttons and cards, cached as images. */
const Thumb = { cache: {}, get(kind, tribe) {
  const k = kind + tribe; if (this.cache[k]) return this.cache[k];
  if (!this.r) { const c = document.createElement('canvas'); this.r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }); this.r.setSize(176, 176, false); this.r.outputEncoding = THREE.sRGBEncoding; this.sc = new THREE.Scene(); this.sc.add(new THREE.HemisphereLight('#eaf6ff', '#b98a6a', .8)); const l = new THREE.DirectionalLight('#fff0d4', 1); l.position.set(-2, 4, 3); this.sc.add(l); this.cam = new THREE.PerspectiveCamera(24, 1, .1, 20); this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); }
  const unit = Engine.UNITS[kind], w = Engine.WORKS[kind]; let g;
  if (unit) g = buildUnit(kind, tribe, false, 0); else { const ter = kind === 'mine' ? T.MOUNTAIN : kind === 'hut' || kind === 'game' ? T.FOREST : kind === 'fish' || kind === 'port' ? T.SHALLOW : T.FIELD; g = buildTile({ x: 5, ter, biome: tribe, res: w && w.harvest ? kind : '', bld: w && !w.harvest ? kind : '', site: kind === 'village' ? 1 : kind === 'ruin' ? 2 : 0, road: kind === 'road' ? [[0, 1], [0, -1]] : null, color: Engine.TRIBES[tribe].color, city: kind === 'city' ? { id: 1, lvl: 3, capital: 1 } : null, cityTribe: tribe }); }
  const m = new THREE.Mesh(g, this.mat); this.sc.add(m); if (unit) { const big = unit.big; m.rotation.y = .42; this.cam.position.set(0, big ? .95 : .7, big ? 2.35 : kind === 'rider' || kind === 'knight' ? 2.15 : 1.62); this.cam.lookAt(0, big ? .39 : kind === 'rider' || kind === 'knight' ? .41 : .32, 0); } else { m.rotation.y = .7; this.cam.position.set(0, 2.3, 3.1); this.cam.lookAt(0, .02, 0); }
  this.r.render(this.sc, this.cam); const url = this.r.domElement.toDataURL(); this.sc.remove(m); g.dispose(); return this.cache[k] = url;
} };
root.Board = Board; root.Thumb = Thumb;
})(self);
