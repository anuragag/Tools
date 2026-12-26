/* The court, racket, ball, cameras and drawing aids. */
(function (root) {
  'use strict';
  const T = THREE, S = root.Stroke, P = root.Physics, C = P.COURT, rad = Math.PI / 180, v3 = a => new T.Vector3(a[0], a[1], a[2]), clamp = T.MathUtils.clamp;
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  function noiseTex(n, oct, fn, srgb) {      // tileable value noise
    const h = new Float32Array(n * n); let amp = 1, sum = 0;
    for (const f of oct) { const g = Array.from({ length: f * f }, rnd); sum += amp; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * f, v = y / n * f, i = u | 0, j = v | 0, a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (p, r) => g[(p % f) + (r % f) * f]; h[y * n + x] += amp * ((q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t); } amp *= .62; }
    return root.canvasTex(n, c => { const d = c.createImageData(n, n); for (let i = 0; i < n * n; i++) { const o = fn(h[i] / sum, i % n, i / n | 0, h); d.data.set([o[0], o[1], o[2], 255], i * 4); } c.putImageData(d, 0, 0); }, srgb);
  }

  function sky(scene) {
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { sun: { value: new T.Vector3(-.55, .62, .42).normalize() } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
      fragmentShader: `varying vec3 d;uniform vec3 sun;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){vec3 r=normalize(d);float y=max(r.y,0.);vec3 c=mix(vec3(.80,.86,.90),vec3(.20,.42,.74),pow(y,.55));vec2 q=r.xz/(y+.18)*1.5;float a=0.,w=.55;for(int i=0;i<5;i++){a+=w*n(q);q=q*2.1+3.7;w*=.5;}
      c=mix(c,vec3(1.),smoothstep(.55,.95,a)*smoothstep(.02,.3,y)*.8);float s=max(dot(r,sun),0.);c+=vec3(1.,.85,.6)*(pow(s,900.)*14.+pow(s,12.)*.22);if(r.y<0.)c=mix(c,vec3(.46,.27,.18),smoothstep(0.,-.12,r.y));gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const s = new T.Mesh(new T.SphereGeometry(180, 32, 20), m); s.frustumCulled = false; scene.add(s); return s;
  }

  function court(g, aniso) {
    const tint = noiseTex(512, [4, 8, 32, 128, 256], (h, x, y) => { const k = (h - .5) * 1.0, s = Math.sin(y / 512 * Math.PI * 2 * 40) * .012; const b = 1 + k * .34 + s; return [166 * b, 84 * b, 55 * b]; }, true);
    const rough = noiseTex(256, [32, 64, 128], h => { const v = 90 + h * 120; return [v, v, v]; });
    for (const t of [tint, rough]) t.anisotropy = aniso; tint.repeat.set(5, 9); rough.repeat.set(30, 54);
    const m = new T.MeshStandardMaterial({ map: tint, bumpMap: rough, bumpScale: 1.2, roughness: .97 });
    const f = new T.Mesh(new T.PlaneGeometry(22, 40), m); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; g.add(f);
    const out = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshStandardMaterial({ color: '#5f7044', roughness: 1 })); out.rotation.x = -Math.PI / 2; out.position.y = -.05; g.add(out);
    const lm = new T.MeshStandardMaterial({ color: '#f1ebe0', roughness: .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const line = (x, z, w, d) => { const l = new T.Mesh(new T.PlaneGeometry(w, d), lm); l.rotation.x = -Math.PI / 2; l.position.set(x, .004, z); l.receiveShadow = true; g.add(l); };
    for (const s of [1, -1]) { line(0, s * (C.L - .05), 2 * C.WD, .10); line(0, s * C.SERVICE, 2 * C.W, .05); line(0, s * (C.L - .15), .05, .1); for (const w of [C.W, C.WD]) line(s * (w - .025), 0, .05, 2 * C.L); }
    line(0, 0, .05, 2 * C.SERVICE);
    /* net */
    const mesh = root.canvasTex(64, (c, n) => { c.clearRect(0, 0, n, n); c.strokeStyle = '#15191a'; c.lineWidth = 9; c.strokeRect(0, 0, n, n); });
    const W = 5.03 * 2, N = 40, np = [], nu = [], ni = [];
    for (let i = 0; i <= N; i++) { const x = -W / 2 + W * i / N, h = P.netHeight(x) - .03; np.push(x, .02, 0, x, h, 0); nu.push(x / .045, 0, x / .045, h / .045); if (i < N) ni.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
    const ng = new T.BufferGeometry(); ng.setAttribute('position', new T.Float32BufferAttribute(np, 3)); ng.setAttribute('uv', new T.Float32BufferAttribute(nu, 2)); ng.setIndex(ni); ng.computeVertexNormals(); mesh.anisotropy = aniso;
    g.add(new T.Mesh(ng, new T.MeshStandardMaterial({ map: mesh, transparent: true, side: T.DoubleSide, roughness: 1, depthWrite: false })));
    const white = new T.MeshStandardMaterial({ color: '#f5f3ee', roughness: .85 }), post = new T.MeshStandardMaterial({ color: '#26463a', roughness: .5, metalness: .4 });
    for (let i = 0; i < 12; i++) { const a = -W / 2 + W * i / 12, b = a + W / 12, ya = P.netHeight(a) - .03, yb = P.netHeight(b) - .03, t = new T.Mesh(new T.BoxGeometry(Math.hypot(b - a, yb - ya) + .004, .062, .014), white); t.position.set((a + b) / 2, (ya + yb) / 2, 0); t.rotation.z = Math.atan2(yb - ya, b - a); t.castShadow = true; g.add(t); }
    const strap = new T.Mesh(new T.BoxGeometry(.05, .88, .016), white); strap.position.y = .44; g.add(strap);
    for (const s of [1, -1]) { const p = new T.Mesh(new T.CylinderGeometry(.045, .045, 1.1, 20), post); p.position.set(s * 5.03, .55, 0); p.castShadow = true; g.add(p); }
    /* windscreens and fence */
    const cloth = noiseTex(256, [2, 4, 128], h => { const b = .82 + h * .36; return [24 * b, 62 * b, 50 * b]; }, true); cloth.repeat.set(6, 1);
    const cm = new T.MeshStandardMaterial({ map: cloth, roughness: .95, side: T.DoubleSide }), wall = (x, z, w, ry) => { const s = new T.Mesh(new T.PlaneGeometry(w, 2.4, 60, 1), cm), p = s.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.1) * .03); s.geometry.computeVertexNormals(); s.position.set(x, 1.25, z); s.rotation.y = ry; s.receiveShadow = true; g.add(s); for (let i = 0; i <= w / 4; i++) { const q = new T.Mesh(new T.CylinderGeometry(.035, .035, 3.2, 10), post), o = -w / 2 + i * 4; q.position.set(x + Math.cos(ry) * o - Math.sin(ry) * .06, 1.6, z - Math.sin(ry) * o - Math.cos(ry) * .06); g.add(q); } };
    wall(0, -19.4, 22, 0); wall(0, 19.4, 22, Math.PI); wall(-10.9, 0, 39, Math.PI / 2); wall(10.9, 0, 39, -Math.PI / 2);
    trees(g); machine(g);
  }
  function trees(g) {      // leaf cards on rounded crowns, lit as if each crown were a solid volume
    const tx = root.canvasTex(256, (c, n) => { c.clearRect(0, 0, n, n); for (let i = 0; i < 230; i++) { const a = rnd() * 6.3, r = Math.sqrt(rnd()) * n * .42, b = 60 + rnd() * 90; c.save(); c.translate(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r); c.rotate(rnd() * 6.3); c.fillStyle = `rgb(${b * .78},${b * .95},${b * .5})`; c.beginPath(); c.ellipse(0, 0, 11, 5, 0, 0, 7); c.fill(); c.restore(); } }, true);
    const mat = new T.MeshLambertMaterial({ map: tx, alphaTest: .45, side: T.DoubleSide, emissive: '#c8d4c0', emissiveMap: tx, emissiveIntensity: .2 }); mat.onBeforeCompile = s => { s.vertexShader = 'attribute vec3 crown;\n' + s.vertexShader.replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*crown;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal;'); s.fragmentShader = s.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection=1.;').replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };
    const MAX = 9000, geo = new T.PlaneGeometry(1, 1), im = new T.InstancedMesh(geo, mat, MAX), o = new T.Object3D(), nm = new Float32Array(MAX * 3), q = new T.Vector3(); let k = 0;
    const bark = new T.MeshStandardMaterial({ color: '#4d3d30', roughness: 1 });
    const tree = (x, z, h) => {
      const tr = new T.Mesh(new T.CylinderGeometry(.1, .2, h * .6, 8), bark); tr.position.set(x, h * .3, z); g.add(tr); const tone = .7 + rnd() * .55, warm = rnd() * .16;
      for (let c = 0; c < 5; c++) { const cx = x + (rnd() - .5) * h * .5, cy = h * (.42 + rnd() * .42), cz = z + (rnd() - .5) * h * .5, r = h * (.2 + rnd() * .1);
        for (let j = 0; j < 34 && k < MAX; j++) { q.set(rnd() - .5, rnd() - .4, rnd() - .5).normalize(); nm.set([q.x * .7, q.y * .7 + .3, q.z * .7], k * 3); o.position.set(cx + q.x * r, cy + q.y * r, cz + q.z * r); o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); o.scale.setScalar(h * (.17 + rnd() * .1)); o.updateMatrix(); im.setMatrixAt(k, o.matrix); const s = tone * (.62 + .5 * (q.y * .5 + .5)); im.setColorAt(k++, new T.Color(s * (1 + warm), s, s * .9)); } }
    };
    for (let i = 0; i < 13; i++) { for (const s of [1, -1]) { tree(-26 + i * 4.3 + rnd() * 2, s * (23.5 + rnd() * 3), 5.2 + rnd() * 3.6); if (i < 11) tree(s * (15 + rnd() * 3.5), -21 + i * 4.2 + rnd() * 2, 5 + rnd() * 3.4); } }
    geo.setAttribute('crown', new T.InstancedBufferAttribute(nm, 3)); im.count = k; im.frustumCulled = false; g.add(im);
  }
  function machine(g) {    // ball machine on the far baseline
    const m = new T.Group(), body = new T.MeshStandardMaterial({ color: '#2b2e31', roughness: .45 }), red = new T.MeshStandardMaterial({ color: '#b8472a', roughness: .5 }), add = (geo, mat, x, y, z) => { const q = new T.Mesh(geo, mat); q.position.set(x, y, z); q.castShadow = true; m.add(q); return q; };
    add(new T.BoxGeometry(.52, .62, .5), body, 0, .52, 0); add(new T.BoxGeometry(.54, .05, .52), red, 0, .85, 0); const h = add(new T.CylinderGeometry(.42, .27, .32, 4, 1, true), body, 0, 1.03, 0); h.rotation.y = Math.PI / 4; h.material = body.clone(); h.material.side = T.DoubleSide;
    const n = add(new T.CylinderGeometry(.06, .06, .2, 20), body, 0, .74, .32); n.rotation.x = Math.PI / 2 - .2; for (const s of [1, -1]) { const w = add(new T.CylinderGeometry(.12, .12, .05, 24), body, s * .3, .12, -.1); w.rotation.z = Math.PI / 2; }
    const bm = new T.MeshStandardMaterial({ color: '#c9d83a', roughness: .9 }); for (let i = 0; i < 26; i++) add(new T.SphereGeometry(P.R, 12, 8), bm, (rnd() - .5) * .42, 1.13 + rnd() * .05, (rnd() - .5) * .42);
    m.position.set(.4, 0, -11.65); g.add(m);
  }

  function ballMesh() {
    const n = 512, map = root.canvasTex(n, c => {
      c.fillStyle = '#cbdc34'; c.fillRect(0, 0, n, n); for (let i = 0; i < 9000; i++) { c.fillStyle = rnd() > .5 ? 'rgba(235,245,120,.28)' : 'rgba(120,140,10,.2)'; c.fillRect(rnd() * n, rnd() * n, 3, 2); }
      const d = c.getImageData(0, 0, n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const la = (y / n - .5) * Math.PI, lo = x / n * 2 * Math.PI, X = Math.cos(la) * Math.cos(lo), Y = Math.sin(la), Z = Math.cos(la) * Math.sin(lo), q = Math.abs(X * X - Z * Z - .62 * Y * (1.6 - .6 * Y * Y)); if (q < .055) d.data.set([240, 240, 226, 255], (y * n + x) * 4); } c.putImageData(d, 0, 0);
    }, true);
    const m = new T.Mesh(new T.SphereGeometry(P.R, 32, 24), new T.MeshStandardMaterial({ map, roughness: .95 })); m.castShadow = true; return m;
  }

  /* racket in its own axes: +x along the handle to the tip, +y up side of the frame, +z out of the hitting face. Origin: middle of the grip. */
  function racketMesh() {
    const g = new T.Group(), HX = .462, A = .172, Bb = .132, frame = new T.MeshPhysicalMaterial({ color: '#17191c', roughness: .32, clearcoat: .8, clearcoatRoughness: .2 }), acc = new T.MeshPhysicalMaterial({ color: '#c14a2b', roughness: .35, clearcoat: .8 }), wrap = new T.MeshStandardMaterial({ color: '#e9e6df', roughness: .92 });
    const add = (geo, m) => { const q = new T.Mesh(geo, m); q.castShadow = true; g.add(q); return q; };
    class Oval extends T.Curve { constructor(a, b) { super(); this.a = a; this.b = b; } getPoint(t) { const u = this.a + (this.b - this.a) * t; return new T.Vector3(HX + A * Math.cos(u), Bb * Math.sin(u), 0); } }
    const beam = m => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 1.45); m.geometry.computeVertexNormals(); };
    beam(add(new T.TubeGeometry(new Oval(-2.5, 2.5), 90, .0078, 12), frame)); beam(add(new T.TubeGeometry(new Oval(2.45, 2 * Math.PI - 2.45), 24, .0066, 12), frame)); for (const s of [1, -1]) beam(add(new T.TubeGeometry(new Oval(s * .55, s * 1.25), 24, .0083, 12), acc));
    for (const s of [1, -1]) beam(add(new T.TubeGeometry(new T.CatmullRomCurve3([[HX + A * Math.cos(2.5), s * Bb * Math.sin(2.5), 0], [.265, s * .045, 0], [.20, s * .018, 0], [.155, s * .009, 0]].map(v3)), 30, .0085, 12), frame));
    const sh = add(new T.CylinderGeometry(.0135, .0145, .09, 8), frame); sh.rotation.z = Math.PI / 2; sh.position.x = .16;
    const hd = add(new T.CylinderGeometry(.0165, .017, .185, 8), wrap); hd.rotation.z = Math.PI / 2; hd.position.x = .043; const cap = add(new T.CylinderGeometry(.0175, .0205, .018, 8), wrap); cap.rotation.z = Math.PI / 2; cap.position.x = -.053;
    const bt = root.canvasTex(128, (c, n) => { c.fillStyle = '#999'; c.fillRect(0, 0, n, n); c.fillStyle = '#333'; for (let i = -1; i < 5; i++) { c.save(); c.translate(0, i * 32); c.transform(1, .25, 0, 1, 0, 0); c.fillRect(0, 0, n, 4); c.restore(); } }); wrap.bumpMap = bt; wrap.bumpScale = 1.5;
    const str = new T.MeshStandardMaterial({ color: '#f3efda', roughness: .5 }), sg = new T.CylinderGeometry(.00085, .00085, 1, 5), im = new T.InstancedMesh(sg, str, 40), o = new T.Object3D(); let k = 0;
    for (let i = -7.5; i <= 7.5; i++) { const y = i * .0162, h = A * Math.sqrt(1 - (y / Bb) ** 2); o.position.set(HX, y, 0); o.rotation.set(0, 0, Math.PI / 2); o.scale.set(1, 2 * h, 1); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
    for (let i = -9; i <= 9; i++) { const x = i * .0178, h = Bb * Math.sqrt(1 - (x / A) ** 2); o.position.set(HX + x, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 2 * h, 1); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
    im.count = k; im.castShadow = true; im.frustumCulled = false; g.add(im); return g;
  }

  function ribbon(color, opacity) {      // path drawn as a camera-facing tube-like strip
    const N = 160, geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 6), 3)); geo.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 8), 4));
    const id = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; id.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } geo.setIndex(id);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, vertexColors: true, side: T.DoubleSide, depthWrite: false, toneMapped: false })); m.frustumCulled = false;
    m.draw = (pts, cam, w, fade) => {
      const p = geo.attributes.position, c = geo.attributes.color, n = Math.min(N, pts.length), d = new T.Vector3(), e = new T.Vector3();
      for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; d.subVectors(b, a); e.subVectors(cam, pts[i]); d.cross(e).normalize().multiplyScalar(w); p.setXYZ(i * 2, pts[i].x + d.x, pts[i].y + d.y, pts[i].z + d.z); p.setXYZ(i * 2 + 1, pts[i].x - d.x, pts[i].y - d.y, pts[i].z - d.z); const f = fade ? fade(i / Math.max(1, n - 1)) : 1; c.setXYZW(i * 2, 1, 1, 1, f); c.setXYZW(i * 2 + 1, 1, 1, 1, f); }
      p.needsUpdate = c.needsUpdate = true; geo.setDrawRange(0, Math.max(0, (n - 1) * 6)); m.visible = n > 1;
    }; m.visible = false; return m;
  }

  /* camera spots, relative to the player's standing point: [position, target, field of view] */
  const VIEWS = {
    side: { label: 'Side', p: [-4.5, 1.25, -.2], t: [-.1, .93, -.12], f: 32 },
    front: { label: 'From net', p: [-1.7, 1.5, -5.2], t: [-.25, 1.02, 0], f: 30 },
    behind: { label: 'Behind', p: [.7, 2.1, 4.9], t: [-.45, 1.05, -1.5], f: 44 },
    top: { label: 'Above', p: [-.25, 6.3, .15], t: [-.25, 0, -.2], f: 32 },
    eyes: { label: 'Your eyes', p: [0, 0, 0], t: [0, 0, 0], f: 74 },
    flight: { label: 'Whole court', p: [2.6, 4.4, 9.6], t: [-.7, .3, -13], f: 50 }
  };

  class View {
    constructor(canvas) {
      this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); const r = this.r;
      r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = .92; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
      this.scene = new T.Scene(); this.scene.fog = new T.Fog('#c3d0d4', 45, 190); this.world = new T.Group(); this.scene.add(this.world);
      const skyMesh = sky(this.world);
      const envS = new T.Scene(), es = skyMesh.clone(); envS.add(es); const pm = new T.PMREMGenerator(r); this.scene.environment = pm.fromScene(envS, .02).texture; pm.dispose();
      this.world.add(new T.HemisphereLight('#dfeaf5', '#a0613f', .55));
      const sun = this.sun = new T.DirectionalLight('#ffedd2', 3.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 24 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; sun.shadow.radius = 3; this.world.add(sun, sun.target);
      this.cam = new T.PerspectiveCamera(34, 1, .05, 400); court(this.world, Math.min(8, r.capabilities.getMaxAnisotropy()));
      this.man = new root.Athlete(); this.world.add(this.man.group); this.racket = racketMesh(); this.ghost = racketMesh(); this.ghost.traverse(o => { if (o.isMesh) { o.material = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .34, depthWrite: false }); o.castShadow = false; } }); this.ghost.visible = false; this.ball = ballMesh(); this.world.add(this.racket, this.ghost, this.ball);
      this.trail = ribbon('#ffffff', .95); this.ideal = ribbon('#7fd4ff', .8); this.inTrail = ribbon('#d9ea3c', .55); this.outTrail = ribbon('#d9ea3c', .95); this.world.add(this.trail, this.ideal, this.inTrail, this.outTrail);
      const ring = (c, a, b) => { const m = new T.Mesh(new T.RingGeometry(a, b, 40), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .95, side: T.DoubleSide, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.visible = false; this.world.add(m); return m; };
      this.mark = ring('#ffffff', .12, .2); this.target = ring('#d9ea3c', .7, .78); this.target.visible = true; this.zone = new T.Mesh(new T.SphereGeometry(.075, 24, 16), new T.MeshBasicMaterial({ color: '#7fd4ff', transparent: true, opacity: .35, depthWrite: false, toneMapped: false })); this.zone.visible = false; this.world.add(this.zone);
      this.dots = new T.Group(); this.world.add(this.dots); this.dotG = new T.CircleGeometry(.11, 14);
      this.look = new T.Vector3(); this.side = 1; this.view = 'side'; this.orbit = { az: 0, el: 0, zoom: 1 }; this.eye = new T.Vector3(); this.aim = new T.Vector3(); this.fov = 34; this.snap = true; this.dpr = Math.min(2, devicePixelRatio || 1); this.controls(canvas);
    }
    set lefty(v) { this.side = v ? -1 : 1; this.world.scale.x = this.side; this.snap = true; }
    setView(v) { this.view = v; this.orbit = { az: 0, el: 0, zoom: 1 }; }
    controls(c) {
      const pt = new Map(); let gap = 0;
      c.addEventListener('pointerdown', e => { pt.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); gap = 0; });
      c.addEventListener('pointermove', e => { const p = pt.get(e.pointerId); if (!p) return; const o = this.orbit; if (pt.size === 1) { o.az -= (e.clientX - p[0]) * .008 * this.side; o.el += (e.clientY - p[1]) * .006; } p[0] = e.clientX; p[1] = e.clientY; if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) o.zoom = clamp(o.zoom * gap / d, .35, 2.4); gap = d; } });
      const up = e => pt.delete(e.pointerId); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
      c.addEventListener('wheel', e => { e.preventDefault(); this.orbit.zoom = clamp(this.orbit.zoom * Math.exp(e.deltaY * .001), .35, 2.4); }, { passive: false });
    }
    resize() { const c = this.r.domElement, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; const k = w + 'x' + h + this.dpr; if (k === this.sz) return; this.sz = k; this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false); this.cam.aspect = w / h; }
    placeRacket(m, rk) { m.matrixAutoUpdate = false; m.matrix.makeBasis(rk.a, rk.u, rk.a.clone().cross(rk.u)).setPosition(rk.grip); m.matrixWorldNeedsUpdate = true; }

    /* draw the stroke k at swing time t; bt is the time since contact for the ball */
    show(k, t, o = {}) {
      const bt = o.ballT === undefined ? t : o.ballT, fd = k.fd, bp = bt < 0 || o.miss ? P.at(fd.pts, Math.max(0, k.s.b.t + bt)) : P.at(k.s.f.pts, bt), b = v3(bp); this.k = k;
      const gazeAt = t < .16 ? (bt < 0 ? b.clone() : v3(k.C)) : v3(k.C).lerp(bt > 0 && !o.miss ? b : v3(k.C), clamp((t - .16) / .25, 0, 1)); if (t < -.55 && bt < -1.1) gazeAt.set(.4, 1, -11.3);
      this.info = this.man.pose(k, t, gazeAt); this.placeRacket(this.racket, this.info.racket); this.rk = this.info.racket;
      this.ball.visible = k.s.b.t + bt >= 0; this.ball.position.copy(b); const w = bt < 0 ? [180, 0, 20] : k.s.o.w, wl = P.len(w) || 1; this.ball.quaternion.setFromAxisAngle(new T.Vector3(w[0] / wl, w[1] / wl, w[2] / wl), (wl * bt) % (2 * Math.PI));
      this.root = new T.Vector3(this.info.x, 0, S.ROOT_Z); const c = this.root; this.sun.target.position.set(c.x - .3, .7, c.z - .2); this.sun.position.copy(this.sun.target.position).add(new T.Vector3(-6.2, 8.2, 3.6)); this.now = t; this.bt = bt;
      if (o.eyes !== false) { this.head = this.man.eyeAt.clone(); }
    }
    path(k, a, b, n = 90) { const g = (k.sweep || (k.sweep = {})), key = a + '|' + b; if (g[key]) return g[key]; const x = this.man.place(k), o = []; for (let i = 0; i <= n; i++) { const r = this.man.racketAt(k, a + (b - a) * i / n, x); o.push(r.grip.addScaledVector(r.a, S.L)); } return g[key] = o; }
    aids(o) {
      const cam = this.world.worldToLocal(this.cam.position.clone()), t = this.now, k = this.k;
      if (o.trail && t > -.5) { const a = this.path(k, -.5, .45), n = Math.round(clamp((t + .5) / .95, 0, 1) * 90); this.trail.draw(a.slice(0, n + 1), cam, .011, u => .1 + .9 * u); } else this.trail.visible = false;
      if (o.ghost) { const g = o.ghost; this.ideal.draw(this.path(g, -.5, .45), cam, .008, u => .25 + .75 * Math.sin(u * Math.PI)); this.zone.position.copy(v3(g.C)); this.zone.visible = true; const x = this.man.place(g); this.placeRacket(this.ghost, this.man.racketAt(g, clamp(t, -.5, .45), x)); this.ghost.visible = true; } else this.ideal.visible = this.zone.visible = this.ghost.visible = false;
      if (o.balls) { const wide = this.view === 'flight' ? .035 : this.view === 'behind' || this.view === 'eyes' ? .018 : .011, f = k.fd.pts, e = k.s.b.t + Math.min(0, this.bt), ip = []; for (let i = 0; i <= 60; i++) { const q = e * i / 60; if (q >= 0) ip.push(v3(P.at(f, q))); } this.inTrail.draw(ip, cam, wide * .6, u => u * .7); if (this.bt > 0 && !o.miss) { const op = []; for (let i = 0; i <= 100; i++) op.push(v3(P.at(k.s.f.pts, this.bt * i / 100))); this.outTrail.draw(op, cam, wide); } else this.outTrail.visible = false; } else this.inTrail.visible = this.outTrail.visible = false;
      const h = k.s.f.bounces[0]; this.mark.visible = !!(o.balls && h && this.bt > h.t && !o.miss); if (h) this.mark.position.set(h.x, .02, h.z); const tg = S.AIMS[k.aimKey]; this.target.position.set(tg.x, .015, tg.z);
    }
    setDots(pts) { this.dots.clear(); const M = {}; for (const [x, z, c] of pts || []) { const m = new T.Mesh(this.dotG, M[c] || (M[c] = new T.MeshBasicMaterial({ color: c === 'in' ? '#ffffff' : '#2a1510', transparent: true, opacity: c === 'in' ? .75 : .6, depthWrite: false }))); m.rotation.x = -Math.PI / 2; m.position.set(x, .012, z); this.dots.add(m); } }
    camera(dt) {
      const V = VIEWS[this.view], o = this.orbit, s = this.side, c = this.root; let p, t, f = V.f; const asp = this.cam.aspect;
      if (this.view === 'eyes') { p = this.man.eyeAt.clone(); const b = this.now < .12 ? this.ball.position.clone() : v3(this.k.C).lerp(this.ball.position, clamp((this.now - .12) / .3, 0, 1)); if (this.now >= 0 && this.now < .12) b.copy(v3(this.k.C)); t = b.sub(p); if (t.length() < .5) t.setLength(.5); const y = Math.atan2(-t.x, -t.z), e = clamp(Math.asin(t.y / t.length()), -.72, .3); t.set(-Math.sin(y) * Math.cos(e), Math.sin(e), -Math.cos(y) * Math.cos(e)); t.applyAxisAngle(new T.Vector3(0, 1, 0), o.az * -.4).add(p); if (asp < 1) f = 88; }
      else { const d = new T.Vector3(...V.p).sub(new T.Vector3(...V.t)), sp = new T.Spherical().setFromVector3(d); sp.theta += o.az; sp.phi = clamp(sp.phi - o.el, .02, 1.53); sp.radius *= o.zoom * (asp < 1.05 && this.view !== 'flight' && this.view !== 'behind' ? 1.05 / Math.max(asp, .55) : 1); t = new T.Vector3(...V.t).add(c); p = d.setFromSpherical(sp).add(t); p.y = Math.max(.12, p.y); if (this.view === 'flight') { t.x = -.8; p.x = 1.2 + (p.x - c.x - 2.6); } p.x = clamp(p.x, -10.6, 10.6); p.z = clamp(p.z, -18.8, 18.9); }
      this.man.headless = this.view === 'eyes';
      const k = this.snap ? 1 : this.view === 'eyes' ? 1 - Math.exp(-dt * 22) : 1 - Math.exp(-dt * 7); this.snap = false; this.eye.lerp(p, k); this.aim.lerp(t, k); this.fov += (f - this.fov) * k;
      this.cam.position.set(this.eye.x * s, this.eye.y, this.eye.z); this.cam.up.set(0, 1, 0); this.cam.near = this.view === 'eyes' ? .09 : .05; this.cam.lookAt(this.aim.x * s, this.aim.y, this.aim.z); this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    }
    render() { this.r.render(this.scene, this.cam); }
    project(v) { const q = v.clone(); q.x *= this.side; q.project(this.cam); return q.z > 1 ? null : [(q.x + 1) / 2, (1 - q.y) / 2]; }
  }
  root.View = View; root.VIEWS = VIEWS;
})(window);
