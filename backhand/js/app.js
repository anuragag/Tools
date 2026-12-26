/* Page behaviour: tabs, playback, the fault lab and the timing trainer. */
{
  const $ = id => document.getElementById(id), S = Stroke, Lz = Lessons, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), KEY = 'backhand-lab-1';
  let st = { tab: 'learn', step: 4, p: {}, fault: 'late', height: 'waist', aim: 'cross', hand: 'right', view: 'side', speed: '0.25', pace: '0.6', help: true, mix: false, sound: true, ghost: true };
  const boot = d => {
    try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private mode */ }
    if (d && d.tab) Object.assign(st, d);
    st.step = clamp(st.step | 0, 0, 5); requestAnimationFrame(() => setTimeout(start, 30));
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } window.claude?.hot?.snapshot?.(() => st); };

  let V, k, ideal, t = 0, playing = false, last = 0, dirty = 2, stopAt = null, game = null, spreadNow = null, slow = 0;
  const tab = n => st.tab === n, mirror = () => st.hand === 'left' ? -1 : 1;
  const END = () => Math.max(S.T1, Math.min(2.6, k.s.f.t));

  function rebuild() {
    k = S.build(tab('fix') ? st.p : {}, st.height, st.aim); ideal = S.build({}, st.height, st.aim);
    $('time').max = END().toFixed(2); dirty = 2; ticks();
    if (tab('fix')) { spreadNow = S.spread(st.p, st.height, st.aim); V.setDots(spreadNow.pts); result(); } else V.setDots([]);
  }
  function ticks() {
    const a = S.T0, b = END(), names = [-1.6, -.95, -.6, -.14, .02, .28];
    if (!$('ticks').childElementCount) $('ticks').innerHTML = Lz.STEPS.map((s, i) => `<button data-i="${i}">${s.name}</button>`).join('');
    /* spread the labels so neighbours never overlap; the slider itself stays to scale */
    const w = $('line').clientWidth || 400, narrow = innerWidth <= 900, gap = narrow ? 24 : 54; let x = names.map(n => (n - a) / (b - a) * w); x[0] = Math.max(x[0], narrow ? 10 : 20);
    for (let i = 1; i < 6; i++) x[i] = Math.max(x[i], x[i - 1] + gap); if (!narrow && x[3] - x[2] > gap) x[2] = Math.min(x[2], x[3] - gap);
    [...$('ticks').children].forEach((c, i) => { c.style.left = x[i] + 'px'; c.setAttribute('aria-current', tab('learn') && i === st.step); c.setAttribute('aria-label', Lz.STEPS[i].title); });
  }
  function setPlay(v) { playing = v; $('play').textContent = v ? 'Pause' : 'Play'; $('play').setAttribute('aria-label', v ? 'Pause' : 'Play'); if (v && t >= END() - .01) t = S.T0; dirty = 2; }
  function seek(x) { t = clamp(x, S.T0, END()); stopAt = null; dirty = 2; }
  function setView(v) { st.view = v; V.setView(v); views(); dirty = 2; save(); }
  function views() { $('views').innerHTML = Object.entries(VIEWS).map(([v, o]) => `<button data-v="${v}" aria-pressed="${st.view === v}">${o.label}</button>`).join(''); }

  /* ---------- learn */
  function goStep(i, move = true) { const from = t; st.step = i; const s = Lz.STEPS[i]; if (move) { setView(s.view); if (s.t > from + .02) { stopAt = s.t; setPlay(true); } else { seek(s.t); setPlay(false); } } learn(); ticks(); save(); }
  function learn() {
    $('learn').innerHTML = `<p class="lead">Six checkpoints. The player stops at each one so you can copy the position.</p><ol class="steps">${Lz.STEPS.map((s, i) => `<li><button data-i="${i}" aria-expanded="${i === st.step}">${s.title}</button>${i === st.step ? `<div class="body"><p class="cue">${s.cue}</p><dl><div><dt>Do this</dt><dd>${s.how}</dd></div><div><dt>Why it matters</dt><dd>${s.why}</dd></div><div><dt>Check yourself</dt><dd>${s.test}</dd></div></dl><div class="next">${i < 5 ? `<button class="main" data-i="${i + 1}">Next: ${Lz.STEPS[i + 1].name.toLowerCase()}</button>` : '<button class="main" data-play="1">Watch it all together</button>'}</div></div>` : ''}</li>`).join('')}</ol>`;
  }

  /* ---------- fix */
  function diagnose() {
    const p = k.p, d = [[(120 - p.turn) / 45, p.weight < 50 ? 'arm' : 'turn'], [(22 - p.contact) / 18, 'late'], [(p.contact - 22) / 16, 'early'], [(164 - p.elbow) / 32, 'elbow'], [(70 - p.chest) / 28, 'open'], [(30 - p.path) / 14, 'flat'], [(p.path - 30) / 12, 'steep'], [-p.face / 4, 'openface'], [p.face / 4, 'closed'], [p.wrist / 20, 'wrist'], [(100 - p.weight) / 60, 'weight'], [(100 - p.effort) / 28, 'soft'], [p.grip === 'continental' ? 1.6 : 0, 'grip'], [p.grip === 'extreme' ? 1.2 : 0, 'xgrip']].sort((a, b) => b[0] - a[0]);
    return d[0][0] < .45 ? 'ideal' : d[0][1];
  }
  const CALL = { in: 'In', net: 'Into the net', long: 'Long', wide: 'Wide' };
  function result() {
    const r = k.res, i = ideal.res, f = diagnose(), T = Lz.FAULTS[f], m = mirror();
    $('verdict').innerHTML = `<h2>${T.head}</h2><p>${T.does}</p><p><b>${f === 'ideal' ? 'Try this' : 'Fix'}:</b> ${T.fix}</p>`;
    const X = x => (x * m + 6.4) * 25, Y = z => (z + 14.6) * 25, C = Physics.COURT, ln = (x1, z1, x2, z2, w = 2) => `<line x1="${X(x1)}" y1="${Y(z1)}" x2="${X(x2)}" y2="${Y(z2)}" stroke="#fff" stroke-width="${w}"/>`, far = r.at && (r.at.z < -14.4 || Math.abs(r.at.x) > 6.3);
    $('result').innerHTML = `<div class="stats"><div><b>${CALL[r.call]}</b><span>this swing</span></div><div><b>${Math.round(r.kmh)} km/h</b><span>ball speed; sound swing ${Math.round(i.kmh)}</span></div><div><b>${Math.abs(Math.round(r.rpm / 50) * 50).toLocaleString()} rpm</b><span>${r.rpm < -25 ? 'backspin' : 'topspin'}; sound swing ${(Math.round(i.rpm / 50) * 50).toLocaleString()}</span></div></div>
      <svg class="map" viewBox="0 0 320 372" role="img" aria-label="Landing spots on the far side of the court. ${spreadNow.pct} of 100 swings land in."><rect width="320" height="372" fill="#a93f22"/>${ln(-C.W, -C.L, C.W, -C.L, 3)}${ln(-C.W, 0, -C.W, -C.L)}${ln(C.W, 0, C.W, -C.L)}${ln(-C.W, -C.SERVICE, C.W, -C.SERVICE)}${ln(0, 0, 0, -C.SERVICE)}<rect x="0" y="${Y(0) - 3}" width="320" height="6" fill="#211713"/>${spreadNow.pts.map(([x, z, c]) => c === 'net' ? '' : `<circle cx="${X(x).toFixed(1)}" cy="${Y(z).toFixed(1)}" r="4" fill="${c === 'in' ? '#fff' : '#211713'}" opacity=".7"/>`).join('')}${r.at && !far && r.call !== 'net' ? `<circle cx="${X(r.at.x)}" cy="${Y(r.at.z)}" r="8" fill="#d9ea3c" stroke="#211713" stroke-width="2"/>` : ''}</svg>
      <p class="cap"><b>${spreadNow.pct} in 100 land in</b> when this swing is repeated with everyday human error. ${far && r.call !== 'net' ? 'This one lands off the map.' : r.call === 'net' ? 'This one hits the net.' : 'Yellow is this swing.'}${r.call === 'net' ? '' : ` It clears the net by ${Math.max(0, r.clear).toFixed(1)} m.`}</p>`;
    $('faults').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === st.fault));
  }
  function sliders() {
    $('sliders').innerHTML = `<div class="sl"><label for="s-grip">Grip</label><select id="s-grip">${Object.entries(S.GRIPS).map(([g, o]) => `<option value="${g}">${o.label}</option>`).join('')}</select></div>` + Lz.SLIDERS.map(s => `<div class="sl" id="w-${s.k}"><label for="s-${s.k}">${s.name}<output id="o-${s.k}"></output></label><div class="tr"><i style="left:calc(8px + (100% - 16px) * ${(S.IDEAL[s.k] - s.min) / (s.max - s.min)})"></i><input type="range" id="s-${s.k}" min="${s.min}" max="${s.max}" step="${s.step}"></div><small><span>${s.ends[0]}</span><span>${s.ends[1]}</span></small></div>`).join('') + '<p class="cap" style="margin-top:12px">Blue marks show the sound setting.</p>';
    syncSliders();
  }
  function syncSliders() { const p = { ...S.IDEAL, ...st.p }; $('s-grip').value = p.grip; for (const s of Lz.SLIDERS) { $('s-' + s.k).value = p[s.k]; $('o-' + s.k).textContent = (s.k === 'face' && p.face ? (p.face > 0 ? `${p.face}° closed` : `${-p.face}° open`) : p[s.k] + s.unit); $('w-' + s.k).classList.toggle('off', Math.abs(p[s.k] - S.IDEAL[s.k]) > (s.max - s.min) * .08); } }
  function setFault(f) { st.fault = f; st.p = { ...S.FAULTS[f].set }; syncSliders(); rebuild(); t = -.62; setPlay(true); save(); }

  /* ---------- timing trainer */
  let ac; const tone = kind => {
    if (!st.sound) return; try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); const n = ac.currentTime, len = kind === 'hit' ? .11 : .09, b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) { const u = i / ac.sampleRate; d[i] = kind === 'hit' ? (Math.sin(u * 2 * Math.PI * 520) * .5 + Math.sin(u * 2 * Math.PI * 1180) * .3 + (Math.random() - .5) * .8) * Math.exp(-u * 55) : (Math.sin(u * 2 * Math.PI * 170) + (Math.random() - .5) * .5) * Math.exp(-u * 60); }
      const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = kind === 'hit' ? .5 : .3; s.buffer = b; s.connect(g).connect(ac.destination); s.start(n); } catch (e) { /* no audio */ }
  };
  function say(a, b) { $('call').innerHTML = a ? `${a}${b ? `<small>${b}</small>` : ''}` : ''; }
  function startGame() { game = { log: [], n: 0 }; $('go').textContent = 'Stop'; $('swing').hidden = false; tone('bounce'); if (!['behind', 'eyes', 'side'].includes(st.view)) setView('behind'); feed(); score(); }
  function stopGame() { if (!game) return; game = null; $('go').textContent = 'Start the ball machine'; $('swing').hidden = true; $('cue').hidden = true; say(''); rebuild(); seek(0); }
  function feed() {
    const h = st.mix ? ['low', 'waist', 'high'][Math.random() * 3 | 0] : st.height; k = S.build({}, h, st.aim);
    const fd = k.fd; Object.assign(game, { h, k0: k, clock: -.7, tc: fd.tc, tb: fd.bounce.t, tau: fd.tc - fd.bounce.t, press: null, done: false, bounced: false, hit: false, end: 0 }); say(''); dirty = 2;
  }
  function press() {
    const g = game; if (!g || g.press !== null || g.clock < 0) return; if (g.clock < g.tb - .45) { say('Wait for the bounce'); return; }
    const dt = g.clock - g.tb, vr = 16, vb = S.ballAt(g.k0.fd, g.k0.fd.zc).v[2], shift = vb * vr / (vb + vr) * dt * 100 * .45;   // cm: + is late. Players bend the swing towards the ball, so under half the error survives
    g.press = g.clock; g.dt = dt; g.from = clamp(g.clock - g.tc, S.T0, -g.tau); g.miss = shift > 38 || shift < -34; const c = S.IDEAL.contact - clamp(shift, -34, 38);
    const x = V.man.place(g.k0); k = S.build({ contact: c }, g.h, st.aim); k.bodyX = x; g.cm = shift; g.at = Math.max(k.s.b.t, g.clock + .06);
  }
  function gameTick(dt) {
    const g = game, pace = +st.pace; g.clock += dt * pace; const tb = g.clock - g.tc; let s;
    if (g.press === null) { s = Math.min(tb, -g.tau); s = Math.max(s, S.T0); if (tb > .25 && !g.done) { g.done = true; g.miss = true; g.cm = null; finish(); } }
    else if (g.clock < g.at) s = g.from * (1 - (g.clock - g.press) / (g.at - g.press)); else s = g.clock - g.at;
    if (!g.bounced && g.clock >= g.tb) { g.bounced = true; tone('bounce'); }
    if (g.press !== null && !g.hit && g.clock >= g.at) { g.hit = true; if (!g.miss) tone('hit'); }
    const land = g.miss ? .7 : Math.max(.9, k.res.at ? k.s.f.bounces[0].t + .1 : 1); if (g.hit && !g.done && g.clock - g.at > land) { g.done = true; finish(); }
    if (g.done) { g.end += dt; if (g.end > 2.3) feed(); }
    t = Math.min(s, END()); V.show(k, t, { ballT: g.clock - k.s.b.t, miss: g.miss });
  }
  function finish() {
    const g = game; let a, b; const ms = Math.round(Math.abs(g.dt || 0) / +st.pace * 1000), when = g.dt > 0 ? 'late' : 'early';
    if (g.cm === null) { a = 'No swing'; b = 'Start on the word “bounce”.'; } else if (g.miss) { a = g.cm > 0 ? 'Too late' : 'Too early'; b = `You swung ${ms} ms ${when} and missed it.`; }
    else { const good = Math.abs(g.cm) < 7; a = good ? (k.res.call === 'in' ? 'Clean' : 'Good timing') : k.res.call === 'in' ? 'In' : CALL[k.res.call]; b = good ? 'Contact was right out in front.' : `${ms} ms ${when}: contact was ${Math.round(Math.abs(g.cm))} cm ${g.cm > 0 ? 'too far back' : 'too far forward'}.`; g.good = good; }
    g.log.push({ cm: g.cm, good: g.cm !== null && !g.miss && Math.abs(g.cm) < 7, in: !g.miss && g.cm !== null && k.res.call === 'in' }); say(a, b); score();
  }
  function score() {
    const L = game ? game.log : [], q = L.slice(-12), sw = q.filter(x => x.cm !== null), avg = sw.length ? sw.reduce((a, x) => a + x.cm, 0) / sw.length : 0; let run = 0; for (let i = L.length - 1; i >= 0 && L[i].good; i--) run++;
    const tip = !sw.length ? 'Your swings will show here, from early to late.' : avg > 7 ? 'You tend to be late. Start the swing as the ball lands, not after.' : avg < -7 ? 'You tend to be early. Wait to hear the bounce.' : sw.length > 5 && q.filter(x => x.good).length / q.length > .7 ? 'Steady. Try a quicker pace, or turn off the closing ring.' : 'Centred on average. Now make it repeat.';
    $('score').innerHTML = `<div class="lane" role="img" aria-label="Timing of recent swings">${sw.map(x => `<i style="left:${50 + clamp(x.cm, -34, 34) / 34 * 47}%"></i>`).join('')}</div><div class="ends"><span>Early</span><span>In front</span><span>Late</span></div><div class="stats"><div><b>${L.filter(x => x.good).length} of ${L.length}</b><span>well timed</span></div><div><b>${L.filter(x => x.in).length}</b><span>landed in</span></div><div><b>${run}</b><span>clean in a row</span></div></div><p>${tip}</p>`;
  }

  /* ---------- on court */
  function courtTab() {
    const max = Math.max(...Lz.PLAN.map(x => x[0]));
    $('court').innerHTML = `<h2>A ${Lz.PLAN.reduce((a, x) => a + x[0], 0)}-minute session</h2><p class="lead" style="margin-top:6px">Two or three times a week. Move on when a drill feels easy, not when the clock says so.</p><ul class="plan">${Lz.PLAN.map(([m, n, d]) => `<li><h3>${n}</h3><div><i style="width:${m / max * 70}%"></i><span>${m} min</span></div><p>${d}</p></li>`).join('')}</ul>
      <h2>Film yourself</h2><p class="lead" style="margin-top:6px">Phone at hip height, side-on, in slow motion. Compare it with the Side view here.</p><ul class="look">${Lz.LOOK.map(x => `<li>${x}</li>`).join('')}</ul>
      <p>If your elbow or wrist hurts, stop and rest it. See a physio or doctor if it lasts, and have a coach check your contact point.</p>
      <h2>How real is this?</h2><p class="src" style="margin-top:6px">Ball flight, bounce and the racket’s hit are calculated with drag, spin and friction. The sound swing’s shoulder, hip and elbow angles sit within the ranges measured in skilled one-handers. How much each fault costs in speed or accuracy, the racket speed and the distances are reasonable estimates, not measurements of you.</p>
      <p class="src">Sources: <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC4306773/">Genevois and others, 2015, review of backhand studies</a>; <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC3588639/">Stępień and others, 2011, trunk and arm motion</a>; <a href="https://twu.tennis-warehouse.com/learning_center/aerodynamics2.php">Tennis Warehouse University, ball aerodynamics</a>. Body model: MakeHuman, public domain.</p>`;
  }

  /* ---------- labels on the body */
  function notes() {
    const s = tab('learn') && !playing && !stopAt ? Lz.STEPS[st.step] : null, box = $('notes'), show = s && Math.abs(t - s.t) < .03 && st.view === s.view;
    if (!show) { if (box.childElementCount) { box.innerHTML = ''; $('leads').innerHTML = ''; } return; }
    const m = V.man, rk = V.rk, at = { throat: rk.grip.clone().addScaledVector(rk.a, .2), racket: rk.grip.clone().addScaledVector(rk.a, .5), butt: rk.grip.clone().addScaledVector(rk.a, -.05), ball: V.ball.position, knee_r: m.p.calf_r, knee_l: m.p.calf_l, shoulder_r: m.p.upperarm_r, elbow_r: m.p.lowerarm_r, hand_l: m.p.hand_l, foot_r: m.p.foot_r, chest: m.p.spine_03, head: m.p.head.clone().add(new THREE.Vector3(0, .1, 0)) };
    const W = $('stage').clientWidth, H = $('stage').clientHeight, q = W < 560 ? .72 : 1.25; let L = '';
    if (box.dataset.s !== s.id || !box.childElementCount) { box.innerHTML = s.notes.map(n => `<span>${n[1]}</span>`).join(''); box.dataset.s = s.id; }
    s.notes.forEach((n, i) => { const p = V.project(at[n[0]]), e = box.children[i]; if (!p) { e.style.opacity = 0; return; } const w = e.offsetWidth / 2 + 8, h = e.offsetHeight / 2, x = p[0] * W, y = p[1] * H, lx = clamp(x + n[2] * q * mirror(), w, W - w), ly = clamp(y + n[3] * q, 66 + h, H - 90 - h); e.style.opacity = 1; e.style.left = lx + 'px'; e.style.top = ly + 'px'; L += `<line x1="${x}" y1="${y}" x2="${lx}" y2="${ly}"/><circle cx="${x}" cy="${y}" r="4"/>`; });
    $('leads').innerHTML = L;
  }
  function ring() {
    const g = game, c = $('cue'); if (!g || !st.help || g.press !== null || g.clock < g.tb - .6 || g.clock > g.tb + .12) { c.hidden = true; return; }
    const p = V.project(V.ball.position); if (!p) { c.hidden = true; return; } const left = Math.max(0, g.tb - g.clock), r = 30 + left * 260; c.hidden = false; c.classList.toggle('on', left < .05); Object.assign(c.style, { width: r + 'px', height: r + 'px', left: p[0] * 100 + '%', top: p[1] * 100 + '%' });
  }

  /* ---------- frame loop */
  let camKey = '';
  function frame(now) {
    requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now; if (document.hidden) return;
    if (game) { gameTick(dt); dirty = 2; }
    else {
      if (playing) { t += dt * +st.speed * (t > .5 ? 1.6 : 1); if (stopAt !== null && t >= stopAt) { t = stopAt; stopAt = null; setPlay(false); } else if (t >= END()) { t = tab('fix') ? -.62 : S.T0; } dirty = 2; }
      if (dirty) V.show(k, t);
    }
    if (dirty) $('time').value = t;
    V.resize(); V.camera(dt); const c = V.eye.toArray().concat(V.aim.toArray()).map(x => x.toFixed(4)).join() + V.fov.toFixed(2) + V.sz + V.side;
    if (!dirty && c === camKey) return; camKey = c;
    V.aids({ trail: !tab('time'), balls: true, ghost: tab('fix') && st.ghost && !game && st.view !== 'flight' ? ideal : null, miss: game && game.miss });
    V.render(); notes(); ring(); dirty = Math.max(0, dirty - 1);
    /* slow device: lower the resolution, then the shadows */
    if (playing || game) { slow = raw > .034 ? slow + 1 : Math.max(0, slow - 1); if (slow > 40) { slow = 0; if (V.dpr > 1) V.dpr = Math.max(1, V.dpr - .5); else if (V.sun.shadow.mapSize.x > 1024) { V.sun.shadow.mapSize.set(1024, 1024); V.sun.shadow.map?.dispose(); V.sun.shadow.map = null; } else if (V.dpr > .7) V.dpr = .7; } }
  }

  function setTab(n, first) {
    if (game) stopGame(); st.tab = n; for (const b of document.querySelectorAll('nav button')) { const on = b.dataset.tab === n; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(b.dataset.tab === 'time' ? 'time-tab' : b.dataset.tab).hidden = !on; }
    $('bar').hidden = n === 'time'; if (!first && innerWidth > 900) $('panel').scrollTop = 0; setPlay(false); stopAt = null;
    rebuild(); if (n === 'learn') { learn(); goStepAt(); } else if (n === 'fix') { setView(['side', 'top', 'front', 'behind', 'flight'].includes(st.view) ? st.view : 'side'); seek(0); if (!first) { t = -.62; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setPlay(true); } } else if (n === 'time') { setView('behind'); seek(-.6); score(); } else seek(0);
    say(''); save();
  }
  function goStepAt() { const s = Lz.STEPS[st.step]; setView(s.view); seek(s.t); }

  function start() {
    try { V = new View($('c')); } catch (e) { $('wait').textContent = 'This browser could not start 3D graphics (WebGL). Try another browser or turn on hardware acceleration.'; console.error(e); return; }
    $('wait').remove(); $('faults').innerHTML = Object.entries(S.FAULTS).map(([f, o]) => `<button data-f="${f}">${o.label}</button>`).join('');
    for (const i of ['height', 'aim', 'hand', 'speed', 'pace']) $(i).value = st[i]; for (const i of ['help', 'mix', 'sound', 'ghost']) $(i).checked = st[i];
    V.lefty = st.hand === 'left'; if (st.fault && !Object.keys(st.p).length) st.p = { ...S.FAULTS[st.fault].set }; sliders(); courtTab(); views(); setTab(st.tab, true);
    document.querySelector('nav').addEventListener('click', e => e.target.dataset.tab && setTab(e.target.dataset.tab));
    document.querySelector('nav').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.stopPropagation(); const b = [...document.querySelectorAll('nav button')], n = b[(b.indexOf(e.target) + d + 4) % 4]; n.focus(); setTab(n.dataset.tab); });
    $('views').addEventListener('click', e => e.target.dataset.v && setView(e.target.dataset.v));
    $('ticks').addEventListener('click', e => { const i = e.target.dataset.i; if (i === undefined) return; if (tab('learn')) { st.step = +i; learn(); goStepAt(); ticks(); save(); } else seek(Lz.STEPS[i].t); setPlay(false); });
    $('learn').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.play) { t = S.T0; stopAt = null; setView('flight'); st.speed = '0.5'; $('speed').value = '0.5'; setPlay(true); save(); } else goStep(+b.dataset.i); });
    $('play').onclick = () => { stopAt = null; setPlay(!playing); }; $('time').oninput = e => { setPlay(false); seek(+e.target.value); };
    $('speed').onchange = e => { st.speed = e.target.value; save(); }; $('pace').onchange = e => { st.pace = e.target.value; save(); };
    for (const i of ['height', 'aim']) $(i).onchange = e => { st[i] = e.target.value; save(); if (game) { feed(); } else { const keep = t; rebuild(); seek(keep); } };
    $('hand').onchange = e => { st.hand = e.target.value; V.lefty = st.hand === 'left'; save(); if (tab('fix')) result(); dirty = 2; };
    for (const i of ['help', 'mix', 'sound', 'ghost']) $(i).onchange = e => { st[i] = e.target.checked; save(); dirty = 2; };
    $('faults').addEventListener('click', e => e.target.dataset.f && setFault(e.target.dataset.f)); $('reset').onclick = () => setFault('ideal');
    $('sliders').addEventListener('input', e => { const i = e.target.id.slice(2); st.p = { ...st.p, [i]: i === 'grip' ? e.target.value : +e.target.value }; st.fault = ''; syncSliders(); const keep = t; rebuild(); if (!playing) seek(keep); save(); });
    $('go').onclick = () => game ? stopGame() : startGame(); $('swing').addEventListener('pointerdown', e => { e.preventDefault(); press(); }); $('swing').onclick = e => { if (e.detail === 0) press(); }; $('c').addEventListener('pointerdown', () => game && press());
    addEventListener('keydown', e => { const f = e.target.tagName, typing = f === 'SELECT' || f === 'INPUT' && e.target.type !== 'checkbox'; if (e.code === 'Space' && game && e.target.id !== 'go') { e.preventDefault(); if (!e.repeat) press(); } else if (e.code === 'Space' && !typing && f !== 'BUTTON' && !tab('time')) { e.preventDefault(); $('play').click(); } else if (!typing && !game && /^Arrow(Left|Right)$/.test(e.key)) { setPlay(false); seek(t + (e.key === 'ArrowRight' ? .01 : -.01)); } });
    addEventListener('resize', () => { ticks(); dirty = 2; }); $('c').addEventListener('webglcontextrestored', () => { dirty = 2; });
    last = performance.now(); requestAnimationFrame(frame); root_ready();
  }
  const root_ready = () => { document.documentElement.dataset.ready = '1'; window.lab = { get st() { return st; }, get game() { return game; }, get k() { return k; }, press, seek, get t() { return t; }, V }; };
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
}
