/* The player: skinned meshes from assets/athlete.js, posed each frame by inverse kinematics
   so the hand stays on the racket and the feet stay on the ground. */
(function (root) {
  'use strict';
  const T = THREE, D = root.ATHLETE, S = root.Stroke, rad = Math.PI / 180;
  const v3 = a => new T.Vector3(a[0], a[1], a[2]), clamp = T.MathUtils.clamp, UP = new T.Vector3(0, 1, 0);
  const bytes = (s, A) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new A(u.buffer); };
  const B = {}, HEAD = {}, TAIL = {}; D.bones.forEach((b, i) => { B[b[0]] = i; HEAD[b[0]] = v3(b[2]); TAIL[b[0]] = v3(b[3]); });

  /* orthonormal frame with first axis d and second axis as near to p as possible */
  function frame(d, p) {
    const x = d.clone().normalize(), z = x.clone().cross(p).normalize(), y = z.clone().cross(x);
    return new T.Matrix4().makeBasis(x, y, z);
  }
  const between = (bindD, bindP, d, p) => new T.Quaternion().setFromRotationMatrix(frame(d, p).multiply(frame(bindD, bindP).transpose()));
  const sub = (a, b) => a.clone().sub(b), yawQ = (deg, lean = 0) => new T.Quaternion().setFromEuler(new T.Euler(lean * rad, Math.PI + deg * rad, 0, 'YXZ'));
  function twistOf(q, axis) { const p = axis.x * q.x + axis.y * q.y + axis.z * q.z, t = new T.Quaternion(axis.x * p, axis.y * p, axis.z * p, q.w); return t.lengthSq() < 1e-9 ? t.identity() : t.normalize(); }

  const LIMB = {};
  for (const s of ['r', 'l']) {
    const g = k => HEAD[k + '_' + s], f = sub(HEAD['middle_01_' + s], g('hand')).normalize(), rr = sub(HEAD['index_01_' + s], HEAD['pinky_01_' + s]);
    const r = rr.sub(f.clone().multiplyScalar(rr.dot(f))).normalize(), palm = s === 'r' ? r.clone().cross(f) : f.clone().cross(r);
    LIMB[s] = {
      up: sub(g('lowerarm'), g('upperarm')), lo: sub(g('hand'), g('lowerarm')), f, r, palm,
      th: sub(g('calf'), g('thigh')), sh: sub(g('foot'), g('calf')), ball: sub(g('ball'), g('foot')), ankle: g('foot').y
    };
    LIMB[s].bend = LIMB[s].up.clone().cross(LIMB[s].lo).normalize();
  }

  function materials() {
    const tx = new T.TextureLoader().load(D.skin); tx.colorSpace = T.SRGBColorSpace; tx.flipY = false; tx.anisotropy = 8;
    /* folds: tilt the cloth's normals with stretched noise fixed to the garment */
    const cloth = (m, amp, dir) => { m.onBeforeCompile = s => { s.vertexShader = `float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
        float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
        float fold(vec3 p){p.y+=p.x*${dir}*sin(p.z*9.+1.);return n3(p*vec3(8.,15.,8.)+2.)*.022+n3(p*vec3(14.,24.,14.)+7.)*.007;}\n` + s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        {float e=.006,f0=fold(position);vec3 g=vec3(fold(position+vec3(e,0,0)),fold(position+vec3(0,e,0)),fold(position+vec3(0,0,e)))-f0;g/=e;objectNormal=normalize(objectNormal-${amp}*(g-dot(g,objectNormal)*objectNormal));}`); }; m.customProgramCacheKey = () => amp + dir; return m; };
    return {
      skin: new T.MeshPhysicalMaterial({ map: tx, roughness: .56, sheen: .35, sheenRoughness: .5, sheenColor: new T.Color('#ff9a78') }),
      shirt: cloth(new T.MeshStandardMaterial({ color: '#ecebe6', roughness: .88, side: T.DoubleSide }), '1.0', '1.5'),
      shorts: cloth(new T.MeshStandardMaterial({ color: '#25323c', roughness: .84, side: T.DoubleSide }), '1.1', '-.8'),
      socks: new T.MeshStandardMaterial({ color: '#f4f2ec', roughness: .95, side: T.DoubleSide }),
      shoes: new T.MeshStandardMaterial({ color: '#ffffff', roughness: .5, vertexColors: true, side: T.DoubleSide }),
      hair: new T.MeshStandardMaterial({ color: '#2a1d16', roughness: .78, side: T.DoubleSide })
    };
  }
  function canvasTex(n, fn, srgb) { const c = document.createElement('canvas'); c.width = c.height = n; fn(c.getContext('2d'), n); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; }

  class Athlete {
    constructor() {
      this.group = new T.Group();
      this.bones = D.bones.map(() => new T.Bone()); this.bones.forEach(b => this.group.add(b));
      const inv = D.bones.map(b => new T.Matrix4().makeTranslation(-b[2][0], -b[2][1], -b[2][2]));
      this.skeleton = new T.Skeleton(this.bones, inv);
      const mats = materials(); this.mats = mats;
      for (const [k, m] of Object.entries(D.meshes)) {
        const g = new T.BufferGeometry(), p = Float32Array.from(bytes(m.p, Int16Array), x => x / 16000);
        g.setAttribute('position', new T.BufferAttribute(p, 3));
        g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(bytes(m.n, Int8Array), x => x / 127), 3));
        g.setAttribute('skinIndex', new T.BufferAttribute(bytes(m.si, Uint8Array), 4));
        g.setAttribute('skinWeight', new T.BufferAttribute(bytes(m.sw, Uint8Array), 4, true));
        if (m.uv) g.setAttribute('uv', new T.BufferAttribute(bytes(m.uv, Uint16Array), 2, true));
        g.setIndex(new T.BufferAttribute(bytes(m.i, Uint16Array), 1));
        if (k === 'shoes') { const c = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { const y = p[i + 1], z = p[i + 2], sole = y < .012, tip = z > .135 && y < .045; c.set(sole ? [.6, .3, .18] : y < .028 ? [.93, .92, .9] : tip ? [.10, .14, .17] : [.045, .07, .09], i); } g.setAttribute('color', new T.BufferAttribute(c, 3)); }
        const mesh = new T.SkinnedMesh(g, mats[k]); mesh.bind(this.skeleton, new T.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this[k] = mesh;
      }
      this.addEyes(); this.addBand();
      this.q = {}; this.p = {};
    }
    addEyes() {
      const [x, y, z, r] = D.eye, t = canvasTex(256, (c, n) => {
        c.fillStyle = '#d9d2ca'; c.fillRect(0, 0, n, n); const g = c.createRadialGradient(n / 2, n / 2, 6, n / 2, n / 2, 29); g.addColorStop(0, '#0b0705'); g.addColorStop(.42, '#0b0705'); g.addColorStop(.48, '#5d3d22'); g.addColorStop(.9, '#38230f'); g.addColorStop(1, '#d9d2ca');
        c.fillStyle = g; c.beginPath(); c.ellipse(n / 2, n / 2, 15, 30, 0, 0, 7); c.fill();
      }, true);
      const m = new T.MeshPhysicalMaterial({ map: t, roughness: .12, clearcoat: 1 });
      this.eyes = [x, -x].map(k => { const e = new T.Mesh(new T.SphereGeometry(r * .99, 24, 16), m); e.rotation.y = -Math.PI / 2; e.position.set(k, y, z).sub(HEAD.head); this.bones[B.head].add(e); return e; });
    }
    addBand() {     // headband, fitted to the skull by casting onto the skin and hair
      const P = ['skin', 'hair'].flatMap(k => { const a = this[k].geometry.attributes.position, o = []; for (let i = 0; i < a.count; i++) if (a.getY(i) > D.eye[1]) o.push([a.getX(i), a.getY(i), a.getZ(i)]); return o; });
      const N = 72, cy = D.eye[1] + .058, cz = HEAD.head.z + .012, w = .018, rows = [-1, -.35, .35, 1], R = rows.map(h => { const r0 = []; for (let i = 0; i < N; i++) { const t = i / N * 2 * Math.PI, y = cy - .010 * (1 - Math.cos(t)) * .5 + h * w; let r = .06; for (const p of P) if (Math.abs(p[1] - y) < .011) { const dx = p[0], dz = p[2] - cz, d = Math.hypot(dx, dz), c = dx * Math.sin(t) + dz * Math.cos(t); if (c / d > .985) r = Math.max(r, c); } r0.push(r); } return r0.map((_, i) => { let q = 0; for (let j = -3; j <= 3; j++) q += r0[(i + j + N) % N]; return q / 7; }); });
      const pos = [], idx = [], M = 6;
      for (let i = 0; i < N; i++) { const t = i / N * 2 * Math.PI, y = cy - .010 * (1 - Math.cos(t)) * .5, put = (r, h) => pos.push(Math.sin(t) * r, y + h * w, cz + Math.cos(t) * r); put(R[0][i] - .006, -1); put(R[0][i] + .002, -1); put(R[1][i] + .0042, -.45); put(R[2][i] + .0042, .45); put(R[3][i] + .002, 1); put(R[3][i] - .008, 1); }
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M, c = (i + 1) % N * M + j, d = (i + 1) % N * M + (j + 1) % M; idx.push(a, c, b, b, c, d); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.translate(-HEAD.head.x, -HEAD.head.y, -HEAD.head.z);
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ color: '#b8472a', roughness: .95, side: T.DoubleSide })); m.castShadow = true; this.bones[B.head].add(m); this.band = m;
    }
    /* first-person view hides the head */
    set headless(h) { this.band.visible = !h; this.eyes.forEach(e => e.visible = !h); this.hair.visible = !h; }

    child(name, parent) { return this.p[name] = sub(HEAD[name], HEAD[parent]).applyQuaternion(this.q[parent]).add(this.p[parent]); }
    set(name, q, parent) { if (parent) this.child(name, parent); this.q[name] = q; }

    /* two-bone reach: returns the middle joint, and shortens the target if it is out of range */
    reach(a, target, l1, l2, pole) {
      const d = sub(target, a), max = (l1 + l2) * .9985; let n = d.length(); if (n > max) { d.multiplyScalar(max / n); target.copy(a).add(d); n = max; }
      n = Math.max(n, Math.abs(l1 - l2) + .02);
      const x = d.normalize(), c = (l1 * l1 + n * n - l2 * l2) / (2 * l1 * n), y = pole.clone().sub(x.clone().multiplyScalar(pole.dot(x))).normalize();
      return a.clone().addScaledVector(x, c * l1).addScaledVector(y, Math.sqrt(Math.max(0, 1 - c * c)) * l1);
    }
    handQ(s, f, r) { const b = LIMB[s], ff = f.clone().normalize(), rr = r.clone().sub(ff.clone().multiplyScalar(r.dot(ff))).normalize(); return between(b.f, b.r, ff, rr); }

    trunk(k, t, bx) {
      const pl = k.pose.pelvis(t), hips = k.pose.hips(t), chest = k.pose.chest(t), lean = k.pose.lean(t);
      this.q.pelvis = yawQ(hips, lean * .35); this.p.pelvis = new T.Vector3(bx + pl[0], HEAD.pelvis.y + pl[1], S.ROOT_Z + pl[2]);
      const qc = yawQ(chest, lean);
      [['spine_01', 'pelvis', .3], ['spine_02', 'spine_01', .65], ['spine_03', 'spine_02', 1]].forEach(([n, p, w]) => this.set(n, this.q.pelvis.clone().slerp(qc, w), p));
      this.set('neck_01', qc.clone(), 'spine_03');
    }
    arm(s, wristAt, handQ, pole) {
      const L = LIMB[s], c = 'clavicle_' + s, u = 'upperarm_' + s, l = 'lowerarm_' + s, h = 'hand_' + s, qc = this.q.spine_03;
      this.set(c, qc.clone(), 'spine_03'); this.child(u, c);
      const cd = sub(HEAD[u], HEAD[c]).applyQuaternion(qc).normalize(), dir = sub(wristAt, this.p[u]).normalize();   // the shoulder girdle follows the arm a little
      const lift = new T.Quaternion().setFromUnitVectors(cd, cd.clone().multiplyScalar(1).addScaledVector(dir, .30).addScaledVector(UP, .10).normalize());
      this.set(c, lift.multiply(qc), 'spine_03'); this.child(u, c);
      const e = this.reach(this.p[u], wristAt, L.up.length(), L.lo.length(), pole);
      const ud = sub(e, this.p[u]).normalize(), ld = sub(wristAt, e).normalize(); let n = ud.clone().cross(ld); n = n.length() < 1e-3 ? ud.clone().cross(pole).negate().normalize() : n.normalize();
      this.q[u] = between(L.up, L.bend, ud, n); this.child(l, u); this.q[l] = between(L.lo, L.bend, ld, n); this.child(h, l); this.q[h] = handQ;
      const ax = L.lo.clone().normalize(), rel = this.q[l].clone().invert().multiply(handQ);
      this.set('lowerarm_twist_' + s, this.q[l].clone().multiply(twistOf(rel, ax))); this.p['lowerarm_twist_' + s] = this.p[l];
      const ua = L.up.clone().normalize(), ru = qc.clone().invert().multiply(this.q[u]), tw = twistOf(ru, ua);
      this.q['upperarm_twist_' + s] = this.q[u].clone().multiply(tw.slerp(new T.Quaternion(), .35).invert()); this.p['upperarm_twist_' + s] = this.p[u];
      return Math.PI - ud.angleTo(ld);
    }
    leg(s, foot, yaw, heel) {
      const L = LIMB[s], th = 'thigh_' + s, c = 'calf_' + s, f = 'foot_' + s, b = 'ball_' + s;
      const qf = new T.Quaternion().setFromEuler(new T.Euler(heel * rad, Math.PI + yaw * rad, 0, 'YXZ')), flat = yawQ(yaw), ballAt = new T.Vector3(foot[0], foot[1] + .012, foot[2]);
      const pivot = sub(HEAD[b], HEAD[f]); pivot.y = -HEAD[f].y;                         // roll over the ball of the foot, or the heel when negative
      const piv = heel >= 0 ? pivot : new T.Vector3(0, -HEAD[f].y, -.05);
      const ank = ballAt.clone().add(piv.clone().applyQuaternion(flat)).sub(piv.clone().applyQuaternion(qf)); ank.y += 0; const want = ank.clone().add(new T.Vector3(0, 0, 0));
      this.child(th, 'pelvis'); const pole = new T.Vector3(0, .12, 1).applyQuaternion(flat).lerp(new T.Vector3(0, 0, 1).applyQuaternion(this.q.pelvis), .4).normalize();
      const knee = this.reach(this.p[th], want, L.th.length(), L.sh.length(), pole), a = sub(knee, this.p[th]).normalize(), d = sub(want, knee).normalize();
      const fwd = new T.Vector3(0, 0, 1); this.q[th] = between(L.th, fwd, a, pole); this.child(c, th); this.q[c] = between(L.sh, fwd, d, pole); this.child(f, c); this.q[f] = qf;
      this.child(b, f); this.q[b] = heel > 0 ? qf.clone().slerp(flat, .85) : qf;
      return Math.PI - a.angleTo(d);
    }
    fingers(s, curl, thumb) {
      const L = LIMB[s], ax = L.f.clone().cross(L.palm).normalize(), qh = this.q['hand_' + s];
      const amp = { index: .9, middle: 1, ring: 1.04, pinky: 1.08 };
      for (const n of ['index', 'middle', 'ring', 'pinky']) { let q = new T.Quaternion(), par = 'hand_' + s; [1, 2, 3].forEach((j, i) => { const k = `${n}_0${j}_${s}`; q = q.clone().multiply(new T.Quaternion().setFromAxisAngle(ax, curl[i] * amp[n] * rad)); this.set(k, qh.clone().multiply(q), par); par = k; }); }
      let par = 'hand_' + s, q = new T.Quaternion(); [1, 2, 3].forEach((j, i) => { const k = `thumb_0${j}_${s}`; q = q.clone().multiply(new T.Quaternion().setFromAxisAngle(i ? ax.clone().lerp(L.f, .35).normalize() : L.f, thumb[i] * rad)); this.set(k, qh.clone().multiply(q), par); par = k; });
    }

    /* where the body must stand sideways so that the arm has the wanted elbow angle at contact */
    place(k) {
      if (k.bodyX !== undefined) return k.bodyX;
      const L = LIMB.r, a = L.up.length(), b = L.lo.length(), want = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(k.p.elbow * rad));
      const rk = this.racketAt(k, 0, 0, k.grip), w = this.wrist(rk, k, 0); let lo = k.grip[0] - .15, hi = k.grip[0] + 1.1;
      const dist = x => { this.trunk(k, 0, x); this.arm('r', w.at.clone(), w.q, this.pole(k, 0)); return this.p.upperarm_r.distanceTo(w.at); };
      for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (dist(m) < want) lo = m; else hi = m; }
      return k.bodyX = (lo + hi) / 2;
    }
    racketAt(k, t, x, grip) {
      const g = v3(grip || (k.path || (k.path = k.swing(x)))(t)), A = S.racketAxes(k.rk.yaw(t), k.rk.el(t), k.rk.roll(t));
      return { grip: g, a: v3(A.a), n: v3(A.n), u: v3(A.u) };
    }
    /* hand on the handle: the grip sets how far the hand sits round it */
    wrist(rk, k, t) {
      const grip = S.GRIPS[k.p.grip].hand, near = Math.exp(-(((t + .02) / .16) ** 2)), flex = k.p.wrist * near, tilt = (32 + grip * .8 - flex) * rad;
      const f = rk.n.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(rk.u, -Math.sin(tilt)), ff = f.clone().addScaledVector(rk.a, .52).normalize(), q = this.handQ('r', ff, rk.a);
      const o = LIMB.r.f.clone().multiplyScalar(.083).addScaledVector(LIMB.r.palm, .030).addScaledVector(LIMB.r.r, -.004).applyQuaternion(q);
      return { q, at: rk.grip.clone().sub(o) };
    }
    pole(k, t) { const near = Math.exp(-(((t + .02) / .15) ** 2)) * k.r.bend; const c = k.pose.chest(t) * rad; return new T.Vector3(-Math.sin(c) * .75, -1, -Math.cos(c) * .75).normalize().lerp(new T.Vector3(.1, .45, -1).normalize(), clamp(near, 0, 1)).normalize(); }

    pose(k, t, look) {
      const x = this.place(k), rk = this.racketAt(k, t, x), w = this.wrist(rk, k, t);
      this.trunk(k, t, x);
      const elbow = this.arm('r', w.at, w.q, this.pole(k, t)), got = this.p.hand_r.clone();
      rk.grip.add(got.sub(this.wrist(rk, k, t).at));                                         // racket stays in the hand if the arm runs out
      this.fingers('r', [58, 62, 38], [16, 26, 30]);
      /* the other hand: cradles the throat, then releases back for balance */
      const rel = T.MathUtils.smoothstep(t, -.27, -.05) * (1 - T.MathUtils.smoothstep(t, 1.05, 1.5)), thr = rk.grip.clone().addScaledVector(rk.a, .235);
      const lf = rk.u.clone().multiplyScalar(.15).addScaledVector(rk.n, 1), side = lf.dot(new T.Vector3(1, 0, 0).applyQuaternion(this.q.spine_03)) ;
      const qa = this.handQ('l', new T.Vector3().addScaledVector(rk.n, side < 0 ? .75 : -.75).addScaledVector(rk.a, .55).addScaledVector(rk.u, .2), rk.a.clone().multiplyScalar(.9).addScaledVector(rk.u, .45));
      const early = new T.Vector3(0, 1, .1); const oa = LIMB.l.f.clone().multiplyScalar(.09).addScaledVector(LIMB.l.palm, .032).applyQuaternion(qa), hold = thr.clone().sub(oa);
      const yw = yawQ(k.pose.chest(t)), out = new T.Vector3(.44, -.20, -.30), after = T.MathUtils.smoothstep(t, .05, .6), open = k.r.open;
      out.lerp(new T.Vector3(.50, -.08, -.20), after); if (open) out.lerp(new T.Vector3(.35, -.30, .28), open * .8);
      this.set('clavicle_l', this.q.spine_03.clone(), 'spine_03'); const shl = this.child('upperarm_l', 'clavicle_l').clone(), free = out.applyQuaternion(yw).add(shl);
      const fd = sub(free, shl).normalize(), qb = this.handQ('l', fd.clone().addScaledVector(UP, .15), new T.Vector3(0, .5, 1).applyQuaternion(yw));
      const at = hold.lerp(free, rel), arc = Math.sin(rel * Math.PI); at.addScaledVector(new T.Vector3(0, -.10, .10).applyQuaternion(yw), arc);
      this.arm('l', at, qa.slerp(qb, rel), new T.Vector3(.45, -1, -.35).applyQuaternion(yw).normalize());
      const g = 1 - rel; this.fingers('l', [18 + 26 * g, 22 + 26 * g, 14 + 16 * g], [6, 12 + 8 * g, 12 + 8 * g]);
      const kr = this.leg('r', [x + k.pose.footR(t)[0], k.pose.footR(t)[1], S.ROOT_Z + k.pose.footR(t)[2]], k.pose.yawR(t), k.pose.heelR(t));
      this.leg('l', [x + k.pose.footL(t)[0], k.pose.footL(t)[1], S.ROOT_Z + k.pose.footL(t)[2]], k.pose.yawL(t), k.pose.heelL(t));
      this.gaze(k, t, look);
      this.apply();
      return { racket: rk, elbow: elbow / rad, knee: kr / rad, x };
    }
    gaze(k, t, look) {
      const at = this.child('head', 'neck_01').clone().add(new T.Vector3(0, .08, 0)), d = sub(look, at), chest = k.pose.chest(t);
      let yaw = Math.atan2(-d.x, -d.z) / rad; const rel = clamp(((yaw - chest + 540) % 360) - 180, -82, 82), pit = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)) / rad, -20, 38);
      const goal = yawQ(chest + rel * .86, pit * .82); this.q.neck_01 = this.q.spine_03.clone().slerp(goal, .42); this.set('head', goal, 'neck_01');
      const e = new T.Vector3(0, 0, 1).applyQuaternion(goal.clone().invert().multiply(goal)); this.eyeAt = new T.Vector3(0, D.eye[1], D.eye[2] + .02).sub(HEAD.head).applyQuaternion(goal).add(this.p.head); void e;
    }
    apply() { D.bones.forEach((b, i) => { const o = this.bones[i]; o.position.copy(this.p[b[0]]); o.quaternion.copy(this.q[b[0]]); }); }
  }
  root.Athlete = Athlete; root.canvasTex = canvasTex;
})(window);
