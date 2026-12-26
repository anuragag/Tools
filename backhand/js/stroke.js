/* The one-handed backhand: technique in, moving body and racket out, and the ball that results.
   No DOM. Body angles: 0 = facing the net, 90 = side-on, more = back turned to the net.
   Time 0 is contact. The racket's motion at contact is the same motion that strikes the ball. */
(function (root) {
  'use strict';
  const P = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./physics.js') : root.Physics;
  const rad = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
  const L = .46;                 // middle of the grip to the sweet spot
  const TOP_SPEED = 19;          // racket speed at the sweet spot for a full, well-linked swing, m/s
  const FRONT_FOOT = -.30, ROOT_Z = 12.1;
  const T0 = -1.6, T1 = 1.75;

  /* What good looks like. Trunk and elbow angles are averages from published motion studies of one-handers. */
  const IDEAL = { turn: 120, chest: 70, contact: 22, path: 30, face: 0, elbow: 164, wrist: 0, weight: 100, effort: 100, grip: 'eastern' };
  const HEIGHTS = {
    low: { y: .62, bounce: 7.4, label: 'Low' },
    waist: { y: .98, bounce: 3.1, label: 'Waist' },
    high: { y: 1.38, bounce: 3.4, label: 'High' }
  };
  const AIMS = { cross: { x: 2.7, z: -9.6, label: 'Cross-court' }, line: { x: -2.9, z: -9.6, label: 'Down the line' } };
  const GRIPS = {
    continental: { open: 13, hand: 35, label: 'Continental' }, eastern: { open: 0, hand: 0, label: 'Eastern backhand' },
    extreme: { open: -7, hand: -28, label: 'Extreme eastern' }
  };

  /* ---- racket axes from yaw (0 = points left, 90 = points at the back fence), elevation and roll (positive = closed) */
  function racketAxes(yaw, el, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ce = Math.cos(el), se = Math.sin(el);
    const a = [-cy * ce, se, sy * ce], n0 = [-sy, 0, -cy], u0 = P.cross(a, n0);   // u0 = up side of the frame
    const u = u0[1] < 0 ? P.mul(u0, -1) : u0;
    return { a, n: P.add(P.mul(n0, Math.cos(roll)), u, -Math.sin(roll)), u: P.add(P.mul(u, Math.cos(roll)), n0, Math.sin(roll)) };
  }

  /* ---- incoming ball: solve the feed so it reaches the contact point at the right height */
  const feeds = {};
  function feed(height, x) {
    const key = height + x.toFixed(2); if (feeds[key]) return feeds[key];
    const h = HEIGHTS[height], zc = ROOT_Z + FRONT_FOOT - IDEAL.contact / 100, p0 = [.4, 1.0, -11.3];
    const run = q => {
      const [el, az, s] = q, v = [s * Math.sin(az) * Math.cos(el), s * Math.sin(el), s * Math.cos(az) * Math.cos(el)];
      const sp = 190; return P.fly(p0, v, [sp * Math.cos(az), 0, -sp * Math.sin(az)], { dt: .004, bounces: 2, noNet: true, stop: p => p[2] > 13.6 });
    };
    const cross = f => { for (let i = 1; i < f.pts.length; i++) if (f.pts[i][3] >= zc) { const a = f.pts[i - 1], b = f.pts[i], k = (zc - a[3]) / (b[3] - a[3]); return a.map((q, j) => q + (b[j] - q) * k); } return [f.t, 0, -1, 0]; };
    const miss = q => { const f = run(q), c = cross(f), b = f.bounces[0]; return [c[2] - h.y, c[1] - x, ((b ? b.z : 14) - (zc - h.bounce)) * .3]; };
    let start, best = 1e9; const az = Math.atan2(x - p0[0], zc - p0[2]);
    for (let e = 2; e < 15; e += 1.5) for (let v = 15; v < 31; v += 2) { const r = Math.hypot(...miss([e * rad, az, v])); if (r < best) { best = r; start = [e * rad, az, v]; } }
    const s = P.solve(miss, start, [.002, .002, .05], 40);
    const f = run(s.x), c = cross(f), ball = { pts: f.pts, tc: c[0], clear: f.clear, speed: s.x[2], bounce: f.bounces[0], ok: s.ok, zc };
    return feeds[key] = ball;
  }
  function ballAt(fd, z) {     // state of the incoming ball when it reaches depth z
    let i = 1; while (i < fd.pts.length - 2 && fd.pts[i][3] < z) i++;
    const a = fd.pts[i - 1], b = fd.pts[i + 1], dt = b[0] - a[0], m = fd.pts[i];
    const k = clamp((z - a[3]) / (b[3] - a[3]), 0, 1);
    return { t: mix(a[0], b[0], k), p: [mix(a[1], b[1], k), mix(a[2], b[2], k), z], v: [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt, (b[3] - a[3]) / dt], m };
  }

  /* ---- how technique drives the racket at contact */
  function racketAtContact(p, aim) {
    const bend = clamp((IDEAL.elbow - p.elbow) / 74, 0, 1), short = clamp((IDEAL.turn - p.turn) / 100, 0, 1), open = clamp((IDEAL.chest - p.chest) / 55, 0, 1);
    const w = clamp(p.wrist / 40, 0, 1), miss = p.contact - IDEAL.contact;
    // share of racket speed from each link when the chain works
    const chain = { legs: .16 * p.weight / 100, trunk: .24 * (1 - .8 * short) * (1 - .45 * open), arm: .36 * (1 - .45 * bend) * (1 - .15 * short), forearm: .24 * (1 - .35 * w) * (1 - .3 * bend) };
    const off = Math.hypot(Math.max(0, Math.abs(miss) - 6) * .0022, bend * .035, w * .02);   // drift off the sweet spot, m
    const speed = TOP_SPEED * p.effort / 100 * (chain.legs + chain.trunk + chain.arm + chain.forearm) * (1 - .004 * Math.min(40, Math.abs(miss)));
    const path = p.path * rad;
    const yawRate = 21;
    const yaw = aim.yaw - miss / 100 * yawRate / 17 * .75 - open * 12 * rad + w * 11 * rad;
    const roll = aim.roll + (p.face - GRIPS[p.grip].open * .9 - w * 9 - bend * 5) * rad;
    const el = -9 * rad, ax = racketAxes(yaw, el, roll);
    const hd = [-Math.sin(yaw), 0, -Math.cos(yaw)], v = P.add(P.mul(hd, speed * Math.cos(path)), [0, speed * Math.sin(path), 0]);
    const dYaw = -.6 * speed * Math.cos(path) / L / Math.cos(el), dEl = .5 * speed * Math.sin(path) / L / Math.cos(el);
    return { yaw, el, roll, dYaw, dEl, v, speed, off, chain, ax, bend, open, short, w, miss };
  }
  function shoot(p, aim, fd, noise) {
    const q = noise ? { ...p, contact: p.contact + noise[0], face: p.face + noise[1], path: p.path + noise[2], effort: p.effort * (1 + noise[3]) } : p;
    const r = racketAtContact(q, aim), b = ballAt(fd, ROOT_Z + FRONT_FOOT - q.contact / 100);
    const spinIn = fd.spin || (fd.spin = spinAfterBounce(fd));
    const o = P.strike(b.v, spinIn, r.v, r.ax.n, r.off), f = P.fly(b.p, o.v, o.w, { dt: noise ? .01 : .004, bounces: noise ? 1 : 2 });
    return { r, b, o, f, res: judge(o, f) };
  }
  function spinAfterBounce(fd) { const v = fd.bounce.v, d = Math.hypot(v[0], v[2]), w = [190 * v[2] / d, 0, -190 * v[0] / d]; return P.bounce(v, w).w; }
  function judge(o, f) {
    const b = f.bounces[0], sp = P.len(o.v), hor = Math.hypot(o.v[0], o.v[2]) || 1, side = [o.v[2] / hor, 0, -o.v[0] / hor];
    const top = P.dot(o.w, side) * 60 / (2 * Math.PI);
    const at = b ? { x: b.x, z: b.z } : null; let call = 'in';
    if (f.net) call = 'net'; else if (!b || b.z < -P.COURT.L - .03) call = 'long'; else if (b.z > 0) call = 'net'; else if (Math.abs(b.x) > P.COURT.W + .03) call = 'wide';
    return { kmh: sp * 3.6, rpm: top, clear: f.clear, at, call, launch: Math.atan2(o.v[1], hor) / rad };
  }

  /* ---- the ideal racket face for each shot, solved so the ball lands on target */
  const aims = {};
  function aimFor(height, aim) {
    const key = height + aim; if (aims[key]) return aims[key];
    const fd = feed(height, -3.3), t = AIMS[aim], p = IDEAL;
    const miss = q => { const s = shoot(p, { yaw: q[0], roll: q[1] }, fd), b = s.f.bounces[0]; return !b || s.f.net ? [9 + Math.max(0, -s.f.clear), 9] : [b.x - t.x, b.z - t.z]; };
    let start, best = 1e9; const yaw = aim === 'cross' ? -14 * rad : 0;
    for (let c = -10; c <= 14; c++) { const r = Math.hypot(...miss([yaw, c * rad])); if (r < best) { best = r; start = [yaw, c * rad]; } }
    const s = P.solve(miss, start, [.003, .003], 40, .01);
    return aims[key] = { yaw: s.x[0], roll: s.x[1], ok: s.ok };
  }

  /* ---- splines: cubic Hermite through keys [t, value, slope?] */
  function track(keys) {
    const n = keys.length, m = keys.map((k, i) => {
      if (k[2] !== undefined) return k[2]; if (!i || i === n - 1) return 0;
      const a = (k[1] - keys[i - 1][1]) / (k[0] - keys[i - 1][0]), b = (keys[i + 1][1] - k[1]) / (keys[i + 1][0] - k[0]);
      return a * b <= 0 ? 0 : 2 * a * b / (a + b) * .5 + .5 * Math.sign(a) * Math.min(Math.abs(a), Math.abs(b));
    });
    return t => {
      if (t <= keys[0][0]) return keys[0][1]; if (t >= keys[n - 1][0]) return keys[n - 1][1];
      let i = 0; while (t > keys[i + 1][0]) i++;
      const h = keys[i + 1][0] - keys[i][0], s = (t - keys[i][0]) / h, s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * keys[i][1] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * keys[i + 1][1] + (s3 - s2) * h * m[i + 1];
    };
  }
  const vec = keys => { const c = [0, 1, 2].map(i => track(keys.map(k => [k[0], k[1][i], k[2] && k[2][i]]))); return t => [c[0](t), c[1](t), c[2](t)]; };

  /* ---- the whole stroke */
  function build(params, height = 'waist', aimKey = 'cross', ball) {
    const p = { ...IDEAL, ...params }, fd = feed(height, -3.3), aim = aimFor(height, aimKey), s = ball || shoot(p, aim, fd), r = s.r, C = s.b.p;
    const yc = C[1], sink = clamp((1.0 - yc) * .45, -.06, .19), rise = clamp((yc - 1) * .5, -.12, .2), lazy = 1 - p.weight / 100;
    const grip = P.add(C, r.ax.a, -L), adot = [Math.sin(r.yaw) * r.dYaw * Math.cos(r.el) + Math.cos(r.yaw) * Math.sin(r.el) * r.dEl, Math.cos(r.el) * r.dEl, Math.cos(r.yaw) * r.dYaw * Math.cos(r.el) - Math.sin(r.yaw) * Math.sin(r.el) * r.dEl];
    const gv = P.add(r.v, adot, -L);
    const turn = p.turn, hipTop = clamp(turn * .75, 10, 95), hipC = p.chest - 11 * clamp(turn / 120, .3, 1);
    const kT = clamp(turn / 120, .25, 1.1);         // a small turn also means a short backswing
    const pose = {
      hips: track([[T0, 0], [-1.35, 0], [-.95, hipTop * .7], [-.6, hipTop], [-.3, hipTop * .97], [-.14, mix(hipTop, hipC, .4)], [0, hipC], [.1, hipC - 6], [.28, hipC - 11], [.6, hipC - 14], [1.0, hipC - 15], [1.6, 0]]),
      chest: track([[T0, 0], [-1.35, 0], [-.95, turn * .72], [-.6, turn], [-.3, turn * .97], [-.14, mix(turn, p.chest, .45)], [0, p.chest], [.1, p.chest - 9], [.28, p.chest - 17], [.6, p.chest - 24], [1.0, p.chest - 26], [1.6, 0]]),
      lean: track([[T0, 14], [-1.35, 17], [-.6, 9], [-.14, 13 + sink * 60], [0, 9 + sink * 60 - lazy * 14], [.28, 1 - lazy * 10], [.6, -1 - lazy * 8], [1.0, 0], [1.6, 14]]),
      pelvis: vec([[T0, [.03, -.10, .10]], [-1.47, [.03, -.02, .10]], [-1.3, [.03, -.13, .12]], [-.95, [.0, -.11, .22]], [-.6, [-.02, -.12, .24]], [-.3, [-.03, -.13 - sink, .10 + lazy * .12]], [-.14, [-.03, -.13 - sink, -.02 + lazy * .2]], [0, [-.03, -.105 - sink, -.10 + lazy * .3]], [.28, [-.02, -.06 - sink * .5, -.13 + lazy * .36]], [.6, [-.01, -.045, -.13 + lazy * .36]], [1.0, [0, -.05, -.12 + lazy * .3]], [1.6, [.03, -.10, .10]]]),
      footR: vec([[T0, [.27, 0, .05]], [-1.42, [.27, .03, .05]], [-1.32, [.28, 0, .06]], [-.88, [.26, 0, .06]], [-.6, [.10, .085, -.12]], [-.36, [-.06, 0, FRONT_FOOT + .06 + lazy * .1]], [1.02, [-.06, 0, FRONT_FOOT + .06 + lazy * .1]], [1.3, [.12, .06, -.1]], [1.58, [.27, 0, .05]]]),
      footL: vec([[T0, [-.24, 0, .12]], [-1.42, [-.24, .03, .16]], [-1.3, [-.2, 0, .26]], [-1.12, [-.1, .025, .36]], [-1.0, [-.06, 0, .40]], [-.05, [-.06, 0, .40]], [.3, [-.04, 0, .30]], [1.05, [-.04, 0, .28]], [1.3, [-.14, .05, .2]], [1.58, [-.24, 0, .12]]]),
      yawR: track([[T0, -8], [-.88, 20], [-.36, 48], [1.02, 45], [1.58, -8]]), yawL: track([[T0, 8], [-1.3, 30], [-1.0, 88], [-.05, 88], [.3, 66], [1.05, 60], [1.58, 8]]),
      heelR: track([[T0, 8], [-1.42, 25], [-1.3, 5], [-.9, 4], [-.62, 26], [-.36, -8], [-.28, 0], [1.02, 0], [1.3, 25], [1.58, 8]]),
      heelL: track([[T0, 8], [-1.42, 25], [-1.3, 5], [-1.0, 0], [-.3, 2 * (1 - lazy)], [0, 26 * (1 - lazy) + sink * 60], [.3, 48 * (1 - lazy)], [1.05, 46 * (1 - lazy)], [1.3, 25], [1.58, 8]])
    };
    const X = r.root = { x: 0, z: ROOT_Z }; // x is set by the arm's reach in place()
    const slotY = clamp(yc - .10 - Math.tan(p.path * rad) * .42, .42, 1.25);
    const el = r.bend * p.wrist >= 0 ? r.bend : 0;
    const swing = x => {     // hand path in court space, given where the body stands
      const g = (a, y, z) => [x + a, y, ROOT_Z + z], B = (a, b) => mix(b, a, kT);
      const top = 1.27 + rise * .5 - sink * .6;
      return vec([[T0, g(.02, 1.03, -.42)], [-1.35, g(.02, 1.0, -.40)], [-.95, g(B(-.44, -.22), 1.17, B(.13, -.26))], [-.6, g(B(-.42, -.46), top, B(.46, -.12))], [-.3, g(B(-.38, -.46), mix(slotY, top, .45), B(.42, -.06))], [-.14, g(B(-.33, -.40), slotY, B(.09, -.16))],
        [0, grip, gv], [.085, P.add(grip, [.09, .33, -.33]), [2.0, 3.0, -1.6]], [.28, g(.14, 1.84 + rise * .3 - sink * .5, -.80)], [.6, g(.52, 1.86 - sink * .3, -.62)], [1.0, g(.52, 1.76, -.60)], [1.6, g(.02, 1.03, -.42)]]);
    };
    const yb = 88 * rad * mix(.62, 1, clamp(kT, 0, 1)), pe = clamp((p.path - 30) * .7, -26, 16);
    const rk = {
      yaw: track([[T0, -68 * rad], [-1.35, -66 * rad], [-.95, mix(-20, 30, clamp(kT, 0, 1)) * rad], [-.6, yb * .72], [-.3, yb], [-.14, mix(yb, r.yaw, .10)], [0, r.yaw, r.dYaw], [.085, r.yaw - 66 * rad], [.28, r.yaw - 118 * rad], [.6, r.yaw - 134 * rad], [1.0, r.yaw - 130 * rad], [1.6, -68 * rad]]),
      el: track([[T0, 26 * rad], [-1.35, 28 * rad], [-.95, 52 * rad], [-.6, 58 * rad], [-.3, 18 * rad], [-.14, (-24 - pe) * rad], [0, r.el, r.dEl], [.085, 20 * rad], [.28, 56 * rad], [.6, 62 * rad], [1.0, 58 * rad], [1.6, 26 * rad]]),
      roll: track([[T0, 0], [-.95, 6 * rad], [-.6, 14 * rad], [-.3, 18 * rad], [-.14, r.roll + 12 * rad], [0, r.roll, 0], [.085, r.roll - 3 * rad], [.28, -10 * rad], [1.0, -12 * rad], [1.6, 0]])
    };
    return { p, fd, aim, s, r, C, grip, pose, swing, rk, height, aimKey, bent: el, res: s.res };
  }

  /* ---- landing spread over many tries, with ordinary human error */
  function spread(p, height, aimKey, n = 90) {
    p = { ...IDEAL, ...p }; const fd = feed(height, -3.3), aim = aimFor(height, aimKey), c = racketAtContact(p, aim);
    let seed = 7; const u = () => (seed = seed * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    const loose = 1 + c.w * 1.1 + c.bend * .7 + c.open * .5 + (1 - p.weight / 100) * .3, pts = []; let ok = 0;
    for (let i = 0; i < n; i++) { const s = shoot(p, aim, fd, [g() * 4.5 * (1 + c.short * .8), g() * 1.7 * loose, g() * 2.5, g() * .03]); if (s.res.call === 'in') ok++; if (s.res.at) pts.push([s.res.at.x, s.res.at.z, s.res.call]); }
    return { pts, pct: Math.round(100 * ok / n) };
  }

  /* ---- common faults, as technique settings */
  const FAULTS = {
    ideal: { label: 'Sound swing', set: {} },
    late: { label: 'Late contact', set: { contact: -10 } },
    elbow: { label: 'Leading elbow', set: { elbow: 108, wrist: 22, contact: 8 } },
    open: { label: 'Chest opens early', set: { chest: 22 } },
    arm: { label: 'All arm, no turn', set: { turn: 55, weight: 15 } },
    flat: { label: 'Level swing', set: { path: 6 } },
    wrist: { label: 'Floppy wrist', set: { wrist: 34 } },
    grip: { label: 'Forehand-side grip', set: { grip: 'continental' } }
  };

  root.Stroke = { L, T0, T1, IDEAL, HEIGHTS, AIMS, GRIPS, FAULTS, FRONT_FOOT, ROOT_Z, racketAxes, feed, ballAt, aimFor, racketAtContact, shoot, build, spread, track };
  if (typeof module !== 'undefined') module.exports = root.Stroke;
})(typeof window !== 'undefined' ? window : globalThis);
