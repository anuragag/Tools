/* Drives the real page with real clicks.  node test/browser.js [screenshot dir]   (needs Playwright with Chromium) */
'use strict';
const { chromium } = require('playwright'), path = require('path'), A = require('node:assert/strict'), dir = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1100, height: 760 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { localStorage.setItem('tessera-speed', '2.5'); });
  const shot = n => dir && p.screenshot({ path: path.join(dir, n + '.png') }), idle = () => p.waitForFunction(() => !tessera.busy, null, { timeout: 30000 });
  const click = async pos => { const c = await p.evaluate(i => { const B = tessera.board; B.centre(i, true); B.frame(0, 0); const q = B.project(i, .02); return [q.x, q.y]; }, pos); await p.mouse.click(...c); await p.waitForTimeout(120); };
  // over http, as when hosted: headless Chromium can lose file:// storage on a reload when the machine is busy
  const root = path.resolve(__dirname, '..'), web = require('http').createServer((q, r) => { const f = path.join(root, path.normalize(new URL(q.url, 'http://x').pathname)); require('fs').readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0, '127.0.0.1'); await new Promise(r => web.on('listening', r));
  await p.goto(`http://127.0.0.1:${web.address().port}/index.html`); await p.waitForTimeout(1500);
  await p.click('#t-ember'); await p.click('[data-o=level][data-v=hard]'); await p.click('#start'); await p.click('[data-ok]'); await p.waitForTimeout(600);
  // move the first unit by clicking a neighbouring field, then train in the empty city
  const mv = await p.evaluate(() => { const s = tessera.state, u = s.units.find(u => u.p === 0); return { id: u.id, city: u.pos, to: [...Engine.reach(s, u).keys()][0] }; });
  await click(mv.to); await idle(); A.equal(await p.evaluate(i => Engine.byId(tessera.state, i).pos, mv.id), mv.to, 'clicked move');
  await click(mv.city); await p.click('[data-train=warrior]'); await idle(); A.equal(await p.evaluate(() => tessera.state.units.filter(u => u.p === 0).length), 2, 'clicked train');
  await p.click('#bEnd'); await p.waitForTimeout(200); await idle(); A.equal(await p.evaluate(() => tessera.state.turn), 2, 'rivals took their turns');
  await p.reload(); await p.waitForTimeout(900); await p.click('#resume'); await p.waitForTimeout(500); A.equal(await p.evaluate(() => tessera.state.turn), 2, 'resumed');
  // stage a fight: enemy next to a unit, forest beside the enemy
  const st = await p.evaluate(i => { const s = tessera.state, u = Engine.byId(s, i), foe = s.units.find(v => v.p === 1), at = Engine.neighbours(s.size)[u.pos].find(j => !s.uat[j] && s.cat[j] < 0 && !s.site[j]), wood = Engine.neighbours(s.size)[at].find(j => !s.uat[j] && s.cat[j] < 0 && !s.site[j] && Engine.dist(s.size, j, u.pos) <= 2); s.uat[foe.pos] = null; foe.pos = at; s.uat[at] = foe; s.ter[at] = 0; s.ter[wood] = 1; s.bld[wood] = ''; s.players[0].stars = 20; for (const j of Engine.within(s.size, at, 2)) s.players[0].seen[j] = 1; u.moved = u.acted = 0; tessera.board.sync(); return { u: u.pos, at, wood, id: u.id, foe: foe.id }; }, mv.id);
  await click(st.u); await p.waitForTimeout(400); await shot('fight'); A.equal(await p.locator('.hp b').count() > 0, true, 'damage forecast shown'); await click(st.at); await idle(); A.ok(await p.evaluate(i => { const e = Engine.byId(tessera.state, i); return !e || e.hp < e.max; }, st.foe), 'clicked attack');
  await p.click('#bPower'); await p.waitForTimeout(300); await shot('aim'); await click(st.wood); await idle(); A.equal(await p.evaluate(i => tessera.state.ter[i], st.wood), 0, 'aimed power');
  await p.click('#bTech'); await p.click('.tc.can >> nth=0'); A.equal(await p.locator('.tk.hit').count(), 1, 'the wheel points at its skill'); await p.click('[data-learn] >> nth=0'); await idle(); await p.waitForTimeout(200); await p.click('[data-close]');
  // finish: hand every rival city over but one, then capture it
  await p.evaluate(() => { const s = tessera.state, c = s.cities.find(c => c.p === 1); s.cities.forEach(k => { if (k.p > 1) k.p = 0; }); s.players.slice(2).forEach(q => q.alive = false); s.units.filter(v => v.p > 1).forEach(v => { s.uat[v.pos] = null; }); s.units = s.units.filter(v => v.p < 2); s.cities.forEach(k => { if (k.p === 1 && k !== c) k.p = 0; }); const o = s.uat[c.pos]; if (o) s.units.splice(s.units.indexOf(o), 1); const u = s.units.find(v => v.p === 0); s.uat[u.pos] = null; u.pos = c.pos; s.uat[c.pos] = u; u.arr = 0; u.moved = u.acted = 0; Engine.within(s.size, c.pos, 1).forEach(j => s.players[0].seen[j] = 1); tessera.board.sync(); return tessera.do({ t: 'capture', u: u.id }); });
  await p.waitForTimeout(500); await shot('over'); A.match(await p.textContent('#dlg h2'), /world is yours/); await p.click('[data-m=menu]'); await p.waitForTimeout(600); A.equal(await p.isHidden('#resume'), true, 'finished game is not resumable');
  A.deepEqual(errs, []); console.log('browser test passed'); await b.close(); web.close();
})().catch(e => { console.error(e); process.exit(1); });
