/* Ball physics: flight, bounce and racket impact. SI units, no DOM.
   Axes: x to the player's right, y up, z from the net (0) to the player's baseline (+11.885).
   Everything is computed for a right-hander; the scene mirrors x for a left-hander. */
(function (root) {
  'use strict';
  const R = .0335, M = .0577, G = 9.81, K = .5 * 1.21 * Math.PI * R * R / M;
  const CD = .51;                       // measured average for new balls
  const COURT = { L: 11.885, W: 4.115, WD: 5.485, SERVICE: 6.40, NET: .914, POST: 1.07 };
  const INERTIA = .55;                  // hollow sphere, I / (m R^2)
  const CLAY = { e: .78, mu: .65 };
  const STRING = { e: .42, mu: .9, ex: .15 };  // apparent rebound of a hand-held racket at its centre
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const netHeight = x => COURT.NET + (COURT.POST - COURT.NET) * Math.min(1, Math.abs(x) / 5.03);

  function accel(v, w) {
    const s = len(v), ws = len(w); let a = mul(v, -K * CD * s); a[1] -= G;
    if (ws > 1) {                       // Magnus force, lift coefficient 1 / (2 + v / spin speed)
      const c = cross(w, v), cl = 1 / (2 + s / (R * ws)), n = len(c) || 1;
      a = add(a, c, K * cl * s * s / n);
    }
    return a;
  }
  /* Impulse at a contact with normal n: rebound e, grip limited by friction mu. */
  function collide(v, w, n, e, mu, ex) {
    const vn = dot(v, n), jn = -(1 + e) * vn, r = mul(n, -R);
    const slip = add(add(v, n, -vn), cross(w, r)), s = len(slip);
    let j = (1 + ex) * s / (1 + 1 / INERTIA); j = Math.min(j, mu * Math.abs(jn));
    const jt = s > 1e-6 ? mul(slip, -j / s) : [0, 0, 0];
    return { v: add(add(v, n, jn), jt), w: add(w, cross(r, jt), 1 / (INERTIA * R * R)) };
  }
  const bounce = (v, w) => collide(v, w, [0, 1, 0], CLAY.e, CLAY.mu, 0);

  /* Racket moving at rv with face normal n (pointing where the shot goes); off = metres from the sweet spot. */
  function strike(v, w, rv, n, off = 0) {
    const e = STRING.e * Math.max(0, 1 - Math.pow(off / .15, 2));
    const o = collide(add(v, rv, -1), w, n, e, STRING.mu, STRING.ex);
    return { v: add(o.v, rv), w: o.w };
  }

  /* Fly until the second bounce, a net hit, or tmax. Points are [t, x, y, z]. */
  function fly(p, v, w, opt = {}) {
    const h = opt.dt || .004, pts = [[0, ...p]], out = { pts, net: false, bounces: [], clear: null }, tmax = opt.tmax || 3;
    let t = 0;
    while (t < tmax) {
      const a1 = accel(v, w), vm = add(v, a1, h / 2), a2 = accel(vm, w), q = add(p, vm, h), u = add(v, a2, h);
      if (p[2] * q[2] < 0) {
        const k = p[2] / (p[2] - q[2]), y = p[1] + (q[1] - p[1]) * k, x = p[0] + (q[0] - p[0]) * k;
        out.clear = y - R - netHeight(x); out.netX = x;
        if (!opt.noNet && out.clear < 0 && Math.abs(x) < 5.03 && y > 0) {
          out.net = true; p = [x, y, Math.sign(p[2]) * .05]; v = [v[0] * .1, 0, -v[2] * .06]; w = [0, 0, 0]; t += h; pts.push([t, ...p]); continue;
        }
      }
      p = q; v = u; t += h;
      if (p[1] < R && v[1] < 0) {
        const k = (R - pts[pts.length - 1][2]) / (p[1] - pts[pts.length - 1][2] || 1), l = pts[pts.length - 1];
        p = [l[1] + (p[0] - l[1]) * k, R, l[3] + (p[2] - l[3]) * k];
        out.bounces.push({ t, x: p[0], z: p[2], v });
        const b = bounce(v, w); v = b.v; w = b.w;
        if (out.bounces.length >= (opt.bounces || 2)) { pts.push([t, ...p]); break; }
      }
      pts.push([t, ...p]);
      if (opt.stop && opt.stop(p, out)) break;
    }
    out.v = v; out.w = w; out.t = t;
    return out;
  }
  function at(pts, t) {
    if (t <= pts[0][0]) return pts[0].slice(1);
    let a = 0, b = pts.length - 1; if (t >= pts[b][0]) return pts[b].slice(1);
    while (b - a > 1) { const m = (a + b) >> 1; if (pts[m][0] > t) b = m; else a = m; }
    const k = (t - pts[a][0]) / (pts[b][0] - pts[a][0]);
    return [1, 2, 3].map(i => pts[a][i] + (pts[b][i] - pts[a][i]) * k);
  }
  /* Damped Newton for small systems: f(x) -> residuals, same length as x. */
  function solve(f, x, step, n = 30, tol = 1e-3) {
    let r = f(x);
    for (let it = 0; it < n && len3(r) > tol; it++) {
      const J = x.map((_, j) => { const y = x.slice(); y[j] += step[j]; return f(y).map((q, i) => (q - r[i]) / step[j]); });
      const A = r.map((q, i) => [...x.map((_, j) => J[j][i]), -q]), N = x.length;
      for (let c = 0; c < N; c++) {
        let p = c; for (let i = c + 1; i < N; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
        [A[c], A[p]] = [A[p], A[c]]; if (Math.abs(A[c][c]) < 1e-12) return { x, r, ok: false };
        for (let i = 0; i < N; i++) if (i !== c) { const k = A[i][c] / A[c][c]; for (let j = c; j <= N; j++) A[i][j] -= k * A[c][j]; }
      }
      const d = A.map((q, i) => q[N] / q[i]); let k = 1, best = null;
      while (k > .02) { const y = x.map((q, i) => q + k * d[i]), s = f(y); if (len3(s) < len3(r)) { best = [y, s]; break; } k /= 2; }
      if (!best) break; [x, r] = best;
    }
    return { x, r, ok: len3(r) < tol * 20 };
  }
  const len3 = r => Math.hypot(...r);

  root.Physics = { R, G, COURT, add, dot, cross, len, mul, netHeight, collide, bounce, strike, fly, at, solve };
  if (typeof module !== 'undefined') module.exports = root.Physics;
})(typeof window !== 'undefined' ? window : globalThis);
