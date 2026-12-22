/* Headless AI matches.  node test/selfplay.js [levels|tribes|soak] [games] [map] */
'use strict';
const E = require('../js/engine.js'), AI = require('../js/ai.js'), K = Object.keys(E.TRIBES);
function match(o) {
  const s = E.newGame(o); let steps = 0, slow = 0;
  while (s.winner < 0 && s.turn <= (o.cap || 80)) { const t = process.hrtime.bigint(); steps += AI.playTurn(s); slow = Math.max(slow, Number(process.hrtime.bigint() - t) / 1e6); }
  if (s.winner < 0) s.winner = s.players.filter(p => p.alive).sort((a, b) => E.score(s, b.id) - E.score(s, a.id))[0].id, s.timeout = 1;
  return { s, steps, slow };
}
module.exports = match;
if (require.main === module) {
  const [mode = 'levels', n = '40', map = 'mainland'] = process.argv.slice(2), G = +n;
  if (mode === 'levels') for (const [a, b] of [['normal', 'easy'], ['hard', 'normal'], ['hard', 'easy']]) {
    let w = 0, to = 0, turns = 0, slow = 0;
    for (let i = 0; i < G; i++) { // each seed is played twice with seats swapped, same tribe on both sides
      const t = K[(i >> 1) % 6], L = i % 2 ? [b, a] : [a, b], r = match({ seed: 1000 + (i >> 1), size: 11, map, players: L.map(level => ({ tribe: t, level })) });
      if (L[r.s.winner] === a) w++; to += r.s.timeout || 0; turns += r.s.turn; slow = Math.max(slow, r.slow);
    }
    console.log(`${a} beats ${b}: ${w}/${G}  avg turns ${(turns / G).toFixed(1)}  unfinished ${to}  slowest turn ${slow.toFixed(0)}ms`);
  }
  if (mode === 'tribes') {
    const win = {}, played = {}, len = [], lv = process.argv[5] || 'normal'; let to = 0; for (const k of K) win[k] = played[k] = 0;
    const prs = []; for (const a of K) for (const b of K) if (a !== b) prs.push([a, b]);
    for (let i = 0; i < G; i++) { const pr = prs[i % prs.length], r = match({ seed: 5000 + i, size: 11, map, players: pr.map(tribe => ({ tribe, level: lv })) }); win[pr[r.s.winner]]++; pr.forEach(t => played[t]++); len.push(r.s.turn); to += r.s.timeout || 0; }
    console.log(K.map(k => `${k} ${(100 * win[k] / played[k]).toFixed(0)}%`).join('  '), 'avg turns', (len.reduce((a, b) => a + b) / G).toFixed(1), 'unfinished', to);
  }
  if (mode === 'soak') { let slow = 0; for (let i = 0; i < G; i++) { const r = match({ seed: i, size: [11, 13, 16][i % 3], map: ['mainland', 'lakes', 'islands'][(i / 3 | 0) % 3], limit: i % 2 ? 30 : 0, cap: 60, players: K.slice(0, 2 + i % 3).map(tribe => ({ tribe, level: 'hard' })) }); slow = Math.max(slow, r.slow); console.log(i, r.s.map, r.s.size, 'turn', r.s.turn, 'winner', r.s.players[r.s.winner].tribe, r.s.timeout ? '(on points)' : '', 'units', r.s.units.length, 'cities', r.s.players.map(p => E.citiesOf(r.s, p.id).length).join('/'), 'slowest', r.slow.toFixed(0) + 'ms'); } }
}
