/* The three.js board: draws a game state, plays events as animation, and turns taps into tiles. */
(function (root) {
'use strict';
const T = Engine.T, { buildTile, buildCloud, waterGeo, LEVEL, Build } = Models, { Actor, Folk, shot } = Units;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, mod = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

/* ---------- materials ---------- */
const U = { time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, line: { value: 2 } };
const WIND = 'attribute float sway;\nuniform float uTime;\n', BLOW = '#include <begin_vertex>\n{ vec4 w0 = modelMatrix * vec4(position, 1.); float g = sin(uTime * 1.6 + w0.x * .9 + w0.z * .7) + .4 * sin(uTime * 4.3 + w0.x * 3. + position.y * 9.); transformed.x += g * sway * .03; transformed.z += g * sway * .014; }';
function solid(o, rim) { // lit, vertex coloured, wind-blown; characters also get a sky-coloured rim so they lift off the ground
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o });
  m.onBeforeCompile = s => { s.uniforms.uTime = U.time; s.vertexShader = WIND + s.vertexShader.replace('#include <begin_vertex>', BLOW); if (rim) s.fragmentShader = s.fragmentShader.replace('#include <output_fragment>', `{ float f = 1. - saturate(dot(normal, normalize(vViewPosition))); outgoingLight += vec3(.75, .92, 1.) * pow(f, 3.) * ${rim} * (.4 + .6 * saturate(normal.y + .35)); }\n#include <output_fragment>`); }; m.customProgramCacheKey = () => 'solid' + (rim || 0); return m;
}
function inked() { // inverted hull, a constant width on screen
  const m = new THREE.MeshBasicMaterial({ color: Models.col('#2a1c36'), side: THREE.BackSide });
  m.onBeforeCompile = s => { s.uniforms.uTime = U.time; s.uniforms.uRes = U.res; s.uniforms.uLine = U.line; s.vertexShader = WIND + 'uniform vec2 uRes; uniform float uLine;\n' + s.vertexShader.replace('#include <begin_vertex>', BLOW).replace('#include <project_vertex>', '#include <project_vertex>\n{ vec3 n = normalize(normalMatrix * normal); gl_Position.xy += normalize(n.xy + 1e-5) * uLine * 2. / uRes * gl_Position.w; gl_Position.z += .0004 * gl_Position.w; }'); }; return m;
}
function sea() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .32, metalness: 0 });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.time; s.vertexShader = 'attribute vec4 land; attribute vec4 diag; attribute float deep;\nvarying vec4 vL; varying vec4 vD; varying float vDeep; varying vec2 vT; varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = land; vD = diag; vDeep = deep; vT = uv; vW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>').replace(/attribute vec2 uv;/g, '');
    s.fragmentShader = `uniform float uTime; varying vec4 vL; varying vec4 vD; varying float vDeep; varying vec2 vT; varying vec3 vW;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
vec2 q = vW.xz; float t = uTime;
float d = 9.; d = min(d, mix(9., vT.y, vL.x)); d = min(d, mix(9., 1. - vT.x, vL.y)); d = min(d, mix(9., 1. - vT.y, vL.z)); d = min(d, mix(9., vT.x, vL.w));
d = min(d, mix(9., length(vec2(1. - vT.x, vT.y)), vD.x)); d = min(d, mix(9., length(1. - vT), vD.y)); d = min(d, mix(9., length(vec2(vT.x, 1. - vT.y)), vD.z)); d = min(d, mix(9., length(vT), vD.w));
float n = ns(q * 3. + vec2(t * .22, -t * .17)), n2 = ns(q * 7. - vec2(t * .3, t * .12));
vec3 shal = vec3(.03, .33, .43), deepC = vec3(.012, .1, .25), lagoon = vec3(.1, .53, .54);
vec3 c = mix(shal, deepC, smoothstep(.0, 1., vDeep + (n - .5) * .16));
c = mix(c, lagoon, (1. - smoothstep(.0, .46, d + (n - .5) * .12)) * .72);
float caust = smoothstep(.47, .5, abs(ns(q * 2.6 + vec2(t * .13, t * .09)) - ns(q * 2.6 - vec2(t * .1, -t * .12) + 7.)) + .47 - .035); c += (1. - caust) * vec3(.05, .1, .1) * (1. - vDeep * .7);
float w = d + (n2 - .5) * .035; float px = fwidth(d) + .004;
float foam = 1. - smoothstep(.045 - px, .045 + px, w); float lap = fract(t * .16 + n * .25), r = mix(.3, .05, lap); foam = max(foam, (1. - smoothstep(.011, .011 + px * 1.5, abs(w - r))) * smoothstep(0., .25, lap) * (1. - lap * .3) * .75);
c = mix(c, vec3(.87, .97, .96), foam);
vec2 g = q * vec2(3., 9.) + vec2(t * .25, 0.); float dash = step(.93, h2(floor(g))) * smoothstep(0., .2, fract(g.x)) * smoothstep(1., .8, fract(g.x)) * smoothstep(.32, .42, fract(g.y)) * smoothstep(.68, .58, fract(g.y)); c += dash * vec3(.12, .2, .2) * step(.3, d);
diffuseColor.rgb = c;`);
  }; return m;
}
const blob = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(30,16,44,.62)'); g.addColorStop(.55, 'rgba(30,16,44,.34)'); g.addColorStop(1, 'rgba(30,16,44,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
function light(sc) { sc.add(new THREE.HemisphereLight('#cfe6ff', '#9a6f74', .74)); const s = new THREE.DirectionalLight('#ffeccb', 1.12), f = new THREE.DirectionalLight('#a9c4ff', .24); f.position.set(10, 8, 14); sc.add(s, s.target, f); return s; }

const STAR = '<svg viewBox="0 0 20 20"><path fill="#ffc531" stroke="#b97c00" stroke-width="1.4" d="M10 1.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 15l-5.2 2.8 1-5.9L1.5 7.8l5.9-.8z"/></svg>', CROWN = '<svg viewBox="0 0 20 20"><path fill="#fff" d="M2 16V6l4.5 4L10 3l3.500 7L18 6v10z"/></svg>', LINK = '<svg viewBox="0 0 20 20"><path fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" d="M3 17C5 10 15 10 17 3"/></svg>';
/* One small sign per kind of unit, so an army can be read at any zoom. */
const SIGNS = { warrior: 'M4 16L15 3l2 2L6 18zM3 12l5 5', rider: 'M5 17c0-7 1-9 5-13l1 3 5 4-2 3-4-1c0 2 1 3 2 4z', archer: 'M4 16L16 4M10 4h6v6M4 12v4h4', defender: 'M4 3h12v7c0 4-3 6-6 8-3-2-6-4-6-8z', sword: 'M9 2h2v10h3v2h-3v4H9v-4H6v-2h3z', bender: 'M10 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', catapult: 'M3 16h14M6 16L15 5M15 5a2 2 0 1 0 .1 0', knight: 'M3 17L14 6M12 3l5 5M14 3l3 3', giant: 'M5 18V9l-3 3V6l5-3h6l5 3v6l-3-3v9h-4v-5H9v5z', spore: 'M3 10a7 6 0 0 1 14 0zM8 10h4v7H8z', scout: 'M10 2v12M10 3l6 8h-6M3 14h14l-3 4H6z', rammer: 'M2 8h9l7 4-7 4H2z', jugg: 'M2 11h16l-3 6H5zM6 5h8v5H6zM9 1h2v4H9z', bomber: 'M10 7a5 5 0 1 0 .1 0M13 6l3-4' };
const LINES = { archer: 1, catapult: 1, knight: 1 }, glyph = k => `<svg viewBox="0 0 20 20"><path d="${SIGNS[k]}" ${LINES[k] ? 'fill="none" stroke="#fff" stroke-width="2.6"' : 'fill="#fff"'} stroke-linecap="round" stroke-linejoin="round"/></svg>`;
class Board {
  constructor(canvas, labels) {
    this.canvas = canvas; this.labels = labels; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); r.outputEncoding = THREE.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const dpr = devicePixelRatio || 1; this.ratios = [Math.min(2, dpr < 1.5 ? dpr * 1.5 : dpr), Math.min(1.5, Math.max(1, dpr)), 1]; this.quality = 0; r.setPixelRatio(this.ratios[0]);
    const sc = this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(26, 1, 1, 120); const sun = this.sun = light(sc); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; sun.shadow.radius = 2.4;
    this.mat = solid({ roughness: .88 }); this.mats = { unit: solid({ roughness: .58 }, .5), line: inked() }; this.dim = solid({ roughness: .8, color: '#a9a4b8' }, .15); this.sea = sea(); this.shade = new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }); this.disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.tiles = []; this.units = new Map(); this.marks = []; this.fx = []; this.tags = new Map(); this.look = new THREE.Vector3(); this.want = new THREE.Vector3(); this.yaw = this.wantYaw = Math.PI / 4; this.zoom = this.wantZoom = 20; this.pitch = .82; this.speed = 1; this.orbit = false; this.on = {}; this.drift = [0, 0]; this.shake = 0; this.hover = -1; this.chatter = true; this.talk = []; this.slow = this.frames = this.late = 0; this.warm = 1500;
    this.ray = new THREE.Raycaster(); this.controls(); const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas.parentElement); this.resize();
    this.clock = performance.now(); const loop = n => { requestAnimationFrame(loop); const raw = n - this.clock, dt = Math.min(.05, raw / 1000); this.clock = n; this.tune(raw); this.frame(dt, n / 1000); }; requestAnimationFrame(loop);
  }
  tune(ms) { // if this device cannot keep up, give up sharpness before smoothness
    if (this.fixed || document.hidden || !this.s || ms > 3000) return; if (this.warm > 0) { this.warm -= ms; return; } this.slow += ms; this.frames++; if (this.slow < 1200) return; const avg = this.slow / this.frames; this.slow = this.frames = 0; this.late = avg > 28 ? this.late + (avg > 60 ? 2 : 1) : 0; if (this.late > 1 && this.quality < 4) { this.late = 0; this.setQuality(this.quality + (avg > 90 ? 2 : 1)); this.warm = 500; }
  }
  setQuality(q) { this.quality = q = Math.min(4, q); this.r.setPixelRatio(q > 3 ? .75 : this.ratios[Math.min(2, q)]); this.resize(); if (q > 1 && this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; this.sun.shadow.mapSize.set(1024, 1024); } if (q > 2) this.mats.line.visible = false; if (q > 2) { this.r.shadowMap.enabled = false; this.mat.needsUpdate = this.mats.unit.needsUpdate = this.dim.needsUpdate = this.sea.needsUpdate = true; } }
  resize() { const e = this.canvas.parentElement, w = e.clientWidth || 1, h = e.clientHeight || 1; this.w = w; this.h = h; this.r.setSize(w, h, false); U.res.value.set(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  /* ----- state ----- */
  reset(s, viewer) { // viewer: whose fog applies, or -1 for none
    for (const t of this.tiles) this.drop(t.m); for (const u of this.units.values()) this.sc.remove(u.m); for (const e of this.tags.values()) e.remove(); for (const f of this.fx) { if (f.o) this.sc.remove(f.o); if (f.el) f.el.remove(); f.end && f.end(); }
    this.units.clear(); this.tags.clear(); this.fx = []; this.talk = []; this.mark([]); this.s = s; this.viewer = viewer; this.n = s.size; this.tiles = s.ter.map(() => ({ sig: '', m: null })); this.fresh = true; this.warm = 1200;
    if (this.base) this.sc.remove(this.base); const n = this.n, b = new Build(); b.box('#54407a', 0, -.98, 0, n + .62, .44, n + .62, 0, 0, 0, .12).box('#2f2142', 0, -1.2, 0, n + .3, .3, n + .3, 0, 0, 0, .08).slab('#d9a441', 0, -.62, 0, n + .2, .09, n + .2); this.base = new THREE.Mesh(b.done(), this.mat); this.base.receiveShadow = true; this.sc.add(this.base);
    const d = n * .62; Object.assign(this.sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: 60 }); this.sun.shadow.camera.updateProjectionMatrix(); this.sun.position.set(-13, 21, 8); this.sync(); this.fresh = false;
  }
  team(p) { // a disc in the owner's colour with a pale rim, so it shows on ground of any colour
    const t = this.s.players[p].tribe, m = this.teams || (this.teams = {}); if (m[t]) return m[t]; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), h = Engine.TRIBES[t].color, ring = (r, w, k, a) => { x.globalAlpha = a; x.strokeStyle = k; x.lineWidth = w; x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); };
    x.globalAlpha = .3; x.fillStyle = h; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.fill(); ring(57, 7, '#fffaf0', .95); ring(50, 9, h, 1); const T = new THREE.CanvasTexture(c); T.encoding = THREE.sRGBEncoding; T.anisotropy = 4; return m[t] = new THREE.MeshBasicMaterial({ map: T, transparent: true, depthWrite: false });
  }
  trail(path, p) { // an outline where it set off and dashes to where it went; a rival's stay until you act
    if (this.speed >= 20 || path.length < 2) return; const g = new THREE.Group(), c = Models.col(Engine.TRIBES[this.s.players[p].tribe].color), mk = k => new THREE.MeshBasicMaterial({ color: k, transparent: true, depthTest: false, depthWrite: false }), a = mk(Models.col('#fffaf0')), b = mk(c), F = this.trailG || (this.trailG = [[.075, .05], [.33, .27]].map(([o, i], n) => n ? [new THREE.RingGeometry(.1, .2, 4, 1), new THREE.RingGeometry(.125, .175, 4, 1)] : [new THREE.CircleGeometry(.08, 20), new THREE.CircleGeometry(.055, 20)]).map(l => l.map(q => q.rotateX(-Math.PI / 2)))), dots = [];
    const put = (n, x, y, z, at) => { const d = new THREE.Group(); F[n].forEach((q, i) => { const m = new THREE.Mesh(q, i ? b : a); m.renderOrder = 2 + i; d.add(m); }); d.position.set(x, y + .03, z); d.at = at; d.visible = false; g.add(d); dots.push(d); };
    path.forEach((t, i) => { if (!this.seen(t)) return; const [x, z] = this.xz(t); if (!i) put(1, x, this.top(t), z, 0); else { const f = path[i - 1], [X, Z] = this.xz(f), n = 4; if (!this.seen(f)) return; for (let k = 1; k <= n; k++) { const q = k / (n + .6), l = i - 1 + q; if (i === path.length - 1 && q > .72) continue; put(0, X + (x - X) * q, q < .5 ? this.top(f) : this.top(t), Z + (z - Z) * q, l); } } });
    this.sc.add(g); for (const q of this.fx) if (q.trail && q.who !== p) q.dim = true; const mine = p === this.viewer, hold = mine ? 1.6 : 14, f = { o: g, who: p, trail: !mine, t: 0, d: hold, run: k => { const s = k * hold, o = Math.min(1, (1 - k) * hold * 2.5) * (f.dim ? .4 : .92); a.opacity = b.opacity = o; for (const d of dots) d.visible = s > d.at * .3 && (d.at || !this.s.uat[path[0]]); }, end: () => { a.dispose(); b.dispose(); } }; this.fx.push(f);
  }
  wipe() { for (const f of this.fx) if (f.trail) { f.t = f.d - .4; f.trail = false; } }
  drop(m) { if (!m) return; this.sc.remove(m); m.traverse(o => o.geometry && o.geometry.dispose()); }
  seen(i) { return this.viewer < 0 || !!this.s.players[this.viewer].seen[i]; }
  xz(i) { const c = (this.n - 1) / 2; return [i % this.n - c, ((i / this.n) | 0) - c]; }
  top(i) { const t = this.s.ter[i]; if (this.s.road[i] && Engine.isWater(t)) return 0; return t === T.MOUNTAIN ? .22 : this.s.cat[i] >= 0 && this.s.uat[i] ? .2 : LEVEL(t); }
  sig(i) {
    const s = this.s; if (!this.seen(i)) return '?'; const n = this.n, x = i % n, y = (i / n) | 0, o = Engine.tileOwner(s, i), c = Engine.cityAt(s, i), at = (X, Y) => X < 0 || Y < 0 || X >= n || Y >= n ? -9 : Y * n + X, wet = Engine.isWater(s.ter[i]);
    const D = [[0, -1], [1, 0], [0, 1], [-1, 0]], border = o < 0 ? [] : D.filter(([a, b]) => { const j = at(x + a, y + b); return j === -9 || Engine.tileOwner(s, j) !== o; }), blend = [], land = [], deep = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = at(x + a, y + b), k = j !== -9 && this.seen(j), w = k && Engine.isWater(s.ter[j]); if (wet) { land.push(k && !w ? 1 : 0); deep.push(w ? +(s.ter[j] === T.OCEAN) : k ? 0 : -1); } else blend.push(k && !w ? s.biome[j] : 0); }
    const link = s.road[i] ? [[0, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]].filter(([a, b]) => { const j = at(x + a, y + b); return j !== -9 && (s.road[j] || s.cat[j] >= 0); }) : null;
    return { x: i, n, ter: s.ter[i], biome: s.biome[i], res: this.viewer < 0 || Engine.shows(s, this.viewer, s.res[i]) ? s.res[i] : '', bld: s.bld[i], lvl: s.bld[i] === 'market' ? (o >= 0 ? Engine.marketIncome(s, i, o) : 0) : /temple/.test(s.bld[i]) ? 1 + Math.min(4, ((s.turn - s.born[i]) / 3) | 0) : 0, bridge: wet && s.road[i] ? +!(x > 0 && x < n - 1 && s.ter[i - 1] < T.SHALLOW && s.ter[i + 1] < T.SHALLOW) : 0, site: s.site[i], unit: !!s.uat[i], road: link, border, blend, land, deep, edge: wet ? D.filter(([a, b]) => at(x + a, y + b) === -9) : [], color: o >= 0 ? Engine.TRIBES[s.players[o].tribe].color : '#fff', city: c && { id: c.id, lvl: c.lvl, capital: c.capital, walls: c.walls, workshop: c.workshop, parks: c.parks }, cityTribe: c && s.players[c.p].tribe };
  }
  syncLanes() { // pale lines on the water join ports that feed each other
    const s = this.s, all = s.players.flatMap(p => Engine.lanes(s, p.id)).filter(w => w.every(i => this.seen(i))), k = all.join('|'); if (k === this.laneKey) return; this.laneKey = k; this.drop(this.laneMesh); this.laneMesh = null; if (!all.length) return;
    const b = new Build(), done = new Set(), y = i => LEVEL(s.ter[i]) + .012; for (const w of all) for (let i = 1; i < w.length; i++) { const a = w[i - 1], c = w[i], e = a < c ? a + '-' + c : c + '-' + a; if (done.has(e)) continue; done.add(e); const [x, z] = this.xz(a), [u, v] = this.xz(c); b.slab('#c9f4ff', (x + u) / 2, Math.max(y(a), y(c)), (z + v) / 2, .05, .008, Math.hypot(u - x, v - z), Math.atan2(u - x, v - z)); }
    this.laneMesh = new THREE.Mesh(b.done(), this.lm || (this.lm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .75 }))); this.sc.add(this.laneMesh);
  }
  syncTiles() {
    this.syncLanes(); const s = this.s; for (let i = 0; i < s.ter.length; i++) {
      const o = this.sig(i), k = o === '?' ? o : JSON.stringify(o), t = this.tiles[i]; if (t.sig === k) continue; const was = t.sig, [x, z] = this.xz(i), g = new THREE.Group(); g.position.set(x, 0, z);
      if (o === '?') { const m = new THREE.Mesh(buildCloud(i), this.mat); m.receiveShadow = m.castShadow = true; g.add(m); } else { const b = buildTile(o); if (b.solid) { const m = new THREE.Mesh(b.solid, this.mat); m.castShadow = m.receiveShadow = true; g.add(m); } if (b.water) { const m = new THREE.Mesh(waterGeo(b.water), this.sea); m.receiveShadow = true; g.add(m); } }
      if (t.m && was === '?' && !this.fresh && !calm) { const m = t.m, w = .04 * (i % 5); this.fx.push({ o: m, t: -w, d: .55, run: k => { k = Math.max(0, k); m.position.y = ease(k) * .8; m.position.x = x + k * k * .5; m.scale.setScalar(Math.max(.01, 1 - k * k)); }, end: () => this.drop(m) }); } else this.drop(t.m);
      if (!this.fresh && was && was !== '?' && !calm) { const a = JSON.parse(was); if (o !== '?' && (a.bld !== o.bld || a.ter !== o.ter || (o.city && (!a.city || a.city.lvl !== o.city.lvl)))) this.tween(.38, q => { const e = 1 + 2.4 * Math.pow(q - 1, 3) + 1.4 * Math.pow(q - 1, 2); g.scale.y = Math.max(.05, .55 + .45 * e); }); }
      t.m = g; this.sc.add(g); t.sig = k;
    }
  }
  raise(u, pop) {
    const tr = Engine.tribeOf(this.s, u.p), boat = u.ship || null;
    const a = new Actor(u, tr, this.mats, boat); a.g.rotation.y = this.yaw; const b = new THREE.Mesh(this.disc, this.shade); b.renderOrder = 0; a.g.add(b); const r = new THREE.Mesh(this.foot || (this.foot = new THREE.PlaneGeometry(.68, .68).rotateX(-Math.PI / 2)), this.team(u.p)); r.position.y = .02; r.renderOrder = 1; a.g.add(r); const e = { a, m: a.g, id: u.id, b, r, off: (Models.noise(u.id * 5.1) - .5) * .5 }; this.units.set(u.id, e); this.sc.add(a.g); if (pop && !calm) a.do('pop', .45); return e;
  }
  sync() {
    const s = this.s, live = new Set(); this.syncTiles();
    for (const u of s.units) {
      if (!this.seen(u.pos)) continue; live.add(u.id); const tr = Engine.tribeOf(s, u.p), boat = u.ship || null, [x, z] = this.xz(u.pos); let e = this.units.get(u.id);
      if (!e) e = this.raise(u, !this.fresh);
      const k = Actor.key(u, tr, boat); if (e.a.key !== k) e.a.dress(u, tr, boat);
      e.m.position.set(x, this.top(u.pos), z); e.pos = u.pos; e.b.scale.setScalar(Math.max(.36, e.a.wide * .95)); e.r.material = this.team(u.p); e.r.scale.setScalar(u.type === 'giant' ? 1.3 : u.type === 'spore' ? .8 : 1); e.b.position.y = .012; e.b.visible = !boat;
      const mine = u.p === s.cur && u.p === this.viewer; e.idle = (mine || this.orbit) && !(u.moved && u.acted); e.spent = mine && !!u.moved && !!u.acted; e.weak = u.hp <= u.max * .4; for (const m of e.a.meshes) m.material = e.spent ? this.dim : this.mats.unit;
    }
    for (const [id, e] of this.units) if (!live.has(id)) { this.sc.remove(e.m); this.units.delete(id); } this.tag();
  }
  /* ----- floating labels ----- */
  tag() {
    const s = this.s, live = new Set(); if (this.noTags) { for (const e of this.tags.values()) e.remove(); this.tags.clear(); return; }
    const put = (k, cls, pos, h, fill, sg) => { live.add(k); let e = this.tags.get(k); if (!e) { e = document.createElement('div'); this.labels.appendChild(e); this.tags.set(k, e); } e._pos = pos; e._h = h; if (e._sg !== sg) { e._sg = sg; e.className = cls; e.replaceChildren(); fill(e); } };
    for (const u of s.units) if (this.seen(u.pos)) {
      const m = this.units.get(u.id); if (!m) continue; const f = this.hint && this.hint.get(u.id), c = Engine.TRIBES[s.players[u.p].tribe].color, st = (u.burn ? ' burn' : '') + (u.root ? ' root' : ''), db = Engine.defBonus(s, u), guard = db > 1 ? (db > 2 ? ' wall' : ' guard') : '', up = u.p === this.viewer && Engine.canPromote(s, u) ? ' up' : '';
      put('u' + u.id, 'hp' + st + guard + up, m, m.a.tall + .16, e => { e.style.setProperty('--c', c); const n = document.createElement('span'), w = document.createElement('i'), q = document.createElement('em'); n.textContent = u.hp; q.style.width = 100 * u.hp / u.max + '%'; if (u.hp <= u.max * .4) q.className = 'low'; w.appendChild(q); const g = document.createElement('u'); g.innerHTML = glyph(u.ship && u.ship !== 'raft' ? u.ship : u.type); e.append(g, n, w); if (f) { const b = document.createElement('b'); b.textContent = f.convert ? 'Convert' : f.kill ? 'KO' : '-' + f.dmg; e.appendChild(b); } }, [u.hp, u.max, u.p, st + guard + up + (u.ship || ''), f ? f.dmg + '/' + f.kill : ''].join());
    }
    for (const c of s.cities) if (this.seen(c.pos)) put('c' + c.id, 'plate', c.pos, -.05, e => {
      e.style.setProperty('--c', Engine.TRIBES[s.players[c.p].tribe].color); const own = c.p === this.viewer, r = document.createElement('div'), l = document.createElement('i'), n = document.createElement('span'), p = document.createElement('u'), k = Engine.cityUnits(s, c); l.innerHTML = c.capital ? CROWN : c.link ? LINK : ''; if (l.innerHTML) r.append(l); n.textContent = c.name; r.append(n); const m = document.createElement('b'); m.innerHTML = STAR + Engine.cityIncome(s, c); r.append(m);
      for (let i = 0; i <= c.lvl; i++) { const d = document.createElement('s'); if (i < Math.abs(c.pop)) d.className = c.pop < 0 ? 'neg' : 'on'; if (own && i < k) d.append(document.createElement('q')); p.append(d); } e.append(r, p);
    }, [c.name, c.lvl, c.pop, c.p, c.link, c.capital, Engine.cityIncome(s, c), Engine.cityUnits(s, c)].join());
    for (const [k, e] of this.tags) if (!live.has(k)) { e.remove(); this.tags.delete(k); }
  }
  /* ----- personality ----- */
  say(id, kind, chance = 1, text) { // a speech bubble and a burst of tribe-babble
    if (!this.chatter || this.noTags || Math.random() > chance) return; const e = this.units.get(id), u = Engine.byId(this.s, id) || (e && { id, type: e.a.type }); if (!e || !u || !this.seen(e.pos)) return; for (const f of this.talk.filter(f => f.id === id || this.talk.length > 2)) { f.t = f.d; } const line = text || Folk.line(u, e.a.tribe, kind);
    const P = this.project(e, e.a.tall + .16), Q = (x, y) => [...this.units.values()].some(o => { if (o === e) return false; const p = this.project(o, o.a.tall / 2); return Math.abs(p.x - x) < 95 && Math.abs(p.y - y) < 42; }), side = !Q(P.x, P.y - 34) ? '' : !Q(P.x + 105, P.y + 8) && P.x < this.w - 230 ? ' right' : P.x > 230 ? ' left' : ''; const el = document.createElement('div'); el.className = 'say' + side; el.style.setProperty('--c', Engine.TRIBES[e.a.tribe].color); const q = document.createElement('p'); q.textContent = line; el.appendChild(q); this.labels.appendChild(el); const f = { id, el, t: 0, d: 1.5 + line.length * .035, pos: e, h: e.a.tall + .16, run: k => { el.style.opacity = k > .88 ? (1 - k) / .12 : 1; }, end: () => { this.talk.splice(this.talk.indexOf(f), 1); } }; this.talk.push(f); this.fx.push(f); this.on.voice && this.on.voice(e.a.tribe, u.type, line.length);
  }
  react(id, act, d) { const e = this.units.get(id); if (e && !calm) e.a.do(act, d); }
  cheer(pos, p, r = 2) { for (const u of this.s.units) if (u.p === p && Engine.dist(this.n, u.pos, pos) <= r) { const e = this.units.get(u.id); if (e && !calm) setTimeout(() => e.a.do('cheer', .95), Math.random() * 220 / this.speed); } }
  trinket(k, a) { // a tossed coin, a blown bubble
    if (calm) return; const at = a.g.position, z0 = a.k / 1.36, y0 = at.y + .62 * z0, r = a.g.rotation.y, coin = k === 'coin', m = new THREE.Mesh(this[k + 'G'] || (this[k + 'G'] = coin ? new THREE.CylinderGeometry(.045, .045, .014, 16) : new THREE.SphereGeometry(.07, 14, 10)), this[k + 'M'] || (this[k + 'M'] = coin ? new THREE.MeshStandardMaterial({ color: '#f0a800', roughness: .3 }) : new THREE.MeshStandardMaterial({ color: '#c8f4ff', roughness: .1, transparent: true, opacity: .55 }))), x = at.x + (Math.sin(r) + Math.cos(r)) * .16 * z0, z = at.z + (Math.cos(r) - Math.sin(r)) * .16 * z0; this.sc.add(m);
    this.fx.push({ o: m, t: coin ? -.25 : -.3, d: coin ? .75 : 1.5, run: q => { q = Math.max(0, q); if (coin) { m.position.set(x, y0 - .1 + 2.1 * q * (1 - q), z); m.rotation.x = q * 26; m.visible = q > 0; } else { m.position.set(at.x + Math.sin(r) * .26 + Math.sin(q * 9) * .04, y0 + q * .75, at.z + Math.cos(r) * .26); m.scale.setScalar(Math.max(.01, q > .96 ? 1.5 : Math.min(1, q * 5))); } } });
  }
  /* ----- markers ----- */
  mark(list) { // [{pos, kind}] kind: sel move hit power net
    for (const m of this.marks) this.sc.remove(m); if (!this.mg) {
      const flat = g => g.rotateX(-Math.PI / 2), C = { sel: '#ffffff', move: '#ffffff', hit: '#ff2f3f', power: '#ffc928', net: '#eb9bff', edge: '#2a1c36' }, s = new THREE.Shape(), q = (o, r, R) => { o.moveTo(-r + R, -r); o.lineTo(r - R, -r); o.quadraticCurveTo(r, -r, r, -r + R); o.lineTo(r, r - R); o.quadraticCurveTo(r, r, r - R, r); o.lineTo(-r + R, r); o.quadraticCurveTo(-r, r, -r, r - R); o.lineTo(-r, -r + R); o.quadraticCurveTo(-r, -r, -r + R, -r); }; q(s, .485, .13); const h = new THREE.Path(); q(h, .435, .1); s.holes.push(h);
      this.mg = { sel: flat(new THREE.ShapeGeometry(s, 8)), dot: flat(new THREE.CircleGeometry(.13, 32)), halo: flat(new THREE.RingGeometry(.13, .165, 32)), ring: flat(new THREE.RingGeometry(.4, .47, 44, 1)), tick: flat(new THREE.PlaneGeometry(.07, .15)) }; this.mm = {}; for (const k in C) this.mm[k] = new THREE.MeshBasicMaterial({ color: Models.col(C[k]), transparent: true, opacity: k === 'edge' ? .42 : .95, depthTest: false, depthWrite: false }); this.mm.sel.depthTest = true;
    }
    this.marks = list.map(({ pos, kind }) => {
      const g = new THREE.Group(), add = (geo, mat, o = 3) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = o; g.add(m); return m; }, [x, z] = this.xz(pos); if (kind === 'sel') add(this.mg.sel, this.mm.sel, 1); else if (kind === 'move' || kind === 'net') { add(this.mg.halo, this.mm.edge, 2); add(this.mg.dot, this.mm[kind]); } else { add(this.mg.ring, this.mm[kind]); for (let i = 0; i < 4; i++) { const t = add(this.mg.tick, this.mm[kind]), a = i * Math.PI / 2; t.position.set(Math.sin(a) * .47, 0, Math.cos(a) * .47); t.rotation.y = a; } }
      const c = this.s.cat[pos] >= 0; g.position.set(x, (this.s.ter[pos] === T.MOUNTAIN ? (kind === 'sel' ? .02 : .35) : c && kind !== 'sel' ? .2 : LEVEL(this.s.ter[pos])) + .032, z); g.kind = kind; g.pos = pos; this.sc.add(g); return g;
    });
    this.aimed = new Set(list.filter(m => m.kind === 'hit').map(m => m.pos));
  }
  /* ----- animation ----- */
  tween(d, run) { return new Promise(end => { d /= this.speed; if (d < .02) { run(1); return end(); } this.fx.push({ t: 0, d, run, end }); }); }
  float(pos, text, cls = '') { if (!this.seen(pos) || (this.noTags && /\+|Rested/.test(text))) return; const el = document.createElement('div'); el.className = 'pop ' + cls; el.textContent = text; this.labels.appendChild(el); const f = { el, t: 0, d: 1.15, pos, h: .9, z: 1, run: k => { f.h = .85 + ease(Math.min(1, k * 1.6)) * .6; f.z = k < .16 ? .4 + k * 5 : Math.max(1, 1.2 - (k - .16) * 1.6); el.style.opacity = k > .7 ? (1 - k) / .3 : 1; } }; this.fx.push(f); }
  burst(pos, color, n = 10, up = 1, size = 1) {
    if (!this.seen(pos) || calm) return; const [x, z] = this.xz(pos), g = this.bg || (this.bg = new THREE.SphereGeometry(.055, 8, 6)), m = new THREE.MeshBasicMaterial({ color: Models.col(color) }), y = Math.max(0, this.top(pos));
    for (let i = 0; i < n; i++) { const o = new THREE.Mesh(g, m), a = Math.random() * 6.28, v = .4 + Math.random() * .6, s = size * (.6 + Math.random() * .8); this.sc.add(o); this.fx.push({ o, t: 0, d: .5 + Math.random() * .35, run: k => { const e = 1 - (1 - k) * (1 - k); o.position.set(x + Math.cos(a) * v * e, y + .22 + up * (1.6 * k - 2 * k * k), z + Math.sin(a) * v * e); o.scale.setScalar(Math.max(.01, s * (1 - k * k))); } }); }
  }
  dust(x, y, z, n = 4) { if (calm) return; const g = this.bg || (this.bg = new THREE.SphereGeometry(.055, 8, 6)), m = this.dm || (this.dm = new THREE.MeshBasicMaterial({ color: Models.col('#fff4dc'), transparent: true, opacity: .75 })); for (let i = 0; i < n; i++) { const o = new THREE.Mesh(g, m), a = i * 6.28 / n + Math.random(); this.sc.add(o); this.fx.push({ o, t: 0, d: .34, run: k => { o.position.set(x + Math.cos(a) * (.12 + k * .2), y + .04 + k * .07, z + Math.sin(a) * (.12 + k * .2)); o.scale.setScalar(Math.max(.01, (1 - k) * .95)); } }); } }
  ghost(e) { // defeated, but with a sense of occasion
    const b = new Build(); b.dome('#ffffff', 0, .06, 0, .13, .2); for (let i = 0; i < 6; i++) b.ball('#ffffff', Math.cos(i * 1.05) * .09, .06, Math.sin(i * 1.05) * .09, .045, 1, 1); for (const s of [-1, 1]) b.ball('#3a2a4a', s * .045, .16, .112, .02, 1.3, 1); b.ball('#3a2a4a', 0, .11, .128, .015, 1.4, 0); b.ring('#ffd24a', 0, .32, 0, .08, .16);
    const m = new THREE.Mesh(b.done(), this.gm || (this.gm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .85 }))), p = e.m.position.clone(); this.sc.add(m); this.fx.push({ o: m, t: 0, d: 1.25, run: k => { m.position.set(p.x + Math.sin(k * 9) * .09, p.y + .15 + k * 1.25, p.z); m.rotation.y = this.yaw + Math.sin(k * 7) * .4; m.scale.setScalar(Math.max(.01, 1.3 * Math.min(1, k * 7) * (k > .75 ? (1 - k) * 4 : 1))); } });
  }
  face(e, x, z, hold = 1.1) { if (!e) return; e.turn = Math.atan2(x - e.m.position.x, z - e.m.position.z); e.until = this.now + hold / Math.min(3, this.speed); }
  wound(id, n) { // the badge drops with the blow, not after the exchange
    const e = this.tags.get('u' + id); if (!e || e._sg === 'gone') return; const s = e.querySelector('span'), q = e.querySelector('em'), b = e.querySelector('b'); if (!s) return; const h = Math.max(0, +s.textContent - n), max = +e._sg.split(',')[1]; if (b) b.remove(); s.textContent = h; q.style.width = 100 * h / max + '%'; q.className = h <= max * .4 ? 'low' : ''; e._sg = 'hit'; if (!h) { e.remove(); this.tags.delete('u' + id); }
  }
  jolt(n) { if (!calm) this.shake = Math.max(this.shake, n); }
  async strike(e, d, from, at, dmg, o = {}) { // one side of an exchange: wind up, commit, land it
    const [ax, az] = this.xz(from), [bx, bz] = this.xz(at), len = Math.hypot(bx - ax, bz - az), D = (o.big ? .85 : .6) * (o.back ? .85 : 1); const land = () => { this.on.sound && this.on.sound(o.big ? 'slam' : 'hit'); if (d) this.wound(d.id, dmg); this.float(at, '-' + dmg, dmg >= 8 ? 'bad huge' : 'bad'); this.burst(at, '#fff3d0', 6 + Math.min(10, dmg)); if (d && !calm) d.a.do('hit', .55); this.jolt(o.big ? .16 : .03 + dmg * .006); };
    this.face(e, bx, bz); if (d) this.face(d, ax, az); if (e && !calm) e.a.do('swing', D / this.speed, { shoot: o.ranged && !o.boat && e.a.type === 'archer' }); const home = e && e.m.position.clone();
    if (o.ranged) { await this.tween(D * .45, () => {}); if (this.seen(from) || this.seen(at)) { const g = new THREE.Mesh(this.shots[o.shot] || (this.shots[o.shot] = shot(...o.shot.split('-'))), this.mats.unit), arc = len * (o.shot.startsWith('archer') ? .16 : .36), y0 = this.top(from) + .36, y1 = this.top(at) + .25, v = new THREE.Vector3(); this.sc.add(g); this.on.sound && this.on.sound('whoosh'); await this.tween(.1 * len + .1, k => { const p = q => v.set(ax + (bx - ax) * q, y0 + (y1 - y0) * q + Math.sin(q * Math.PI) * arc, az + (bz - az) * q); p(Math.min(1.02, k + .03)); const n = v.clone(); p(k); g.position.copy(v); if (o.shot.startsWith('archer')) g.lookAt(n); else { g.rotation.x = k * 9; g.rotation.y = this.yaw; } }); this.sc.remove(g); } land(); await this.tween(.26, () => {}); }
    else { const px = bx - ax, pz = bz - az, L = o.big ? .3 : .42; await this.tween(D * .52, k => { if (!e) return; const q = k < .62 ? -.13 * Math.sin(k / .62 * Math.PI * .5) : -.13 + (L + .13) * Math.pow((k - .62) / .38, 2); e.m.position.x = home.x + px * q; e.m.position.z = home.z + pz * q; }); land(); await this.tween(.055, () => {}); await this.tween(D * .4, k => { if (!e) return; const q = L * (1 - ease(k)); e.m.position.x = home.x + px * q; e.m.position.z = home.z + pz * q; }); }
  }
  async play(ev) { // events from one action; the state has already moved on
    this.shots = this.shots || {}; this.busy = true; for (const f of this.talk) f.t = Math.max(f.t, f.d - .12); if (this.s.cur === this.viewer && ev.some(e => e.path || e.t === 'attack' || e.t === 'end')) this.wipe(); for (const [k, e] of this.tags) if (k[0] === 'u') { const b = e.querySelector('b'); if (b) { b.remove(); e._sg += ' '; } } this.syncTiles(); const S = (id, k, c) => { const v = Engine.byId(this.s, id); this.say(id, k, v && v.p === this.viewer ? c : c * .4); }, slow = this.speed < 20;
    for (const e of ev) {
      let u = this.units.get(e.id);
      if (e.path && !u && e.path.some(i => this.seen(i))) { // stepping out of the fog: start it on the last hidden tile
        const v = Engine.byId(this.s, e.id); if (v) { e.path = e.path.slice(Math.max(0, e.path.findIndex(i => this.seen(i)) - 1)); u = this.raise(v); const [x, z] = this.xz(e.path[0]); u.m.position.set(x, this.top(e.path[0]), z); u.pos = e.path[0]; u.b.scale.setScalar(Math.max(.36, u.a.wide * .95)); u.hid = !this.seen(e.path[0]); }
      }
      if (e.path && u) { // move, shove, tunnel, lift
        if (!e.path.some(i => this.seen(i))) continue;
        if (e.t === 'tunnel') { this.on.sound && this.on.sound('whoosh'); this.burst(e.path[0], '#e48bff', 12); const y = u.m.position.y; await this.tween(.26, k => { u.m.position.y = y - ease(k) * 1.1; u.m.rotation.y += .25; }); const [x, z] = this.xz(e.path[1]), y1 = this.top(e.path[1]); this.burst(e.path[1], '#e48bff', 12); await this.tween(.3, k => { u.m.position.set(x, y1 - 1.1 + ease(k) * 1.1 + Math.sin(k * Math.PI) * .2, z); u.m.rotation.y += .2; }); this.dust(x, y1, z, 6); continue; }
        const w = Engine.byId(this.s, e.id), who = w ? w.p : this.s.cur; if (e.t === 'move') this.trail(e.path, who); this.labels.classList.add('moving');
        for (let i = 1; i < e.path.length; i++) {
          const [ax, az] = this.xz(e.path[i - 1]), [bx, bz] = this.xz(e.path[i]), ay = i === 1 ? u.m.position.y : this.top(e.path[i - 1]), by = this.top(e.path[i]), lift = e.t === 'lift', wet = u.a.boat, dg = Math.hypot(bx - ax, bz - az), hop = lift ? 1.7 : e.t === 'shove' ? .3 : wet ? 0 : u.a.big ? .07 : u.a.ride ? .11 : .15, d = lift ? .75 : (u.a.big ? .46 : u.a.ride ? .28 : .35) * (dg > 1.2 ? 1.15 : 1);
          if (e.t === 'move') { u.turn = Math.atan2(bx - ax, bz - az); u.until = this.now + 1.1; if (!wet && !calm) u.a.do('hop', d / this.speed, { wad: i % 2 ? 1 : -1 }); this.on.sound && this.on.sound(wet ? 'row' : u.a.big ? 'thud' : 'step'); } else { this.on.sound && this.on.sound('whoosh'); if (lift && !calm) u.a.do('hop', d / this.speed); }
          await this.tween(d, k => { if (u.hid) u.m.visible = k > .5; const q = e.t === 'move' ? k * .35 + ease(k) * .65 : ease(k); u.m.position.set(ax + (bx - ax) * q, ay + (by - ay) * q + Math.sin(k * Math.PI) * hop, az + (bz - az) * q); }); if (!wet && !Engine.isWater(this.s.ter[e.path[i]])) this.dust(bx, by, bz, u.a.big ? 8 : 4); if (u.a.big) this.jolt(.05);
        }
        u.hid = false; u.m.visible = true; u.pos = e.path[e.path.length - 1]; this.labels.classList.remove('moving'); if (e.t === 'move') { if (!calm) u.a.do('land', .3); if (slow) S(e.id, 'move', .16); }
      } else if (e.t === 'attack') {
        if (!this.seen(e.at)) continue; const d = this.units.get(e.target), big = u && u.a.big, W = u ? (u.a.boat ? 'boat' : u.a.type) + '-' + u.a.tribe : 'archer-ember';
        await this.strike(u, d, e.from, e.at, e.dmg, { ranged: e.ranged, big, shot: W, boat: u && u.a.boat });
        if (e.ret > 0) { await this.tween(.08, () => {}); await this.strike(d, u, e.at, e.from, e.ret, { back: 1, ranged: e.ranged, big: d && d.a.big, shot: d ? (d.a.boat ? 'boat' : d.a.type) + '-' + d.a.tribe : W, boat: d && d.a.boat }); }
        if (!e.kill && slow) { if (Math.random() < .5) S(e.id, 'hit', .45); else S(e.target, 'hurt', .6); }
        if (e.kill && u && slow) { setTimeout(() => { if (this.units.get(e.id) === u && this.s.units.some(v => v.id === e.id)) { if (!calm) u.a.do('cheer', .9); S(e.id, 'kill', .55); } }, 480 / this.speed); }
      } else if (e.t === 'die') { const tag = this.tags.get('u' + e.id); if (tag) { tag.remove(); this.tags.delete('u' + e.id); } if (this.seen(e.pos)) this.burst(e.pos, '#cdbfe0', 12, .8, 1.3); if (u) { this.on.sound && this.on.sound('die'); if (!calm) this.ghost(u); const a = Math.random() < .5 ? -1 : 1; await this.tween(.32, k => { u.m.rotation.z = a * k * 1.4; u.m.position.y += .012 * (1 - k * 2); u.m.scale.setScalar(Math.max(.01, 1 - k * k)); }); this.sc.remove(u.m); this.units.delete(e.id); const pal = slow && this.s.units.find(v => v.p === e.p && v.type !== 'spore' && v.type !== 'giant' && Engine.dist(this.n, v.pos, e.pos) <= 1); if (pal && e.p >= 0) { this.react(pal.id, 'hit', .5); this.say(pal.id, '', .8, Folk.name({ id: e.id, type: u.a.type }, u.a.tribe) + '!'); } } }
      else if (e.t === 'rewind') { if (this.seen(e.from)) { this.float(e.from, 'Rewind!', 'gold'); this.burst(e.from, '#ffd23c', 18); this.on.sound && this.on.sound('magic'); if (u) await this.tween(.55, k => { u.m.rotation.y -= .1 + k * .7; u.m.scale.setScalar(Math.max(.01, 1 - k * k)); }); } if (u) { u.m.scale.setScalar(1); const [x, z] = this.xz(e.pos); u.m.position.set(x, this.top(e.pos), z); u.pos = e.pos; if (!calm) u.a.do('pop', .4); if (slow) this.say(e.id, 'hurt', .8, 'Let us try that again.'); } }
      else if (e.t === 'power') { if (!this.seen(e.at)) continue; const c = { ember: '#ff8a35', tide: '#9ff0f2', myco: '#e48bff', hour: '#ffd23c', zeph: '#ffffff', gild: '#ffd23c' }[e.tribe]; this.float(e.at, Engine.TRIBES[e.tribe].power.name, 'gold'); this.burst(e.at, c, 30, 1.6, 1.4); this.jolt(.1); this.on.sound && this.on.sound('magic'); const v = this.s.uat[e.at], a = v && this.units.get(v.id); if (a && e.tribe === 'hour' && !calm) a.a.do('cheer', .7); await this.tween(.4, () => {}); }
      else if (e.t === 'hurt') { this.wound(e.id, e.dmg); this.float(e.pos, '-' + e.dmg, 'bad'); this.burst(e.pos, '#ff8a35', 7); if (u && !calm) u.a.do('hit', .5); await this.tween(.22, () => {}); }
      else if (e.t === 'heal') { this.float(e.pos, 'Rested', 'good'); if (slow) S(e.id, 'sleep', .5); }
      else if (e.t === 'convert') { if (!this.seen(e.at)) continue; const d = this.units.get(e.target), [x, z] = this.xz(e.at); this.face(u, x, z); if (u && !calm) u.a.do('cheer', .8); this.on.sound && this.on.sound('magic'); await this.tween(.35, () => {}); this.burst(e.at, '#b9f0ff', 26, 1.5, 1.2); if (d) await this.tween(.3, k => { d.m.rotation.y += .3 + k * .2; }); }
      else if (e.t === 'promote') { this.float(e.pos, 'Veteran!', 'gold'); this.burst(e.pos, '#ffd23c', 22, 1.5, 1.2); this.on.sound && this.on.sound('level'); if (u && !calm) u.a.do('cheer', .95); }
      else if (e.t === 'refit') { if (this.seen(e.pos)) { this.on.sound && this.on.sound('build'); this.burst(e.pos, '#fff3d0', 12); } }
      else if (e.t === 'meet') { if (e.p === this.viewer) { this.float(e.pos, '+' + e.stars + ' stars', 'gold'); this.burst(e.pos, '#ffd23c', 24, 1.5, 1.2); this.on.sound && this.on.sound('level'); } }
      else if (e.t === 'light') { if (e.p === this.viewer || this.viewer < 0) { this.float(e.pos, 'Lighthouse found', 'gold'); this.burst(e.pos, '#ffe88a', 24, 1.6, 1.2); } }
      else if (e.t === 'link') { if (e.p === this.viewer) this.float(e.pos, 'Linked to the capital', 'gold'); }
      else if (e.t === 'roam') { // the explorer, a pale figure that walks straight off into the fog
        if (e.p !== this.viewer || this.speed >= 20) continue; const b = new Build(); b.cone('#ffffff', 0, 0, 0, .11, .3, 14); b.ball('#ffffff', 0, .33, 0, .085, 1, 2); b.cyl('#ffe9a8', 0, .37, 0, .13, .02, 16).ball('#ffe9a8', 0, .39, 0, .07, .9, 1); const m = new THREE.Mesh(b.done(), this.xm || (this.xm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .85 }))); this.sc.add(m); this.on.sound && this.on.sound('level');
        for (let i = 1; i < e.path.length; i++) { const [ax, az] = this.xz(e.path[i - 1]), [bx, bz] = this.xz(e.path[i]), ay = this.top(e.path[i - 1]), by = this.top(e.path[i]); if (i % 3 === 1 && !this.onScreen(e.path[i])) this.centre(e.path[i]); await this.tween(.2, k => { m.position.set(ax + (bx - ax) * k, ay + (by - ay) * k + Math.sin(k * Math.PI) * .16, az + (bz - az) * k); }); } this.burst(e.path[e.path.length - 1], '#ffffff', 10); this.sc.remove(m); m.geometry.dispose();
      }
      else if (e.t === 'turncoat') { this.float(e.pos, 'Turned!', 'gold'); }
      else if (e.t === 'capture') { if (this.seen(e.pos)) { this.burst(e.pos, Engine.TRIBES[this.s.players[e.p].tribe].color, 28, 1.7, 1.3); this.on.sound && this.on.sound('win'); this.cheer(e.pos, e.p); const v = this.s.uat[e.pos]; if (v && slow) S(v.id, 'cheer', .9); await this.tween(.45, () => {}); } }
      else if (e.t === 'spawn') { const v = Engine.byId(this.s, e.id); if (v && v.p === this.viewer && slow) setTimeout(() => S(e.id, 'born', .7), 260); }
      else if (e.t === 'work') { if (this.seen(e.at)) { this.on.sound && this.on.sound('build'); const [x, z] = this.xz(e.at); this.dust(x, 0, z, 8); } }
      else if (e.t === 'pop') { this.float(e.pos, (e.n > 0 ? '+' : '') + e.n + ' population', e.n > 0 ? 'good' : 'bad'); }
      else if (e.t === 'level') { if (this.seen(e.pos)) { this.burst(e.pos, '#ffd23c', 20, 1.5, 1.2); this.on.sound && this.on.sound('level'); const c = this.s.cities[e.city]; if (c) this.cheer(e.pos, c.p); } }
    }
    this.busy = false; this.sync();
  }
  /* ----- camera ----- */
  centre(i, now) { const [x, z] = this.xz(i); this.want.set(x, 0, z); this.drift = [0, 0]; if (now) this.look.copy(this.want); }
  onScreen(i) { const p = this.project(i, 0); return p.x > this.w * .12 && p.x < this.w * .88 && p.y > this.h * .16 && p.y < this.h * .72; }
  project(at, h) { let x, y, z; if (typeof at === 'number') { [x, z] = this.xz(at); y = this.top(at); } else ({ x, y, z } = at.m.position); const v = (this.v3 || (this.v3 = new THREE.Vector3())).set(x, y + h, z).project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h }; }
  frame(dt, now) {
    if (!this.s) return; this.now = now; U.time.value = calm ? 0 : now % 3600; const k = 1 - Math.pow(.0012, dt); if (this.orbit && !calm) this.wantYaw += dt * .05; if (Math.abs(this.drift[0]) + Math.abs(this.drift[1]) > .3 && !this.held) { this.pan(this.drift[0] * dt * 60, this.drift[1] * dt * 60); const f = Math.pow(.02, dt); this.drift = [this.drift[0] * f, this.drift[1] * f]; }
    this.look.lerp(this.want, k); this.yaw += (this.wantYaw - this.yaw) * k; this.zoom += (this.wantZoom - this.zoom) * k; const c = Math.cos(this.pitch) * this.zoom, narrow = Math.max(1, .95 / this.cam.aspect); this.shake *= Math.pow(.0008, dt); const sx = Math.sin(now * 71) * this.shake, sy = Math.cos(now * 83) * this.shake; this.cam.position.set(this.look.x + Math.sin(this.yaw) * c * narrow + sx, Math.sin(this.pitch) * this.zoom * narrow + sy, this.look.z + Math.cos(this.yaw) * c * narrow - sx); this.cam.lookAt(this.look.x + sx, this.look.y + sy, this.look.z);
    if (this.shift) this.cam.setViewOffset(this.w, this.h, -this.shift[0] * this.w, -this.shift[1] * this.h, this.w, this.h); else if (this.cam.view) this.cam.clearViewOffset(); this.cam.updateMatrixWorld(); U.line.value = Math.max(.7, Math.min(1.8, 26 / (this.zoom * narrow))) * (this.h < 500 ? .8 : 1);
    for (const f of this.fx.slice()) { f.t += dt; const q = Math.min(1, f.t / f.d); f.run(q); if (q >= 1) { this.fx.splice(this.fx.indexOf(f), 1); if (f.o) this.sc.remove(f.o); if (f.el) f.el.remove(); f.end && f.end(); } }
    if (now - (this.looked || 0) > .8) { this.looked = now; const l = this.s.units; for (const e of this.units.values()) { const u = l.find(q => q.id === e.id); let b = null, k = 3; if (u) for (const v of l) if (v.p !== u.p && this.seen(v.pos)) { const q = Engine.dist(this.n, u.pos, v.pos); if (q < k) { k = q; b = this.xz(v.pos); } } e.foe = b && { x: b[0], z: b[1] }; } }
    const gaze = this.hover >= 0 && !this.orbit ? this.xz(this.hover) : null, g = gaze && { x: gaze[0], z: gaze[1] }, fx = calm ? null : (k, a) => this.trinket(k, a);
    for (const e of this.units.values()) { const rest = this.yaw + e.off, to = e.until > now ? e.turn : rest; e.m.rotation.y += mod(to - e.m.rotation.y) * Math.min(1, dt * (e.until > now ? 16 * Math.min(4, this.speed) : 4)); e.a.update(dt, now, { idle: e.idle, spent: e.spent, weak: e.weak, scared: this.aimed && this.aimed.has(e.pos) && !e.idle, still: calm, facing: e.until > now, gaze: g || e.foe, fx, speed: 1 }); e.b.position.y = .012 - Math.max(0, e.m.position.y - this.top(e.pos)); e.r.position.y = e.b.position.y + .008; }
    for (const m of this.marks) if (m.kind !== 'sel') { const hot = m.pos === this.hover; m.scale.setScalar((hot ? 1.3 : 1) + (calm ? 0 : Math.sin(now * 4.5 + m.pos) * .05)); if (m.kind === 'hit' && !calm) m.rotation.y = now * .7; }
    this.r.render(this.sc, this.cam);
    const place = (e, at, h, z) => { const p = this.project(at, h); e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%)` + (z && z !== 1 ? ` scale(${z.toFixed(2)})` : ''); }; for (const e of this.tags.values()) place(e, e._pos, e._h); for (const f of this.fx) if (f.el) place(f.el, f.pos, f.h, f.z); this.labels.classList.toggle('far', this.zoom * narrow > 27);
  }
  pick(cx, cy) {
    const b = this.canvas.getBoundingClientRect(); this.ray.setFromCamera({ x: (cx - b.left) / b.width * 2 - 1, y: 1 - (cy - b.top) / b.height * 2 }, this.cam); const l = []; for (const e of this.units.values()) l.push(...e.a.meshes); const h = this.ray.intersectObjects(l, false); if (h[0]) for (const e of this.units.values()) if (e.a === h[0].object.userData.actor) return e.pos;
    const p = this.ray.ray.intersectPlane(this.pl || (this.pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)), this.hitv || (this.hitv = new THREE.Vector3())); if (!p) return -1; const c = (this.n - 1) / 2, x = Math.round(p.x + c), y = Math.round(p.z + c); return x < 0 || y < 0 || x >= this.n || y >= this.n ? -1 : y * this.n + x;
  }
  pan(dx, dy) { const k = this.zoom * Math.max(1, .95 / this.cam.aspect) * .46 / this.h, c = Math.cos(this.yaw), s = Math.sin(this.yaw), lim = this.n / 2; dy /= Math.sin(this.pitch); this.want.x = Math.max(-lim, Math.min(lim, this.want.x - (dx * c + dy * s) * k)); this.want.z = Math.max(-lim, Math.min(lim, this.want.z - (-dx * s + dy * c) * k)); this.look.copy(this.want); }
  setZoom(z) { this.wantZoom = Math.max(7, Math.min(this.n * 2.6, z)); }
  controls() {
    const el = this.canvas, pts = new Map(); let moved = 0, span = 0, ang = 0, last = 0, seen = 0; el.addEventListener('contextmenu', e => e.preventDefault()); el.addEventListener('pointerleave', () => { this.hover = -1; });
    el.addEventListener('pointerdown', e => { try { el.setPointerCapture(e.pointerId); } catch (_) {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); this.held = true; this.drift = [0, 0]; if (pts.size === 1) moved = 0; span = 0; });
    el.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && this.s && !this.locked && performance.now() - seen > 50) { seen = performance.now(); this.hover = this.pick(e.clientX, e.clientY); } return; } if (this.locked) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { moved = 99; const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), g = Math.atan2(a.y - b.y, a.x - b.x); if (span) { this.setZoom(this.wantZoom * span / d); this.wantYaw += mod(g - ang); } span = d; ang = g; this.pan(dx / 2, dy / 2); }
      else if (moved > 7) { if (p.b === 2) this.wantYaw -= dx * .008; else { this.pan(dx, dy); this.drift = [this.drift[0] * .5 + dx * .5, this.drift[1] * .5 + dy * .5]; last = performance.now(); } }
    });
    const up = e => { const p = pts.get(e.pointerId); pts.delete(e.pointerId); span = 0; if (!pts.size) this.held = false; if (calm || performance.now() - last > 60) this.drift = [0, 0]; if (p && moved <= 7 && e.type === 'pointerup' && p.b === 0 && this.on.tap && !this.locked) this.on.tap(this.pick(e.clientX, e.clientY)); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); if (!this.locked) this.setZoom(this.wantZoom * Math.exp(e.deltaY * .001)); }, { passive: false });
  }
}

/* Small rendered portraits for buttons and cards, cached as images. */
const Thumb = { cache: {}, get(kind, tribe) {
  const k = kind + tribe; if (this.cache[k]) return this.cache[k];
  if (!this.r) { const c = document.createElement('canvas'); this.r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }); this.r.setSize(256, 256, false); this.r.outputEncoding = THREE.sRGBEncoding; this.sc = new THREE.Scene(); light(this.sc).position.set(-3, 5, 4); this.cam = new THREE.PerspectiveCamera(24, 1, .1, 20); this.mats = { unit: solid({ roughness: .58 }, .5), line: inked() }; this.mat = solid({ roughness: .88 }); this.sea = sea(); }
  const ship = Engine.SHIPS[kind], unit = Engine.UNITS[kind] || ship, w = Engine.WORKS[kind]; let m; const res = U.res.value.clone(), line = U.line.value; U.res.value.set(256, 256); U.line.value = 1.7;
  if (unit) {
    const a = new Actor({ id: 3, type: ship ? (kind === 'jugg' ? 'giant' : 'warrior') : kind, vet: 0 }, tribe, this.mats, ship ? kind : null); m = a.g; m.rotation.y = .38; a.update(0, .6, { still: true, portrait: true }); const h = a.tall / a.k * 1.36, w = Math.min(a.wide / a.k, kind === 'catapult' ? 1.02 : 9) * 1.36, d = Math.max(h * 1.16, w * .98) / (2 * Math.tan(.2094)) + .35; if (kind === 'catapult') m.position.x = -.12; this.cam.position.set(0, h * .52 + d * .24, d); this.cam.lookAt(0, h * .5, 0);
  } else {
    const ter = kind === 'bridge' ? T.SHALLOW : w && w.act ? (kind === 'growf' ? T.FOREST : T.FIELD) : w && w.ter ? w.ter : kind === 'mine' || kind === 'peak' ? T.MOUNTAIN : kind === 'hut' || kind === 'game' ? T.FOREST : kind === 'fish' || kind === 'port' || kind === 'star' ? T.SHALLOW : T.FIELD, b = buildTile({ x: 5, n: 11, ter, biome: tribe, res: w && w.harvest ? kind : kind === 'burnf' ? 'crop' : kind === 'star' ? 'star' : '', lvl: 2, bld: w && !w.harvest && !w.act ? kind : '', site: kind === 'village' ? 1 : kind === 'ruin' ? 2 : 0, road: kind === 'road' || kind === 'bridge' ? [[0, 1], [0, -1]] : null, color: Engine.TRIBES[tribe].color, city: kind === 'city' ? { id: 1, lvl: 3, capital: 1 } : null, cityTribe: tribe, blend: new Array(9).fill(tribe), land: new Array(9).fill(0), deep: new Array(9).fill(0), edge: [[0, 1], [1, 0], [0, -1], [-1, 0]] });
    m = new THREE.Group(); if (b.solid) m.add(new THREE.Mesh(b.solid, this.mat)); if (b.water) m.add(new THREE.Mesh(waterGeo(b.water), this.sea)); m.rotation.y = .7; this.cam.position.set(0, 2.3, 3.1); this.cam.lookAt(0, .02, 0);
  }
  this.sc.add(m); this.r.render(this.sc, this.cam); const url = this.r.domElement.toDataURL(); this.sc.remove(m); U.res.value.copy(res); U.line.value = line; return this.cache[k] = url;
} };
root.Board = Board; root.Thumb = Thumb;
})(self);
