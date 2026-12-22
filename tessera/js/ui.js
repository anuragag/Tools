/* Menus, HUD, input and the turn loop. */
(function () {
'use strict';
const E = Engine, { T, TRIBES, TECHS, UNITS, WORKS } = E, $ = id => document.getElementById(id), KEY = 'tessera-save-1', OPT = 'tessera-options-1';
const STAR = '<svg class="star" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 15l-5.2 2.8 1-5.9L1.5 7.8l5.9-.8z"/></svg>';
const put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} }, get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- sound ---------- */
let ac = null, muted = get('tessera-mute') === '1';
function sound(k) {
  if (muted || !started) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
  const t = ac.currentTime, tone = (f, at, d, type = 'triangle', v = .09, to) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t + at); if (to) o.frequency.exponentialRampToValueAtTime(to, t + at + d); g.gain.setValueAtTime(v, t + at); g.gain.exponentialRampToValueAtTime(.0001, t + at + d); o.connect(g).connect(ac.destination); o.start(t + at); o.stop(t + at + d); };
  ({ tap: () => tone(520, 0, .06), step: () => tone(300, 0, .07, 'sine', .08, 420), whoosh: () => tone(700, 0, .16, 'sine', .05, 240), hit: () => { tone(150, 0, .14, 'square', .08, 60); tone(900, 0, .04, 'sawtooth', .03); }, slam: () => { tone(95, 0, .3, 'square', .1, 34); tone(60, .02, .35, 'sine', .16, 30); }, thud: () => tone(80, 0, .16, 'sine', .14, 38), row: () => tone(340, 0, .14, 'sine', .04, 210), die: () => { tone(420, 0, .16, 'triangle', .06, 200); tone(300, .14, .34, 'sine', .07, 760); }, build: () => { tone(240, 0, .06, 'square', .04); tone(320, .08, .06, 'square', .04); },
    magic: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .06, .25, 'sine', .07)), level: () => [392, 523, 659].forEach((f, i) => tone(f, i * .09, .22)), win: () => [392, 494, 587, 784].forEach((f, i) => tone(f, i * .1, .3)), turn: () => { tone(440, 0, .12); tone(660, .1, .2); } }[k] || (() => {}))();
}

/* Nobody speaks a real language here: each tribe has its own pitch, timbre and rhythm. */
function voice(tribe, type, len) {
  if (muted || !started) return; if (!ac) sound(''); if (!ac) return; const [f, wave, d, glide, wob] = Units.VOICE[tribe], k = type === 'giant' ? .5 : type === 'spore' ? 2.2 : 1, n = Math.max(2, Math.min(7, Math.round(len / 5))), v = wave === 'sawtooth' || wave === 'square' ? .028 : .07; let t = ac.currentTime + .02;
  for (let i = 0; i < n; i++) { const o = ac.createOscillator(), g = ac.createGain(), q = f * k * (1 + (Math.random() - .5) * wob * 1.6) * (tribe === 'hour' && i % 2 ? .75 : 1) * (i === n - 1 ? 1.12 : 1), D = d * (.8 + Math.random() * wob) * (k < 1 ? 1.8 : 1); o.type = wave; o.frequency.setValueAtTime(q, t); o.frequency.exponentialRampToValueAtTime(q * glide, t + D); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + D * .2); g.gain.exponentialRampToValueAtTime(.0001, t + D); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + D + .02); t += D * 1.12; }
}

/* ---------- state ---------- */
AI.budget = 120;
let S = null, me = 0, sel = null, aim = null, busy = false, epoch = 0, started = false, speed = 1;
const board = new Board($('board'), $('labels')); board.on.sound = sound; board.on.tap = tap; board.on.voice = voice; board.chatter = get('tessera-chatter') !== '0'; let poked = 0, pokes = 0; window.tessera = { get state() { return S; }, board, do: a => act(a), get busy() { return busy; } };
const opt = Object.assign({ tribe: 'ember', rivals: 2, level: 'normal', map: 'mainland', size: 13, limit: 0 }, (() => { try { return JSON.parse(get(OPT)) || {}; } catch (_) { return {}; } })()); if (!TRIBES[opt.tribe]) opt.tribe = 'ember';
const CHOICES = {
  rivals: ['Rivals', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]], level: ['Rival skill', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]], map: ['World', [['mainland', 'Mainland'], ['lakes', 'Lakes'], ['islands', 'Islands']]],
  size: ['Size', [[11, 'Small'], [13, 'Medium'], [16, 'Large']]], limit: ['Goal', [[0, 'Conquest'], [30, '30-turn score']]],
};
const maxRivals = n => n === 11 ? 2 : n === 13 ? 3 : 5;

/* ---------- setup screen ---------- */
function setup() {
  if (opt.rivals > maxRivals(opt.size)) opt.rivals = maxRivals(opt.size); const t = TRIBES[opt.tribe];
  $('tribes').innerHTML = Object.keys(TRIBES).map(k => `<button role="radio" id="t-${k}" data-t="${k}" style="--c:${TRIBES[k].color}" aria-checked="${k === opt.tribe}" aria-label="${TRIBES[k].name}" title="${TRIBES[k].name}"><img alt="" src="${Thumb.get(TRIBES[k].unit, k)}"></button>`).join('');
  const a = $('tribe'); a.style.setProperty('--c', t.color); a.innerHTML = `<div><h2>${t.name}</h2><p>${t.blurb}</p></div><img alt="${t.giant}" title="${t.giant}" src="${Thumb.get('giant', opt.tribe)}"><dl><dt>${E.UNITS[t.special].name}s <small>from the start</small></dt><dd>Other tribes must research them first.</dd><dt>${t.passive[0]} <small>always on</small></dt><dd>${t.passive[1]}</dd><dt>${t.power.name} <small>${t.power.cost} ${STAR} every ${t.power.cd} turns</small></dt><dd>${t.power.text}</dd></dl>`;
  $('opts').innerHTML = Object.entries(CHOICES).map(([k, [n, v]]) => `<div class="opt"><span id="o-${k}">${n}</span><div class="seg" role="group" aria-labelledby="o-${k}">${v.map(([x, l]) => `<button data-o="${k}" data-v="${x}" aria-pressed="${opt[k] === x}" ${k === 'rivals' && x > maxRivals(opt.size) ? 'disabled title="Needs a larger world"' : ''}>${l}</button>`).join('')}</div></div>`).join('');
  $('resume').hidden = !get(KEY); put(OPT, JSON.stringify(opt));
}
$('menu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) { opt.tribe = b.dataset.t; setup(); $('t-' + opt.tribe).focus(); } else if (b.dataset.o) { const [k, v] = [b.dataset.o, b.dataset.v]; opt[k] = isNaN(v) ? v : +v; setup(); const n = document.querySelector(`[data-o=${k}][data-v="${v}"]`); n && n.focus(); }
  else if (b.id === 'start') begin(); else if (b.id === 'resume') { try { enter(E.load(get(KEY))); } catch (_) { put(KEY, null); setup(); } }
});
$('tribes').addEventListener('keydown', e => { const K = Object.keys(TRIBES), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { opt.tribe = K[(K.indexOf(opt.tribe) + d + 6) % 6]; setup(); $('t-' + opt.tribe).focus(); e.preventDefault(); } });
async function demo() { // the menu's backdrop is a real game between four AIs
  document.body.className = 'setup'; const my = ++epoch, K = Object.keys(TRIBES).sort(() => Math.random() - .5); board.noTags = true; board.orbit = true; board.locked = true; board.speed = 1; sel = aim = null; started = false;
  const frame = () => { const wide = innerWidth > 820; board.shift = wide ? [Math.min(520, innerWidth) / innerWidth / 2, 0] : [0, -.33]; board.zoom = board.wantZoom = wide ? 34 : 42; }; frame(); addEventListener('resize', () => { if (my === epoch) frame(); });
  while (my === epoch) {
    S = E.newGame({ seed: (Math.random() * 1e9) | 0, size: 13, map: 'lakes', players: K.slice(0, 4).map(tribe => ({ tribe, level: 'normal' })) });
    for (let i = 0; i < 24; i++) AI.playTurn(S); board.reset(S, -1); board.want.set(0, 0, 0); board.look.set(0, 0, 0);
    while (my === epoch && S.winner < 0 && S.turn < 40) { await aiTurn(my, true); await wait(150); } if (my === epoch) await wait(2500);
  }
}
function begin() {
  const rest = Object.keys(TRIBES).filter(k => k !== opt.tribe).sort(() => Math.random() - .5).slice(0, opt.rivals);
  enter(E.newGame({ seed: (Math.random() * 1e9) | 0, size: opt.size, map: opt.map, limit: opt.limit, players: [{ tribe: opt.tribe, human: true }, ...rest.map(tribe => ({ tribe, level: opt.level }))] }), true);
}
function enter(s, fresh) {
  epoch++; S = s; me = S.players.findIndex(p => p.human); started = true; busy = false; sel = aim = null; document.body.className = ''; board.noTags = board.orbit = board.locked = false; board.shift = null; board.speed = speed; board.hint = null; board.reset(S, me); board.wantYaw = board.yaw = Math.PI / 4;
  board.zoom = 24; board.wantZoom = innerWidth > 820 ? 14.5 : 13; const c = E.citiesOf(S, me).sort((a, b) => b.capital - a.capital)[0]; if (c) board.centre(c.pos, true); sound('turn'); hud(); save();
  if (S.winner >= 0) return over(); if (S.cur !== me) rivals(); else if (fresh && !get('tessera-played')) { put('tessera-played', '1'); help(); } else { askRewards(); if (S.turn === 1) nextUnit(); }
}
const save = () => { if (started) put(KEY, S.winner >= 0 ? null : E.save(S)); };

/* ---------- acting ---------- */
const lost = (ev, old) => { for (const e of ev) if (e.t === 'die' && e.p === me && old.has(e.id)) e.name = Units.Folk.name(old.get(e.id), TRIBE()); }, TRIBE = () => S.players[me].tribe;
async function act(a) {
  if (busy || S.cur !== me || S.winner >= 0) return null; const old = new Map(S.units.map(u => [u.id, u])), my = epoch, ev = E.apply(S, a); if (!ev) return null; pokes = 0; if (a.t !== 'disband') lost(ev, old);
  busy = true; aim = null; board.mark([]); board.hint = null; hud(); await board.play(ev); if (my !== epoch) return null; busy = false; tell(ev);
  if (sel && sel.u && !E.byId(S, sel.u)) sel = null; if (sel && sel.u) { sel.pos = E.byId(S, sel.u).pos; if (a.t === 'move' && !board.onScreen(sel.pos)) board.centre(sel.pos); } save(); refresh(); if (S.winner >= 0) over(); else askRewards(); return ev;
}
function tell(ev) {
  for (const e of ev) {
    if (e.t === 'ruin' && e.p === me) toast(e.msg); else if (e.t === 'capture' && (e.p === me || board.seen(e.pos))) toast(e.village ? (e.p === me ? `${S.cities[e.city].name} joins your people` : `${TRIBES[S.players[e.p].tribe].name} claim a village`) : `${TRIBES[S.players[e.p].tribe].name} capture ${S.cities[e.city].name}`);
    else if (e.t === 'die' && e.name) toast(`${e.name} has fallen`); else if (e.t === 'fallen') toast(`The ${TRIBES[S.players[e.p].tribe].name} have fallen`); else if (e.t === 'rewind' && S.players.some(p => p.id === me && p.tribe === 'hour')) toast('Time rewinds: your unit is back at the capital');
  }
}
async function aiTurn(my, show) {
  const p = S.cur, g = AI.turn(S, p); let x = g.next(), n = 0, t = performance.now();
  while (!x.done && n++ < 400) {
    const old = new Map(S.units.map(u => [u.id, u])), ev = E.apply(S, x.value); if (ev) { lost(ev, old); const vis = show || ev.some(e => (e.path && e.path.some(i => board.seen(i))) || (e.pos !== undefined && board.seen(e.pos)) || (e.at !== undefined && board.seen(e.at)));
      if (vis) { const hot = ev.find(e => e.t === 'attack' || e.t === 'capture' || e.t === 'power'), at = hot && (hot.at !== undefined ? hot.at : hot.pos); const mv = ev.find(e => e.path), to = at !== undefined ? at : mv && [...mv.path].reverse().find(i => board.seen(i)); if (!show && to !== undefined && board.seen(to) && !board.onScreen(to)) { board.centre(to); await wait(320 / board.speed); } await board.play(ev); if (!show && mv) await wait(140 / board.speed); if (my !== epoch) return; if (!show) tell(ev); t = performance.now(); } }
    if (performance.now() - t > 30) { await wait(0); if (my !== epoch) return; t = performance.now(); }
    if (S.winner >= 0) return; x = g.next(ev);
  }
  if (S.winner < 0) { const ev = E.apply(S, { t: 'end' }); if (ev && my === epoch) await board.play(ev); }
}
async function rivals() {
  const my = epoch, home = board.want.clone(); busy = true; sel = aim = null; refresh();
  while (S.cur !== me && S.winner < 0) { hud(); await wait(20); if (my !== epoch) return; await aiTurn(my, false); if (my !== epoch) return; if (!S.players[me].alive) break; }
  busy = false; if (S.winner >= 0 || !S.players[me].alive) { save(); hud(); return over(); }
  sound('turn'); board.sync(); save(); refresh(); askRewards(); const t = E.citiesOf(S, me).find(c => S.uat[c.pos] && S.uat[c.pos].p !== me); if (!t) { board.want.copy(home); board.drift = [0, 0]; } else { board.centre(t.pos); toast(t.name + ' is under siege'); }
}
async function endTurn() { if (busy || S.cur !== me || S.winner >= 0 || $('dlg').open) return; const my = epoch; if (!await act({ t: 'end' }) || my !== epoch || S.winner >= 0) return; if (S.cur !== me) rivals(); }
const ready = u => u.p === me && !(u.moved && u.acted) && (E.reach(S, u).size || E.targets(S, u).length || E.canCapture(S, u) || E.canExamine(S, u));
function nextUnit() { if (busy || S.cur !== me) return; const l = E.unitsOf(S, me).filter(ready); if (!l.length) return toast('Every unit has had its turn'); const i = sel && sel.u ? l.findIndex(u => u.id === sel.u) : -1, u = l[(i + 1) % l.length]; sel = { pos: u.pos, u: u.id }; aim = null; if (!board.onScreen(u.pos)) board.centre(u.pos); refresh(); board.react(u.id, 'greet', .75); board.say(u.id, u.hp <= u.max * .4 ? 'weak' : 'pick', .5); }

/* ---------- picking tiles ---------- */
function tap(pos) {
  if (!started || busy || S.cur !== me || S.winner >= 0) return; if (pos < 0 || !board.seen(pos)) { sel = aim = null; return refresh(); }
  if (aim) {
    if (aim.from !== undefined) { if (aim.spots.includes(pos)) return act({ t: 'power', at: aim.from, to: pos }); } else if (aim.list.includes(pos)) { if (S.players[me].tribe === 'zeph') { aim.from = pos; aim.spots = E.updraftSpots(S, S.uat[pos]); return refresh(); } return act({ t: 'power', at: pos }); }
    aim = null; return refresh();
  }
  const u = sel && sel.u ? E.byId(S, sel.u) : null, on = S.uat[pos];
  if (u && u.p === me) { if (on && on.p !== me && E.targets(S, u).includes(on)) return act({ t: 'attack', u: u.id, target: on.id }); if (E.reach(S, u).has(pos)) return act({ t: 'move', u: u.id, to: pos }); }
  sound('tap'); if (sel && sel.pos === pos) sel = on ? { pos, u: on.id } : null; else sel = on ? { pos, u: on.id } : { pos }; refresh(); if (sel && sel.u) greet(on);
  if (sel && !$('panel').hidden && innerWidth <= 820 && board.project(pos, 0).y > $('panel').getBoundingClientRect().top - 90) board.centre(pos);
}
function remark(u) { // half the time, something about where it is and what it has done
  if (u.hp <= u.max * .4 || Math.random() < .5) return; const near = S.units.some(v => v.p !== me && board.seen(v.pos) && E.dist(S.size, u.pos, v.pos) === 1), k = near ? 'near' : S.ter[u.pos] === T.MOUNTAIN ? 'high' : u.kills > 1 ? 'best' : ''; return k && Units.Folk.mood(u, S.players[u.p].tribe, k) || undefined;
}
function greet(u) { // selecting a unit gets you a wave and a word; keep poking and it notices
  board.react(u.id, u.p === me ? 'greet' : 'block', .75); pokes = poked === u.id ? pokes + 1 : 0; poked = u.id; board.say(u.id, u.hp <= u.max * .4 ? 'weak' : 'pick', pokes >= 3 ? 1 : u.p === me ? .75 : .3, pokes === 3 ? 'Are you just clicking me?' : pokes === 6 ? 'I have feelings, you know.' : pokes === 8 ? 'Is there something on my face?' : pokes === 10 ? 'Fine. We live here now.' : u.p === me ? remark(u) : undefined);
}
function refresh() {
  const m = [], u = sel && sel.u ? E.byId(S, sel.u) : null; board.hint = null;
  if (aim) (aim.from !== undefined ? aim.spots : aim.list).forEach(pos => m.push({ pos, kind: 'power' }));
  else if (sel) { m.push({ pos: sel.pos, kind: 'sel' }); if (u && u.p === me && !busy && S.cur === me) { E.reach(S, u).forEach((k, pos) => m.push({ pos, kind: k.net ? 'net' : 'move' })); board.hint = new Map(); for (const e of E.targets(S, u)) { m.push({ pos: e.pos, kind: 'hit' }); board.hint.set(e.id, E.forecast(S, u, e)); } } }
  board.mark(m); board.tag(); hud(); panel();
}

/* ---------- HUD ---------- */
function hud() {
  if (!started) return; const p = S.players[me], mine = S.cur === me && !busy && S.winner < 0; $('stars').innerHTML = `${STAR}<span>${p.stars}</span><small>+${E.income(S, me)}</small>`; $('turn').textContent = S.limit ? `Turn ${S.turn} of ${S.limit}` : `Turn ${S.turn}`;
  $('rivals').innerHTML = S.players.map(q => { const met = q.id === me || S.cities.some(c => c.p === q.id && board.seen(c.pos)) || S.units.some(u => u.p === q.id && board.seen(u.pos)) || !q.alive; return `<div class="riv ${S.cur === q.id ? 'now' : ''} ${q.alive ? '' : 'out'}" style="--c:${met ? TRIBES[q.tribe].color : '#6d607a'}">${q.id === me ? 'You' : met ? TRIBES[q.tribe].name : 'Unmet'}<small>${E.score(S, q.id).toLocaleString()}</small></div>`; }).join('');
  const w = E.powerOf(S, me), left = p.cd - S.turn, b = $('bPower'), any = E.powerReady(S, me) && E.powerTargets(S, me).length; b.className = aim ? 'aim' : ''; b.disabled = !mine || (!aim && !any); b.title = w.text;
  b.innerHTML = aim ? 'Cancel ' + w.name : left > 0 ? `${w.name} in ${left} turn${left > 1 ? 's' : ''}` : `${w.name} ${w.cost}${p.tribe === 'gild' ? '+' : ''} ${STAR}`;
  const n = E.unitsOf(S, me).filter(ready).length; $('bNext').textContent = n ? `Next unit (${n})` : 'No units left'; $('bNext').disabled = !mine || !n; $('bEnd').disabled = !mine; $('bEnd').textContent = S.cur === me || S.winner >= 0 ? 'End turn' : 'Rivals move'; const can = Object.keys(TECHS).filter(t => E.canResearch(S, me, t) && E.techCost(S, me, t) <= p.stars).length; $('bTech').textContent = can && mine ? `Research (${can})` : 'Research';
}
const card = (kind, tribe, name, cost, data, off, why) => `<button class="card" ${data} ${off ? 'disabled' : ''} title="${esc(why || name)}"><img alt="" src="${Thumb.get(kind, tribe)}">${name}<span>${cost} ${STAR}</span></button>`;
const RES = { fruit: ['Fruit', 'forage'], game: ['Game', 'hunt'], fish: ['Fish', 'fish'], crop: ['Crop', 'farm'], ore: ['Ore', 'mine'] };
function panel() {
  const el = $('panel'); el.hidden = !sel && !aim; if (el.hidden) return; const mine = S.cur === me && !busy, my = S.players[me], x = '<button class="x" data-x="1" aria-label="Close">Close</button>';
  if (aim) { const w = E.powerOf(S, me); el.innerHTML = `<div class="hd"><div><h3>${w.name}</h3><p class="sub">${aim.from !== undefined ? 'Now choose where to land.' : w.text}</p></div>${x}</div>`; return; }
  const pos = sel.pos, u = sel.u ? E.byId(S, sel.u) : null, c = E.cityAt(S, pos);
  if (u) {
    const tr = S.players[u.p].tribe, st = E.stats(S, u), b = UNITS[u.type], db = E.defBonus(S, u), bt = [];
    if (u.p === me && mine) {
      if (E.canCapture(S, u)) bt.push(`<button class="wide hot" data-a="capture">${c ? 'Capture city' : 'Claim village'}</button>`); if (E.canExamine(S, u)) bt.push('<button class="wide hot" data-a="examine">Explore ruin</button>'); if (E.canRest(S, u)) bt.push(`<button class="wide" data-a="rest">Rest, +${Math.min(u.max - u.hp, E.tileOwner(S, u.pos) === me ? 4 : 2)} health</button>`);
      if (S.cat[pos] >= 0 || E.tileOwner(S, pos) === me) bt.push('<button class="wide" data-tile="1">' + (c ? 'View city' : 'View tile') + '</button>'); bt.push(`<button class="wide" data-a="disband">Disband, +${b.cost >> 1} ${STAR}</button>`);
    }
    const waiting = u.p === me && u.arr === S.turn && ((S.site[pos] > 0) || (c && c.p !== me)); const notes = [u.kills > 0 && `${u.kills} ${u.kills === 1 ? 'victory' : 'victories'}`, u.vet && 'Veteran', u.burn && 'Burning', u.root && 'Rooted', st.boat && 'Afloat', b.escape && 'Can move after attacking', b.persist && 'Attacks again after a kill', u.type === 'catapult' && 'Ignores city defences', !b.dash && !st.boat && 'Cannot move and attack', waiting && (S.site[pos] === 2 ? 'Can explore this ruin next turn' : 'Can capture next turn')].filter(Boolean);
    el.innerHTML = `<div class="hd" style="--c:${TRIBES[tr].color}"><img alt="" src="${Thumb.get(u.type, tr)}"><div><h3>${esc(Units.Folk.name(u, tr))} <small>${b.big ? 'Giant' : (st.boat ? 'Seafaring ' : '') + b.name}</small></h3><p class="quirk">${esc(Units.Folk.quirk(u, tr))}.</p><div class="stat"><span>Health <b>${u.hp}/${u.max}</b></span><span>Attack <b>${st.atk}</b></span><span>Defence <b>${st.def}${db > 1 ? ' ×' + db : ''}</b></span><span>Moves <b>${st.mv}</b></span><span>Range <b>${st.rng}</b></span></div><p class="sub">${notes.join('. ')}</p></div>${x}</div>${bt.length ? `<div class="row">${bt.join('')}</div>` : ''}`; return;
  }
  if (c) {
    const tr = S.players[c.p].tribe, own = c.p === me, full = E.cityUnits(S, c) >= E.cityCap(c), occ = !!S.uat[pos], why = occ ? 'Move the unit off the city first' : full ? 'This city supports no more units: level it up' : '';
    el.innerHTML = `<div class="hd" style="--c:${TRIBES[tr].color}"><img alt="" src="${Thumb.get('city', tr)}"><div><h3>${c.name}</h3><div class="stat"><span>Level <b>${c.lvl}</b></span><span>Population <b>${c.pop}/${c.lvl + 1}</b></span><span>Income <b>${E.cityIncome(S, c)}</b></span>${own ? `<span>Units <b>${E.cityUnits(S, c)}/${E.cityCap(c)}</b></span>` : ''}</div><p class="sub">${own ? why || 'New units act next turn' : (c.capital ? 'Capital of the ' : 'City of the ') + TRIBES[tr].name + (c.walls ? ', walled' : '')}</p></div>${x}</div>` + (own ? `<div class="row">${E.trainable(S, me).map(t => card(t, tr, UNITS[t].name, UNITS[t].cost, `data-train="${t}"`, !mine || !E.canTrain(S, c, t), why)).join('')}</div>` : ''); return;
  }
  const own = E.tileOwner(S, pos), ws = own === me ? E.worksAt(S, me, pos) : [], cards = ws.map(w => card(w, my.tribe, WORKS[w].name, WORKS[w].cost, `data-work="${w}"`, !mine || my.stars < WORKS[w].cost, `+${E.workPop(S, w, pos)} population`));
  if (E.canRoad(S, me, pos)) cards.push(card('road', my.tribe, 'Road', E.ROAD_COST, 'data-road="1"', !mine || my.stars < E.ROAD_COST));
  const r = RES[S.res[pos]], bl = WORKS[S.bld[pos]], site = S.site[pos], need = r && !E.has(S, me, r[1]) ? r[1] : S.ter[pos] === T.MOUNTAIN && !E.canEnter(S, me, pos) ? 'climb' : S.ter[pos] === T.SHALLOW && !E.canEnter(S, me, pos) ? 'sail' : S.ter[pos] === T.OCEAN && !E.has(S, me, 'nav') ? 'nav' : '';
  const kind = site === 1 ? 'village' : site === 2 ? 'ruin' : S.bld[pos] || (r && WORKS[S.res[pos]] ? S.res[pos] : r ? (S.res[pos] === 'crop' ? 'farm' : 'mine') : S.ter[pos] === T.FOREST ? 'hut' : S.ter[pos] === T.MOUNTAIN ? 'mine' : E.isWater(S.ter[pos]) ? 'fish' : 'road');
  el.innerHTML = `<div class="hd" style="--c:#e3f3ef"><img alt="" src="${Thumb.get(kind, S.biome[pos])}"><div><h3>${site === 1 ? 'Village' : site === 2 ? 'Ruin' : bl ? bl.name : r ? r[0] : E.TERRAIN_NAME[S.ter[pos]]}</h3><p class="sub">${site === 1 ? 'Stand a unit here, then claim it on your next turn.' : site === 2 ? 'Stand a unit here, then explore it on your next turn.' : [E.TERRAIN_NAME[S.ter[pos]], own === me ? 'your land, worked by ' + S.cities[S.owner[pos]].name : own >= 0 ? TRIBES[S.players[own].tribe].name + ' land' : 'unclaimed', ws.length ? ws.map(w => `${WORKS[w].name.toLowerCase()} gives +${E.workPop(S, w, pos)} population`).join(', ') : ''].filter(Boolean).join(', ')}</p></div>${x}</div>` + (cards.length || need ? `<div class="row">${cards.join('')}${need ? `<button class="wide" data-need="${need}">Needs ${TECHS[need].name}</button>` : ''}</div>` : '');
}
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || busy) return; const d = b.dataset, u = sel && sel.u;
  if (d.x) { sel = aim = null; refresh(); } else if (d.tile) { sel = { pos: sel.pos }; refresh(); } else if (d.need) tree(); else if (d.a) act({ t: d.a, u }); else if (d.train) act({ t: 'train', city: S.cat[sel.pos], unit: d.train }); else if (d.work) act({ t: 'work', work: d.work, at: sel.pos }); else if (d.road) act({ t: 'road', at: sel.pos });
});
$('bEnd').onclick = endTurn; $('bNext').onclick = nextUnit; $('bTech').onclick = tree; $('bMenu').onclick = menu;
$('bPower').onclick = () => { if (busy) return; if (aim) aim = null; else { aim = { list: E.powerTargets(S, me) }; sel = null; if (!aim.list.some(i => board.onScreen(i))) board.centre(aim.list[0]); } refresh(); };
function toast(t) { const d = document.createElement('div'); d.textContent = t; $('toast').appendChild(d); while ($('toast').children.length > 3) $('toast').firstChild.remove(); setTimeout(() => d.remove(), 3200); }

/* ---------- dialogs ---------- */
const dlg = $('dlg'); let onPick = null; const show = (html, small, pick, lock) => { dlg.className = small ? 'small' : ''; dlg.innerHTML = html; onPick = pick; dlg.dataset.lock = lock ? 1 : ''; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
dlg.addEventListener('cancel', e => { if (dlg.dataset.lock) e.preventDefault(); }); dlg.addEventListener('click', e => { if (e.target === dlg) { if (!dlg.dataset.lock) dlg.close(); return; } const b = e.target.closest('button'); if (!b) return; if (b.dataset.close) dlg.close(); else if (onPick) onPick(b); });
const CLOSE = '<button data-close="1">Close</button>';
function tree() {
  const p = S.players[me], mine = S.cur === me && !busy && S.winner < 0, kids = t => Object.keys(TECHS).filter(k => TECHS[k].req === t);
  const cell = t => { const own = E.has(S, me, t), open = E.canResearch(S, me, t), cost = E.techCost(S, me, t), can = open && cost <= p.stars && mine; return `<button class="tc t${TECHS[t].tier} ${own ? 'own' : can ? 'can' : ''}" data-tech="${t}" ${can ? '' : 'disabled'}><b>${TECHS[t].name}</b><span>${TECHS[t].text}</span><em>${own ? 'Known' : `${cost} ${STAR}${open ? '' : ' after ' + TECHS[TECHS[t].req].name}`}</em></button>`; };
  show(`<div class="hd"><h2>Research</h2><p>${p.stars} ${STAR}</p>${CLOSE}</div><div id="tree">${Object.keys(TECHS).filter(t => TECHS[t].tier === 1).map(t => `<div class="br">${cell(t)}${kids(t).map(k => cell(k) + kids(k).map(cell).join('')).join('')}</div>`).join('')}</div>`, false, async b => { const t = b.dataset.tech; if (t && await act({ t: 'research', tech: t })) { sound('level'); toast(TECHS[t].name + ' learned'); if (dlg.open) tree(); } });
}
function askRewards() {
  if (S.cur !== me || S.winner >= 0) return; const c = E.citiesOf(S, me).find(c => c.rew.length); if (!c) return; const l = c.rew[0], r = E.rewardsFor(l);
  show(`<h2>${c.name} reaches level ${l}</h2><p>Choose how the city grows.</p><div class="two">${r.map(([k, n, t], i) => `<button data-i="${i}"><b>${k === 'giant' ? TRIBES[S.players[me].tribe].giant : n}</b><span>${t}</span></button>`).join('')}</div>`, true, b => { if (b.dataset.i) { dlg.close(); act({ t: 'reward', city: c.id, pick: +b.dataset.i }); } }, true);
}
function help() {
  show(`<div class="hd"><h2>How to play</h2></div><div class="help"><p><b>Goal.</b> ${S && S.limit ? `Have the highest score after turn ${S.limit}.` : 'Capture every rival city.'}</p><p><b>Move.</b> Tap a unit, then a white dot. Tap a red ring to attack: the red tag shows the damage you will do.</p><p><b>Claim.</b> Stand on a village, a ruin or a rival city, then claim it on your next turn.</p><p><b>Grow.</b> Tap fruit, game, fish or crops inside your border to feed the city. Each new level earns more stars and a reward.</p><p><b>Train.</b> Tap an empty city to train. Tap a tile again to switch between the unit and what it stands on.</p><p><b>Camera.</b> Drag to pan, scroll or pinch to zoom, right-drag or Q and E to turn. Tab picks the next unit, Enter ends the turn.</p></div><div class="stack"><button class="main" data-ok="1">Got it</button></div>`, true, () => { dlg.close(); if (S.turn === 1 && !sel) nextUnit(); });
}
function menu() {
  const draw = () => show(`<div class="hd"><h2>Menu</h2>${CLOSE}</div><div class="stack"><button data-m="help">How to play</button><button data-m="speed">Animation speed: ${speed === 1 ? 'normal' : speed === 2.5 ? 'fast' : 'instant'}</button><button data-m="chat">Unit chatter: ${board.chatter ? 'on' : 'off'}</button><button data-m="mute">Sound: ${muted ? 'off' : 'on'}</button><button data-m="quit">Save and leave</button></div>`, true, b => { const m = b.dataset.m; if (m === 'help') help(); else if (m === 'chat') { board.chatter = !board.chatter; put('tessera-chatter', board.chatter ? '1' : '0'); draw(); } else if (m === 'mute') { muted = !muted; put('tessera-mute', muted ? '1' : '0'); draw(); } else if (m === 'speed') { speed = speed === 1 ? 2.5 : speed === 2.5 ? 100 : 1; board.speed = speed; put('tessera-speed', speed); draw(); } else if (m === 'quit') { dlg.close(); leave(); } }); draw();
}
function leave() { if (S.winner < 0 && S.players[me].alive && S.cur === me) save(); sel = aim = null; $('panel').hidden = true; board.mark([]); epoch++; busy = false; setup(); demo(); }
function over() {
  const win = S.winner === me, rank = S.players.map(p => ({ p, n: E.score(S, p.id) })).sort((a, b) => b.n - a.n), top = Math.max(1, rank[0].n); put(KEY, null); board.viewer = -1; board.sync(); sound(win ? 'win' : 'die'); sel = aim = null; refresh();
  show(`<h2>${win ? 'The world is yours' : S.winner >= 0 ? `The ${TRIBES[S.players[S.winner].tribe].name} win` : 'Your people have fallen'}</h2><p>${win ? 'Won' : 'Lost'} on turn ${Math.min(S.turn, S.limit || 999)} as the ${TRIBES[S.players[me].tribe].name}, with ${S.players[me].kills} ${S.players[me].kills === 1 ? 'enemy' : 'enemies'} defeated.</p><div class="rank">${rank.map(({ p, n }) => `<div><span>${p.id === me ? 'You' : TRIBES[p.tribe].name}</span><i style="--c:${TRIBES[p.tribe].color};width:${100 * n / top}%">${n.toLocaleString()}</i></div>`).join('')}</div><div class="stack"><button class="main" data-m="again">Play again</button><button data-m="look">Look at the board</button><button data-m="menu">Change tribe</button></div>`, true, b => { dlg.close(); if (b.dataset.m === 'again') begin(); else if (b.dataset.m === 'menu') leave(); });
}
addEventListener('keydown', e => {
  if (!started || dlg.open || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), pan = { arrowleft: [60, 0], arrowright: [-60, 0], arrowup: [0, 60], arrowdown: [0, -60], a: [60, 0], d: [-60, 0], w: [0, 60], s: [0, -60] }[k];
  if (pan) board.pan(...pan); else if (k === 'q') board.wantYaw -= Math.PI / 4; else if (k === 'e') board.wantYaw += Math.PI / 4; else if (k === 'tab' || k === 'n') nextUnit(); else if (k === 'enter' && e.target.tagName !== 'BUTTON') endTurn(); else if (k === 't') tree(); else if (k === 'escape') { sel = aim = null; refresh(); } else return; e.preventDefault();
});
speed = +get('tessera-speed') || 1; setup();
const boot = d => { if (d && d.save) { try { return enter(E.load(d.save)); } catch (_) {} } demo(); };
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => started && S.winner < 0 ? { save: E.save(S) } : {}); if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
})();
