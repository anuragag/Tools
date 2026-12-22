/* Tessera rules engine. Pure state in, state + events out: no DOM, no three.js,
   so the browser, the AI's look-ahead and the Node tests all share it. */
(function (root) {
'use strict';

const T = { UNKNOWN: -1, FIELD: 0, FOREST: 1, MOUNTAIN: 2, SHALLOW: 3, OCEAN: 4 };
const TERRAIN_NAME = ['Field', 'Forest', 'Mountain', 'Shallows', 'Ocean'];

const TRIBES = {
  ember: {
    name: 'Emberkin', color: '#e2452b', start: 'hunt', unit: 'warrior', special: 'rider', giant: 'Cinder Colossus',
    blurb: 'Raiders from the ash flats who fight with fire and farm what it leaves behind.',
    passive: ['Scorch', 'Anything your units strike keeps burning: 2 damage at the start of its next two turns, unless it rests or reaches water.'],
    power: { name: 'Wildfire', cost: 4, cd: 3, text: 'Ignite a forest within 2 tiles of a unit. Enemies on or beside it take 4 damage and burn. The forest becomes a field, with a crop if it is your land.' },
  },
  tide: {
    name: 'Tidewrought', color: '#1597a5', start: 'fish', unit: 'warrior', special: 'archer', giant: 'Leviathan',
    blurb: 'Reef builders who treat a shoreline as a suggestion.',
    passive: ['Amphibious', 'Your units walk through shallows as if on land, fight at full strength there with a defence bonus, and mend 1 health a turn in or beside water.'],
    power: { name: 'Surge', cost: 5, cd: 3, text: 'Drown an unbuilt field that touches water, within 2 tiles of a unit. An enemy there takes 5 damage and is left floundering in the shallows.' },
  },
  myco: {
    name: 'Mycelari', color: '#a04fc4', start: 'forage', unit: 'warrior', special: 'archer', giant: 'Old Cap',
    blurb: 'One mind, many mushrooms. Every wood they own is a doorway.',
    passive: ['Root network', 'A unit in one of your cities or forests can surface in any other. Kills sprout a free Sporeling beside the victor.'],
    power: { name: 'Overgrow', cost: 2, cd: 2, text: 'Raise a forest on an unbuilt field in your land or within 2 tiles of a unit. An enemy standing there is rooted for its next turn.' },
  },
  hour: {
    name: 'Hourborn', color: '#d99a16', start: 'climb', unit: 'warrior', special: 'defender', giant: 'The Meridian',
    blurb: 'Desert clockmakers who keep a few spare minutes up their sleeves.',
    passive: ['Rewind', 'Once every 2 turns, a unit that would die snaps back to your capital at full health instead. You also begin with 3 spare stars.'],
    power: { name: 'Second hour', cost: 2, cd: 2, text: 'A unit that has already acted may move and attack again this turn.' },
  },
  zeph: {
    name: 'Zephyri', color: '#4f86e8', start: 'ride', unit: 'rider', special: 'rider', giant: 'Stormroc',
    blurb: 'Cliff-dwelling kite riders. Hold on to something.',
    passive: ['Windwalk', 'Forests and mountains never slow you, and you need no Climbing. Melee hits shove survivors back a tile, or deal 1 extra damage if there is nowhere to go.'],
    power: { name: 'Updraft', cost: 4, cd: 3, text: 'Carry a unit that has not acted to any open land you can see within 5 tiles. It may still attack.' },
  },
  gild: {
    name: 'Gildmark', color: '#3f9b57', start: 'forage', unit: 'warrior', special: 'defender', giant: 'The Walking Vault',
    blurb: 'A merchant league. Wars are won on the balance sheet.',
    passive: ['Interest', 'At the start of each turn, earn 1 star, plus 1 more for every 5 you kept banked, up to 4 in all.'],
    power: { name: 'Bribe', cost: 1, cd: 2, text: 'An enemy at half health or less next to one of your units switches sides. Costs 1 star plus its training price. Giants cannot be bought.' },
  },
};

const TECHS = {
  forage:   { name: 'Foraging',   tier: 1, text: 'Gather fruit' },
  farm:     { name: 'Farming',    tier: 2, req: 'forage', text: 'Build farms on crops' },
  mill:     { name: 'Milling',    tier: 3, req: 'farm', text: 'Windmills: +1 population per farm beside them' },
  tactics:  { name: 'Tactics',    tier: 2, arms: .5, req: 'forage', text: 'Train Defenders' },
  hunt:     { name: 'Hunting',    tier: 1, text: 'Hunt game' },
  archery:  { name: 'Archery',    tier: 2, arms: .5, req: 'hunt', text: 'Train Archers; defence bonus in forests' },
  forestry: { name: 'Forestry',   tier: 2, arms: .5, req: 'hunt', text: 'Build lumber huts' },
  siege:    { name: 'Siegecraft', tier: 3, arms: .5, req: 'forestry', text: 'Train Catapults, which ignore city defences; build sawmills' },
  climb:    { name: 'Climbing',   tier: 1, text: 'Cross mountains, with a defence bonus' },
  mine:     { name: 'Mining',     tier: 2, arms: .5, req: 'climb', text: 'Build mines on ore' },
  smith:    { name: 'Smithing',   tier: 3, arms: .5, req: 'mine', text: 'Train Swordsmen; build forges' },
  ride:     { name: 'Riding',     tier: 1, arms: .5, text: 'Train Riders' },
  roads:    { name: 'Roads',      tier: 2, arms: .5, req: 'ride', text: 'Build roads: units travel twice as far' },
  trade:    { name: 'Trade',      tier: 3, req: 'roads', text: '+1 star a turn from each city of level 2 or more' },
  chivalry: { name: 'Chivalry',   tier: 3, arms: .5, req: 'roads', text: 'Train Knights' },
  fish:     { name: 'Fishing',    tier: 1, text: 'Catch fish' },
  sail:     { name: 'Sailing',    tier: 2, req: 'fish', text: 'Units can embark on shallows; build ports' },
  nav:      { name: 'Navigation', tier: 3, req: 'sail', text: 'Cross oceans; faster, armed ships' },
};

const UNITS = {
  warrior:  { name: 'Warrior',   hp: 10, atk: 2,   def: 2, mv: 1, rng: 1, cost: 3, dash: 1 },
  rider:    { name: 'Rider',     hp: 10, atk: 2,   def: 1, mv: 2, rng: 1, cost: 3, dash: 1, escape: 1, tech: 'ride' },
  archer:   { name: 'Archer',    hp: 10, atk: 2,   def: 1, mv: 1, rng: 2, cost: 3, dash: 1, tech: 'archery' },
  defender: { name: 'Defender',  hp: 15, atk: 1,   def: 3, mv: 1, rng: 1, cost: 3, tech: 'tactics' },
  sword:    { name: 'Swordsman', hp: 15, atk: 3,   def: 3, mv: 1, rng: 1, cost: 4, dash: 1, tech: 'smith' },
  catapult: { name: 'Catapult',  hp: 10, atk: 4,   def: 0.5, mv: 1, rng: 3, cost: 6, tech: 'siege' },
  knight:   { name: 'Knight',    hp: 10, atk: 3.5, def: 1, mv: 3, rng: 1, cost: 6, dash: 1, persist: 1, tech: 'chivalry' },
  giant:    { name: 'Giant',     hp: 40, atk: 5,   def: 4, mv: 1, rng: 1, cost: 16, dash: 1, big: 1 },
  spore:    { name: 'Sporeling', hp: 8,  atk: 1.5,  def: 1, mv: 1, rng: 1, cost: 1, dash: 1 },
};
const TRAINABLE = ['warrior', 'rider', 'archer', 'defender', 'sword', 'catapult', 'knight'];

/* res/ter: where it goes; pop: population; near: +pop for each neighbouring building of that kind */
const WORKS = {
  fruit:   { name: 'Gather fruit', tech: 'forage', res: 'fruit', cost: 2, pop: 1, harvest: 1 },
  game:    { name: 'Hunt game', tech: 'hunt', res: 'game', cost: 2, pop: 1, harvest: 1 },
  fish:    { name: 'Catch fish', tech: 'fish', res: 'fish', cost: 2, pop: 1, harvest: 1 },
  farm:    { name: 'Farm', tech: 'farm', res: 'crop', cost: 5, pop: 2 },
  mine:    { name: 'Mine', tech: 'mine', res: 'ore', cost: 5, pop: 2 },
  hut:     { name: 'Lumber hut', tech: 'forestry', ter: T.FOREST, cost: 3, pop: 1 },
  port:    { name: 'Port', tech: 'sail', ter: T.SHALLOW, cost: 6, pop: 2, one: 1 },
  mill:    { name: 'Windmill', tech: 'mill', ter: T.FIELD, cost: 5, near: 'farm', per: 1, one: 1 },
  sawmill: { name: 'Sawmill', tech: 'siege', ter: T.FIELD, cost: 5, near: 'hut', per: 1, one: 1 },
  forge:   { name: 'Forge', tech: 'smith', ter: T.FIELD, cost: 5, near: 'mine', per: 2, one: 1 },
};
const ROAD_COST = 2;

const REWARDS = {
  2: [['workshop', 'Workshop', '+1 star every turn'], ['scout', 'Scouts', 'Reveal the land around the city']],
  3: [['walls', 'City walls', 'Units inside defend four times as well'], ['stars', 'Festival', '+5 stars now']],
  4: [['growth', 'Settlers', '+3 population'], ['borders', 'Expand borders', 'The city claims land 2 tiles out']],
  5: [['giant', 'Giant', 'Raise your tribe\'s giant here'], ['park', 'Great park', '+250 score']],
};
const rewardsFor = lvl => REWARDS[Math.min(lvl, 5)];

const NAMES = {
  ember: ['Kharr', 'Ashmouth', 'Soot', 'Brandt', 'Scoria', 'Fumar', 'Clinker', 'Tephra', 'Slag', 'Obsid'],
  tide: ['Maren', 'Lowwater', 'Kelpi', 'Brine', 'Oolu', 'Shoalhaven', 'Nacre', 'Undine', 'Fathom', 'Spindrift'],
  myco: ['Morel', 'Hyphae', 'Undercap', 'Rotwood', 'Lamella', 'Puff', 'Truffa', 'Inkcap', 'Mould', 'Gillen'],
  hour: ['Noon', 'Gnomon', 'Vesper', 'Matins', 'Solstice', 'Quarter', 'Lull', 'Tocsin', 'Yore', 'Anon'],
  zeph: ['Eyrie', 'Halyard', 'Cirrus', 'Loft', 'Mistral', 'Pennon', 'Gyre', 'Squall', 'Fohn', 'Aloft'],
  gild: ['Florin', 'Ledger', 'Guilder', 'Tally', 'Ducat', 'Assay', 'Coffer', 'Tithe', 'Bourse', 'Farthing'],
};

/* ---------- helpers ---------- */
const nbCache = {};
function neighbours(size) {
  if (nbCache[size]) return nbCache[size];
  const out = [];
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = (i / size) | 0, a = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < size && Y < size) a.push(Y * size + X);
    }
    out.push(a);
  }
  return nbCache[size] = out;
}
function dist(size, a, b) {
  return Math.max(Math.abs(a % size - b % size), Math.abs(((a / size) | 0) - ((b / size) | 0)));
}
function within(size, pos, r) {
  const x = pos % size, y = (pos / size) | 0, a = [];
  for (let Y = Math.max(0, y - r); Y <= Math.min(size - 1, y + r); Y++)
    for (let X = Math.max(0, x - r); X <= Math.min(size - 1, x + r); X++) a.push(Y * size + X);
  return a;
}
function rnd(s) { // mulberry32 with its state kept in the game state, so saves replay identically
  s.rng = (s.rng + 0x6D2B79F5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (s, a) => a[(rnd(s) * a.length) | 0];
const isWater = t => t === T.SHALLOW || t === T.OCEAN;
const has = (s, p, tech) => !!s.players[p].tech[tech];
const tribeOf = (s, p) => s.players[p].tribe;
const citiesOf = (s, p) => s.cities.filter(c => !c.hid && c.p === p);
const unitsOf = (s, p) => s.units.filter(u => u.p === p);
const tileOwner = (s, pos) => s.owner[pos] < 0 ? -1 : s.cities[s.owner[pos]].p;
const cityAt = (s, pos) => s.cat[pos] < 0 ? null : s.cities[s.cat[pos]];
const unitAt = (s, pos) => s.uat[pos];
const byId = (s, id) => s.units.find(u => u.id === id);

/* ---------- map ---------- */
function newGame(o) {
  for (let attempt = 0; ; attempt++) {
    const s = tryMap(o, ((o.seed | 0) + attempt * 7919) | 0, attempt);
    if (s) return s;
  }
}
function tryMap(o, seed, attempt) {
  const size = o.size || 13, N = size * size, nb = neighbours(size), n = o.players.length;
  const s = {
    v: 1, size, rng: seed, seed: o.seed | 0, turn: 1, cur: 0, limit: o.limit || 0, winner: -1, nextId: 1, map: o.map || 'mainland',
    ter: new Array(N).fill(0), res: new Array(N).fill(''), bld: new Array(N).fill(''), road: new Array(N).fill(0),
    owner: new Array(N).fill(-1), cat: new Array(N).fill(-1), site: new Array(N).fill(0), biome: new Array(N).fill(0),
    uat: new Array(N).fill(null), units: [], cities: [],
    players: o.players.map((p, i) => ({
      id: i, tribe: p.tribe, human: !!p.human, level: p.level || 'hard', stars: 5, tech: { [TRIBES[p.tribe].start]: 1 },
      seen: new Array(N).fill(0), alive: true, cd: 0, rw: 0, kills: 0, parks: 0, named: 0,
    })),
  };
  rnd(s); rnd(s);
  // land: smoothed noise, thresholded so each map type has a set share of water
  let h = Array.from({ length: N }, () => rnd(s));
  for (let k = 0; k < 2; k++) h = h.map((v, i) => (v * 2 + nb[i].reduce((a, j) => a + h[j], 0)) / (nb[i].length + 2));
  const wet = { mainland: .14, lakes: .3, islands: .5 }[s.map];
  const cut = h.slice().sort((a, b) => a - b)[(N * wet) | 0];
  // capitals: spread around the board
  const caps = [];
  const cx = (size - 1) / 2, off = rnd(s) * 6.283;
  for (let i = 0; i < n; i++) {
    const a = off + i * 6.2832 / n + (rnd(s) - .5) * .3, m = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const r = (cx - 1.6) / (m * .55 + .45);
    const x = Math.min(size - 3, Math.max(2, Math.round(cx + Math.cos(a) * r))), y = Math.min(size - 3, Math.max(2, Math.round(cx + Math.sin(a) * r)));
    caps.push(y * size + x);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (dist(size, caps[i], caps[j]) < Math.min(6, size / 2 - .5) - (attempt > 60 ? 1 : 0)) return null;
  // shuffle so seat order does not decide position
  for (let i = n - 1; i > 0; i--) { const j = (rnd(s) * (i + 1)) | 0; [caps[i], caps[j]] = [caps[j], caps[i]]; }
  for (let i = 0; i < N; i++) {
    let best = 0; caps.forEach((c, k) => { if (dist(size, i, c) + ((i * 7 + k) % 3) * .2 < dist(size, i, caps[best]) + ((i * 7 + best) % 3) * .2) best = k; });
    s.biome[i] = s.players[best].tribe;
    if (h[i] < cut) s.ter[i] = T.SHALLOW;
    else { const r = rnd(s); s.ter[i] = r < .5 ? T.FIELD : r < .82 ? T.FOREST : T.MOUNTAIN; }
  }
  for (const c of caps) { s.ter[c] = T.FIELD; for (const j of nb[c]) if (isWater(s.ter[j]) && rnd(s) < .55) s.ter[j] = rnd(s) < .6 ? T.FIELD : T.FOREST; }
  for (let i = 0; i < N; i++) if (s.ter[i] === T.SHALLOW && nb[i].every(j => isWater(s.ter[j]))) s.ter[i] = T.OCEAN;
  if (s.map !== 'islands') { // every capital reachable without crossing water or mountains
    const seen = new Set([caps[0]]), q = [caps[0]];
    while (q.length) for (const j of nb[q.pop()]) if (!seen.has(j) && s.ter[j] < T.MOUNTAIN) { seen.add(j); q.push(j); }
    if (caps.some(c => !seen.has(c))) return null;
  }
  // villages: never closer than 3 tiles, so territories do not overlap
  const taken = caps.slice(), order = [];
  for (let i = 0; i < N; i++) {
    const x = i % size, y = (i / size) | 0;
    if (x > 0 && y > 0 && x < size - 1 && y < size - 1 && (s.ter[i] === T.FIELD || s.ter[i] === T.FOREST)) order.push([rnd(s), i]);
  }
  order.sort((a, b) => a[0] - b[0]);
  for (const [, i] of order) if (taken.every(t => dist(size, t, i) >= 3)) { taken.push(i); s.site[i] = 1; s.ter[i] = T.FIELD; }
  if (taken.length < n * 2.5) return null;
  const share = caps.map(c => taken.filter(t => t !== c && !caps.includes(t) && dist(size, t, c) <= 4).length);
  if (Math.min(...share) < (attempt > 80 ? 0 : 1) || Math.max(...share) - Math.min(...share) > (attempt > 40 ? 3 : 1)) return null;
  // resources sit near sites, where some city can use them
  for (let i = 0; i < N; i++) {
    if (taken.includes(i)) continue;
    const near = Math.min(...taken.map(t => dist(size, t, i)));
    const k = near === 1 ? 1 : near === 2 ? .45 : 0, r = rnd(s), t = s.ter[i];
    if (t === T.FIELD) s.res[i] = r < .22 * k ? 'fruit' : r < .5 * k ? 'crop' : '';
    else if (t === T.FOREST) s.res[i] = r < .42 * k ? 'game' : '';
    else if (t === T.MOUNTAIN) s.res[i] = r < .5 * k ? 'ore' : '';
    else if (t === T.SHALLOW) s.res[i] = r < .45 * k ? 'fish' : '';
  }
  // each capital opens with two resources its tribe can use straight away
  const startRes = { forage: ['fruit', T.FIELD], hunt: ['game', T.FOREST], fish: ['fish', T.SHALLOW], climb: ['fruit', T.FIELD], ride: ['game', T.FOREST] };
  caps.forEach((c, i) => {
    const [res, ter] = startRes[TRIBES[s.players[i].tribe].start];
    const ring = nb[c].slice().sort((a, b) => ((a * 31 + seed) % 17) - ((b * 31 + seed) % 17));
    let have = ring.filter(j => s.res[j] === res).length;
    for (const j of ring) if (have < 2 && s.res[j] !== res && s.res[j] !== 'ore') { s.ter[j] = ter; s.res[j] = res; have++; }
    let ex = ring.filter(j => ['fruit', 'game', 'fish'].includes(s.res[j])).length;
    for (const j of ring) if (ex > 4 && s.res[j] !== res && ['fruit', 'game', 'fish'].includes(s.res[j])) { s.res[j] = ''; ex--; }
  });
  // ruins
  const free = []; for (let i = 0; i < N; i++) if (s.ter[i] < T.SHALLOW && !s.site[i] && taken.every(t => dist(size, t, i) >= 2)) free.push(i);
  for (let k = 0, put = []; k < Math.round(N / 45) && free.length; k++) {
    const i = pick(s, free); if (put.every(j => dist(size, i, j) > 2) && caps.every(c => dist(size, i, c) > 2)) { s.site[i] = 2; s.res[i] = ''; put.push(i); }
  }
  caps.forEach((c, i) => {
    const city = foundCity(s, i, c); city.capital = true;
    for (const t of within(size, c, 2)) s.players[i].seen[t] = 1;
    spawn(s, i, TRIBES[s.players[i].tribe].unit, c, city.id);
  });
  startTurn(s, []);
  s.players.forEach(p => { p.stars = p.tribe === 'hour' ? 8 : 5; });
  return s;
}
function foundCity(s, p, pos) {
  const pl = s.players[p], list = NAMES[pl.tribe], nm = list[pl.named % list.length] + (pl.named >= list.length ? ' II' : ''); pl.named++;
  const c = { id: s.cities.length, p, pos, name: nm, lvl: 1, pop: 0, capital: false, walls: 0, workshop: 0, rew: [], r: 1 };
  s.cities.push(c); s.cat[pos] = c.id; s.site[pos] = 0; s.res[pos] = ''; s.bld[pos] = ''; s.ter[pos] = T.FIELD;
  claim(s, c); return c;
}
function claim(s, c) { for (const t of within(s.size, c.pos, c.r)) if (s.owner[t] < 0) s.owner[t] = c.id; }
function spawn(s, p, type, pos, home, ev) {
  const hp = UNITS[type].hp;
  const u = { id: s.nextId++, p, type, pos, hp, max: hp, kills: 0, vet: 0, moved: 0, acted: 0, home, burn: 0, root: 0, arr: s.turn };
  s.units.push(u); s.uat[pos] = u; reveal(s, p, pos, ev); if (ev) ev.push({ t: 'spawn', id: u.id, pos }); return u;
}
function reveal(s, p, pos, ev, r) {
  const seen = s.players[p].seen; let n = 0;
  for (const t of within(s.size, pos, r || (s.ter[pos] === T.MOUNTAIN ? 2 : 1))) if (!seen[t]) { seen[t] = 1; n++; }
  if (n && ev) ev.push({ t: 'reveal', p, n });
  return n;
}

/* ---------- numbers ---------- */
function cityIncome(s, c) {
  const u = s.uat[c.pos]; if (u && u.p !== c.p) return 0;
  return c.lvl + (c.capital ? 1 : 0) + (c.workshop ? 1 : 0) + (c.lvl > 1 && has(s, c.p, 'trade') ? 1 : 0);
}
function income(s, p) {
  let n = 0; for (const c of s.cities) if (!c.hid && c.p === p) n += cityIncome(s, c);
  if (tribeOf(s, p) === 'gild') n += Math.min(4, 1 + ((s.players[p].stars / 5) | 0));
  return n;
}
const techCost = (s, p, t) => Math.ceil((TECHS[t].tier * Math.max(1, citiesOf(s, p).length) + 4) * (TECHS[t].arms || 1)); // `arms`: soldiers are cheaper to learn than industry
const canResearch = (s, p, t) => !has(s, p, t) && (!TECHS[t].req || has(s, p, TECHS[t].req));
const cityCap = c => c.lvl + 1;
const cityUnits = (s, c) => { let n = 0; for (const u of s.units) if (u.home === c.id && u.type !== 'giant' && u.type !== 'spore') n++; return n; };
function score(s, p) {
  const pl = s.players[p]; if (!pl.alive) return 0;
  let n = pl.parks * 250;
  for (const c of s.cities) if (!c.hid && c.p === p) n += 100 + (c.lvl - 1) * 50 + c.pop * 5;
  for (let i = 0; i < s.owner.length; i++) { if (tileOwner(s, i) === p) n += 20; if (pl.seen[i]) n += 5; }
  for (const u of s.units) if (u.p === p) n += UNITS[u.type].cost * 5;
  for (const t in pl.tech) n += TECHS[t].tier * 100;
  return n;
}

/* ---------- movement ---------- */
const afloat = (s, u) => isWater(s.ter[u.pos]) && tribeOf(s, u.p) !== 'tide';
function stats(s, u) {
  const b = UNITS[u.type];
  if (afloat(s, u)) {
    const nav = has(s, u.p, 'nav');
    return { atk: nav ? 2.5 : 1, def: b.big ? 3 : 1, mv: nav ? 3 : has(s, u.p, 'sail') ? 2 : 1, rng: nav ? 2 : 1, dash: 1, big: b.big, boat: 1 };
  }
  if (b.big) { const t = tribeOf(s, u.p); if (t === 'zeph') return { ...b, mv: 2, atk: 4 }; if (t === 'gild') return { ...b, def: 5 }; if (t === 'ember') return { ...b, atk: 5.5 }; }
  return b;
}
function canEnter(s, p, pos) {
  const t = s.ter[pos];
  if (t === T.FIELD || t === T.FOREST) return true;
  if (t === T.MOUNTAIN) return has(s, p, 'climb') || tribeOf(s, p) === 'zeph';
  if (t === T.SHALLOW) return has(s, p, 'sail') || tribeOf(s, p) === 'tide';
  if (t === T.OCEAN) return has(s, p, 'nav');
  return false;
}
const isNode = (s, p, pos) => tileOwner(s, pos) === p && (s.cat[pos] >= 0 || s.ter[pos] === T.FOREST);
/* Map of reachable tile -> {c: cost, prev, net}. Excludes the unit's own tile. */
function reach(s, u) {
  const out = new Map(); if (u.moved || u.root) return out;
  const p = u.p, tr = tribeOf(s, p), nb = neighbours(s.size), st = stats(s, u), free = tr === 'zeph', amph = tr === 'tide';
  const best = new Map([[u.pos, 0]]), q = [[0, u.pos]], seen = s.players[p].seen;
  const roadOk = i => (s.road[i] || s.cat[i] >= 0) && (tileOwner(s, i) === p || tileOwner(s, i) === -1);
  while (q.length) {
    let k = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[k][0]) k = i;
    const [c, at] = q.splice(k, 1)[0]; if (c > best.get(at)) continue;
    if (at !== u.pos) { // does the walk stop here?
      const from = out.get(at).prev, road = roadOk(at) && roadOk(from);
      if (!free && !road && (s.ter[at] === T.FOREST || s.ter[at] === T.MOUNTAIN)) continue;
      if (!amph && isWater(s.ter[at]) !== isWater(s.ter[from])) continue;
      if (nb[at].some(j => s.uat[j] && s.uat[j].p !== p && seen[j])) continue;
    }
    for (const j of nb[at]) {
      if (!seen[j] || !canEnter(s, p, j)) continue;
      const o = s.uat[j]; if (o && o.p !== p) continue;
      const nc = c + (roadOk(at) && roadOk(j) ? .5 : 1);
      if (nc > st.mv || (best.has(j) && best.get(j) <= nc)) continue;
      best.set(j, nc); out.set(j, { c: nc, prev: at }); q.push([nc, j]);
    }
  }
  for (const j of [...out.keys()]) if (s.uat[j]) out.get(j).pass = 1;
  if (tr === 'myco' && !u.acted && isNode(s, p, u.pos))
    for (let i = 0; i < s.owner.length; i++) if (!s.uat[i] && !out.has(i) && isNode(s, p, i)) out.set(i, { c: 9, prev: u.pos, net: 1 });
  out.delete(u.pos);
  const res = new Map(); out.forEach((v, j) => { if (!v.pass) res.set(j, v); });
  res.all = out; return res;
}
function pathTo(u, r, to) {
  const a = [to]; let k = to, g = 0; const all = r.all || r;
  while (all.has(k) && all.get(k).prev !== u.pos && g++ < 40) { k = all.get(k).prev; a.unshift(k); }
  a.unshift(u.pos); return a;
}

/* ---------- combat ---------- */
function defBonus(s, u) {
  const t = s.ter[u.pos], c = cityAt(s, u.pos);
  if (c && c.p === u.p) return c.walls ? 4 : 1.5;
  if (t === T.FOREST && has(s, u.p, 'archery')) return 1.5;
  if (t === T.MOUNTAIN && (has(s, u.p, 'climb') || tribeOf(s, u.p) === 'zeph')) return 1.5;
  if (isWater(t) && tribeOf(s, u.p) === 'tide') return 1.5;
  return 1;
}
/* What happens if a hits d, with a standing on `from` (defaults to where it is). */
function forecast(s, a, d, from) {
  const real = a.pos; if (from !== undefined) a.pos = from;
  const A = stats(s, a), D = stats(s, d), gap = dist(s.size, a.pos, d.pos);
  const af = A.atk * a.hp / a.max, df = D.def * d.hp / d.max * (a.type === 'catapult' && !A.boat && cityAt(s, d.pos) ? 1 : defBonus(s, d)), tot = af + df;
  let dmg = Math.max(1, Math.round(af / tot * A.atk * 4.5));
  let shove = -1;
  if (tribeOf(s, a.p) === 'zeph' && gap === 1 && dmg < d.hp && !D.big) {
    const c = cityAt(s, d.pos);
    if (!(c && c.walls && c.p === d.p)) { shove = shoveTile(s, a.pos, d.pos); if (shove < 0) dmg += 1; }
  }
  const kill = dmg >= d.hp;
  const ret = kill || gap > D.rng ? 0 : Math.round(df / tot * D.def * 4.5);
  a.pos = real;
  return { dmg: Math.min(dmg, d.hp), ret: Math.min(ret, a.hp), kill, dies: ret >= a.hp, shove: kill ? -1 : shove, ranged: gap > 1 };
}
function shoveTile(s, from, at) {
  const z = s.size, x = 2 * (at % z) - from % z, y = 2 * ((at / z) | 0) - ((from / z) | 0);
  if (x < 0 || y < 0 || x >= z || y >= z) return -1;
  const j = y * z + x; return s.uat[j] || s.ter[j] === T.MOUNTAIN || s.ter[j] === T.OCEAN || s.ter[j] < 0 ? -1 : j;
}
function targets(s, u, from) {
  if (u.acted) return [];
  const real = u.pos; if (from !== undefined) u.pos = from;
  const r = stats(s, u).rng, seen = s.players[u.p].seen, pos = u.pos; u.pos = real;
  const a = []; for (const e of s.units) if (e.p !== u.p && seen[e.pos] && dist(s.size, pos, e.pos) <= r) a.push(e);
  return a;
}
function place(s, u, pos) { if (s.uat[u.pos] === u) s.uat[u.pos] = null; u.pos = pos; s.uat[pos] = u; }
/* Removes a dead unit, unless the Hourborn rewind saves it. Returns true if it truly died. */
function slay(s, u, ev) {
  const pl = s.players[u.p];
  if (pl.tribe === 'hour' && s.turn >= pl.rw) {
    const cap = s.cities.find(c => !c.hid && c.capital && c.p === u.p && c.origin === undefined);
    if (cap) {
      const spot = [cap.pos, ...neighbours(s.size)[cap.pos]].find(j => !s.uat[j] && canEnter(s, u.p, j) && j !== u.pos);
      if (spot !== undefined) {
        const from = u.pos; place(s, u, spot); u.hp = u.max; u.burn = u.root = 0; u.arr = s.turn; pl.rw = s.turn + 2;
        if (ev) ev.push({ t: 'rewind', id: u.id, from, pos: spot }); return false;
      }
    }
  }
  s.units.splice(s.units.indexOf(u), 1); if (s.uat[u.pos] === u) s.uat[u.pos] = null;
  if (ev) ev.push({ t: 'die', id: u.id, pos: u.pos, p: u.p }); return true;
}
function credit(s, u) {
  u.kills++; s.players[u.p].kills++;
  if (u.kills >= 3 && !u.vet && u.type !== 'giant') { u.vet = 1; u.max += 5; u.hp = u.max; }
}
function doAttack(s, a, d, ev) {
  const f = forecast(s, a, d), at = d.pos, from = a.pos, tr = tribeOf(s, a.p), b = UNITS[a.type], first = !a.acted;
  if (ev) ev.push({ t: 'attack', id: a.id, target: d.id, from, at, dmg: f.dmg, ret: f.ret, ranged: f.ranged, kill: f.kill });
  d.hp -= f.dmg; a.acted = 1; a.moved = b.escape && first && !a.esc ? 0 : 1; if (b.escape) a.esc = 1;
  if (d.hp <= 0) {
    const dead = slay(s, d, ev); if (dead) credit(s, a);
    if (!f.ranged && !s.uat[at] && canEnter(s, a.p, at) && !a.root) {
      place(s, a, at); a.arr = s.turn; reveal(s, a.p, at, ev); if (ev) ev.push({ t: 'move', id: a.id, path: [from, at] });
      if (dead && tr === 'myco' && a.type !== 'spore' && !s.uat[from] && !isWater(s.ter[from])) { const sp = spawn(s, a.p, 'spore', from, -1, ev); sp.moved = sp.acted = 1; }
    } else if (dead && tr === 'myco' && a.type !== 'spore' && !s.uat[at] && !isWater(s.ter[at])) { const sp = spawn(s, a.p, 'spore', at, -1, ev); sp.moved = sp.acted = 1; }
    if (b.persist) a.acted = 0;
  } else {
    if (tr === 'ember' && !isWater(s.ter[d.pos])) d.burn = 2;
    if (f.shove >= 0) { place(s, d, f.shove); d.arr = s.turn; reveal(s, d.p, f.shove); if (ev) ev.push({ t: 'shove', id: d.id, path: [at, f.shove] }); }
    a.hp -= f.ret;
    if (tribeOf(s, d.p) === 'ember' && f.ret > 0 && !isWater(s.ter[a.pos])) a.burn = 2;
    if (a.hp <= 0 && slay(s, a, ev)) credit(s, d);
  }
}

/* ---------- tribal powers ---------- */
const powerOf = (s, p) => TRIBES[tribeOf(s, p)].power;
function powerCost(s, p, u) { const w = powerOf(s, p); return w.cost + (tribeOf(s, p) === 'gild' && u ? UNITS[u.type].cost : 0); }
const powerReady = (s, p) => s.turn >= s.players[p].cd && s.players[p].stars >= powerOf(s, p).cost;
const nearUnit = (s, p, pos, r) => s.units.some(u => u.p === p && dist(s.size, u.pos, pos) <= r);
const bare = (s, i) => !s.bld[i] && !s.site[i] && s.cat[i] < 0;
/* Tiles the power can be aimed at. For Updraft these are lift-off units; see updraftSpots. */
function powerTargets(s, p) {
  if (!powerReady(s, p)) return [];
  const seen = s.players[p].seen, nb = neighbours(s.size), out = [], tr = tribeOf(s, p), stars = s.players[p].stars;
  if (tr === 'hour') return s.units.filter(u => u.p === p && u.acted && u.arrNew !== s.turn && !u.again).map(u => u.pos);
  if (tr === 'zeph') return s.units.filter(u => u.p === p && !u.acted && !u.root).map(u => u.pos);
  if (tr === 'gild') return s.units.filter(u => u.p !== p && seen[u.pos] && u.type !== 'giant' && u.hp * 2 <= u.max && stars >= powerCost(s, p, u) && nb[u.pos].some(j => s.uat[j] && s.uat[j].p === p)).map(u => u.pos);
  for (let i = 0; i < s.ter.length; i++) {
    if (!seen[i] || !bare(s, i)) continue;
    if (tr === 'ember') { if (s.ter[i] === T.FOREST && nearUnit(s, p, i, 2)) out.push(i); }
    else if (s.ter[i] !== T.FIELD) continue;
    else if (tr === 'tide') { if (nb[i].some(j => isWater(s.ter[j])) && nearUnit(s, p, i, 2) && !(s.uat[i] && s.uat[i].p === p)) out.push(i); }
    else if (tr === 'myco') { if (tileOwner(s, i) === p || nearUnit(s, p, i, 2)) out.push(i); }
  }
  return out;
}
function updraftSpots(s, u) {
  return within(s.size, u.pos, 5).filter(i => s.players[u.p].seen[i] && !s.uat[i] && (s.ter[i] === T.FIELD || s.ter[i] === T.FOREST || s.ter[i] === T.MOUNTAIN));
}
function burnUnit(s, e, dmg, p, ev) {
  e.hp -= dmg; if (ev) ev.push({ t: 'hurt', id: e.id, pos: e.pos, dmg });
  if (e.hp <= 0) { if (slay(s, e, ev) && p >= 0) s.players[p].kills++; return true; }
}
function doPower(s, p, a, ev) {
  const pl = s.players[p], tr = pl.tribe, at = a.at, tgt = s.uat[at];
  pl.stars -= powerCost(s, p, tgt); pl.cd = s.turn + powerOf(s, p).cd;
  if (ev) ev.push({ t: 'power', p, tribe: tr, at, to: a.to });
  if (tr === 'ember') {
    s.ter[at] = T.FIELD; s.res[at] = tileOwner(s, at) === p ? 'crop' : '';
    for (const j of [at, ...neighbours(s.size)[at]]) { const e = s.uat[j]; if (e && e.p !== p && !burnUnit(s, e, 4, p, ev) && !isWater(s.ter[e.pos])) e.burn = 2; }
  } else if (tr === 'tide') {
    s.ter[at] = T.SHALLOW; s.res[at] = ''; s.road[at] = 0; if (tgt) burnUnit(s, tgt, 5, p, ev);
  } else if (tr === 'myco') {
    s.ter[at] = T.FOREST; s.res[at] = ''; if (tgt && tgt.p !== p) tgt.root = 1;
  } else if (tr === 'hour') {
    tgt.moved = tgt.acted = 0; tgt.esc = 0; tgt.again = 1;
  } else if (tr === 'zeph') {
    const from = tgt.pos; place(s, tgt, a.to); tgt.moved = 1; tgt.arr = s.turn; reveal(s, p, a.to, ev); if (ev) ev.push({ t: 'lift', id: tgt.id, path: [from, a.to] });
  } else if (tr === 'gild') {
    tgt.p = p; tgt.home = -1; tgt.moved = tgt.acted = 1; tgt.arr = s.turn; tgt.burn = tgt.root = 0; reveal(s, p, at, ev); if (ev) ev.push({ t: 'turncoat', id: tgt.id, pos: at });
  }
}

/* ---------- city works ---------- */
function workPop(s, w, pos) { const k = WORKS[w]; return k.near ? k.per * neighbours(s.size)[pos].filter(j => s.bld[j] === k.near && s.owner[j] === s.owner[pos]).length : k.pop; }
function canWork(s, p, w, pos) {
  const k = WORKS[w]; if (!has(s, p, k.tech) || tileOwner(s, pos) !== p || s.bld[pos] || s.cat[pos] >= 0 || s.site[pos]) return false;
  if (k.res ? s.res[pos] !== k.res : s.ter[pos] !== k.ter) return false;
  const e = s.uat[pos]; if (e && e.p !== p) return false;
  if (k.near && (s.res[pos] || !workPop(s, w, pos))) return false;
  if (k.ter === T.SHALLOW && s.res[pos]) return false;
  if (k.one) for (let i = 0; i < s.bld.length; i++) if (s.bld[i] === w && s.owner[i] === s.owner[pos]) return false;
  return true;
}
const worksAt = (s, p, pos) => Object.keys(WORKS).filter(w => canWork(s, p, w, pos));
const canRoad = (s, p, pos) => has(s, p, 'roads') && !s.road[pos] && s.cat[pos] < 0 && s.players[p].seen[pos] && (s.ter[pos] === T.FIELD || s.ter[pos] === T.FOREST) && (tileOwner(s, pos) === p || (tileOwner(s, pos) === -1 && neighbours(s.size)[pos].some(j => (s.road[j] || s.cat[j] >= 0) && tileOwner(s, j) === p))) && !(s.uat[pos] && s.uat[pos].p !== p);
function grow(s, c, n, ev) {
  c.pop += n; if (ev) ev.push({ t: 'pop', city: c.id, pos: c.pos, n });
  while (c.pop >= c.lvl + 1) { c.pop -= c.lvl + 1; c.lvl++; c.rew.push(c.lvl); if (ev) ev.push({ t: 'level', city: c.id, pos: c.pos, lvl: c.lvl }); }
}
function doReward(s, c, i, ev) {
  const lvl = c.rew.shift(), kind = rewardsFor(lvl)[i][0], pl = s.players[c.p];
  if (kind === 'workshop') c.workshop = 1;
  else if (kind === 'scout') reveal(s, c.p, c.pos, ev, 5);
  else if (kind === 'walls') c.walls = 1;
  else if (kind === 'stars') pl.stars += 5;
  else if (kind === 'growth') grow(s, c, 3, ev);
  else if (kind === 'borders') { c.r = 2; claim(s, c); reveal(s, c.p, c.pos, ev, 3); }
  else if (kind === 'park') pl.parks++;
  else if (kind === 'giant') {
    const o = s.uat[c.pos];
    if (o) { // make room: the garrison steps aside, or the giant appears beside the city
      const j = neighbours(s.size)[c.pos].find(j => !s.uat[j] && canEnter(s, c.p, j));
      if (o.p !== c.p) { if (j !== undefined) { const g = spawn(s, c.p, 'giant', j, c.id, ev); g.moved = g.acted = 1; } else pl.parks++; return; }
      if (j === undefined) { pl.parks++; return; }
      place(s, o, j);
    }
    const g = spawn(s, c.p, 'giant', c.pos, c.id, ev); g.moved = g.acted = 1;
  }
}
const knows = (s, p, t) => !UNITS[t].tech || has(s, p, UNITS[t].tech) || TRIBES[s.players[p].tribe].special === t; // every tribe arrives knowing one specialist
const trainable = (s, p) => TRAINABLE.filter(t => knows(s, p, t));
function canTrain(s, c, type) {
  return !s.uat[c.pos] && knows(s, c.p, type) && cityUnits(s, c) < cityCap(c) && s.players[c.p].stars >= UNITS[type].cost;
}
const canCapture = (s, u) => !u.moved && !u.acted && u.arr < s.turn && (s.site[u.pos] === 1 || (s.cat[u.pos] >= 0 && cityAt(s, u.pos).p !== u.p));
const canExamine = (s, u) => !u.moved && !u.acted && u.arr < s.turn && s.site[u.pos] === 2;
const canRest = (s, u) => !u.moved && !u.acted && (u.hp < u.max || u.burn > 0);
function doCapture(s, u, ev) {
  const pos = u.pos, c = cityAt(s, pos); u.moved = u.acted = 1;
  if (!c) { const n = foundCity(s, u.p, pos); u.home = n.id; reveal(s, u.p, pos, ev, 2); if (ev) ev.push({ t: 'capture', pos, city: n.id, p: u.p, village: 1 }); return; }
  const old = c.p; for (const v of s.units) if (v.home === c.id) v.home = -1;
  if (c.capital) c.capital = false, c.wasCap = 1;
  c.p = u.p; c.rew = []; c.walls = 0; u.home = c.id; reveal(s, u.p, pos, ev, 2); if (ev) ev.push({ t: 'capture', pos, city: c.id, p: u.p, from: old });
  const left = s.cities.filter(k => !k.hid && k.p === old);
  if (!left.length) {
    s.players[old].alive = false; for (const v of s.units.filter(v => v.p === old)) { s.units.splice(s.units.indexOf(v), 1); s.uat[v.pos] = null; }
    if (ev) ev.push({ t: 'fallen', p: old, by: u.p });
    const alive = s.players.filter(p => p.alive); if (alive.length === 1) { s.winner = alive[0].id; if (ev) ev.push({ t: 'win', p: s.winner }); }
  } else if (c.wasCap && !left.some(k => k.capital)) left.sort((a, b) => b.lvl - a.lvl)[0].capital = true; // the court relocates
}
function doExamine(s, u, ev) {
  const p = u.p, pl = s.players[p]; u.moved = u.acted = 1; s.site[u.pos] = 0;
  const open = Object.keys(TECHS).filter(t => canResearch(s, p, t) && TECHS[t].tier < 3), k = (rnd(s) * 4) | 0; let msg;
  const home = citiesOf(s, p).sort((a, b) => (b.capital ? 1 : 0) - (a.capital ? 1 : 0))[0];
  if (k === 0 && open.length) { const t = pick(s, open); pl.tech[t] = 1; msg = 'Old scrolls teach you ' + TECHS[t].name; }
  else if (k === 1 && home) { grow(s, home, 3, ev); msg = 'Wanderers settle in ' + home.name + ': +3 population'; }
  else if (k === 2) { const n = reveal(s, p, u.pos, ev, 5); msg = 'A carved map reveals ' + n + ' tiles'; if (n < 6) { pl.stars += 6; msg = 'A buried hoard: +6 stars'; } }
  else { pl.stars += 8; msg = 'A buried hoard: +8 stars'; }
  if (ev) ev.push({ t: 'ruin', pos: u.pos, p, msg });
}

/* ---------- turn flow ---------- */
function startTurn(s, ev) {
  const p = s.cur, pl = s.players[p], nb = neighbours(s.size);
  pl.stars += income(s, p);
  for (const u of unitsOf(s, p)) {
    u.moved = u.acted = 0; u.esc = 0; u.again = 0;
    if (u.root > 0) u.root = -1;
    if (u.burn) { u.burn = isWater(s.ter[u.pos]) ? 0 : u.burn - 1; if (burnUnit(s, u, 2, -1, ev)) continue; }
    if (pl.tribe === 'tide' && u.hp < u.max && (isWater(s.ter[u.pos]) || nb[u.pos].some(j => isWater(s.ter[j])))) u.hp++;
  }
}
function endTurn(s, ev) {
  for (const u of unitsOf(s, s.cur)) u.root = 0;
  do {
    s.cur++; if (s.cur >= s.players.length) {
      s.cur = 0; s.turn++;
      if (s.limit && s.turn > s.limit) {
        const r = s.players.filter(p => p.alive).sort((a, b) => score(s, b.id) - score(s, a.id)); s.winner = r[0].id; ev.push({ t: 'win', p: s.winner, byScore: 1 }); return;
      }
    }
  } while (!s.players[s.cur].alive);
  ev.push({ t: 'turn', p: s.cur, turn: s.turn }); startTurn(s, ev);
}

/* The one way to change a game. Returns the events, or null if the action is not legal. */
function apply(s, a) {
  if (s.winner >= 0) return null;
  const ev = [], p = s.cur, pl = s.players[p], u = a.u !== undefined ? byId(s, a.u) : null;
  if (a.u !== undefined && (!u || u.p !== p)) return null;
  switch (a.t) {
    case 'move': {
      const r = reach(s, u), k = r.get(a.to); if (!k) return null;
      const path = k.net ? [u.pos, a.to] : pathTo(u, r, a.to); ev.push({ t: k.net ? 'tunnel' : 'move', id: u.id, path });
      place(s, u, a.to); u.moved = 1; u.arr = s.turn; if (k.net || !stats(s, u).dash) u.acted = 1;
      for (const j of path) reveal(s, p, j, ev); if (isWater(s.ter[a.to])) u.burn = 0; return ev;
    }
    case 'attack': {
      const d = byId(s, a.target); if (!d || !targets(s, u).includes(d)) return null;
      doAttack(s, u, d, ev); return ev;
    }
    case 'capture': if (!canCapture(s, u)) return null; doCapture(s, u, ev); return ev;
    case 'examine': if (!canExamine(s, u)) return null; doExamine(s, u, ev); return ev;
    case 'rest': {
      if (!canRest(s, u)) return null;
      u.hp = Math.min(u.max, u.hp + (tileOwner(s, u.pos) === p ? 4 : 2)); u.burn = 0; u.moved = u.acted = 1; ev.push({ t: 'heal', id: u.id, pos: u.pos }); return ev;
    }
    case 'disband': pl.stars += UNITS[u.type].cost >> 1; s.units.splice(s.units.indexOf(u), 1); s.uat[u.pos] = null; ev.push({ t: 'die', id: u.id, pos: u.pos, p }); return ev;
    case 'train': {
      const c = s.cities[a.city]; if (!c || c.p !== p || !TRAINABLE.includes(a.unit) || !canTrain(s, c, a.unit)) return null;
      pl.stars -= UNITS[a.unit].cost; const n = spawn(s, p, a.unit, c.pos, c.id, ev); n.moved = n.acted = 1; n.arrNew = s.turn; return ev;
    }
    case 'work': {
      if (!WORKS[a.work] || !canWork(s, p, a.work, a.at) || pl.stars < WORKS[a.work].cost) return null;
      const n = workPop(s, a.work, a.at), c = s.cities[s.owner[a.at]]; pl.stars -= WORKS[a.work].cost;
      s.res[a.at] = ''; if (!WORKS[a.work].harvest) s.bld[a.at] = a.work; ev.push({ t: 'work', at: a.at, work: a.work }); grow(s, c, n, ev);
      const near = Object.keys(WORKS).find(w => WORKS[w].near === a.work); // a new farm feeds a mill that is already there
      if (near) for (const j of neighbours(s.size)[a.at]) if (s.bld[j] === near && s.owner[j] === s.owner[a.at]) grow(s, c, WORKS[near].per, ev);
      return ev;
    }
    case 'road': if (!canRoad(s, p, a.at) || pl.stars < ROAD_COST) return null; pl.stars -= ROAD_COST; s.road[a.at] = 1; ev.push({ t: 'work', at: a.at, work: 'road' }); return ev;
    case 'research': {
      if (!TECHS[a.tech] || !canResearch(s, p, a.tech) || pl.stars < techCost(s, p, a.tech)) return null;
      pl.stars -= techCost(s, p, a.tech); pl.tech[a.tech] = 1; ev.push({ t: 'tech', p, tech: a.tech }); return ev;
    }
    case 'reward': { const c = s.cities[a.city]; if (!c || c.p !== p || !c.rew.length || !(a.pick === 0 || a.pick === 1)) return null; doReward(s, c, a.pick, ev); return ev; }
    case 'power': {
      if (!powerTargets(s, p).includes(a.at)) return null;
      if (pl.tribe === 'zeph' && !updraftSpots(s, s.uat[a.at]).includes(a.to)) return null;
      doPower(s, p, a, ev); return ev;
    }
    case 'end': for (const c of s.cities) if (!c.hid && c.p === p) while (c.rew.length) doReward(s, c, 0, ev); endTurn(s, ev); return ev;
  }
  return null;
}

/* ---------- copies ---------- */
function clone(s) {
  const c = { ...s };
  for (const k of ['ter', 'res', 'bld', 'road', 'owner', 'cat', 'site']) c[k] = s[k].slice();
  c.units = s.units.map(u => ({ ...u })); c.uat = new Array(s.uat.length).fill(null); for (const u of c.units) c.uat[u.pos] = u;
  c.cities = s.cities.map(x => ({ ...x, rew: x.rew.slice() }));
  c.players = s.players.map(p => ({ ...p, tech: { ...p.tech }, seen: p.seen.slice() }));
  return c;
}
/* What player p is entitled to know. The AI only ever plans from this. */
function viewFor(s, p) {
  const v = clone(s), seen = v.players[p].seen; v.rng = 12345 + s.turn;
  for (let i = 0; i < seen.length; i++) if (!seen[i]) { v.ter[i] = T.UNKNOWN; v.res[i] = v.bld[i] = ''; v.road[i] = 0; v.owner[i] = v.cat[i] = -1; v.site[i] = 0; }
  v.units = v.units.filter(u => seen[u.pos]); v.uat.fill(null); for (const u of v.units) v.uat[u.pos] = u;
  v.cities = v.cities.map(c => seen[c.pos] ? c : { id: c.id, p: -2, pos: -1, hid: true, rew: [], lvl: 0 });
  for (let i = 0; i < v.owner.length; i++) if (v.owner[i] >= 0 && v.cities[v.owner[i]].hid) v.owner[i] = -1;
  v.players.forEach(q => { if (q.id !== p) { q.stars = 0; q.seen = seen.slice(); q.tech = { climb: 1, [TRIBES[q.tribe].start]: 1 }; q.rw = q.cd = 0; } });
  return v;
}
function save(s) { return JSON.stringify({ ...s, uat: null }); }
function load(txt) { const s = typeof txt === 'string' ? JSON.parse(txt) : txt; s.uat = new Array(s.ter.length).fill(null); for (const u of s.units) s.uat[u.pos] = u; return s; }

const E = { T, TERRAIN_NAME, TRIBES, TECHS, UNITS, TRAINABLE, WORKS, ROAD_COST, rewardsFor, newGame, apply, clone, viewFor, save, load, neighbours, dist, within, isWater, has,
  tribeOf, citiesOf, unitsOf, tileOwner, cityAt, unitAt, byId, income, cityIncome, techCost, canResearch, cityCap, cityUnits, score, afloat, stats, canEnter, reach, pathTo, defBonus,
  forecast, targets, powerOf, powerCost, powerReady, powerTargets, updraftSpots, workPop, canWork, worksAt, canRoad, trainable, knows, canTrain, canCapture, canExamine, canRest };
if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.Engine = E;
})(typeof self !== 'undefined' ? self : this);
