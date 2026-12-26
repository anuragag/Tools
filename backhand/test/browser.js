/* Drives the real page in Chromium. Run: node test/browser.js [screenshot folder] */
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2], assert = require('assert');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), url = 'file://' + path.join(__dirname, '..', 'index.html');
  const open = async (w, h, scheme = 'light') => { const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && p.errs.push(m.text())); await p.goto(url); await p.waitForSelector('html[data-ready]', { timeout: 60000 }); await p.waitForTimeout(1500); return p; };
  const snap = (p, n) => out ? p.screenshot({ path: path.join(out, n + '.png') }) : null;
  const wide = await open(1280, 800); await snap(wide, 'learn');
  assert.equal(await wide.locator('#notes span').count(), 4, 'labels at contact');
  await wide.click('#t-fix'); await wide.waitForTimeout(300); await wide.evaluate(() => { document.getElementById('play').click(); lab.seek(0); }); await wide.waitForTimeout(900); await snap(wide, 'fix');
  assert.match(await wide.textContent('#verdict h2'), /late/); await wide.click('#reset'); assert.match(await wide.textContent('.stats b'), /^In$/);
  await wide.locator('#s-path').fill('2'); assert.match(await wide.textContent('#verdict h2'), /level/);
  await wide.click('#t-time'); await wide.click('#go');
  /* swing exactly on the bounce, then clearly late */
  for (const [off, want] of [[0, g => g.good], [.06, g => g.cm > 7]]) {
    await wide.evaluate(off => new Promise(r => { const n = lab.game.log.length, f = () => { const g = lab.game; if (g.press === null && !g.done && g.clock > 0) { if (g.clock >= g.tb + off - .02) { const c = g.clock; g.clock = g.tb + off; lab.press(); g.clock = c; } } if (g.log.length > n) r(); else setTimeout(f, 4); }; f(); }), off);
    const g = await wide.evaluate(() => { const l = lab.game.log; return l[l.length - 1]; }); console.log('timing', off, g, await wide.textContent('#call')); assert(want(g)); await snap(wide, 'time' + off);
  }
  await wide.click('#t-court'); await wide.waitForTimeout(400); await snap(wide, 'court'); assert.deepEqual(wide.errs, []);
  for (const [w, h, s] of [[390, 844, 'dark'], [720, 900, 'light']]) { const p = await open(w, h, s); await snap(p, 'learn' + w); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at ' + w); await p.click('#t-fix'); await p.selectOption('#hand', 'left'); await p.waitForTimeout(1200); await p.evaluate(() => scrollTo(0, 420)); await p.waitForTimeout(300); await snap(p, 'fix' + w); assert.deepEqual(p.errs, []); }
  await b.close(); console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
