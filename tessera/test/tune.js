/* A/B test AI weights by self-play.
   node test/tune.js '{"army":2}' [games] [level] [offset] [rival level]   (the change plays the current weights, seats swapped) */
'use strict';
const E = require('../js/engine.js'), AI = require('../js/ai.js'), match = require('./selfplay.js'), K = Object.keys(E.TRIBES);
const [ch = '{}', n = '60', base = 'normal', off = '0', rival] = process.argv.slice(2);
AI.LEVELS.trial = { ...AI.LEVELS[base], tune: { ...AI.LEVELS[base].tune, ...JSON.parse(ch) } };
let w = 0, turns = 0, to = 0;
for (let i = 0; i < +n; i++) {
  const t = K[(i >> 1) % 6], L = i % 2 ? [rival || base, 'trial'] : ['trial', rival || base], r = match({ seed: 9000 + +off + (i >> 1), size: 11, cap: 60, players: L.map(level => ({ tribe: t, level })) });
  if (L[r.s.winner] === 'trial') w++; turns += r.s.turn; to += r.s.timeout || 0;
}
console.log(ch, `vs ${rival || base}: ${(100 * w / n).toFixed(0)}% of ${n}  avg turns ${(turns / n).toFixed(1)}  unfinished ${to}`);
