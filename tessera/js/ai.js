/* Tessera AI.
   It gets no extra stars and no peeking: every decision is made on Engine.viewFor(), which
   blanks everything the player has not explored. Values are in "star equivalents" throughout.

   A turn: rewards -> tactics (re-planned whenever new land is revealed) -> economy -> tactics again.
   easy    one noisy plan, little care for danger
   normal  one careful plan
   hard    many candidate plans; each is played out, the enemy's best reply is simulated on top,
           and the plan whose final position evaluates best is the one it uses */
(function (root) {
'use strict';
const E = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./engine.js') : root.Engine;
const { T, UNITS, TECHS, WORKS, SHIPS } = E;

const BASE = { risk: 1, goal: 1, aggr: 1, explore: .5, jitter: 0, power: 1 };
const VARIANTS = [
  {}, { aggr: 1.5, risk: .6 }, { risk: 1.8 }, { aggr: 2.2, risk: .3 }, { jitter: .5 }, { jitter: .5, aggr: 1.4 },
  { goal: 1.6, risk: .8 }, { risk: 2.8, goal: .7 }, { jitter: .9, risk: .7 }, { power: 0 }, { jitter: 1.2, aggr: 1.3 }, { jitter: .9, risk: 1.5 },
];
/* Economy and temperament weights, tuned by self-play (test/selfplay.js). */
const TUNE = { army: 1.6, train: 1.9, jobs: 9, save: 1.6, bar: .8, hold: 14, commit: 1, tech: 1, wise: .9, foe: .85, drift: .8, siege: .55, loss: .8, own: 1, settle: 12, sight: .3, calm: 3, elite: 0, extra: 6, mix: 5, arms: 2.5, foresee: 1, bold: 2 };
const LEVELS = {
  easy: { plans: 1, tune: { army: .8, train: 1.5, jobs: 6, hold: 0, commit: 0 }, w: { risk: .25, jitter: 2.5, explore: .4, power: 1 }, waste: .3 },
  normal: { plans: 1, w: {} },
  hard: { plans: VARIANTS.length, w: {}, reply: true },
};

const worth = u => (UNITS[u.type].big ? 22 : UNITS[u.type].cost + 1 + (u.vet ? 2 : 0) + (u.ship && SHIPS[u.ship].cost ? SHIPS[u.ship].cost * .7 : 0)) * (.45 + .55 * u.hp / u.max);
const cityWorth = c => 20 + 6 * c.lvl + (c.capital ? 12 : 0);

/* ---------- distance fields and goals ---------- */
function field(v, p, from) {
  const N = v.ter.length, d = new Float32Array(N).fill(1e9), nb = E.neighbours(v.size), tr = E.tribeOf(v, p);
  const tide = tr === 'tide', sail = E.has(v, p, 'fish') || tide, nav = E.has(v, p, 'sail'), climb = E.has(v, p, 'climb') || tr === 'zeph', free = tr === 'zeph';
  const cost = i => { const t = v.ter[i]; return t === T.UNKNOWN ? 1.6 : t === T.FIELD ? 1 : t === T.FOREST ? (free ? 1 : 1.3) : t === T.MOUNTAIN ? (climb ? (free ? 1 : 1.4) : 1e9) : t === T.SHALLOW ? (sail ? 1 : 1e9) : nav ? 1 : 1e9; };
  // distances run backwards from the goal, so a step from i to j here is a unit walking j to i: only a port or bridge lets it leave land
  const launch = i => tide || v.road[i] || (v.bld[i] === 'port' && E.tileOwner(v, i) === p), wet = i => E.isWater(v.ter[i]);
  d[from] = 0; let q = [from];
  while (q.length) { // label-correcting sweep: small boards, few distinct costs
    const nx = [];
    for (const i of q) for (const j of nb[i]) { const c = cost(j); if (c < 1e8 && (!wet(i) || wet(j) || launch(i)) && d[i] + c < d[j] - 1e-4) { d[j] = d[i] + c; nx.push(j); } }
    q = nx;
  }
  return d;
}
function strengthNear(v, pos, r, test) { let n = 0; for (const u of v.units) if (test(u) && E.dist(v.size, u.pos, pos) <= r) n += worth(u); return n; }

function prepare(v, p) {
  const goals = [], nb = E.neighbours(v.size), seen = v.players[p].seen, me = v.players[p], N = v.ter.length;
  const mine = E.unitsOf(v, p), army = mine.reduce((a, u) => a + worth(u), 0);
  for (let i = 0; i < N; i++) {
    if (v.site[i] === 1) goals.push({ pos: i, val: 20, cap: 1, kind: 'village' });
    else if (v.site[i] === 2) goals.push({ pos: i, val: 9, cap: 1, kind: 'ruin' });
    else if (v.res[i] === 'star' && E.has(v, p, 'nav')) goals.push({ pos: i, val: 7, cap: 1, kind: 'ruin' });
  }
  for (const c of v.cities) {
    if (c.hid) continue;
    if (c.p !== p) {
      const def = strengthNear(v, c.pos, 2, u => u.p === c.p), ratio = army / (def + 4);
      goals.push({ pos: c.pos, val: cityWorth(c) * Math.min(1.25, .35 + .4 * ratio), cap: 3 + Math.ceil(def / 3), kind: 'city', city: c });
    } else {
      const foes = v.units.filter(u => u.p !== p && E.dist(v.size, u.pos, c.pos) <= 3);
      if (foes.length) goals.push({ pos: c.pos, val: cityWorth(c) * .7, cap: 1 + foes.length, kind: 'defend', city: c });
    }
  }
  const front = [];
  for (let i = 0; i < N; i++) if (seen[i] && E.canEnter(v, p, i) && !v.uat[i]) { let n = 0; for (const j of nb[i]) if (!seen[j]) n++; if (n > 1) front.push([n + ((i * 13) % 5) * .1, i]); }
  front.sort((a, b) => b[0] - a[0]); const chosen = [];
  for (const [n, i] of front) if (chosen.length < 9 && chosen.every(j => E.dist(v.size, i, j) >= 3)) { chosen.push(i); goals.push({ pos: i, val: 4 + n * .5, cap: 1, kind: 'fog' }); }
  for (const g of goals) g.d = field(v, p, g.pos);
  // hand out goals, nearest and most valuable pairs first
  const pairs = [];
  for (const u of mine) { const mv = Math.max(1, E.stats(v, u).mv); for (const g of goals) { const d = g.d[u.pos]; if (d < 1e8) pairs.push([g.val * Math.pow(.82, d / mv), u, g]); } }
  pairs.sort((a, b) => b[0] - a[0]);
  const foeArmy = v.units.reduce((a, u) => a + (u.p !== p ? worth(u) : 0), 0);
  const role = new Map(), left = new Map(goals.map(g => [g, g.cap]));
  for (const [, u, g] of pairs) if (!role.has(u.id) && left.get(g) > 0) { role.set(u.id, g); left.set(g, left.get(g) - 1); }
  const open = goals.filter(g => left.get(g) === g.cap && (g.kind === 'village' || g.kind === 'ruin' || g.kind === 'fog'));
  // cities that can train a replacement this turn do not need their garrison to stand still
  const refill = new Set(); let purse = me.stars;
  for (const c of E.citiesOf(v, p).sort((a, b) => b.lvl - a.lvl)) if (purse >= 2 && E.cityUnits(v, c) < E.cityCap(c)) { refill.add(c.pos); purse -= 2; }
  return { goals, role, open, army, foeArmy, refill, me };
}
function pull(ctx, u, mv, pos) {
  if (!ctx.goals.length) return 0;
  const g = ctx.role.get(u.id); let n = g ? g.val * Math.pow(.82, Math.min(60, g.d[pos] / mv)) : 0, o = 0;
  for (const h of ctx.goals) if (h !== g) { const x = h.val * Math.pow(.82, Math.min(60, h.d[pos] / mv)); if (x > o) o = x; }
  return n + (g ? .12 : .6) * o;
}

/* ---------- tactics ---------- */
function hitOn(v, e, u, bonus) { // expected damage e does to u, and what u gives back
  const A = E.stats(v, e), D = E.stats(v, u), af = A.atk * e.hp / e.max, df = D.def * u.hp / u.max * bonus, t = af + df || 1;
  if (A.convert) return [u.hp * .7, 0];
  return [af / t * A.atk * 4.5, A.rng > 1 || D.stiff ? 0 : df / t * D.def * 4.5];
}
function risk(v, u, pos, gone) {
  let sum = 0, back = 0, n = 0; const real = u.pos; u.pos = pos; const bonus = E.defBonus(v, u);
  for (const e of v.units) {
    if (e.p === u.p || e === gone || e.root > 0) continue;
    const S = E.stats(v, e), r = (S.dash ? S.mv : 0) + S.rng;
    if (E.dist(v.size, e.pos, pos) > r) continue;
    const [d, b] = hitOn(v, e, u, bonus); sum += d; back += Math.min(1, b / e.hp) * worth(e); if (++n >= 5) break;
  }
  u.pos = real; if (!n) return { cost: 0, live: 1 };
  const k = sum / u.hp, w = worth(u);
  return { cost: Math.max(0, w * (k >= 1 ? .75 + Math.min(.25, (k - 1) * .3) : .5 * k) - back * .35), live: k < .8 ? 1 : k < 1.3 ? .6 : .25 };
}
function siteBonus(v, ctx, u, pos, live) {
  if (v.site[pos] === 1) return 16 * live; if (v.site[pos] === 2) return 6 * live;
  const c = E.cityAt(v, pos); if (!c) return 0;
  if (c.p !== u.p) return cityWorth(c) * (.25 + .75 * live);
  if (ctx.refill && ctx.refill.has(pos)) return 0;
  let near = 0; for (const e of v.units) if (e.p !== u.p) { const S = E.stats(v, e); if (E.dist(v.size, e.pos, pos) <= S.mv + 1) near++; }
  return near ? cityWorth(c) * .45 : 0;
}
function posValue(v, ctx, w, u, pos, gone) {
  const r = risk(v, u, pos, gone), seen = v.players[u.p].seen; let fog = 0;
  if (pos !== u.pos) for (const j of E.within(v.size, pos, v.ter[pos] === T.MOUNTAIN ? 2 : 1)) if (!seen[j]) fog++;
  return pull(ctx, u, Math.max(1, E.stats(v, u).mv), pos) * w.goal + siteBonus(v, ctx, u, pos, r.live) - ((r.cost === 0 || (ctx.refill && ctx.refill.has(pos))) && ctx.hold && v.cat[pos] >= 0 && v.cities[v.cat[pos]].p === u.p ? ctx.hold : 0) + fog * w.explore - r.cost * w.risk;
}
function attackValue(v, w, u, e, from, focus) {
  const f = E.forecast(v, u, e, from), c = E.cityAt(v, e.pos); let g; if (f.convert) return { f, gain: worth(e) * 1.8 * w.aggr + (c ? 8 : 0) };
  if (f.kill) { g = worth(e) + 2.5; if (c && c.p === u.p) g += 16; }
  else { g = f.dmg / e.hp * worth(e) * (focus.get(e.id) ? .95 : .55); if (f.shove >= 0 && c) g += c.p === u.p ? 12 : 5; if (E.tribeOf(v, u.p) === 'ember') g += .8; }
  return { f, gain: g * w.aggr - (f.dies ? worth(u) : f.ret / u.hp * worth(u) * .6) * Math.min(1, w.risk + .3) };
}
function bestFor(v, ctx, w, u, focus, rand) {
  let best = null; const put = (score, acts) => { score += w.jitter ? (rand() - .5) * w.jitter * 2 : 0; if (!best || score > best.score) best = { score, acts, u: u.id }; };
  if (E.canCapture(v, u)) return { score: 90, acts: [{ t: 'capture', u: u.id }], u: u.id };
  if (E.canExamine(v, u)) put(12, [{ t: 'examine', u: u.id }]);
  if (E.canPromote(v, u) && u.hp <= u.max * .6) return { score: 60, acts: [{ t: 'promote', u: u.id }], u: u.id };
  if (E.canReap(v, u)) put(9, [{ t: 'reap', u: u.id }]);
  const here = posValue(v, ctx, w, u, u.pos), S = E.stats(v, u), adv = pos => E.canEnter(v, u.p, pos, u) && !(u.ship && !E.isWater(v.ter[pos]));
  if (E.canMend(v, u)) { let g = 0; for (const j of E.neighbours(v.size)[u.pos]) { const f = v.uat[j]; if (f && f.p === u.p) g += Math.min(4, f.max - f.hp) / f.max * worth(f); } put(g, [{ t: 'mend', u: u.id }]); }
  for (const k of E.refits(v, u)) { // a bare raft cannot fight: refit when there is someone to fight
    const c = SHIPS[k].cost, stars = v.players[u.p].stars; if (stars < c) continue; const foes = v.units.reduce((n, e) => n + (e.p !== u.p && E.dist(v.size, e.pos, u.pos) <= 6 ? 1 : 0), 0);
    if (foes || stars > c + 10) put((k === 'bomber' ? 7 : k === 'rammer' ? 5.5 : 5) + Math.min(6, foes * 2) - (stars < c + 4 ? 2 : 0), [{ t: 'refit', u: u.id, ship: k }]);
  }
  if (E.canRest(v, u)) { const r = risk(v, u, u.pos); put(Math.min(E.tileOwner(v, u.pos) === u.p ? 4 : 2, u.max - u.hp) / u.max * worth(u) * (r.cost ? .35 : .9) + (u.burn ? 1 : 0), [{ t: 'rest', u: u.id }]); }
  const strike = (from, base, pre) => {
    for (const e of E.targets(v, u, from)) {
      const a = attackValue(v, w, u, e, from, focus), act = pre.concat({ t: 'attack', u: u.id, target: e.id });
      let end = base;
      if (a.f.kill && !a.f.ranged && adv(e.pos)) { const hp = u.hp; end = posValue(v, ctx, w, u, e.pos, e); u.hp = hp; }
      else if (a.f.dies) end = here;
      else if (a.f.kill) end = posValue(v, ctx, w, u, from, e);
      put(a.gain + end - here - (pre.length ? 0 : .01), act);
    }
  };
  strike(u.pos, here, []);
  if (!u.moved && !u.root) E.reach(v, u).forEach((k, to) => {
    const pv = posValue(v, ctx, w, u, to), mv = [{ t: 'move', u: u.id, to }];
    const wet = E.isWater(v.ter[to]), board = u.ship ? !wet : wet && !v.road[to] && E.tribeOf(v, u.p) !== 'tide'; put(pv - here, mv); if (S.dash && !k.net && !board) strike(to, pv, mv);
  });
  return best;
}
function focusMap(v, p) { // enemies that nearby friends could finish off together this turn
  const m = new Map(); const mine = v.units.filter(u => u.p === p && !u.acted);
  for (const e of v.units) if (e.p !== p) {
    let s = 0, n = 0; for (const u of mine) { const S = E.stats(v, u); if (E.dist(v.size, u.pos, e.pos) <= (S.dash ? S.mv : 0) + S.rng) { s += hitOn(v, u, e, E.defBonus(v, e))[0]; n++; } }
    m.set(e.id, n > 1 && s >= e.hp);
  }
  return m;
}
function bestPower(v, p, ctx, w, focus, rand, late) {
  if (!w.power || !E.powerReady(v, p)) return null;
  const tr = E.tribeOf(v, p), cost = E.powerOf(v, p).cost, nb = E.neighbours(v.size); let best = null;
  const put = (score, a) => { if (!best || score > best.score) best = { score, acts: [a] }; };
  if (tr === 'hour' && !late) return null;
  for (const at of E.powerTargets(v, p)) {
    const e = v.uat[at], a = { t: 'power', at };
    if (tr === 'ember') {
      let g = E.tileOwner(v, at) === p && E.has(v, p, 'farm') ? 2.5 : 0;
      for (const j of [at, ...nb[at]]) { const x = v.uat[j]; if (x && x.p !== p) g += 4 >= x.hp ? worth(x) + 2 : 4 / x.hp * worth(x) * .7 + 1; }
      put(g - cost, a);
    } else if (tr === 'tide') { if (e) put((5 >= e.hp ? worth(e) + 2 : 5 / e.hp * worth(e) * .7 + worth(e) * .4) - cost, a); }
    else if (tr === 'myco') { if (e && e.p !== p) put(worth(e) * .45 + (v.cities.some(c => !c.hid && c.p === p && E.dist(v.size, c.pos, at) <= 2) ? 3 : 0) - cost, a); }
    else if (tr === 'gild') put(worth(e) * 1.9 - E.powerCost(v, p, e), a);
    else if (tr === 'hour') { const o = [e.moved, e.acted, e.esc]; e.moved = e.acted = 0; const b = bestFor(v, ctx, w, e, focus, rand); [e.moved, e.acted, e.esc] = o; if (b) put(b.score - cost, a); }
    else if (tr === 'zeph') {
      const here = posValue(v, ctx, w, e, at);
      for (const to of E.updraftSpots(v, e)) {
        const pv = posValue(v, ctx, w, e, to); let g = pv - here;
        for (const x of E.targets(v, e, to)) g = Math.max(g, pv - here + attackValue(v, w, e, x, to, focus).gain);
        put(g - cost - 1.5, { ...a, to });
      }
    }
  }
  return best && best.score > 1 ? best : null;
}
/* Plays one side's units greedily on v (which it changes) and returns the actions taken. */
function tactics(v, p, ctx, w, seed, maxSteps) {
  let r = seed * 9301 + 49297; const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const acts = [], cache = new Map(), done = new Set(); let focus = focusMap(v, p), pow = bestPower(v, p, ctx, w, focus, rand, false), late = false;
  for (let step = 0; step < maxSteps && v.winner < 0; step++) {
    let best = null;
    for (const u of v.units) {
      if (u.p !== p || done.has(u.id) || (u.moved && u.acted)) continue;
      let c = cache.get(u.id); if (c === undefined) { c = bestFor(v, ctx, w, u, focus, rand); cache.set(u.id, c); }
      if (c && c.score > .05 && (!best || c.score > best.score)) best = c;
    }
    if (pow && (!best || pow.score > best.score)) best = pow;
    if (!best) { if (late) break; late = true; pow = bestPower(v, p, ctx, w, focus, rand, true); if (!pow) break; continue; }
    if (best === pow) pow = null;
    let big = false; const spots = [];
    for (const a of best.acts) {
      const ev = E.apply(v, a); if (!ev) { if (a.u !== undefined) done.add(a.u); break; }
      acts.push(a);
      for (const x of ev) { if (x.path) spots.push(...x.path); if (x.pos !== undefined) spots.push(x.pos); if (x.t === 'die' || x.t === 'attack' || x.t === 'power') big = true; if (x.at !== undefined) spots.push(x.at); }
    }
    if (big) { cache.clear(); focus = focusMap(v, p); if (pow) pow = bestPower(v, p, ctx, w, focus, rand, late); }
    else { if (best.u !== undefined) cache.delete(best.u); for (const u of v.units) if (cache.has(u.id) && spots.some(s => E.dist(v.size, s, u.pos) <= 4)) cache.delete(u.id); }
    if (E.tribeOf(v, p) === 'hour' && late) late = false;
  }
  return acts;
}

/* ---------- judging a plan ---------- */
function reply(v, p, bold) { // what can everyone we can see do about it?
  for (const q of v.players) {
    if (q.id === p || !q.alive || v.winner >= 0) continue;
    const near = v.units.some(u => u.p === q.id && v.units.some(m => m.p === p && E.dist(v.size, m.pos, u.pos) <= 5)); if (!near) continue;
    v.cur = q.id; for (const u of v.units) if (u.p === q.id) { u.moved = u.acted = 0; u.esc = 0; if (u.burn) { u.hp = Math.max(1, u.hp - 2); } if (u.root > 0) u.root = -1; }
    tactics(v, q.id, { goals: [], role: new Map() }, { ...BASE, power: 0, explore: 0, aggr: bold, risk: .5 }, 1, 14);
  }
  v.cur = p;
}
function garrison(v, p) { // the economy step will put fresh troops in empty threatened cities; let the look-ahead see them
  for (const c of E.citiesOf(v, p)) if (!v.uat[c.pos] && v.units.some(u => u.p !== p && E.dist(v.size, u.pos, c.pos) <= 3)) E.apply(v, { t: 'train', city: c.id, unit: E.has(v, p, 'tactics') && v.players[p].stars >= 3 ? 'defender' : 'warrior' });
}
function evaluate(v, p, ctx, K = TUNE) {
  if (v.winner >= 0) return v.winner === p ? 1e6 : -1e6;
  let n = v.players[p].stars * .9; const seen = v.players[p].seen;
  for (const u of v.units) {
    if (u.p === p) n += worth(u) * K.own + pull(ctx, u, Math.max(1, E.stats(v, u).mv), u.pos) * K.drift - (u.burn ? .7 : 0);
    else n -= worth(u) * K.foe - (u.burn ? .7 : 0);
  }
  for (const c of v.cities) {
    if (c.hid) continue; const o = v.uat[c.pos], w = cityWorth(c);
    if (c.p === p) n += w * 1.3 - (o && o.p !== p ? w * K.loss : 0); else n += (o && o.p === p ? w * K.siege : 0) - w * .4;
  }
  for (let i = 0; i < seen.length; i++) { if (seen[i]) n += K.sight; if (v.site[i] && v.uat[i]) n += (v.uat[i].p === p ? 1 : -.6) * (v.site[i] === 1 ? K.settle : 5); }
  return n;
}
function plan(v, p, level) {
  const L = LEVELS[level], K = { ...TUNE, ...L.tune }, ctx = prepare(v, p);
  // the further ahead we are, the less a lost soldier matters: press the advantage instead of hovering
  const lead = ctx.foeArmy ? ctx.army / ctx.foeArmy : 1, nerve = K.commit ? Math.max(.2, Math.min(1.15, Math.pow(1.5 / lead, K.commit))) : 1;
  ctx.hold = K.hold;
  const mix = o => { const w = { ...BASE, ...L.w, ...o }; w.risk *= nerve; if (lead > 2) w.aggr *= 1.25; return w; };
  if (L.plans === 1) return tactics(E.clone(v), p, ctx, mix({}), v.turn * 31 + p * 7 + 1, 70);
  const contact = v.units.some(e => e.p !== p && v.units.some(m => m.p === p && E.dist(v.size, m.pos, e.pos) <= 5));
  const until = AI.budget ? performance.now() + AI.budget : Infinity;
  let best = null; const tried = new Set(), pool = contact ? VARIANTS.concat(Array.from({ length: K.extra }, (_, i) => ({ jitter: .6 + i % 4 * .5, aggr: .8 + i % 3 * .5, risk: .5 + i % 5 * .4 }))) : [{}, { jitter: .5 }, { goal: 1.5 }];
  for (let i = 0; i < pool.length && (i < 3 || performance.now() < until); i++) { // with nobody in sight there is little to calculate
    const c = E.clone(v), acts = tactics(c, p, ctx, mix(pool[i]), i + 1, 70), key = JSON.stringify(acts);
    if (tried.has(key)) continue; tried.add(key);
    if (contact && K.foresee) { garrison(c, p); reply(c, p, K.bold); }
    const n = evaluate(c, p, ctx, K); if (!best || n > best.n + .01) best = { n, acts };
  }
  return best.acts;
}

/* ---------- economy ---------- */
function economyStep(v, p, level, ctx, rand) {
  const me = v.players[p], stars = me.stars, cities = E.citiesOf(v, p), inc = E.income(v, p), size = v.size, L = LEVELS[level], K = { ...TUNE, ...L.tune };
  const left = v.limit ? v.limit - v.turn : 99, H = Math.min(12, left) * .8, pts = v.limit ? (left <= 3 ? .09 : .025) : 0;
  const foes = v.units.filter(u => u.p !== p), foeNear = foes.filter(u => cities.some(c => E.dist(size, c.pos, u.pos) <= 5));
  const mine = E.unitsOf(v, p), army = mine.reduce((a, u) => a + worth(u), 0), danger = foeNear.reduce((a, u) => a + worth(u), 0);
  const met = foes.length > 0 || v.cities.some(c => !c.hid && c.p !== p);
  const popVal = c => { const l = c.lvl + 1; return (H + (l === 2 ? H : l === 3 ? 5 : l === 4 ? 6 : 14) + 50 * pts + (l >= 5 ? 200 * pts : 0)) / (c.lvl + 1) * (1 + .25 * c.pop / (c.lvl + 1)); };
  const opts = [], put = (a, value, cost) => { if (value > 0) opts.push({ a, value, cost, r: value / Math.max(1, cost) }); };

  const land = {}; // what our territory could still yield, whether or not we know how yet
  const stuck = ctx.goals.filter(g => (g.kind === 'village' || g.kind === 'city' || g.kind === 'fog') && (!mine.length || mine.every(u => g.d[u.pos] > 1e8))).length;
  const reachable = ctx.goals.length - stuck, dry = reachable <= 1 ? 1 : reachable < 4 ? .4 : 0, ports = v.bld.reduce((n, b, i) => n + (b === 'port' && E.tileOwner(v, i) === p ? 1 : 0), 0);
  let mills = 0;
  for (let i = 0; i < v.ter.length; i++) {
    if (E.tileOwner(v, i) !== p) continue; if (E.MILLS[v.bld[i]]) mills += E.millLevel(v, i); const c = v.cities[v.owner[i]], pv = popVal(c), o = v.uat[c.pos]; if (o && o.p !== p) continue;
    for (const w in WORKS) {
      const k = WORKS[w];
      if (E.canWork(v, p, w, i)) {
        if (k.near && E.workPop(v, w, i) < 2) continue; let val = E.workPop(v, w, i) * pv;
        if (w === 'clear' || w === 'growf') continue;
        if (w === 'burnf') val = v.res[i] ? 0 : 3 * 2 * pv / 8;
        else if (k.mon) val += 5 + 400 * pts;
        else if (k.temple) val += (100 + 50 * Math.min(4, (left / 3) | 0)) * pts;
        else if (w === 'market') { let n = 0; for (const j of E.neighbours(size)[i]) if (E.MILLS[v.bld[j]] && E.tileOwner(v, j) === p) n += E.millLevel(v, j); val += Math.min(8, n) * H; }
        else if (w === 'port') { if (!ports) val += dry * 24; if (!c.link && !c.capital && ports) val += 1.2 * pv; for (const j of E.neighbours(size)[i]) if (v.bld[j] === 'port') val -= 2; }
        put({ t: 'work', work: w, at: i }, val, k.cost);
      }
      else if (!E.has(v, p, k.tech) && !v.bld[i] && v.cat[i] < 0 && !v.site[i] && !k.near && !k.act && !k.mon && !k.temple && w !== 'market' && (k.res ? v.res[i] === k.res : v.ter[i] === k.ter && !v.res[i])) (land[k.tech] = land[k.tech] || []).push(k.pop * pv - k.cost * .7);
    }
  }
  const yields = t => (land[t] || []).sort((a, b) => b - a).slice(0, 5).reduce((a, x) => a + Math.max(0, x), 0);

  // roads that tie a city to the capital: one population at each end, and quicker marches
  const cap = E.capitalOf(v, p);
  if (cap && E.has(v, p, 'roads') && !foeNear.length) for (const c of cities) {
    if (c.link || c === cap) continue; const d = new Map([[c.pos, 0]]), from = new Map(); let q = [c.pos], end = -1; const join = i => i === cap.pos || (v.cat[i] >= 0 && v.cities[v.cat[i]].link && v.cities[v.cat[i]].p === p);
    while (q.length) { const nx = []; for (const i of q) for (const j of E.neighbours(size)[i]) { const free = E.roadAt(v, p, j); if (!free && !E.canRoad(v, p, j)) continue; const n = d.get(i) + (free ? 0 : E.roadCost(v, j)); if (n > 15 || (d.has(j) && d.get(j) <= n)) continue; d.set(j, n); from.set(j, i); if (join(j)) { if (end < 0 || n < d.get(end)) end = j; } else nx.push(j); } q = nx; }
    if (end < 0) continue; const total = d.get(end); let at = end; while (at !== undefined && !E.canRoad(v, p, at)) at = from.get(at);
    if (at !== undefined && total) put({ t: 'road', at }, (popVal(c) + popVal(cap) + 2) * E.roadCost(v, at) / total, E.roadCost(v, at));
  }

  // soldiers
  const jobs = ctx.open.reduce((a, g) => a + (g.kind === 'village' ? 1 : g.kind === 'ruin' ? .5 : .3), 0);
  const targetGoal = ctx.goals.filter(g => g.kind === 'city').length, wantArmy = danger * 1.3 + K.army * (met ? 8 + v.turn * (v.limit ? .8 : 1.3) + targetGoal * 3 : Math.min(4 + v.turn * .6, 14));
  const need = Math.max(0, 1 - army / Math.max(1, wantArmy)), rangedFoe = foes.filter(u => UNITS[u.type].def <= 1).length, hardFoe = foes.filter(u => u.type === 'giant' || UNITS[u.type].def >= 3).length + v.cities.filter(c => !c.hid && c.p !== p && c.walls).length;
  const count = t => mine.filter(u => u.type === t).length / Math.max(3, mine.length);
  const merit = { warrior: .75, rider: 1.15, archer: 1.5, defender: danger ? 1.15 : .7, sword: 1.8, catapult: 1.1 + Math.min(.5, hardFoe * .15), knight: 1.15 + Math.min(.5, rangedFoe * .1), bender: mine.length > 4 ? 1 : .4 };
  Object.assign(merit, K.merit);
  for (const c of cities) {
    const close = foeNear.filter(u => E.dist(size, u.pos, c.pos) <= 3), empty = !v.uat[c.pos]; if (!empty || E.cityUnits(v, c) >= E.cityCap(c)) continue;
    for (const t of E.trainable(v, p)) {
      const cost = UNITS[t].cost; let val = cost * (.45 + K.train * need) * merit[t] * (UNITS[t].cost > 2 ? 1 + K.elite * Math.min(1, v.turn / 15) : 1) * (1 - .5 * count(t)) + cost * 5 * pts;
      if (jobs > 0 && (t === 'warrior' || t === 'rider')) val += Math.min(1, jobs) * (t === 'rider' ? K.jobs + 1 : K.jobs);
      if (close.length) val += Math.min(cityWorth(c) * .4, 5 + 5 * close.length) * (UNITS[t].def >= 2 ? 1.2 : .9);
      if (t === 'catapult' && hardFoe && !mine.some(u => u.type === t)) val += 7;
      if (stars > 24 && cost >= 5) val = Math.max(val, cost * merit[t]); // sitting on a hoard wins nothing
      if (t !== 'warrior') val *= 1 + K.mix * Math.max(0, .35 - count(t)); // a varied army is harder to answer
      put({ t: 'train', city: c.id, unit: t }, val, cost);
    }
  }
  // knowledge
  const foesK = met ? 1 : .35, unknown = Object.keys(TECHS).filter(t => !E.has(v, p, t)).length, loose = cities.filter(c => !c.link && !c.capital).length, tide = me.tribe === 'tide';
  let mount = 0, shallow = 0, ocean = 0, fields = 0, stars8 = 0; for (let i = 0; i < v.ter.length; i++) { if (v.res[i] === 'star') stars8++; if (v.ter[i] === T.MOUNTAIN) mount++; else if (v.ter[i] === T.SHALLOW) shallow++; else if (v.ter[i] === T.OCEAN) ocean++; else if (v.ter[i] === T.FIELD && E.tileOwner(v, i) === p && !v.res[i] && !v.bld[i]) fields++; }
  const navy = v.units.some(u => u.p === p && u.ship) || foes.some(u => u.ship) ? 1 : 0, perk = {
    climb: Math.min(5, mount * .4) * (me.tribe === 'zeph' ? .2 : 1) + (stuck && mount ? 4 : 0), forage: Math.min(4, fields * .5), ride: 6 * K.arms, trade: mills * H * .8, tactics: (4 * foesK + danger * .25) * K.arms, archery: (8 * foesK + danger * .3) * K.arms, smith: (13 * foesK + danger * .3) * K.arms,
    siege: (7 * foesK + hardFoe * 4) * K.arms, chivalry: (11 * foesK + rangedFoe) * K.arms, fish: tide ? 0 : dry * 22 * (shallow ? 1 : 0), sail: dry * (ocean ? 18 : 2) + navy * 4, ram: navy * 6, nav: navy * 6 + stars8 * 4,
    roads: 3 + loose * 2 * H / 3, phil: 4 * foesK + unknown * K.wise, medit: 1, free: 1,
  };
  const own = t => (perk[t] || 0) + yields(t);
  for (const t in TECHS) {
    if (!E.canResearch(v, p, t)) continue; let val = own(t) + TECHS[t].tier * 100 * pts;
    for (const k in TECHS) if (TECHS[k].req === t) { val += own(k) * .4; for (const g in TECHS) if (TECHS[g].req === k) val += own(g) * .12; }
    put({ t: 'research', tech: t }, val * K.tech, E.techCost(v, p, t));
  }
  // rich and out of room: retire the weakest idle soldier to make way for a better one
  if (!L.waste && stars > 18) for (const c of cities) {
    const o = v.uat[c.pos]; if (E.cityUnits(v, c) < E.cityCap(c) && !(o && o.p === p && !UNITS[o.type].big)) continue;
    const top = E.trainable(v, p).reduce((a, t) => UNITS[t].cost > UNITS[a].cost && UNITS[t].cost < stars - 6 ? t : a, 'warrior');
    const own = mine.filter(u => u.home === c.id && !u.vet && UNITS[u.type].cost < UNITS[top].cost - 1).sort((a, b) => (b.pos === c.pos) - (a.pos === c.pos) || worth(a) - worth(b))[0];
    if (own && E.canDisband(v, own) && !foeNear.some(f => E.dist(size, f.pos, own.pos) <= 2) && (!o || o === own)) put({ t: 'disband', u: own.id }, 1.1, 1);
  }
  if (L.waste) for (const o of opts) o.r *= 1 - rand() * .8;
  opts.sort((a, b) => b.r - a.r);
  const can = opts.find(o => o.cost <= stars && o.r >= (L.waste ? .5 : K.bar)); if (!can) return null;
  const top = opts[0]; // hold back for something clearly better that is only a turn or so away
  if (!L.waste && top.cost > stars && top.r > can.r * K.save && top.cost - stars + can.cost > 0 && top.cost - stars <= inc * 1.5 && !foeNear.length && left > 2) return null;
  return can.a;
}
function chooseReward(v, p, c) {
  const l = c.rew[0], left = v.limit ? v.limit - v.turn : 99, foe = v.units.filter(u => u.p !== p && E.dist(v.size, u.pos, c.pos) <= 4).length;
  if (l === 2) return left < 5 ? 1 : 0;
  if (l === 3) return foe ? 0 : 1;
  if (l === 4) { let n = 0; for (const i of E.within(v.size, c.pos, 2)) if (v.owner[i] < 0 && v.ter[i] >= 0) n += v.res[i] ? 1 : v.ter[i] === T.FOREST ? .4 : .1; return n >= 2.5 && left > 4 ? 1 : 0; }
  return v.limit && !foe && left < 12 ? 1 : 0;
}

/* Generator: yields one action at a time and expects the resulting events back through next(events). */
function* turn(s, p, level) {
  level = level || s.players[p].level; let r = s.turn * 7919 + p * 104729 + s.seed; const rand = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  function* rewards() { for (const c of s.cities) while (c.p === p && c.rew.length) if (!(yield { t: 'reward', city: c.id, pick: level === 'easy' ? (rand() * 2) | 0 : chooseReward(E.viewFor(s, p), p, c) })) return; }
  function* fight() {
    for (let round = 0; round < 14; round++) {
      let again = false;
      for (const a of plan(E.viewFor(s, p), p, level)) {
        const ev = yield a; if (s.winner >= 0) return; if (!ev) { again = true; break; }
        if (ev.some(e => (e.t === 'reveal' && e.p === p) || e.t === 'rewind')) { again = true; break; }
      }
      if (!again) return;
    }
  }
  yield* rewards(); yield* fight(); if (s.winner >= 0) return;
  let learned = false;
  for (let i = 0; i < 40; i++) {
    const v = E.viewFor(s, p), a = economyStep(v, p, level, prepare(v, p), rand); if (!a) break;
    if (!(yield a)) break; if (a.t === 'research') learned = true; yield* rewards();
  }
  if (learned) yield* fight();
}
function playTurn(s, level) { // headless
  const p = s.cur, g = turn(s, p, level); let x = g.next(), n = 0;
  while (!x.done && n++ < 400) x = g.next(E.apply(s, x.value));
  if (s.winner < 0) E.apply(s, { t: 'end' }); return n;
}
/* budget: optional cap in ms on each planning pass, so big late-game boards stay smooth in the browser */
const AI = { budget: 0, TUNE, turn, playTurn, plan, prepare, evaluate, LEVELS };
if (typeof module !== 'undefined' && module.exports) module.exports = AI; else root.AI = AI;
})(typeof self !== 'undefined' ? self : this);
