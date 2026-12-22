/* Rules and tribe powers.  node --test test/ */
'use strict';
const test = require('node:test'), A = require('node:assert/strict'), E = require('../js/engine.js'), AI = require('../js/ai.js'), { T } = E, K = Object.keys(E.TRIBES);
/* An empty 11x11 field, both players' capitals in opposite corners, no starting units. */
function arena(a, b) {
  const s = E.newGame({ seed: 5, size: 11, players: [{ tribe: a }, { tribe: b }] }); const N = 121;
  s.ter.fill(0); s.res.fill(''); s.bld.fill(''); s.site.fill(0); s.owner.fill(-1); s.cat.fill(-1); s.units = []; s.uat.fill(null);
  s.players.forEach(p => { p.seen.fill(1); p.stars = 30; p.met = { 0: 1, 1: 1 }; }); [24, 96].forEach((pos, i) => { s.cities[i].pos = pos; s.cat[pos] = i; for (const t of E.within(11, pos, 1)) s.owner[t] = i; });
  s.put = (p, type, pos, o) => { const b = E.UNITS[type], u = Object.assign({ id: s.nextId++, p, type, pos, hp: b.hp, max: b.hp, kills: 0, vet: 0, moved: 0, acted: 0, ship: null, home: -1, burn: 0, root: 0, arr: 0 }, o); s.units.push(u); s.uat[pos] = u; return u; };
  return s;
}
const pass = s => { E.apply(s, { t: 'end' }); }, ok = (s, a) => { const e = E.apply(s, a); A.ok(e, 'legal: ' + JSON.stringify(a)); return e; };

test('equal warriors trade evenly and a kill advances the victor', () => {
  const s = arena('ember', 'gild'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61); let f = E.forecast(s, a, d); A.equal(f.dmg, 5); A.equal(f.ret, 5);
  d.hp = 3; ok(s, { t: 'attack', u: a.id, target: d.id }); A.equal(a.pos, 61); A.equal(s.units.length, 1);
});
test('archers out of reach take no retaliation; catapults are strong, frail and never strike back', () => {
  const s = arena('gild', 'ember'), a = s.put(0, 'archer', 60), d = s.put(1, 'warrior', 62); A.equal(E.forecast(s, a, d).ret, 0);
  const c = s.put(0, 'catapult', 30), e = s.put(1, 'warrior', 31); A.equal(E.forecast(s, e, c).ret, 0, 'stiff'); A.equal(E.forecast(s, e, c).dmg, 9); A.ok(E.forecast(s, c, e).dmg >= 8);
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
test('Tidewrought: wade without a port, surge floods', () => {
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
  const h = s.put(1, 'warrior', 96), k = s.put(0, 'warrior', 85); A.equal(E.forecast(s, k, h).shove, -1, 'a garrison is not shoved out of its city');
  const c = s.put(0, 'warrior', 30); ok(s, { t: 'power', at: 30, to: 63 }); A.equal(c.pos, 63); A.ok(E.targets(s, c).includes(d));
});
test('every tribe starts with warriors, and riders only if it knows Riding', () => {
  for (const t in E.TRIBES) { const s = arena(t, 'gild'); s.players[0].tech = { [E.TRIBES[t].start]: 1 }; A.deepEqual(E.trainable(s, 0), E.TRIBES[t].start === 'ride' ? ['warrior', 'rider'] : ['warrior']); }
});
/* ---------- the rules shared with Polytopia, as its wiki gives them ---------- */
test('prices, research costs and first income', () => {
  A.deepEqual(['warrior', 'rider', 'archer', 'defender', 'sword', 'bender', 'catapult', 'knight'].map(u => E.UNITS[u].cost), [2, 3, 3, 3, 5, 5, 8, 8]);
  const s = E.newGame({ seed: 3, size: 11, players: [{ tribe: 'ember' }, { tribe: 'gild' }] }); A.deepEqual(s.players.map(p => p.stars), [5, 5]); pass(s); A.equal(s.players[1].stars, 5, 'nobody is paid on turn one');
  const q = arena('ember', 'gild'); q.players[0].tech = { climb: 1 }; A.equal(E.techCost(q, 0, 'hunt'), 5); A.equal(E.techCost(q, 0, 'mine'), 6); A.equal(E.techCost(q, 0, 'smith'), 7); q.players[0].tech.phil = 1; A.equal(E.techCost(q, 0, 'smith'), 5);
  A.equal(Object.keys(E.TECHS).length, 24);
});
test('cities shelter only some units, walls more, and giants not at all', () => {
  const s = arena('gild', 'ember'), w = s.put(1, 'warrior', 96); A.equal(E.defBonus(s, w), 1.5); s.cities[1].walls = 1; A.equal(E.defBonus(s, w), 4); w.type = 'giant'; A.equal(E.defBonus(s, w), 1); w.type = 'catapult'; A.equal(E.defBonus(s, w), 1);
});
test('a giant cannot attack after moving; a warrior can', () => {
  const s = arena('gild', 'ember'), g = s.put(0, 'giant', 60), w = s.put(0, 'warrior', 82), d = s.put(1, 'warrior', 62), e = s.put(1, 'warrior', 84); ok(s, { t: 'move', u: g.id, to: 61 }); A.equal(E.targets(s, g).length, 0); ok(s, { t: 'move', u: w.id, to: 83 }); A.deepEqual(E.targets(s, w), [e]); A.ok(d);
});
test('veterans are promoted by choice, after three kills', () => {
  const s = arena('gild', 'ember'), a = s.put(0, 'warrior', 60, { kills: 2, hp: 4 }); A.equal(E.apply(s, { t: 'promote', u: a.id }), null); a.kills = 3; ok(s, { t: 'promote', u: a.id }); A.deepEqual([a.max, a.hp, !!a.vet], [15, 15, true]); A.equal(E.apply(s, { t: 'promote', u: a.id }), null);
});
test('Mind Benders convert, and mend their neighbours', () => {
  const s = arena('gild', 'ember'), b = s.put(0, 'bender', 60), d = s.put(1, 'warrior', 61), f = s.put(0, 'warrior', 59, { hp: 3 }); ok(s, { t: 'attack', u: b.id, target: d.id }); A.equal(d.p, 0); A.equal(s.uat[61], d); pass(s); pass(s); f.hp = 3; ok(s, { t: 'mend', u: b.id }); A.equal(f.hp, 7);
});
test('only a port puts a unit to sea; a raft cannot fight until it is refitted', () => {
  const s = arena('gild', 'ember'), p = s.players[0], a = s.put(0, 'warrior', 24); p.tech.fish = p.tech.ram = 1; for (const i of [25, 26, 27, 28]) s.ter[i] = T.SHALLOW; A.ok(!E.reach(s, a).has(25)); ok(s, { t: 'work', work: 'port', at: 25 }); A.equal(p.stars, 23); ok(s, { t: 'move', u: a.id, to: 25 }); A.equal(a.ship, 'raft'); A.equal(E.targets(s, a).length, 0); pass(s); pass(s);
  s.put(1, 'warrior', 14); A.equal(E.targets(s, a).length, 0); A.deepEqual(E.refits(s, a), ['rammer']); const had = p.stars; ok(s, { t: 'refit', u: a.id, ship: 'rammer' }); A.equal(p.stars, had - 5); pass(s); pass(s); A.equal(E.stats(s, a).atk, 3); A.equal(E.targets(s, a).length, 1);
});
test('bombers splash the tiles around their target', () => {
  const s = arena('gild', 'ember'); for (const i of [57, 58]) s.ter[i] = T.SHALLOW; const b = s.put(0, 'warrior', 58, { ship: 'bomber' }), d = s.put(1, 'defender', 60), e = s.put(1, 'defender', 61), f = E.forecast(s, b, d); ok(s, { t: 'attack', u: b.id, target: d.id }); A.equal(d.hp, d.max - f.dmg); A.ok(e.hp < e.max && e.max - e.hp <= f.dmg);
});
test('a road or two ports link a city to the capital, feeding both; losing the link starves both', () => {
  const s = arena('gild', 'ember'), c = Object.assign({}, s.cities[0], { id: 2, pos: 28, capital: 0, pop: 0, lvl: 1, rew: [], parks: 0 }); delete c.first; s.cities.push(c); s.cat[28] = 2; for (const t of E.within(11, 28, 1)) s.owner[t] = 2; const p = s.players[0]; p.tech.roads = 1;
  for (const at of [25, 26]) { ok(s, { t: 'road', at }); A.ok(!c.link); } const was = s.cities[0].pop; ok(s, { t: 'road', at: 27 }); A.ok(c.link); A.equal(c.pop, 1); A.equal(s.cities[0].pop, was + 1);
  s.put(1, 'warrior', 85); pass(s); s.road[26] = 0; pass(s); A.ok(!c.link); A.equal(c.pop, 0); A.equal(s.cities[0].pop, was);
  p.tech.fish = 1; p.stars = 30; for (let i = 35; i < 40; i++) s.ter[i] = T.SHALLOW; ok(s, { t: 'work', work: 'port', at: 35 }); ok(s, { t: 'work', work: 'port', at: 39 }); A.ok(c.link, 'sea lane'); A.equal(E.lanes(s, 0).length, 1);
});
test('bridges cost five and carry a road over one tile of water', () => {
  const s = arena('gild', 'ember'), a = s.put(0, 'warrior', 24); s.players[0].tech.roads = 1; for (const i of [14, 25, 36]) s.ter[i] = T.SHALLOW; A.equal(E.roadCost(s, 25), 5); ok(s, { t: 'road', at: 25 }); A.ok(E.reach(s, a).has(25)); ok(s, { t: 'move', u: a.id, to: 25 }); A.equal(a.ship, null);
});
test('markets earn from mills beside them, up to eight stars', () => {
  const s = arena('gild', 'ember'), p = s.players[0], before = E.income(s, 0); p.tech.trade = 1; s.bld[13] = 'farm'; s.bld[14] = 'mill'; s.owner[14] = 0; const n = E.millLevel(s, 14); A.ok(n > 0); ok(s, { t: 'work', work: 'market', at: 25 }); A.equal(E.marketIncome(s, 25, 0), n); A.equal(E.income(s, 0), before + n);
});
test('clearing, burning and growing forest', () => {
  const s = arena('gild', 'ember'), p = s.players[0]; Object.assign(p.tech, { forestry: 1, mill: 1, spirit: 1, forage: 1 }); s.ter[25] = s.ter[23] = T.FOREST; const n = p.stars; ok(s, { t: 'work', work: 'clear', at: 25 }); A.equal(p.stars, n + 1); A.equal(s.ter[25], T.FIELD); ok(s, { t: 'work', work: 'burnf', at: 23 }); A.equal(s.res[23], 'crop'); A.equal(p.stars, n - 2); ok(s, { t: 'work', work: 'growf', at: 25 }); A.equal(s.ter[25], T.FOREST); A.equal(p.stars, n - 7);
});
test('meeting a tribe pays 1 star plus 2 per thousand points of its score, once, to a limit of 11', () => {
  const s = arena('gild', 'ember'), p = s.players[0]; for (const q of s.players) { q.seen.fill(0); q.met = {}; } for (const i of [59, 60, 61]) p.seen[i] = 1; for (const i of [62, 63]) s.players[1].seen[i] = 1; s.put(0, 'warrior', 24); const a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 63), n = p.stars, pay = 1 + 2 * Math.ceil(E.score(s, 1) / 1000);
  const ev = ok(s, { t: 'move', u: a.id, to: 61 }).filter(e => e.t === 'meet' && e.p === 0); A.equal(ev.length, 0, 'two tiles away is out of sight'); pass(s);
  const now = E.apply(s, { t: 'move', u: d.id, to: 62 }).filter(e => e.t === 'meet'); A.deepEqual(now.map(e => [e.p, e.q]), [[0, 1], [1, 0]], 'both sides notice'); A.equal(now[0].stars, pay); A.equal(p.stars, n + pay); A.ok(pay >= 3);
  pass(s); A.ok(!ok(s, { t: 'move', u: a.id, to: 60 }).some(e => e.t === 'meet'), 'only once'); const old = JSON.parse(E.save(s)); old.players.forEach(q => delete q.met); A.deepEqual(E.load(JSON.stringify(old)).players[0].met, {}, 'games saved before this rule still load');
});
test('ten kills earn a free monument, once', () => {
  const s = arena('gild', 'ember'), p = s.players[0]; A.ok(!E.canWork(s, 0, 'gate', 25)); p.kills = 9; const a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61, { hp: 1 }), sc = E.score(s, 0); ok(s, { t: 'attack', u: a.id, target: d.id }); A.ok(E.canWork(s, 0, 'gate', 25)); const n = p.stars; ok(s, { t: 'work', work: 'gate', at: 25 }); A.equal(p.stars, n); A.ok(E.score(s, 0) >= sc + 400); A.ok(!E.canWork(s, 0, 'gate', 23));
});
test('crops, ore and starfish stay hidden until their skill is known', () => {
  const s = arena('ember', 'gild'); s.players[0].tech = {}; for (const [r, t] of [['crop', 'forage'], ['ore', 'climb'], ['star', 'fish']]) { A.ok(!E.shows(s, 0, r)); s.res[40] = r; A.equal(E.viewFor(s, 0).res[40], ''); s.players[0].tech[t] = 1; A.ok(E.shows(s, 0, r)); }
});
test('starfish are gathered by a ship that waits on them', () => {
  const s = arena('gild', 'ember'), p = s.players[0]; p.tech.nav = 1; s.ter[60] = T.OCEAN; s.res[60] = 'star'; const a = s.put(0, 'warrior', 60, { ship: 'scout' }), n = p.stars; ok(s, { t: 'reap', u: a.id }); A.equal(p.stars, n + 8); A.equal(s.res[60], '');
});
test('lighthouses stand in all four corners', () => {
  for (const size of [11, 14, 16, 18]) { const s = E.newGame({ seed: 8, size, players: [{ tribe: 'ember' }, { tribe: 'gild' }] }); for (const i of [0, size - 1, size * (size - 1), size * size - 1]) A.equal(s.bld[i], 'light'); }
});
test('saves from the older rules are refused, not misread', () => { const s = JSON.parse(E.save(arena('ember', 'gild'))); s.v = 1; A.throws(() => E.load(JSON.stringify(s))); });
test('Gildmark: bribe turns a weakened enemy, interest pays', () => {
  const s = arena('gild', 'ember'), a = s.put(0, 'warrior', 60), d = s.put(1, 'warrior', 61); A.equal(E.powerTargets(s, 0).length, 0); d.hp = 5; ok(s, { t: 'power', at: 61 }); A.equal(d.p, 0); A.equal(s.players[0].stars, 27, 'one star plus the price of a warrior'); A.equal(E.income(s, 0), 2 + 4);
});
test('the AI view holds nothing the player has not explored', () => {
  const s = E.newGame({ seed: 9, size: 14, players: K.slice(0, 3).map(tribe => ({ tribe })) }), v = E.viewFor(s, 0), seen = s.players[0].seen;
  v.ter.forEach((t, i) => { if (!seen[i]) { A.equal(t, -1); A.equal(v.owner[i], -1); A.equal(v.site[i], 0); A.equal(v.uat[i], null); } }); A.ok(v.units.every(u => seen[u.pos])); A.ok(v.cities.every(c => c.hid ? c.pos === -1 : seen[c.pos])); A.ok(v.players.slice(1).every(p => p.stars === 0));
});
test('full AI games keep the board consistent, and saves replay identically', () => {
  for (let g = 0; g < 9; g++) {
    const s = E.newGame({ seed: 70 + g, size: [11, 14, 16][g % 3], map: ['mainland', 'lakes', 'islands'][g % 3], limit: 30, players: K.slice(g % 3, g % 3 + 2 + g % 2).map(tribe => ({ tribe, level: 'normal' })) });
    while (s.winner < 0) {
      AI.playTurn(s); A.equal(s.uat.filter(Boolean).length, s.units.length); for (const u of s.units) { A.equal(s.uat[u.pos], u); A.ok(u.hp > 0 && u.hp <= u.max); A.ok(s.players[u.p].alive); } for (const p of s.players) A.ok(p.stars >= 0);
      if (s.turn === 12 && s.cur === 0) { const c = E.load(E.save(s)), d = E.load(E.save(s)); AI.playTurn(c); AI.playTurn(d); A.equal(E.save(c), E.save(d)); }
    } A.ok(s.turn <= 31);
  }
});
