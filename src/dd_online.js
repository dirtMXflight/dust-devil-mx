/* ======================================================================
   Dust Devil MX's adapter for the shared online layer (online_core.js)
   ----------------------------------------------------------------------
   What is Dust Devil's own on the shared backend:
     boards/{b}/dd_<track>_<speed>_<keys|touch>/{pilot}   best race times
         fields: n (name), g (pilot generation), t (ms), pl (vehicle id), d (date), v (game version)
     chd/{id}     challenges with ghost replays (Sky Spangled's are in ch/)
     config/ddmx  minVer for Dust Devil (Sky Spangled uses config/app)
   Pilots, recovery keys, pairing codes, boards and board members are shared with Sky
   Spangled exactly as they are, so a name claimed in either game works in both.
   ====================================================================== */

const DD_TRACK_IDS = TRACKS.map(t => t.id);                           // pine, gulch, arena, country, town
const DD_SPEED_IDS = Object.keys(SPEEDS);                             // regular, fast, mega
const DD_VEH_IDS = VEHICLES.map(v => v.id);                           // bike, quad, buggy, truck, ufo, car
const DD_TIMES_RE = /^dd_(pine|gulch|arena|country|town)_(regular|fast|mega)_(keys|touch)$/;   // keep in step with isDdTimes in firestore.rules
/* Minimum believable race time (ms) for each track and speed: keep in step with ddMinMs in
   firestore.rules. Measured in v9 with the autopilot on every track x speed x vehicle (the
   fastest of the player and the five computer riders), then set at 55% of that, rounded down. */
const DD_MIN_MS = {
  pine: { regular: 45000, fast: 33000, mega: 25000 },
  gulch: { regular: 35000, fast: 25000, mega: 19000 },
  arena: { regular: 33000, fast: 23000, mega: 17000 },
  country: { regular: 132000, fast: 91000, mega: 67000 },
  town: { regular: 45000, fast: 30000, mega: 23000 }
};
// Sky Spangled's time collections: deleting a pilot here wipes those too (same pilot in both games)
const SKY_TIME_COLLS = [];
for (const m of ['canyon', 'harbor', 'farm', 'lake']) for (const sp of ['regular', 'fast', 'mega']) for (const c of ['keys', 'touch']) SKY_TIME_COLLS.push('t_' + m + '_' + sp + '_' + c);
// Operation Bot Nap's time collections (twelve mission slots, as in isBnTimes in firestore.rules): the same pilot again
const BN_TIME_COLLS = [];
for (let m = 1; m <= 12; m++) for (const d of ['spy', 'soldier', 'special']) for (const c of ['keys', 'touch']) BN_TIME_COLLS.push('bn_m' + m + '_' + d + '_' + c);
const ddTimesColl = (trk, sp, ctl) => 'dd_' + trk + '_' + sp + '_' + ctl;
const DD_TIME_COLLS = [];
for (const t of DD_TRACK_IDS) for (const sp of DD_SPEED_IDS) for (const c of ['keys', 'touch']) DD_TIME_COLLS.push(ddTimesColl(t, sp, c));
const vehName = id => (VEHICLES.find(v => v.id === id) || { name: '' }).name;

/* ---------- ghost replays ----------
   10 samples a second of position and attitude, packed into 16-bit numbers (format '2:'):
   x/2 and y/2 (the biggest map is about 35,000 units across), height x4, heading, lean and
   pitch x10000 (radians). A 4-minute Big Country race is about 40 KB of text. */
const GHOST_HZ = 10, GHOST_N = 6;
const rec = { on: false, t: 0, data: [] };
const i16 = v => clamp(Math.round(v), -32767, 32767);
function ghostRecord() {
  if (!player || mode !== 'race' || state !== 'race' || player.fin || !rec.on) return;
  while (rec.t <= raceTime) {
    rec.data.push(i16(player.x / 2), i16(player.y / 2), i16(player.gy * 4), i16(wrapPi(player.h) * 10000), i16(player.lean * 10000), i16(player.pitch * 10000));
    rec.t += 1 / GHOST_HZ;
    if (rec.data.length > GHOST_N * GHOST_HZ * 900) { rec.on = false; break; }   // 15 minutes max
  }
}
function packGhost(arr) {
  const a = new Int16Array(arr), u = new Uint8Array(a.buffer); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return '2:' + btoa(s);
}
function unpackGhost(str) {   // anything that isn't a well-formed ghost comes back as null
  if (typeof str !== 'string' || str.slice(0, 2) !== '2:' || str.length > 600000) return null;
  try {
    const bin = atob(str.slice(2)), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    if (u.length % (2 * GHOST_N) || u.length < 2 * GHOST_N * 2) return null;
    return new Int16Array(u.buffer);
  } catch (_) { return null; }
}
const ghost = { mesh: null, label: null, data: null };
function ghostMaterialize(m) {   // see-through copy of the vehicle that casts no shadow
  m.traverse(o => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map(mt => { const c = mt.clone(); c.transparent = true; c.opacity = Math.min(c.opacity, 0.38); c.depthWrite = false; return c; });
    o.material = Array.isArray(o.material) ? out : out[0];
    o.castShadow = false; o.receiveShadow = false;
  });
}
function ghostRemove() {
  if (ghost.mesh) { scene.remove(ghost.mesh); disposeTree(ghost.mesh); ghost.mesh = null; }
  if (ghost.label) { scene.remove(ghost.label); ghost.label.material.map.dispose(); ghost.label.material.dispose(); ghost.label = null; }
  ghost.data = null;
}
function ghostSpawn() {
  ghostRemove();
  if (!OL.ch || !OL.ch.ghost || mode !== 'race' || TRACKS[trackIdx].id !== OL.ch.trk) return;
  const veh = VEHICLES.find(v => v.id === OL.ch.pl) || VEHICLES[0];
  ghost.mesh = makeVehicleMesh({ veh, color: '#bfe0ff', shirt: '#bfe0ff', id: 0 });
  ghostMaterialize(ghost.mesh); scene.add(ghost.mesh);
  ghost.label = makeLabel('Ghost: ' + (OL.ch.name || 'friend'), '#bfe0ff'); scene.add(ghost.label);
  ghost.data = OL.ch.ghost;
}
function ghostDraw() {
  if (!ghost.mesh || !ghost.data) return;
  const d = ghost.data, n = d.length / GHOST_N, f = (state === 'countdown' ? 0 : raceTime) * GHOST_HZ;
  if (f >= n - 1) { ghost.mesh.visible = false; ghost.label.visible = false; return; }
  const i = Math.floor(f), a = f - i, j = i * GHOST_N, k = j + GHOST_N;
  const ang = (p, q) => p + wrapPi(q - p) * a;
  ghost.mesh.visible = true;
  const x = lerpN(d[j], d[k], a) * 2, y = lerpN(d[j + 1], d[k + 1], a) * 2, gy = lerpN(d[j + 2], d[k + 2], a) / 4;
  ghost.mesh.position.set(x, gy, y);
  ghost.mesh.rotation.y = -ang(d[j + 3] / 10000, d[k + 3] / 10000);
  ghost.mesh.rotation.x = lerpN(d[j + 4], d[k + 4], a) / 10000;
  ghost.mesh.rotation.z = lerpN(d[j + 5], d[k + 5], a) / 10000;
  const dist = camera.position.distanceTo(ghost.mesh.position);
  ghost.label.position.set(x, gy + (VEHICLES.find(v => v.id === OL.ch.pl) || VEHICLES[0]).label, y);
  ghost.label.visible = dist > 60 && dist < 1600 && !hudFree.active;
}
const lerpN = (p, q, a) => p + (q - p) * a;
// the challenge banner sits just under the race stats (phones: top left of the open area)
function placeChHud() {
  const st = document.querySelector('.stats.raceonly'), el = $('chHud');
  if (!st || !el || el.hidden) return;
  if (hudFree.active) { el.style.left = 'max(8px, env(safe-area-inset-left, 0px))'; el.style.top = Math.round(hudFree.top) + 'px'; return; }
  const r = st.getBoundingClientRect();
  el.style.left = Math.round(r.left) + 'px'; el.style.top = Math.round(r.bottom + 8) + 'px';
}
addEventListener('resize', () => setTimeout(placeChHud, 50));

/* ---------- challenge links: #ch=<id or ->~track~speed~vehicle~timeMs~name ----------
   Every field of a link is treated as hostile: unknown values are refused or replaced,
   the name keeps only letters, numbers and spaces, and nothing goes into innerHTML unescaped. */
function challengeUrl(id, r) {
  return siteUrl() + '#ch=' + [id || '-', r.trk, r.sp, r.pl, r.t, encodeURIComponent(r.name || '')].join('~');
}
function parseChallenge(hash) {
  const m = /^#ch=([^&]{1,400})/.exec(hash || ''); if (!m) return null;
  const [id, trk, sp, pl, t, name] = m[1].split('~');
  const tt = parseInt(t, 10);
  if (!DD_TRACK_IDS.includes(trk) || !DD_SPEED_IDS.includes(sp) || !Number.isFinite(tt) || tt < 10000 || tt > 3600000) return null;
  let nm = ''; try { nm = decodeURIComponent(name || '').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 40); } catch (_) { nm = ''; }
  return { id: /^[A-Za-z0-9]{16,24}$/.test(id || '') ? id : null, trk, sp, pl: DD_VEH_IDS.includes(pl) ? pl : 'bike', t: tt, name: nm, ghost: null };
}
async function makeChallenge() {
  const r = OL.last; if (!r) return;
  const btn = $('chBtn'); btn.disabled = true; btn.textContent = 'Getting it ready...';
  let id = null;
  const me = curPilot();
  try {
    if (olEnabled() && hasPilot() && r.ghost) {
      const s = await anonSession(), cid = randId(20);
      await fsCommit(s, [wCreate(P.ch(cid), { by: me.id, n: me.name, trk: r.trk, sp: r.sp, pl: r.pl, ctl: r.ctl, t: r.t, g: r.ghost, d: today(), v: verNum() })]);
      id = cid; ol.myCh.push(cid); if (ol.myCh.length > 50) ol.myCh.shift(); olWrite();
    }
  } catch (e) { console.warn('challenge upload failed, sharing the time only', e.message); }
  btn.disabled = false; btn.textContent = 'Challenge a friend';
  const trkName = TRACKS.find(t => t.id === r.trk).name, sp = SPEEDS[r.sp].name;
  const who = hasPilot() ? me.name : '';
  const text = 'I raced ' + trkName + ' (' + sp + ') in ' + fmtMs(r.t) + ' in Dust Devil MX' + (who ? ' as ' + who : '') + '. Think you can beat it?';
  shareThing('Beat my time in Dust Devil MX', text, challengeUrl(id, Object.assign({}, r, { name: who })));
}
async function loadChallenge(c) {
  OL.ch = c;
  showChallengeBanner();
  if (c.id && olEnabled()) {
    try {
      const s = await anonSession(), doc = await fsGet(s, P.ch(c.id));
      // the stored challenge wins over the link, but only with values this game knows
      if (doc && doc.trk === c.trk && doc.sp === c.sp) {
        c.ghost = unpackGhost(doc.g);
        if (typeof doc.n === 'string' && nameOk(doc.n)) c.name = doc.n;
        if (Number.isInteger(doc.t) && doc.t >= 10000 && doc.t <= 3600000) c.t = doc.t;
        if (DD_VEH_IDS.includes(doc.pl)) c.pl = doc.pl;
      }
    } catch (_) {}
    if (OL.ch === c) showChallengeBanner();
  }
}
function showChallengeBanner() {
  const c = OL.ch, el = $('chBanner');
  if (!c) { el.hidden = true; return; }
  const trkName = TRACKS.find(t => t.id === c.trk).name;
  el.innerHTML = '<b>Challenge!</b> ' + escapeHtml(c.name || 'A friend') + ' raced ' + escapeHtml(trkName) + ' (' + escapeHtml(SPEEDS[c.sp].name) + ') in <b>' + escapeHtml(fmtMs(c.t)) + '</b>' +
    ' on the ' + escapeHtml(vehName(c.pl)) + '.' + (c.ghost ? ' Race their ghost!' : '') +
    '<div class="chrow"><button class="rbtn gold" id="chGo" type="button" data-tip="Race the same map, speed and vehicle. Beat their time to win">Accept challenge</button><button class="rbtn" id="chNo" type="button" data-tip="Hide this challenge">Not now</button></div>';
  el.hidden = false;
  $('chGo').onclick = acceptChallenge;
  $('chNo').onclick = () => { OL.ch = null; el.hidden = true; };
}
function acceptChallenge() {
  const c = OL.ch; if (!c) return;
  if (olEnabled() && !hasPilot()) { showOnline('welcome'); return; }   // pick a name first
  setMode('race');
  setSpeed(c.sp);
  selectTrack(TRACKS.findIndex(t => t.id === c.trk));
  const vi = VEHICLES.findIndex(v => v.id === c.pl);
  if (vi >= 0) selectVehicle(vi);
  startRace();
}
function readHash() {   // a challenge or the moderator page, from the address (on load, or a link opened while the game is already open)
  if (/^#admin\b/.test(location.hash)) { if ($('admin').hidden) showAdmin(); return; }
  const c = parseChallenge(location.hash);
  if (!c) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  if (state !== 'menu') showMenu();
  ['board', 'share', 'privacy', 'records'].forEach(id => { $(id).hidden = true; });
  if (!mustPick()) { $('online').hidden = true; stopPairPoll(); }
  loadChallenge(c);
}

/* ---------- hooks into the game ---------- */
hooks.start = () => {
  rec.on = mode === 'race'; rec.t = 0; rec.data = [];
  if (OL.ch && (mode !== 'race' || TRACKS[trackIdx].id !== OL.ch.trk || save.speed !== OL.ch.sp)) OL.ch = null;   // they changed the setup: it's a normal race now
  ghostSpawn();
  $('chHud').hidden = !OL.ch;
  if (OL.ch) { $('chHud').textContent = 'Beat ' + fmtMs(OL.ch.t) + (OL.ch.ghost ? ' · ghost on' : ''); placeChHud(); }
};
hooks.update = () => ghostRecord();
hooks.draw = () => ghostDraw();
hooks.finish = () => { ghostRecord(); rec.on = false; };
hooks.menu = () => {
  ghostRemove(); $('chHud').hidden = true; rec.on = false;
  showChallengeBanner(); olStatusLine();
};
hooks.results = () => {
  $('chHud').hidden = true;
  const trk = TRACKS[trackIdx].id, t = Math.round(player.ft * 1000), ctl = ctlUsed.keys ? 'keys' : (ctlUsed.touch || touchMode()) ? 'touch' : 'keys';
  OL.last = { trk, sp: save.speed, pl: player.veh.id, ctl, t, ghost: rec.data.length >= GHOST_N * 20 ? packGhost(rec.data) : null };
  let line = '';
  if (OL.ch && OL.ch.trk === trk && OL.ch.sp === save.speed) {
    const diff = (t - OL.ch.t) / 1000, who = OL.ch.name || 'your friend';
    line = diff < 0 ? '<b>You beat ' + escapeHtml(who) + ' by ' + (-diff).toFixed(1) + 's!</b> ' : '<b>' + escapeHtml(who) + ' wins by ' + diff.toFixed(1) + 's.</b> Race again to try for it. ';
  }
  const el = $('rOnline'), kind = ctl === 'touch' ? 'Touch' : 'Keyboard';
  $('chBtn').hidden = false;
  if (olEnabled() && hasPilot()) {
    const nb = myBoards().length;
    if (t < DD_MIN_MS[trk][save.speed]) { el.innerHTML = line + 'That time is too fast to be real, so it stays off the leaderboards.'; el.hidden = false; return; }
    queueTime({ pid: curPilot().id, coll: ddTimesColl(trk, save.speed, ctl), t, pl: player.veh.id, d: today() });
    line += 'Posting your time...';
    el.innerHTML = line; el.hidden = false;
    const done = 'Time saved to the ' + kind + ' leaderboard' + (nb > 1 ? 's on your ' + nb + ' boards' : '') + ' (it only changes when you beat your best).';
    flushQueue().then(() => { el.innerHTML = line.replace(/Posting your time.*$/, done); olStatusLine(); })
      .catch(() => { el.innerHTML = line.replace(/Posting your time.*$/, 'You\'re offline. Your time will post the next time the game is online.'); });
  } else { el.innerHTML = line; el.hidden = !line; }
};

/* ---------- the rider list: online names replace the local ones on the web version ---------- */
const _fillRidersLocal = fillRiders;
fillRiders = function () { olFillRiders(); };

/* ---------- Dust Devil's own security self-test checks (run by the moderator page) ---------- */
async function ddSelfTest(x) {
  const { A, Bx, C, pid, name, gid, d, fakeBoard, ok, denied, allowed } = x, E = PUBLIC_BOARD;
  const coll = ddTimesColl('pine', 'regular', 'keys'), tdata = (t, extra) => Object.assign({ n: name, g: gid, t, pl: 'bike', d, v: verNum() }, extra || {});
  ok('Anyone can read the Everyone board', await allowed(fsQuery(A, P.board(E), coll, 't', 1)));
  ok('A time on a board you haven\'t joined is refused', await denied(fsCommit(A, [wCreate(P.time(fakeBoard, coll, pid), tdata(120000))])));
  ok('Player B can\'t post a time for A', await denied(fsCommit(Bx, [wCreate(P.time(E, coll, pid), tdata(120000))])));
  ok('A time faster than the minimum is refused', await denied(fsCommit(A, [wCreate(P.time(E, coll, pid), tdata(DD_MIN_MS.pine.regular - 1000))])));
  ok('A time with a made-up vehicle is refused', await denied(fsCommit(A, [wCreate(P.time(E, coll, pid), tdata(120000, { pl: 'jetpack' }))])));
  ok('A time with extra fields is refused', await denied(fsCommit(A, [wCreate(P.time(E, coll, pid), tdata(120000, { pen: 0 }))])));
  ok('A made-up track is refused', await denied(fsCommit(A, [wCreate(P.time(E, 'dd_moon_regular_keys', pid), tdata(120000))])));
  ok('Player A can post a real time', await allowed(fsCommit(A, [wCreate(P.time(E, coll, pid), tdata(120000))])));
  ok('A slower time can\'t replace a faster one', await denied(fsCommit(A, [wSet(P.time(E, coll, pid), tdata(130000))])));
  ok('A faster time replaces the old one', await allowed(fsCommit(A, [wSet(P.time(E, coll, pid), tdata(110000))])));
  ok('Player B can\'t delete A\'s time', await denied(fsCommit(Bx, [wDel(P.time(E, coll, pid))])));
  // the same pilot still posts to Sky Spangled under the shared rules
  ok('Sky Spangled times still work for the same ' + GAME.term.one, await allowed(fsCommit(A, [wCreate(P.time(E, 't_canyon_regular_keys', pid), { n: name, g: gid, t: 100000, pen: 0, pl: 'racer', d, v: 14 })])));
  ok('Operation Bot Nap times still work for the same ' + GAME.term.one, await allowed(fsCommit(A, [wCreate(P.time(E, 'bn_m1_spy_keys', pid), { n: name, g: gid, t: 60000, d, v: 1 })])));
  const chd = { by: pid, n: name, trk: 'pine', sp: 'regular', pl: 'bike', ctl: 'keys', t: 120000, g: '2:', d, v: verNum() }, cid = randId(20);
  ok('A stranger can\'t write a challenge as someone else', await denied(fsCommit(C, [wCreate(P.ch(randId(20)), chd)])));
  ok('A challenge faster than the minimum is refused', await denied(fsCommit(A, [wCreate(P.ch(randId(20)), Object.assign({}, chd, { t: 1000 }))])));
  ok('Player A can share a challenge', await allowed(fsCommit(A, [wCreate(P.ch(cid), chd)])));
  ok('A stranger can\'t delete A\'s challenge', await denied(fsCommit(C, [wDel(P.ch(cid))])));
  ok('Player A can delete its challenge', await allowed(fsCommit(A, [wDel(P.ch(cid))])));
}

/* ---------- plug Dust Devil into the shared layer ---------- */
olInit({
  name: 'Dust Devil MX',
  alsoIn: 'Sky Spangled',
  homeUrl: 'https://dirtmxflight.github.io/dust-devil-mx/',
  shareText: 'Come race me in Dust Devil MX, a 3D dirt bike game. It runs right in the browser:',
  term: { one: 'rider', One: 'Rider', Playing: 'Riding' },
  olKey: 'dustdevilmx.online.v1',
  importKeys: ['skyspangled.online.v1', 'operationbotnap.online.v1'],   // our other games on the same web address: same device sign-in, same pilots
  importChallenges: [['skyspangled.online.v1', 'ch']],    // its challenge ids, so a delete here clears them too
  configDoc: 'ddmx',
  chColl: 'chd',
  otherChColls: ['ch'],
  timesColl: ddTimesColl,
  ownTimeColls: () => DD_TIME_COLLS,
  otherTimeColls: SKY_TIME_COLLS.concat(BN_TIME_COLLS),
  isOwnTimeColl: c => DD_TIMES_RE.test(c),
  timeData: (e, me) => ({ n: me.name, g: me.gid, t: e.t, pl: DD_VEH_IDS.includes(e.pl) ? e.pl : 'bike', d: e.d, v: verNum() }),
  rowNote: r => vehName(r.pl),
  maps: () => TRACKS.map(t => ({ id: t.id, name: t.name })),
  speeds: () => SPEEDS,
  curMap: () => TRACKS[trackIdx].id,
  curSpeed: () => save.speed,
  touchMode: () => touchMode(),
  inMenu: () => state === 'menu',
  hideMenu: () => { $('menu').hidden = true; },
  showMenu: () => showMenu(),
  readHash,
  selfTest: ddSelfTest,
  local: {
    riders: () => save.riders,
    cur: () => save.cur,
    setCur: n => { save.cur = n; },
    newRider: () => ({ bank: 0, eggs: {}, gold: false, rec: {} }),
    write: () => writeSave(),
    fill: () => _fillRidersLocal(),
    refresh: () => { fillRiders(); updateProgress(); updateTrackRec(); if (state === 'menu') resetRace(); olStatusLine(); }
  }
});
$('chBtn').addEventListener('click', makeChallenge);
