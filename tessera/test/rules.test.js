/* Rules and tribe powers.  node --test test/ */
'use strict';
const test = require('node:test'), A = require('node:assert/strict'), E = require('../js/engine.js'), AI = require('../js/ai.js'), { T } = E, K = Object.keys(E.TRIBES);
/* An empty 11x11 field, both players' capitals in opposite corners, no starting units. */
function arena(a, b) {
  const s = E.newGame({ seed: 5, size: 11, players: [{ tribe: a }, { tribe: b }] }); const N = 121;
  s.ter.fill(0); s.res.fill(''); s.bld.fill(''); s.site.fill(0); s.owner.fill(-1); s.cat.fill(-1); s.units = []; s.uat.fill(null);
  s.players.forEach(p => { p.seen.fill(1); p.stars = 30; }); [24, 96].forEach((pos, i) => { s.cities[i].pos = pos; s.cat[pos] = i; for (const t of E.within(11, pos, 1)) s.owner[t] = i; });
  s.put = (p, type, pos, o) => { const b = E.UNITS[type], u = Object.assign({ id: s.nextId++, p, type, pos, hp: b.hp, max: b.hp, kills: 0, vet: 0, moved: 0, acted: 0, home: -1, burn: 0, root: 0, arr: 0 }, o); s.units.push(u); s.uat[pos] = u; return u; };
  return s;
}
const pass = s => { E.apply(s, { t: 'end' }); }, ok = (s, a) => { const e = E.apply(s, a); A.ok(e, 'legal: ' + JSON.stringify(a)); return e; };

test('equal warriors trade evenly and a kill advances the victor', () => {
  const s = arena('ember', 'gild'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61); let f = E.forecast(s, a, d); A.equal(f.dmg, 5); A.equal(f.ret, 5);
  d.hp = 3; ok(s, { t: 'attack', u: a.id, target: d.id }); A.equal(a.pos, 61); A.equal(s.units.length, 1);
});
test('archers out of reach take no retaliation; catapults ignore walls', () => {
  const s = arena('gild', 'ember'), a = s.put(0, 'archer', 60), d = s.put(1, 'warrior', 62); A.equal(E.forecast(s, a, d).ret, 0);
  const g = s.put(1, 'giant', 96), c = s.put(0, 'catapult', 93), w = s.put(0, 'archer', 94); s.cities[1].walls = 1; A.ok(E.forecast(s, c, g).dmg > 3 * E.forecast(s, w, g).dmg);
});
test('illegal actions are refused and change nothing', () => {
  const s = arena('ember', 'gild'), a = s.put(0, 'warrior', 60), e = s.put(1, 'warrior', 80), was = E.save(s);
  for (const x of [{ t: 'move', u: a.id, to: 100 }, { t: 'move', u: e.id, to: 81 }, { t: 'attack', u: a.id, target: e.id }, { t: 'research', tech: 'mill' }, { t: 'train', city: 1, unit: 'warrior' }, { t: 'train', city: 0, unit: 'giant' }, { t: 'power', at: 60 }, { t: 'reward', city: 0, pick: 0 }, { t: 'capture', u: a.id }]) A.equal(E.apply(s, x), null, JSON.stringify(x));
  A.equal(E.save(s), was);
});
test('capturing needs a turn on the tile, and taking the last city wins', () => {
  const s = arena('ember', 'gild'), a = s.put(0, 'warrior', 85); ok(s, { t: 'move', u: a.id, to: 96 }); A.equal(E.apply(s, { t: 'capture', u: a.id }), null); pass(s); A.equal(E.cityIncome(s, s.cities[1]), 0, 'besieged city earns nothing'); pass(s); ok(s, { t: 'capture', u: a.id }); A.equal(s.winner, 0);
});
test('Emberkin: scorch burns twice, wildfire clears forest', () => {
  const s = arena('ember', 'gild'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61); ok(s, { t: 'attack', u: a.id, target: d.id }); A.equal(d.hp, 5); pass(s); A.equal(d.hp, 3); pass(s); pass(s); A.equal(d.hp, 1);
  const q = arena('ember', 'gild'), u = q.put(0, 'warrior', 60), v = q.put(1, 'warrior', 62); q.ter[61] = T.FOREST; ok(q, { t: 'power', at: 61 }); A.equal(q.ter[61], T.FIELD); A.equal(v.hp, 6); A.equal(u.hp, 10); A.equal(E.apply(q, { t: 'power', at: 61 }), null);
});
test('Tidewrought: wade without sailing, surge floods', () => {
  const s = arena('tide', 'gild'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 62); s.ter[61] = T.SHALLOW; A.ok(E.reach(s, a).has(61)); A.ok(!E.reach(s, d).has(61)); ok(s, { t: 'power', at: 62 }); A.equal(s.ter[62], T.SHALLOW); A.equal(d.hp, 5); A.ok(E.afloat(s, d)); A.ok(!E.afloat(s, a)); pass(s); A.ok(E.reach(s, d).has(63), 'can struggle ashore');
});
test('Mycelari: root network, sporelings, overgrow roots for one turn', () => {
  const s = arena('myco', 'gild'), a = s.put(0, 'warrior', 24); s.ter[80] = T.FOREST; s.owner[80] = 0; A.ok(E.reach(s, a).get(80).net); ok(s, { t: 'move', u: a.id, to: 80 }); A.equal(a.acted, 1);
  const b = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61, { hp: 1 }), e = s.put(1, 'warrior', 82); ok(s, { t: 'attack', u: b.id, target: d.id }); A.equal(s.uat[60].type, 'spore'); ok(s, { t: 'power', at: 82 }); pass(s); A.equal(E.reach(s, e).size, 0); pass(s); pass(s); A.ok(E.reach(s, e).size > 0);
});
test('Hourborn: rewind saves one unit, then needs time', () => {
  const s = arena('gild', 'hour'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61, { hp: 1 }); ok(s, { t: 'attack', u: a.id, target: d.id }); A.equal(d.pos, 96); A.equal(d.hp, 10); A.equal(a.kills, 0); const d2 = s.put(1, 'warrior', 62, { hp: 1 }), a2 = s.put(0, 'warrior', 63); ok(s, { t: 'attack', u: a2.id, target: d2.id }); A.ok(!s.units.includes(d2), 'only one rewind at a time');
});
test('Hourborn: second hour lets a unit move twice', () => {
  const s = arena('hour', 'gild'), a = s.put(0, 'warrior', 60); s.put(1, 'warrior', 62); ok(s, { t: 'rest', u: Object.assign(a, { hp: 5 }).id }); ok(s, { t: 'power', at: 60 }); A.ok(E.reach(s, a).has(61)); ok(s, { t: 'move', u: a.id, to: 61 });
});
test('Zephyri: shove, slam against an obstacle, updraft', () => {
  const s = arena('zeph', 'gild'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61); ok(s, { t: 'attack', u: a.id, target: d.id }); A.equal(d.pos, 62); A.equal(d.hp, 5); s.ter[72] = T.MOUNTAIN; const b = s.put(0, 'warrior', 70), e = s.put(1, 'warrior', 71); ok(s, { t: 'attack', u: b.id, target: e.id }); A.equal(e.pos, 71); A.equal(e.hp, 4);
  const c = s.put(0, 'warrior', 30); ok(s, { t: 'power', at: 30, to: 63 }); A.equal(c.pos, 63); A.ok(E.targets(s, c).includes(d));
});
test('each tribe can train its own specialist from the start, and must learn the rest', () => {
  for (const t in E.TRIBES) { const s = arena(t, 'gild'); s.players[0].tech = { [E.TRIBES[t].start]: 1 }; A.deepEqual(E.trainable(s, 0), ['warrior', E.TRIBES[t].special]); }
});
test('Gildmark: bribe turns a weakened enemy, interest pays', () => {
  const s = arena('gild', 'ember'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61); A.equal(E.powerTargets(s, 0).length, 0); d.hp = 5; ok(s, { t: 'power', at: 61 }); A.equal(d.p, 0); A.equal(s.players[0].stars, 26); A.equal(E.income(s, 0), 2 + 4);
});
test('the AI view holds nothing the player has not explored', () => {
  const s = E.newGame({ seed: 9, size: 13, players: K.slice(0, 3).map(tribe => ({ tribe })) }), v = E.viewFor(s, 0), seen = s.players[0].seen;
  v.ter.forEach((t, i) => { if (!seen[i]) { A.equal(t, -1); A.equal(v.owner[i], -1); A.equal(v.site[i], 0); A.equal(v.uat[i], null); } }); A.ok(v.units.every(u => seen[u.pos])); A.ok(v.cities.every(c => c.hid ? c.pos === -1 : seen[c.pos])); A.ok(v.players.slice(1).every(p => p.stars === 0));
});
test('full AI games keep the board consistent, and saves replay identically', () => {
  for (let g = 0; g < 9; g++) {
    const s = E.newGame({ seed: 70 + g, size: [11, 13, 16][g % 3], map: ['mainland', 'lakes', 'islands'][g % 3], limit: 30, players: K.slice(g % 3, g % 3 + 2 + g % 2).map(tribe => ({ tribe, level: 'normal' })) });
    while (s.winner < 0) {
      AI.playTurn(s); A.equal(s.uat.filter(Boolean).length, s.units.length); for (const u of s.units) { A.equal(s.uat[u.pos], u); A.ok(u.hp > 0 && u.hp <= u.max); A.ok(s.players[u.p].alive); } for (const p of s.players) A.ok(p.stars >= 0);
      if (s.turn === 12 && s.cur === 0) { const c = E.load(E.save(s)), d = E.load(E.save(s)); AI.playTurn(c); AI.playTurn(d); A.equal(E.save(c), E.save(d)); }
    } A.ok(s.turn <= 31);
  }
});
