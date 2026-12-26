/* =====================================================================
   Dust Devil MX
   Part 4: Levels mode. Twelve races in three cups that get harder as you
   go: flat track, motocross, hare scramble, desert time trial, supercross
   and street racing. Beat a level's goal to open the next one. Coins,
   three big gold coins, nitro cans and big jumps add to the score, and each
   level gives up to three stars (goal, score, all three big gold coins).

   How it plugs in: LV (declared in part 1) is the level being ridden, or
   null. While it is set the game runs a normal race ('race' mode) on the
   level's track, and calls in here at fixed moments:
     resetRace  -> levelPrepBikes() then levelReset()
     update     -> levelTick(dt)
     showResults-> levelResults()
     showMenu   -> levelExit()
   With LV null none of this runs, so Race and Free roam play exactly as before.
   Level progress is saved per rider in R().lv = { <level id>: { s: [goal, score, gold], best, plays } }.
   ===================================================================== */

/* ---------- the levels ----------
   goal: place (finish in the top n), hare (finish ahead of the Hare, who starts lead x one lap ahead),
   time (beat t seconds riding alone).
   skill: multiplies each rival's skill (they already vary from 0.9 to 1), so higher is harder.
   time targets come from tests/t_levels.py --tune (the autopilot's time, a little slower in the Rookie Cup). */
const LV_TYPES = {
  flat: { icon: '🏁', name: 'Flat track' },
  mx: { icon: '⛰️', name: 'Motocross' },
  hare: { icon: '🐇', name: 'Hare scramble' },
  time: { icon: '⏱️', name: 'Time trial' },
  sx: { icon: '🏟️', name: 'Supercross' },
  street: { icon: '🏙️', name: 'Street race' }
};
const LV_CUPS = ['Rookie Cup', 'Pro Cup', 'Champion Cup'];
const LEVELS = [
  { id: '1', cup: 0, name: 'Fair Day', type: 'flat', track: 'oval', laps: 3, riders: 4, skill: 0.84, goal: { k: 'place', n: 3 } },
  { id: '2', cup: 0, name: 'First Motocross', type: 'mx', track: 'pine', laps: 2, riders: 6, skill: 0.86, goal: { k: 'place', n: 3 } },
  { id: '3', cup: 0, name: 'Catch the Hare', type: 'hare', track: 'hollow', laps: 2, riders: 2, skill: 0.84, lead: 0.05, goal: { k: 'hare' } },
  { id: '4', cup: 0, name: 'Desert Dash', type: 'time', track: 'gulch', laps: 2, riders: 1, goal: { k: 'time', t: 52 } },
  { id: '5', cup: 1, name: 'Oval Showdown', type: 'flat', track: 'oval', laps: 4, riders: 6, skill: 0.94, goal: { k: 'place', n: 2 } },
  { id: '6', cup: 1, name: 'Stadium Lights', type: 'sx', track: 'arena', laps: 3, riders: 6, skill: 0.94, goal: { k: 'place', n: 2 } },
  { id: '7', cup: 1, name: 'Hare Hunt', type: 'hare', track: 'hollow', laps: 2, riders: 2, skill: 0.92, lead: 0.09, goal: { k: 'hare' } },
  { id: '8', cup: 1, name: 'City Streets', type: 'street', track: 'town', laps: 2, riders: 6, skill: 0.94, goal: { k: 'place', n: 2 } },
  { id: '9', cup: 2, name: 'Pine Time Trial', type: 'time', track: 'pine', laps: 2, riders: 1, speed: 'fast', goal: { k: 'time', t: 45 } },
  { id: '10', cup: 2, name: 'Gulch Grand Prix', type: 'mx', track: 'gulch', laps: 3, riders: 6, skill: 0.96, speed: 'fast', goal: { k: 'place', n: 1 } },
  { id: '11', cup: 2, name: 'Supercross Final', type: 'sx', track: 'arena', laps: 4, riders: 6, skill: 0.98, speed: 'fast', goal: { k: 'place', n: 1 } },
  { id: '12', cup: 2, name: 'Bay City Crown', type: 'street', track: 'town', laps: 3, riders: 6, skill: 1, speed: 'fast', goal: { k: 'place', n: 1 } }
];
const LV_PTS = { coin: 10, gold: 100, can: 25 };
const LV_PLACE_BONUS = [1000, 700, 500, 300, 200, 100];
const LV_NO_VEH = ['ufo', 'car'];   // the UFO and the Golden Bolt would skip the challenge: those levels use the dirt bike

const lvTrackIdx = L => ALL_TRACKS.findIndex(t => t.id === L.track);
const lvRec = id => { const r = R(); r.lv = r.lv || {}; return r.lv[id] || { s: [0, 0, 0], best: 0, plays: 0 }; };
const lvBeaten = id => !!lvRec(id).s[0];
const lvOpen = i => i === 0 || lvBeaten(LEVELS[i - 1].id);
const lvStarCount = () => LEVELS.reduce((n, L) => n + lvRec(L.id).s.reduce((a, b) => a + (b ? 1 : 0), 0), 0);
const starText = s => s.map(v => v ? '★' : '☆').join('');
function goalText(L) {
  const g = L.goal;
  if (g.k === 'place') return g.n === 1 ? 'Win the race' : 'Finish in the top ' + g.n;
  if (g.k === 'hare') return 'Catch the Hare and finish ahead of it';
  return 'Beat ' + fmt(g.t) + ' riding alone';
}

/* ---------- run state for the level being ridden ---------- */
const lv = { score: 0, coins: 0, gold: 0, cans: 0, air: 0, airPts: 0, airT: 0, coinsTotal: 0, target: 0, hudT: 0, cans3d: null, canList: [] };
let lvPrev = null;   // the menu's map and vehicle, put back when the level ends
let lvPick = 0;      // the level highlighted on the level map

// rivals for this level (called by resetRace before the name tags are made)
function levelPrepBikes() {
  for (const b of bikes) if (b.ai) b.skill = SKILL[b.id] * (LV.skill || 1);
  if (LV.goal.k === 'hare' && bikes[1]) {
    const h = bikes[1];
    h.name = 'The Hare'; h.color = '#f4efe6'; h.shirt = '#8a5a32'; h.lane = 0;
    skipAhead(h, Math.round(LV.lead * N));
  }
}

// the level's pickups: coins along the racing line, three big gold coins and nitro cans (called by resetRace)
function levelReset() {
  LAPS = LV.laps;
  Object.assign(lv, { score: 0, coins: 0, gold: 0, cans: 0, air: 0, airPts: 0, airT: 0, hudT: 0 });
  let seed = (+LV.id) * 977 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [], at = (k, lat) => { const i = mod(k), c = center[i]; return { x: c.x + nor[i].x * lat, y: c.y + nor[i].y * lat }; };
  // coin rows: 4 coins each, weaving from side to side so you have to steer for them
  const step = Math.max(30, Math.floor(N / 26)), ph = rnd() * 6;
  for (let k = 70; k < N - 30; k += step) {
    const lat = 46 * Math.sin(k * 0.011 + ph);
    for (let q = 0; q < 4; q++) { const p = at(k + q * 4, lat); list.push({ ...p, z: terrainAt(p.x, p.y) + 16, val: 1 }); }
  }
  lv.coinsTotal = list.length;
  // big gold coins: one high over a jump (if the track has one), the others out near the edges of the track
  const big = jumps.filter(f => !f.straight && f.type !== 'whoops');
  const spots = [[0.3, 55], [0.55, -55], [0.8, -55]];
  if (big.length) {
    const f = big.reduce((a, b) => Math.abs(b.idx / N - 0.55) < Math.abs(a.idx / N - 0.55) ? b : a);
    const q = jumpPoint(f, f.type === 'table' ? 150 : 190, 0);
    list.push({ x: q.x, y: q.y, z: baseH(q.x, q.y) + f.H + 34, val: 5, gold: true, mega: true });
    spots.splice(1, 1);
  }
  // ground ones sit on the straightest nearby stretch that isn't a jump, so a fast bike can steer to the
  // edge for them instead of flying over them or sliding wide through a bend
  const onJump = k => jumps.some(f => !f.straight && f.type !== 'whoops' && mod(k - f.idx + 12) < f.span + 70);   // whoops don't launch you
  const bend = k => Math.max(Math.abs(curv[mod(k - 12)]), Math.abs(curv[mod(k - 6)]), Math.abs(curv[k]));
  for (const [fr, lat] of spots) {
    let k = Math.floor(fr * N), bk = k, bc = Infinity;
    for (let o = -150; o <= 150; o += 3) { const kk = mod(k + o); if (onJump(kk)) continue; const c = bend(kk) + Math.abs(o) * 0.0002; if (c < bc) { bc = c; bk = kk; } }
    k = bk;
    const p = at(k, lat); list.push({ ...p, z: terrainAt(p.x, p.y) + 24, val: 5, gold: true, mega: true });
  }
  coins = list.map(c => ({ ...c, alive: true, ox: c.x, oy: c.y, oz: c.z }));
  if (coinMesh) scene.remove(coinMesh);
  coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, Math.max(1, coins.length)); coinMesh.count = coins.length; coinMesh.frustumCulled = false;
  scene.add(coinMesh);
  // nitro cans in the middle of the track; each comes back 8 seconds after you grab it
  removeCans();
  lv.cans3d = new THREE.Group(); scene.add(lv.cans3d);
  const canGeo = new THREE.CylinderGeometry(7, 7, 18, 14).translate(0, 9, 0), bandGeo = new THREE.CylinderGeometry(7.4, 7.4, 4, 14).translate(0, 11, 0);
  const red = lam('#d62828'), white = lam('#f4efe6');
  lv.canList = [0.16, 0.45, 0.7].map(fr => {
    const p = at(Math.floor(fr * N) + 20, 0), z = terrainAt(p.x, p.y) + 4, g = new THREE.Group();
    g.add(new THREE.Mesh(canGeo, red), new THREE.Mesh(bandGeo, white)); g.position.set(p.x, z, p.y); lv.cans3d.add(g);
    return { ...p, z, alive: true, t: 0, m: g };
  });
  // the score for the second star: the finish bonus for the goal, most of the coins and one big gold coin
  lv.target = 1000 + Math.round(lv.coinsTotal * LV_PTS.coin * 0.7 / 50) * 50 + LV_PTS.gold;
  $('lvScore').textContent = '0';
}
function removeCans() {
  if (!lv.cans3d) return;
  scene.remove(lv.cans3d);
  lv.cans3d.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  lv.cans3d = null; lv.canList = [];
}

function lvAdd(pts) { lv.score += pts; $('lvScore').textContent = lv.score; }
function levelTick(dt) {
  const p = player;
  if (state === 'race' && !p.fin) {
    const rr = 24 + p.veh.rad * p.scale, pz = p.gy + 14 * p.scale;
    for (const c of coins) {
      if (!c.alive) continue;
      const dx = p.x - c.x, dy = p.y - c.y, dz = pz - c.z, R_ = c.gold ? rr + 14 : rr;
      if (dx * dx + dy * dy < R_ * R_ && Math.abs(dz) < (c.gold ? 60 : 40 + 14 * p.scale)) {
        c.alive = false; R().bank += c.val; writeSave();
        for (let i = 0; i < (c.gold ? 30 : 6); i++) puff(c.x, c.y, (Math.random() - .5) * 120, (Math.random() - .5) * 120, 3, .5, 4, c.z - 6);
        if (c.gold) { lv.gold++; lvAdd(LV_PTS.gold); sfx('mega'); toast('Big gold coin!', lv.gold + ' of 3 found  ·  +' + LV_PTS.gold); }
        else { lv.coins++; lvAdd(LV_PTS.coin); sfx('coin'); }
      }
    }
    for (const c of lv.canList) {
      if (!c.alive) { c.t -= dt; if (c.t <= 0) { c.alive = true; c.m.visible = true; } continue; }
      const dx = p.x - c.x, dy = p.y - c.y;
      if (dx * dx + dy * dy < (rr + 6) * (rr + 6) && Math.abs(pz - c.z - 9) < 50) {
        c.alive = false; c.m.visible = false; c.t = 8;
        p.nitro = Math.min(100, p.nitro + 50); lv.cans++; lvAdd(LV_PTS.can); sfx('got'); toast('Nitro can!', 'Boost refilled  ·  +' + LV_PTS.can, 1.6);
      }
    }
    // big air: 10 points for every tenth of a second over 0.7 s off the ground
    if (p.air > 0) lv.airT += dt;
    else if (lv.airT > 0) {
      if (lv.airT >= 0.7) { const pts = Math.round(lv.airT * 10) * 10; lv.air++; lv.airPts += pts; lvAdd(pts); toast('Big air!', lv.airT.toFixed(1) + ' seconds  ·  +' + pts, 1.6); }
      lv.airT = 0;
    }
  }
  for (const c of lv.canList) if (c.alive) c.m.rotation.y = time * 2;
  if ((lv.hudT -= dt) <= 0) { lv.hudT = 0.25; lvHudText(); }
}
// the goal line under the race stats, with live progress for the Hare and the time trial
function lvHudText() {
  const el = $('lvHud'); if (!el || !LV) return;
  let t = 'Goal: ' + goalText(LV);
  if (LV.goal.k === 'hare' && bikes[1]) t = player.prog > bikes[1].prog ? 'You passed the Hare! Stay ahead' : 'Catch the Hare: ' + Math.max(1, Math.round((bikes[1].prog - player.prog) * SP / 40)) + ' bike lengths ahead';
  if (LV.goal.k === 'time' && state === 'race') t = 'Beat ' + fmt(LV.goal.t) + (raceTime > LV.goal.t ? ' · keep going!' : '');
  el.textContent = t + '  ·  Gold ' + lv.gold + '/3';
  placeLvHud();
}
function placeLvHud() {
  const st = document.querySelector('.stats.raceonly'), el = $('lvHud');
  if (!st || !el || el.hidden) return;
  if (hudFree.active) { el.style.left = 'max(8px, env(safe-area-inset-left, 0px))'; el.style.top = Math.round(hudFree.top) + 'px'; return; }
  const r = st.getBoundingClientRect();
  el.style.left = Math.round(r.left) + 'px'; el.style.top = Math.round(r.bottom + 8) + 'px';
}
addEventListener('resize', () => setTimeout(placeLvHud, 50));
// called by startRace once the level is set up
function levelIntro() {
  $('lvHud').hidden = false; lvHudText();
  setTimeout(() => { if (LV && state === 'countdown') toast('Level ' + LV.id + ': ' + LV.name, goalText(LV), 3); }, 200);
}

/* ---------- finishing a level ---------- */
function levelResults() {
  const rk = ranking(), pos = rk.indexOf(player) + 1, g = LV.goal, L = LV;
  let met, bonus, bonusName;
  if (g.k === 'place') { met = pos <= g.n; bonus = LV_PLACE_BONUS[pos - 1] || 100; bonusName = 'Finish bonus (' + ord(pos) + ')'; }
  else if (g.k === 'hare') { const h = bikes[1]; met = !h.fin || player.ft < h.ft; bonus = met ? 1000 : 300; bonusName = met ? 'Caught the Hare' : 'Finish bonus'; }
  else { met = player.ft <= g.t; bonus = met ? 1000 + Math.min(1000, Math.round((g.t - player.ft) * 100)) : 300; bonusName = met ? 'Beat the clock' : 'Finish bonus'; }
  lv.score += bonus;
  const stars = [met, met && lv.score >= lv.target, met && lv.gold === 3].map(v => v ? 1 : 0);
  const r = R(); r.lv = r.lv || {};
  const old = lvRec(L.id), first = met && !old.s[0];
  r.lv[L.id] = { s: old.s.map((v, k) => v || stars[k] ? 1 : 0), best: Math.max(old.best || 0, lv.score), plays: (old.plays || 0) + 1 };
  writeSave();
  const nextI = L.i + 1, last = nextI >= LEVELS.length;
  $('rtitle').textContent = met ? (last ? 'Champion!' : 'Level ' + L.id + ' complete!') : 'So close!';
  const how = g.k === 'time' ? 'Your time ' + fmt(player.ft) + '.' : g.k === 'hare' ? (met ? 'You beat the Hare.' : 'The Hare got there first.') + ' Your time ' + fmt(player.ft) + '.' : 'You finished ' + ord(pos) + ' in ' + fmt(player.ft) + '.';
  $('rsub').textContent = how + ' Goal: ' + goalText(L) + '.' + (met ? (first && !last ? ' Level ' + LEVELS[nextI].id + ' is open!' : '') + (last && first ? ' You beat every level!' : '') : ' Try again!');
  const row = (a, b) => '<tr><td></td><td>' + a + '</td><td>' + b + '</td></tr>';
  $('rtable').innerHTML = row('Coins: ' + lv.coins + ' of ' + lv.coinsTotal, lv.coins * LV_PTS.coin) + row('Big gold coins: ' + lv.gold + ' of 3', lv.gold * LV_PTS.gold) +
    row('Nitro cans: ' + lv.cans, lv.cans * LV_PTS.can) + row('Big air: ' + lv.air + (lv.air === 1 ? ' jump' : ' jumps'), lv.airPts) + row(bonusName, bonus) +
    '<tr class="me"><td></td><td>Score' + (lv.score >= (old.best || 0) && old.plays ? ' (new best!)' : '') + '</td><td>' + lv.score + '</td></tr>';
  const st = $('lvStars'); st.hidden = false;
  st.innerHTML = starText(stars) + '<small>' + (met ? 'Goal done' : 'Goal not done yet') + '  ·  Score ' + lv.target + '  ·  All 3 big gold coins</small>';
  $('rOnline').hidden = true; $('chBtn').hidden = true;
  $('lvNext').hidden = !(met && !last); $('lvMapB').hidden = false; $('again').textContent = 'Try again';
  $('lvHud').hidden = true;
  $('results').hidden = false;
  (met && !last ? $('lvNext') : $('again')).focus();
}

/* ---------- starting and leaving a level ---------- */
function startLevel(i) {
  if (!LEVELS[i] || !lvOpen(i)) return;
  if (!lvPrev) lvPrev = { track: trackIdx, veh: vehIdx };
  if (LV_NO_VEH.includes(VEHICLES[vehIdx].id)) vehIdx = 0;
  LV = { ...LEVELS[i], i, speed: LEVELS[i].speed || 'regular' };
  lvPick = i;
  $('levels').hidden = true; $('results').hidden = true;
  mode = 'race';
  const ti = lvTrackIdx(LV);
  if (ti !== trackIdx) loadTrack(ti);
  startRace();
}
function levelExit() {
  LV = null;
  removeCans();
  document.body.dataset.level = ''; $('lvHud').hidden = true; $('lvStars').hidden = true;
  if (lvPrev) {
    vehIdx = lvPrev.veh; markVehicle();
    if (trackIdx !== lvPrev.track) loadTrack(lvPrev.track);
    lvPrev = null;
  }
  LAPS = ALL_TRACKS[trackIdx].laps;
  markTrack();
}

/* ---------- the level map ---------- */
function openLevelMap() {
  if (state !== 'menu') return;
  if (!lvOpen(lvPick)) lvPick = 0;
  const firstNew = LEVELS.findIndex((L, i) => lvOpen(i) && !lvBeaten(L.id));
  if (!lvRec(LEVELS[lvPick].id).plays && firstNew >= 0) lvPick = firstNew;
  const grid = $('lvGrid'); grid.innerHTML = '';
  LV_CUPS.forEach((cup, ci) => {
    const box = document.createElement('div'); box.className = 'lvcup';
    const lab = document.createElement('div'); lab.className = 'maplabel'; lab.textContent = cup + (ci === 2 ? ' · Fast speed' : '');
    const row = document.createElement('div'); row.className = 'lvrow'; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', cup);
    LEVELS.forEach((L, i) => {
      if (L.cup !== ci) return;
      const open = lvOpen(i), ty = LV_TYPES[L.type], b = document.createElement('button');
      b.type = 'button'; b.className = 'lvt'; b.setAttribute('role', 'radio'); b.dataset.i = i; b.disabled = !open;
      b.dataset.tip = open ? 'Level ' + L.id + ': ' + L.name + '. ' + goalText(L) : 'Beat level ' + LEVELS[i - 1].id + ' to open this one';
      b.innerHTML = '<b>' + L.id + '<span class="ic" aria-hidden="true">' + (open ? ty.icon : '🔒') + '</span></b><small>' + escapeHtml(L.name) + '</small><small>' + ty.name + '</small><em>' + starText(lvRec(L.id).s) + '</em>';
      b.addEventListener('click', () => pickLevel(i));
      b.addEventListener('dblclick', () => startLevel(i));
      row.appendChild(b);
    });
    box.append(lab, row); grid.appendChild(box);
  });
  $('lvTotal').textContent = save.cur + ' has ' + lvStarCount() + ' of ' + LEVELS.length * 3 + ' stars. Beat a level to open the next one.';
  pickLevel(lvPick);
  $('menu').hidden = true;   // the map takes the menu's place until you start a level or go back
  $('levels').hidden = false; $('levels').querySelector('.card').scrollTop = 0;
  $('lvGo').focus({ preventScroll: true });
}
function pickLevel(i) {
  if (!lvOpen(i)) return;
  lvPick = i;
  const L = LEVELS[i], ty = LV_TYPES[L.type], rec = lvRec(L.id), trk = ALL_TRACKS[lvTrackIdx(L)];
  document.querySelectorAll('.lvt').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.i === i)));
  const rivals = L.goal.k === 'time' ? 'Just you and the clock' : L.goal.k === 'hare' ? 'The Hare starts ahead of you' : (L.riders - 1) + ' rivals';
  const veh = LV_NO_VEH.includes(VEHICLES[vehIdx].id) ? 'Dirt bike (the UFO and the Golden Bolt sit this one out)' : VEHICLES[vehIdx].name;
  $('lvInfo').innerHTML = '<b>' + ty.icon + ' Level ' + L.id + ': ' + escapeHtml(L.name) + '</b>' + ty.name + ' on ' + escapeHtml(trk.name) + '. ' +
    L.laps + ' laps, ' + rivals + ', ' + SPEEDS[L.speed || 'regular'].name + ' speed.' +
    '<ul><li><b style="display:inline;font:inherit;text-transform:none;color:var(--gold)">Goal:</b> ' + goalText(L) + '</li><li>Grab coins, 3 big gold coins and nitro cans, and catch big air for points</li><li>Riding: ' + escapeHtml(veh) + '</li>' +
    (rec.plays ? '<li>Best score ' + rec.best + '  ·  ' + starText(rec.s) + '</li>' : '') + '</ul>';
}
function closeLevelMap() { $('levels').hidden = true; $('menu').hidden = false; $('start').focus({ preventScroll: true }); }
$('lvGo').addEventListener('click', () => startLevel(lvPick));
$('lvBack').addEventListener('click', closeLevelMap);
$('lvNext').addEventListener('click', () => { if (LV) startLevel(LV.i + 1); });
$('lvMapB').addEventListener('click', () => { showMenu(); openLevelMap(); });
document.querySelectorAll('.mode[data-m="levels"]').forEach(b => b.addEventListener('click', openLevelMap));
