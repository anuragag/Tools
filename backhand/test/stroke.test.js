/* Checks on the model. Run: node backhand/test/stroke.test.js */
const S = require('../js/stroke.js'), P = require('../js/physics.js'), assert = require('assert');
const ok = (n, f) => { f(); console.log('ok  ' + n); }, res = (set, h = 'waist', a = 'cross') => S.build(set, h, a).res;
ok('every feed clears the net and lands in', () => { for (const h in S.HEIGHTS) { const f = S.feed(h, -3.3); assert(f.clear > 0, h); assert(f.bounce.z < P.COURT.L && f.bounce.z > 0, h); assert(Math.abs(S.ballAt(f, f.zc).p[1] - S.HEIGHTS[h].y) < .03, h); } });
ok('the sound swing lands on target from every ball', () => { for (const h in S.HEIGHTS) for (const a in S.AIMS) { const r = res({}, h, a); assert.equal(r.call, 'in'); assert(Math.hypot(r.at.x - S.AIMS[a].x, r.at.z - S.AIMS[a].z) < .3, h + a); assert(r.kmh > 75 && r.kmh < 125 && r.rpm > 900 && r.rpm < 3000, JSON.stringify(r)); } });
ok('the drawn racket moves exactly as the racket that hits the ball', () => {
  for (const f in S.FAULTS) { const k = S.build(S.FAULTS[f].set), g = k.swing(0), d = 1e-4, at = t => P.add(g(t), S.racketAxes(k.rk.yaw(t), k.rk.el(t), k.rk.roll(t)).a, S.L); const a = at(-d), b = at(d); for (let i = 0; i < 3; i++) assert(Math.abs((b[i] - a[i]) / (2 * d) - k.r.v[i]) < .15, f + i); assert(P.len(P.add(at(0), k.C, -1)) < 1e-6); }
});
ok('faults do what coaches say they do', () => {
  const s = res({}), F = k => res(S.FAULTS[k].set); assert(F('late').at.x < s.at.x - 3, 'late goes to the backhand side'); assert(F('open').at.x > s.at.x + 2, 'opening pulls it across');
  assert(F('grip').launch > s.launch + 5 && F('grip').call === 'long'); assert(F('wrist').call === 'long'); assert(F('flat').rpm < 400 && F('flat').clear < .3); assert(F('arm').kmh < s.kmh - 12 && F('arm').at.z > s.at.z + 2, 'short and slow'); assert(F('elbow').kmh < s.kmh);
});
ok('the sound swing is the most repeatable', () => { const b = S.spread({}, 'waist', 'cross').pct; for (const f of ['late', 'elbow', 'open', 'flat', 'wrist', 'grip']) assert(S.spread(S.FAULTS[f].set, 'waist', 'cross').pct < b, f); });
ok('trunk angles follow the published ranges', () => { const k = S.build({}); assert(k.pose.chest(-.6) >= 117 && k.pose.chest(-.6) <= 129); assert(Math.abs(k.pose.hips(-.6) - 90) < 5); const turn = k.pose.chest(-.6) - k.pose.chest(0); assert(turn >= 30 && turn <= 59); });
ok('topspin dips the ball, backspin floats it', () => { const go = w => P.fly([0, 1, 11], [0, 4, -26], [w, 0, 0], { bounces: 1 }).bounces[0].z; assert(go(-250) > go(0) && go(0) > go(250)); });
