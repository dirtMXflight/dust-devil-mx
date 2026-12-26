/* =====================================================================
   Part 2: ground texture, input, audio, vehicle physics, powers, HUD
   ===================================================================== */
const props = { trees: [], rocks: [], bales: [], palms: [] };
/* ---------- pre-rendered world ---------- */
const world = document.createElement('canvas');
world.width = Math.round(WW * WS); world.height = Math.round(WH * WS);

// Bay City ground: sea floor, beaches, lawns, sidewalks, streets
function paintTownBase(g, rnd) {
  const T = TOWN, S = 4, cw = Math.ceil(WW / S), ch = Math.ceil(WH / S);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const cx = c.getContext('2d'), img = cx.createImageData(cw, ch), D = img.data;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = px * S + 2, y = py * S + 2, d = coastD(x, y);
    let r, gg, b;
    if (d < 0) { const t = clamp(-d / 200, 0, 1); r = 176 - t * 128; gg = 164 - t * 92; b = 120 - t * 30; }
    else if (d < 230) { const t = d < 24 ? 0.82 : 1; r = 222 * t; gg = 205 * t; b = 154 * t; }
    else { const h = baseH(x, y), n = Math.sin(x * 0.05) * Math.sin(y * 0.047) * 6; r = 122 + h * 0.12 + n; gg = 152 + h * 0.1 + n; b = 90 + h * 0.06; }
    const o = (py * cw + px) * 4; D[o] = r; D[o + 1] = gg; D[o + 2] = b; D[o + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, WW, WH);

  // blocks
  const BCOL = { build: '#c4beb2', downtown: '#b9b4aa', park: '#6f9a4f', cow: '#79a453', tower: '#6f9a4f', garden: '#679846', construction: '#a47c52' };
  for (let i = 0; i < T.NI; i++) for (let j = 0; j < T.NJ; j++) {
    const type = blockType(i, j), x0 = lineX(i) + 60, y0 = lineY(j) + 60, w = T.G - 120;
    g.fillStyle = BCOL[type]; g.fillRect(x0, y0, w, w);
    if (type === 'park' || type === 'tower' || type === 'cow') {
      g.strokeStyle = '#d8cfb4'; g.lineWidth = 10; g.beginPath();
      g.moveTo(x0, y0); g.lineTo(x0 + w, y0 + w); g.moveTo(x0 + w, y0); g.lineTo(x0, y0 + w); g.stroke();
      const n = type === 'tower' ? 3 : 7;
      for (let k = 0; k < n; k++) props.trees.push({ x: x0 + 30 + rnd() * (w - 60), y: y0 + 30 + rnd() * (w - 60), r: 12 + rnd() * 10, h: 0.8 + rnd() * 0.5 });
    }
    if (type === 'garden') for (let k = 0; k < 500; k++) {
      g.fillStyle = ['#e0507a', '#f2c230', '#f07a3a', '#c45ad8', '#ffffff'][k % 5];
      g.beginPath(); g.arc(x0 + rnd() * w, y0 + rnd() * w, 2 + rnd() * 3, 0, TAU); g.fill();
    }
    if (type === 'construction') for (let k = 0; k < 200; k++) {
      g.fillStyle = rnd() < .5 ? 'rgba(60,40,20,.25)' : 'rgba(255,230,180,.18)';
      g.beginPath(); g.arc(x0 + rnd() * w, y0 + rnd() * w, 2 + rnd() * 5, 0, TAU); g.fill();
    }
  }
  // sidewalks, then asphalt, so intersections come out clean
  const vSeg = (i, w) => {
    const x = lineX(i), ya = lineY(0) - w / 2, yb = lineY(T.NJ) + w / 2;
    if (i === 6) { g.fillRect(x - w / 2, ya, w, lineY(2) + w / 2 - ya); g.fillRect(x - w / 2, lineY(4) - w / 2, w, yb - lineY(4) + w / 2); }
    else g.fillRect(x - w / 2, ya, w, yb - ya);
  };
  const hSeg = (j, w) => { const y = lineY(j), xa = lineX(0) - w / 2, xb = lineX(T.NI) + w / 2; g.fillRect(xa, y - w / 2, xb - xa, w); };
  g.fillStyle = '#d3cec3';
  for (let i = 0; i <= T.NI; i++) vSeg(i, 152);
  for (let j = 0; j <= T.NJ; j++) hSeg(j, 152);
  g.fillRect(lineX(T.NI), lineY(3) - 76, 300, 152);
  g.fillStyle = '#55575d';
  for (let i = 0; i <= T.NI; i++) vSeg(i, 120);
  for (let j = 0; j <= T.NJ; j++) hSeg(j, 120);
  g.fillRect(lineX(T.NI), lineY(3) - 60, 300, 120);
  // centre lines and crosswalks
  g.strokeStyle = '#e8c547'; g.lineWidth = 3; g.setLineDash([24, 22]);
  g.beginPath();
  for (let i = 0; i <= T.NI; i++) for (let j = 0; j < T.NJ; j++) {
    if (i === 6 && (j === 2 || j === 3)) continue;
    g.moveTo(lineX(i), lineY(j) + 75); g.lineTo(lineX(i), lineY(j + 1) - 75);
  }
  for (let j = 0; j <= T.NJ; j++) for (let i = 0; i < T.NI; i++) { g.moveTo(lineX(i) + 75, lineY(j)); g.lineTo(lineX(i + 1) - 75, lineY(j)); }
  g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(245,242,235,.85)';
  for (let i = 0; i <= T.NI; i++) for (let j = 0; j <= T.NJ; j++) {
    const x = lineX(i), y = lineY(j);
    for (let k = -50; k <= 42; k += 16) { g.fillRect(x + k, y - 72, 8, 12); g.fillRect(x + k, y + 60, 8, 12); g.fillRect(x - 72, y + k, 12, 8); g.fillRect(x + 60, y + k, 12, 8); }
  }
  // cable car slots
  g.strokeStyle = 'rgba(25,25,28,.7)'; g.lineWidth = 3;
  g.beginPath(); for (const o of [-14, 14]) { g.moveTo(T.cableX + o, lineY(1)); g.lineTo(T.cableX + o, lineY(6)); } g.stroke();
  // palms along the waterfront and on the island
  for (let x = 520; x < 3560; x += 150) for (const s of [-1, 1]) {
    if (Math.abs(((x - T.GX) % T.G + T.G) % T.G - T.G / 2) > 110) continue;   // keep corners clear
    if (Math.abs(x - lineX(4)) < 90) continue;                                  // pier entrance
    props.palms.push({ x, y: lineY(7) + s * 92, h: 0.85 + rnd() * 0.35, a: rnd() * TAU });
  }
  for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + 0.3; props.palms.push({ x: T.island.x + Math.cos(a) * 190, y: T.island.y + Math.sin(a) * 190, h: 0.8 + rnd() * 0.4, a: rnd() * TAU }); }
  for (let k = 0; k < 40; k++) { const a = rnd() * TAU, r = T.island.r - 10 + rnd() * 30; props.rocks.push({ x: T.island.x + Math.cos(a) * r, y: T.island.y + Math.sin(a) * r, r: 8 + rnd() * 10 }); }
}

function buildWorld(def) {
  const th = def.theme;
  world.width = Math.round(TWW * WS); world.height = Math.round(THH * WS);
  const g = world.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, world.width, world.height);
  g.scale(WS, WS); g.translate(-TX, -TY);
  props.trees.length = 0; props.rocks.length = 0; props.bales.length = 0; props.palms.length = 0;
  let seed = def.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (def.town) paintTownBase(g, rnd);
  else {
    g.fillStyle = th.grass; g.fillRect(TX, TY, TWW, THH);
    for (let i = 0, nb = Math.round(900 * TWW * THH / 8640000); i < nb; i++) {
      g.fillStyle = rnd() < .5 ? th.blotchA : th.blotchB;
      g.beginPath(); g.arc(TX + rnd() * TWW, TY + rnd() * THH, 20 + rnd() * 80, 0, TAU); g.fill();
    }
  }
  const path = () => { g.beginPath(); g.moveTo(center[0].x, center[0].y); for (let k = 1; k < N; k++) g.lineTo(center[k].x, center[k].y); g.closePath(); };
  g.lineJoin = 'round'; g.lineCap = 'round';
  path(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = TW + 70; g.stroke();
  path(); g.strokeStyle = th.berm1; g.lineWidth = TW + 44; g.stroke();
  path(); g.strokeStyle = th.berm2; g.lineWidth = TW + 14; g.stroke();
  if (th.curbs) { g.setLineDash([28, 28]); path(); g.strokeStyle = '#f4f1ea'; g.lineWidth = TW + 14; g.stroke(); g.setLineDash([]); }
  path(); g.strokeStyle = th.dirt; g.lineWidth = TW; g.stroke();
  const speckA = th.asphalt ? 'rgba(0,0,0,.12)' : 'rgba(60,30,12,.26)', speckB = th.asphalt ? 'rgba(255,255,255,.06)' : 'rgba(255,225,170,.20)';
  for (let k = 0; k < N; k++) for (let n = 0; n < 7; n++) {
    const o = (rnd() - .5) * TW, c = center[k], nn = nor[k];
    g.fillStyle = rnd() < .5 ? speckA : speckB;
    g.beginPath(); g.arc(c.x + nn.x * o + (rnd() - .5) * 10, c.y + nn.y * o + (rnd() - .5) * 10, 1.5 + rnd() * 3.5, 0, TAU); g.fill();
  }
  for (const off of [-0.24, 0.24]) {
    g.beginPath();
    for (let k = 0; k <= N; k++) { const c = center[k % N], nn = nor[k % N]; const x = c.x + nn.x * TW * off, y = c.y + nn.y * TW * off; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = th.asphalt ? 'rgba(0,0,0,.16)' : 'rgba(60,30,12,.30)'; g.lineWidth = 13; g.stroke();
  }
  for (const f of jumps) if (f.straight) {
    g.save(); g.translate(f.x, f.y); g.rotate(Math.atan2(f.t.y, f.t.x));
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(-60, -118, f.L + 120, 236);
    g.fillStyle = th.parkBerm1 || th.berm1; g.fillRect(-54, -110, f.L + 108, 220);
    g.fillStyle = th.parkBerm2 || th.berm2; g.fillRect(-48, -104, f.L + 96, 208);
    g.fillStyle = th.parkDirt || th.dirt; g.fillRect(-40, -96, f.L + 80, 192);
    for (let n = 0; n < f.L * 0.9; n++) { g.fillStyle = rnd() < .5 ? 'rgba(60,30,12,.26)' : 'rgba(255,225,170,.20)'; g.beginPath(); g.arc(-40 + rnd() * (f.L + 80), (rnd() - .5) * 190, 1.5 + rnd() * 3.5, 0, TAU); g.fill(); }
    g.restore();
  }
  // props are built as 3D objects later; only collect positions here
  const farFromTrack = (x, y, m) => {
    for (let k = 0; k < N; k += 2) if (Math.hypot(center[k].x - x, center[k].y - y) < m) return false;
    for (const f of jumps) if (f.straight && Math.hypot(f.x + f.t.x * f.L / 2 - x, f.y + f.t.y * f.L / 2 - y) < f.L / 2 + 150) return false;
    return true;
  };
  for (let i = 0, placed = 0; i < th.treeCount * (th.treeCount > 1500 ? 3 : 14) + 200 && placed < th.treeCount; i++) {
    const x = 30 + rnd() * (WW - 60), y = 30 + rnd() * (WH - 60);
    if (!farFromTrack(x, y, TW / 2 + 90)) continue;
    placed++;
    if (rnd() < th.treeShare) props.trees.push({ x, y, r: 18 + rnd() * 20, h: 0.8 + rnd() * 0.8 });
    else props.rocks.push({ x, y, r: 8 + rnd() * 9 });
  }
  if (th.baleStep) for (let k = 0; k < N; k += th.baleStep) for (const side of [-1, 1]) {
    const c = center[k], nn = nor[k], d = TW / 2 + 26;
    props.bales.push({ x: c.x + nn.x * d * side, y: c.y + nn.y * d * side, a: tAng[k], alt: (k / th.baleStep) % 2 });
  }
  g.save(); g.translate(center[0].x, center[0].y); g.rotate(tAng[0]);
  for (let r = 0; r < 2; r++) for (let i = 0; i < TW / 15; i++) {
    g.fillStyle = (i + r) % 2 ? '#f4efe6' : '#16110d';
    g.fillRect(-15 + r * 15, -TW / 2 + i * 15, 15, 15);
  }
  g.restore();
}

/* ---------- input ---------- */
const K = { left: false, right: false, gas: false, brake: false, nitro: false, up: false, down: false, hop: false };
const T = { left: false, right: false, gas: false, brake: false, nitro: false, up: false, down: false, hop: false };
const keymap = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', KeyQ: 'up', PageUp: 'up', KeyE: 'down', PageDown: 'down', Space: 'nitro', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyH: 'hop' };
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
let kseq = [];
// which controls were used in this race: any keyboard driving puts the time on the Keyboard board
const ctlUsed = { keys: false, touch: false };
addEventListener('keydown', e => {
  // typing a rider name: leave the keys alone
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) { if (e.code === 'Enter' && e.target.id === 'nameIn') saveName(); if (e.code === 'Escape') hideNameRow(); return; }
  if (keymap[e.code]) { K[keymap[e.code]] = true; e.preventDefault(); if (state === 'race') ctlUsed.keys = true; }
  if (!e.repeat) { kseq.push(e.code); if (kseq.length > 10) kseq.shift(); if (kseq.join() === KONAMI.join()) { kseq = []; konami(); } }
  if (e.code === 'KeyR' && state === 'race') respawn(player);
  if (e.code === 'KeyF' && !e.repeat) useItem();
  if (e.code === 'Escape' && state !== 'menu') showMenu();
  else if (e.code === 'Escape' && !$('levels').hidden) closeLevelMap();
  const inMenu = state === 'menu' && $('levels').hidden;   // not while the level map is open
  if (inMenu && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) setMode(mode === 'race' ? 'free' : 'race');
  if (inMenu && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) selectTrack((trackIdx + (e.code === 'ArrowRight' ? 1 : TRACKS.length - 1)) % TRACKS.length);
  if (inMenu && /^Digit[1-6]$/.test(e.code)) selectVehicle(+e.code.slice(5) - 1);
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyV' || e.code === 'KeyC') cycleView();
  if (e.code === 'Enter') {
    if (state === 'menu' && !$('levels').hidden) return;   // the level map's own buttons take Enter
    if (state === 'menu' && menuLevels) openLevelMap();
    else if (state === 'menu') startRace();
    else if (state === 'results') startRace();
  }
});
addEventListener('keyup', e => { if (e.target && e.target.tagName === 'INPUT') return; if (keymap[e.code]) { K[keymap[e.code]] = false; e.preventDefault(); } });
// let go of every held key and button when the game loses focus (switching apps), or they stay stuck on
function releaseAll() { for (const k in K) K[k] = false; for (const k in T) if (typeof T[k] === 'boolean') T[k] = false; stickEnd(); document.querySelectorAll('.tb.on').forEach(b => b.classList.remove('on')); }
addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
document.querySelectorAll('.tb').forEach(btn => {
  const k = btn.dataset.k;
  const set = v => { if (k === 'item') { if (v) useItem(); } else T[k] = v; btn.classList.toggle('on', v); if (v && state === 'race') ctlUsed.touch = true; };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (_) {} set(true); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, () => set(false));
  btn.addEventListener('contextmenu', e => e.preventDefault());
});

/* ---------- touch screen mode (picked in the menu; keyboard play is unchanged) ----------
   Steering is a drag circle. A large invisible zone covers the lower-left
   corner, so a thumb anywhere there steers: left of the circle's centre turns
   left, right of it turns right, and the further out, the harder the turn. */
const steerEl = $('steer'), knobEl = $('knob'), zoneEl = $('steerZone');
let stickId = null;
T.steerX = 0; T.stickOn = false;
function stickMove(cx, cy) {
  const r = steerEl.getBoundingClientRect(), R = r.width / 2;
  const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
  // full lock at 55% of the circle's radius, so a short thumb slide is enough
  const v = clamp(dx / (R * 0.55), -1, 1), dead = 0.1;
  const u = Math.abs(v) < dead ? 0 : (Math.abs(v) - dead) / (1 - dead);
  T.steerX = Math.sign(v) * (0.35 * u + 0.65 * u * u);      // gentle near the middle, full at the edge
  // the knob shows where the thumb is, kept inside the ring
  const k = R * 0.62, d = Math.hypot(dx, dy), s = d > k ? k / d : 1;
  knobEl.style.transform = 'translate(calc(-50% + ' + (dx * s).toFixed(1) + 'px), calc(-50% + ' + (dy * s).toFixed(1) + 'px))';
  knobEl.classList.toggle('on', T.steerX !== 0);
}
function stickEnd() {
  stickId = null; T.steerX = 0; T.stickOn = false;
  knobEl.style.transform = 'translate(-50%, -50%)'; knobEl.classList.remove('on');
}
zoneEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (stickId !== null) return;                        // first finger in the zone steers
  stickId = e.pointerId; T.stickOn = true; if (state === 'race') ctlUsed.touch = true;
  try { zoneEl.setPointerCapture(e.pointerId); } catch (_) {}
  stickMove(e.clientX, e.clientY);
});
zoneEl.addEventListener('pointermove', e => { if (e.pointerId === stickId) stickMove(e.clientX, e.clientY); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zoneEl.addEventListener(ev, e => { if (e.pointerId === stickId) stickEnd(); });
zoneEl.addEventListener('contextmenu', e => e.preventDefault());
steerEl.addEventListener('contextmenu', e => e.preventDefault());
const prefersTouch = () => {
  try {
    if (matchMedia('(pointer:coarse)').matches) return true;                                 // phones, tablets, iPads
    return navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent);          // iPadOS that reports itself as a Mac
  } catch (_) { return false; }
};
if (!save.ctlPicked || (save.ctl !== 'kb' && save.ctl !== 'touch')) save.ctl = prefersTouch() ? 'touch' : 'kb';
if (typeof save.autoGas !== 'boolean') save.autoGas = true;
const touchMode = () => save.ctl === 'touch';
function setCtl(c) {
  save.ctl = c; writeSave();
  document.body.dataset.ctl = c;
  document.querySelectorAll('.ctl').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === c)));
  if (typeof resize === 'function' && renderer) resize();
}
document.querySelectorAll('.ctl').forEach(b => b.addEventListener('click', () => { save.ctlPicked = true; setCtl(b.dataset.c); }));
$('autogas').checked = save.autoGas;
$('autogas').addEventListener('change', e => { save.autoGas = e.target.checked; writeSave(); });
$('resetBtn').addEventListener('click', e => { if (state === 'race') respawn(player); e.currentTarget.blur(); });
const fsEl = document.documentElement;
const canFS = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
if (!canFS) $('fsBtn').remove();
else $('fsBtn').addEventListener('click', e => {
  e.currentTarget.blur();
  const on = document.fullscreenElement || document.webkitFullscreenElement;
  try {
    if (on) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      const pr = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl);
      // phones that allow it: lock sideways for the widest view
      if (pr && pr.then) pr.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} }).catch(() => {});
    }
  } catch (_) {}
});

/* ---------- audio (engine + synthesized effects, no files needed) ---------- */
let AC = null, eng = null, engGain = null, muted = false, noiseBuf = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    eng = AC.createOscillator(); eng.type = 'sawtooth';
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    engGain = AC.createGain(); engGain.gain.value = 0;
    eng.connect(lp); lp.connect(engGain); engGain.connect(AC.destination); eng.start();
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (_) { AC = null; }
}
function beep(freq, dur) { tone(freq, dur, 'square', 0.05); }
function tone(f, dur, type = 'square', vol = 0.05, f2 = 0, delay = 0) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function hiss(dur, vol, freq, delay = 0) {
  if (!AC || muted || !noiseBuf) return;
  const t0 = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(AC.destination); s.start(t0); s.stop(t0 + dur + 0.02);
}
function sfx(n) {
  switch (n) {
    case 'coin': tone(988, .07, 'square', .035); tone(1319, .22, 'square', .035, 0, .06); break;
    case 'mega': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .18, 'square', .04, 0, i * .07)); break;
    case 'box': tone(520, .1, 'triangle', .07, 1040); break;
    case 'tick': tone(1400, .025, 'square', .02); break;
    case 'got': tone(784, .1, 'square', .04); tone(1175, .25, 'square', .04, 0, .09); break;
    case 'use': tone(300, .35, 'sawtooth', .05, 900); hiss(.3, .08, 2500); break;
    case 'splash': hiss(.7, .3, 900); tone(220, .3, 'sine', .08, 80); break;
    case 'bump': hiss(.15, .2, 260); tone(90, .15, 'sine', .14, 50); break;
    case 'knock': tone(260, .08, 'triangle', .06, 140); break;
    case 'hop': tone(320, .16, 'sine', .08, 700); break;
    case 'quack': tone(720, .14, 'sawtooth', .06, 380); tone(700, .16, 'sawtooth', .06, 360, .2); break;
    case 'moo': tone(170, .9, 'sawtooth', .05, 115); break;
    case 'bark': hiss(.1, .12, 1400); tone(430, .09, 'square', .03, 300); break;
    case 'ding': tone(1568, .4, 'sine', .07); tone(1568, .5, 'sine', .07, 0, .28); break;
    case 'egg': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, .2, 'square', .045, 0, i * .09)); break;
    case 'cheer': if (AC && !muted && noiseBuf) {   // a crowd roar that swells and fades
      const t0 = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.7;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
      s.connect(f); f.connect(g); g.connect(AC.destination); s.start(t0); s.stop(t0 + 1.35);
      tone(880, .12, 'square', .015, 0, .15); tone(1100, .1, 'square', .012, 0, .45);
    } break;
    case 'bawk': tone(900, .12, 'sawtooth', .07, 600); tone(1150, .22, 'sawtooth', .07, 500, .14); hiss(.2, .08, 3000, .05); break;
    case 'unlock': [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, .25, 'triangle', .07, 0, i * .1)); break;
  }
}
function toggleMute() {
  muted = !muted; $('mute').textContent = muted ? 'Sound off' : 'Sound on';
  if (engGain && muted) engGain.gain.value = 0;
}
$('mute').addEventListener('click', toggleMute);
$('view').addEventListener('click', e => { cycleView(); e.currentTarget.blur(); });

/* ---------- bikes ---------- */
const RIDERS = [
  { name: 'You', color: '#ff6a1a', shirt: '#16110d' },
  { name: 'Rook', color: '#2f7de1', shirt: '#f4efe6' },
  { name: 'Dax', color: '#f2c230', shirt: '#16110d' },
  { name: 'Mika', color: '#35b56a', shirt: '#f4efe6' },
  { name: 'Juno', color: '#e0508f', shirt: '#16110d' },
  { name: 'Vex', color: '#e8e8e8', shirt: '#2f7de1' }
];
const SKILL = [1, 0.93, 0.96, 0.9, 0.98, 0.94];
const GRID = [[0, -1], [0, 1], [1, -1], [1, 1], [2, -1], [2, 1]]; // row, side
const GRID_OF = [2, 0, 1, 3, 4, 5]; // grid slot per rider; player starts third
let bikes = [], player = null, particles = [];
let mode = 'race', state = 'menu', cd = 0, raceTime = 0, goTimer = 0, finishDelay = 0;
const VIEWS = ['Chase', 'Far', 'Low', 'Helmet', 'Front', 'Top'];
let viewMode = 0;
function cycleView() { viewMode = (viewMode + 1) % VIEWS.length; $('view').textContent = 'View: ' + VIEWS[viewMode]; }
const VEHICLES = [
  { id: 'bike', name: 'Dirt bike', blurb: 'Light and quick to turn. Leans into corners and hops easily.', top: 1, acc: 1, turn: 1, grip: 1, off: 0, lean: 1, rad: 13, wr: 8, cam: 1, hc: 1, fp: 37, label: 58, shadow: [22, 9], bars: [4, 3, 4, 2] },
  { id: 'quad', name: 'Quad', blurb: 'Stable four-wheeler. Grips well and pulls hard out of corners.', top: 0.93, acc: 1.15, turn: 1.05, grip: 1.4, off: 0.25, lean: 0.15, rad: 17, wr: 9, cam: 1.1, hc: 1.05, fp: 31, label: 54, shadow: [27, 16], bars: [3, 4, 4, 3] },
  { id: 'buggy', name: 'Buggy', blurb: 'Fastest on the straights, a little loose through the bends.', top: 1.1, acc: 1.05, turn: 0.92, grip: 0.9, off: 0.2, lean: 0.1, rad: 19, wr: 10, cam: 1.2, hc: 1.1, fp: 31, label: 56, shadow: [34, 19], bars: [5, 4, 3, 3] },
  { id: 'truck', name: 'Monster truck', blurb: 'Huge wheels shrug off grass and bumps. Heavy to steer, slower on the straights.', top: 0.88, acc: 0.85, turn: 0.78, grip: 1.1, off: 0.55, lean: 0.05, rad: 25, wr: 17, cam: 1.5, hc: 1.4, fp: 57, label: 92, shadow: [50, 27], bars: [2, 2, 2, 5] },
  { id: 'ufo', name: 'UFO', blurb: 'Hovers and flies. Q rises, E lowers (or the arrows on touch). The ground never slows it down.', top: 1.05, acc: 1.25, turn: 1.1, grip: 0.6, off: 1, lean: 0.35, rad: 20, wr: 12, cam: 1.25, hc: 1.15, fp: 34, label: 68, shadow: [30, 30], bars: [4, 5, 3, 5] },
  { id: 'car', name: 'Golden Bolt', paint: '#d9a91e', blurb: 'Low gold supercar. Fastest thing on wheels and glued to the road, but hates grass and dirt.', top: 1.22, acc: 1.25, turn: 1.0, grip: 1.3, off: 0, lean: 0.05, rad: 18, wr: 7, cam: 1.1, hc: 0.85, fp: 20, label: 42, shadow: [34, 16], bars: [5, 5, 4, 1] }
];
let vehIdx = 0;
const cam = { x: 0, y: 0, z: 40, h: 0, fov: 68, floor: 0 };

function makeBike(i) {
  const [row, side] = GRID[GRID_OF[i]];
  const idx = mod(N - 9 - row * 6), c = center[idx], n = nor[idx];
  const x = c.x + n.x * side * 34, y = c.y + n.y * side * 34, gy = terrainAt(x, y, -1e9);
  return {
    veh: i === 0 ? VEHICLES[vehIdx] : VEHICLES[0],
    id: i, name: i === 0 ? save.cur.slice(0, 40) : RIDERS[i].name, color: RIDERS[i].color, shirt: RIDERS[i].shirt,
    x, y, h: tAng[idx], vx: 0, vy: 0, speed: 0,
    idx, prog: -(N - idx), nitro: 60, air: 0, airMax: 1, airH: 0, z: 0, rampCd: 0,
    skill: SKILL[i], lane: (Math.random() - .5) * 80, phase: Math.random() * 6, ai: i !== 0,
    fin: false, ft: 0, laps: 0, lapStart: 0, bestLap: 0, stepEnd: 0, steerS: 0, boost: false, dist: 0, on: true, lapShown: 0, gy, zv: 0, th: gy, pitch: 0, lean: 0, wheel: 0,
    scale: 1, slope: 0, alt: 0, safe: { x, y, h: tAng[idx], gy }, safeT: 0
  };
}
// toSafe: put a free-roam rider back on the last solid ground they stood on
// computer riders only: put a rider k track points further on (its progress moves with it)
function skipAhead(b, k) {
  const i = mod(b.idx + k), c = center[i];
  b.x = c.x; b.y = c.y; b.h = tAng[i]; b.idx = i; b.prog += k; b.th = b.gy = terrainAt(c.x, c.y, -1e9);
  b.vx = b.vy = b.speed = 0; b.air = 0; b.zv = 0; b.alt = 0;
}
function respawn(b, toSafe) {
  if (toSafe && b.safe) {
    b.x = b.safe.x; b.y = b.safe.y; b.h = b.safe.h; b.gy = b.th = b.safe.gy; b.idx = nearest(b.x, b.y, 0, true).i;
  } else {
    const r = nearest(b.x, b.y, b.idx, true), c = center[r.i];
    b.x = c.x; b.y = c.y; b.h = tAng[r.i]; b.idx = r.i; b.th = b.gy = terrainAt(c.x, c.y, -1e9);
  }
  b.vx = b.vy = b.speed = 0; b.air = 0; b.zv = 0; b.alt = 0;
}
function resetRace() {
  document.body.dataset.ufo = (VEHICLES[vehIdx].id === 'ufo') ? '1' : '';
  bikes = RIDERS.slice(0, mode === 'free' ? 1 : LV ? LV.riders : RIDERS.length).map((_, i) => makeBike(i));
  if (LV) levelPrepBikes();   // level rivals: their speed, the Hare's head start (before the name tags are made)
  player = bikes[0]; particles = []; raceTime = 0; finishDelay = 0;
  const fs = ALL_TRACKS[trackIdx] && ALL_TRACKS[trackIdx].freeStart;
  if (mode === 'free' && fs) {
    player.x = fs.x; player.y = fs.y; player.h = fs.ang; const r0 = nearest(fs.x, fs.y, 0, true); player.idx = r0.i; player.prog = 0;
    player.gy = player.th = terrainAt(fs.x, fs.y, -1e9); player.safe = { x: fs.x, y: fs.y, h: fs.ang, gy: player.gy };
  }
  mb = hilly ? { x: 150, y: 150, w: WW - 300, h: WH - 300 } : trackMB;
  cam.h = player.h; cam.x = player.x - Math.cos(cam.h) * 85; cam.y = player.y - Math.sin(cam.h) * 85; cam.z = 40 + player.gy; cam.floor = player.gy;
  power.id = null; power.t = 0; heldItem = null; spinT = 0; coinsRide = 0;
  if (crowd.mascot) { crowd.mascot.state = 'idle'; crowd.mascot.g.visible = false; crowd.mascot.next = time + 12 + Math.random() * 8; }
  attach3d();
  setupFree();
  resetTownState();
  if (LV) levelReset();   // the level's coins, big gold coins and nitro cans
}

function puff(x, y, vx, vy, r, life, col, gz = 0) {
  if (particles.length > 420) return;
  particles.push({ x, y, vx, vy, r, life, max: life, col, z: gz + (col === 2 ? 11 : 2 + Math.random() * 3), vz: col === 2 ? 0 : 8 + Math.random() * 14 });
}

function botInput(b, t) {
  const look = 7 + Math.floor(b.speed / 38);
  const k = mod(b.idx + look), n = nor[k];
  const lane = (b.fin ? 0 : b.lane) + 22 * Math.sin(t * .35 + b.phase);
  const tx = center[k].x + n.x * lane, ty = center[k].y + n.y * lane;
  const diff = wrapPi(Math.atan2(ty - b.y, tx - b.x) - b.h);
  const c = Math.max(Math.abs(curv[mod(b.idx + 10)]), Math.abs(curv[mod(b.idx + 20)]), Math.abs(curv[mod(b.idx + 30)]));
  const target = MAX * SPD().race * rubber(b) * (1 - clamp(c * 1.25, 0, 0.58));
  return {
    steer: clamp(diff * 2.6, -1, 1),
    gas: b.speed < target,
    brake: b.speed > target + 45,
    nitro: !b.fin && c < 0.12 && Math.abs(diff) < 0.12 && b.nitro > 30 && b.speed > 200
  };
}
function rubber(b) {
  const base = b.ai && b.id !== 0 ? b.skill : 0.85;
  if (b.id === 0 || !player) return base;
  return base * clamp(1 + (player.prog - b.prog) * 0.0005, 0.94, 1.06);
}

/* ---------- powers: coin unlocks (saved) and item boxes (Mario Kart style) ---------- */
const UNLOCKS = [
  { at: 15, id: 'tank', name: 'Nitro Tank+', desc: 'Nitro refills twice as fast' },
  { at: 40, id: 'hop', name: 'Super Hop', desc: 'Press H (or HOP) to jump' },
  { at: 80, id: 'magnet', name: 'Coin Magnet', desc: 'Coins fly to you' },
  { at: 150, id: 'glide', name: 'Glider', desc: 'Hold H in the air to float' }
];
const kartOn = () => mode === 'free' && save.kart;
const has = id => kartOn() && R().bank >= UNLOCKS.find(u => u.id === id).at;
const ITEMS = [
  { id: 'rocket', icon: '🚀', name: 'Rocket', secs: 2.5, desc: 'Huge burst of speed' },
  { id: 'giant', icon: '💪', name: 'Giant', secs: 10, desc: 'Grow huge and climb over cars' },
  { id: 'ghost', icon: '👻', name: 'Ghost', secs: 8, desc: 'Drive through buildings' },
  { id: 'skim', icon: '🌊', name: 'Water Skimmer', secs: 15, desc: 'Drive on the water' },
  { id: 'moon', icon: '🌙', name: 'Moon Jump', secs: 12, desc: 'Low gravity, giant jumps' },
  { id: 'star', icon: '⭐', name: 'Invincible', secs: 8, desc: 'Faster, and nothing slows you' }
];
const power = { id: null, t: 0 };
let heldItem = null, spinT = 0, spinTick = 0, coinsRide = 0, rainbow = false;
function grantItem() {
  if (heldItem || spinT > 0) return false;
  spinT = 1.1; spinTick = 0; sfx('box'); return true;
}
function useItem() {
  if (state !== 'race' || !kartOn() || !heldItem || spinT > 0) return;
  const it = heldItem; heldItem = null;
  power.id = it.id; power.t = it.secs;
  if (it.id === 'rocket') player.speed += 420;
  sfx('use'); toast(it.icon + ' ' + it.name, it.desc);
}
function updatePowers(dt) {
  if (spinT > 0) {
    spinT -= dt; spinTick -= dt;
    if (spinTick <= 0) { spinTick = 0.08; $('item').textContent = ITEMS[Math.floor(Math.random() * ITEMS.length)].icon; sfx('tick'); }
    if (spinT <= 0) { heldItem = ITEMS[Math.floor(Math.random() * ITEMS.length)]; sfx('got'); toast(heldItem.icon + ' ' + heldItem.name, 'Press F or ITEM to use it'); }
  }
  if (power.id) { power.t -= dt; if (power.t <= 0) power.id = null; }
  const want = power.id === 'giant' ? 2.2 : 1;
  if (player) player.scale += (want - player.scale) * Math.min(1, 4 * dt);
}

/* ---------- secrets ---------- */
const EGGS = { konami: 'Rainbow Code', rock: 'Island Trophy', duck: 'Big Duck', cow: 'Cow Lift', tower: 'Tower Top' };
const eggCount = () => Object.keys(EGGS).filter(k => R().eggs[k]).length;
function eggFound(id, sub) {
  if (R().eggs[id]) return false;
  R().eggs[id] = true; writeSave(); sfx('egg');
  toast('SECRET FOUND: ' + EGGS[id], (sub ? sub + '  ' : '') + eggCount() + ' of 5 secrets');
  for (let i = 0; i < 60; i++) puff(player.x, player.y, (Math.random() - .5) * 260, (Math.random() - .5) * 260, 4, 1.4, 5, player.gy + 20);
  return true;
}
function konami() {
  rainbow = !rainbow;
  if (!eggFound('konami', 'Rainbow paint unlocked.')) toast(rainbow ? 'Rainbow paint on' : 'Rainbow paint off');
  updateProgress();
}

/* ---------- start/finish line ----------
   A lap counts when the vehicle physically crosses the line at the start,
   on or off the track (a wide line, in the air, or cutting the grass), after
   riding most of the lap. The time is worked out to the fraction of a frame
   at which it crossed, so the clock stops exactly on the line. */
const LINE_REACH = 700;   // how far either side of the track the finish line counts
function lineSide(x, y) { const c = center[0], t = tang[0]; return (x - c.x) * t.x + (y - c.y) * t.y; }
function checkLine(b, px, py, dt) {
  if (mode !== 'race' || b.fin || state === 'countdown') return;
  const s0 = lineSide(px, py), s1 = lineSide(b.x, b.y);
  if (!(s0 < 0 && s1 >= 0)) return;                         // crossed forward this step
  const c = center[0], n = nor[0];
  if (Math.abs((b.x - c.x) * n.x + (b.y - c.y) * n.y) > LINE_REACH) return;
  if (b.prog < (b.laps + 1) * N - N * 0.35) return;          // must have ridden most of the lap
  const tc = b.stepEnd - dt * (s1 / (s1 - s0));              // exact crossing moment inside this step
  const lt = tc - b.lapStart;
  if (lt > 1 && (!b.bestLap || lt < b.bestLap)) b.bestLap = lt;
  b.laps++; b.lapStart = tc;
  if (b.laps >= LAPS) {
    b.fin = true; b.ft = tc;
    if (b === player) { b.ai = true; finishDelay = 1.6; beep(880, .5); callHook('finish'); }
  } else if (b === player) showBig(b.laps === LAPS - 1 ? 'FINAL LAP' : 'LAP ' + (b.laps + 1), 1.2);
}

function stepBike(b, inp, dt) {
  const px0 = b.x, py0 = b.y;   // where this step began, for the finish-line check
  const r = nearest(b.x, b.y, b.idx);
  let d = r.i - b.idx;
  if (d < -N / 2) d += N; else if (d > N / 2) d -= N;
  b.prog += d; b.idx = r.i; b.dist = r.d;
  b.on = r.d <= TW / 2 + 10 || (hilly && mode === 'free' && onStreet(b.x, b.y));
  if (mode === 'race' && r.d > TW * 2.2 && !b.fin) respawn(b);

  const me = b === player, pw = me ? power.id : null;
  const air = b.air > 0;
  const V = b.veh, offBase = mode === 'free' ? 0.85 : (r.d > TW * 0.95 ? 0.4 : 0.58);
  // Regular / Fast / Mega Fast: races scale the tuned speeds, free roam uses a top speed in mph
  const sm = SPD(), rs = sm.race, rsq = Math.sqrt(rs), FREE_TOP = sm.free / MPH, MAXR = MAX * rs;
  let maxV = mode === 'free' ? FREE_TOP * V.top : MAXR * V.top * (b.on ? 1 : offBase + (1 - offBase) * V.off);
  let acc = mode === 'free' ? Math.max(ACC, FREE_TOP * 0.8) * V.acc : ACC * rs * V.acc;
  if (pw === 'star') { maxV *= 1.35; acc *= 1.6; }
  if (pw === 'rocket') { maxV *= 1.8; acc *= 3; }
  const tank = me && has('tank');
  b.boost = pw === 'rocket';
  if (inp.nitro && b.nitro > 0) { b.boost = true; b.nitro = Math.max(0, b.nitro - (tank ? 24 : 36) * dt); if (mode !== 'free') maxV *= 1.38; acc *= 2; }
  else b.nitro = Math.min(100, b.nitro + (tank ? 16 : 7) * dt);
  const glide = me && air && inp.hop && b.zv < 0 && has('glide');
  const gMul = (pw === 'moon' ? 0.33 : 1) * (glide ? 0.3 : 1);

  if (!air) {
    if (inp.gas) b.speed += acc * dt;
    if (inp.brake) b.speed -= BRAKE * (mode === 'free' ? Math.max(1, FREE_TOP / MAX) : rs) * dt;
    b.speed -= b.speed * (b.on ? 0.22 : (mode === 'free' ? 0.3 : 0.85)) * dt;
    if (hilly && V.id !== 'ufo') b.speed -= 0.55 * GRAV * b.slope * dt;   // uphill slows you, downhill speeds you up
    if (b.speed > maxV) b.speed -= (b.speed - maxV) * Math.min(1, 3 * dt);
    b.speed = Math.max(0, mode === 'free' ? Math.min(b.speed, maxV * (pw === 'rocket' ? 1 : 1.25)) : b.speed);
    // faster settings turn and grip a little harder so corners stay drivable
    b.h += inp.steer * TURN * V.turn * (mode === 'free' ? 1 : rsq) * Math.min(1, b.speed / 70) * Math.max(0.3, 1 - 0.18 * b.speed / (mode === 'free' ? MAX : MAXR)) * dt;
  } else {
    b.h += inp.steer * TURN * V.turn * 0.8 * dt;
  }
  b.lean += (inp.steer * Math.min(1, b.speed / 200) * 0.5 * V.lean - b.lean) * Math.min(1, 8 * dt);
  b.wheel -= b.speed * dt / V.wr;
  const grip = air ? 1.6 : (b.on ? 12 : (mode === 'free' ? 9 : 6)) * V.grip * (mode === 'free' ? 1 : rsq), kk = 1 - Math.exp(-grip * dt);
  b.vx += (Math.cos(b.h) * b.speed - b.vx) * kk;
  b.vy += (Math.sin(b.h) * b.speed - b.vy) * kk;
  const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
  b.x = clamp(nx, 20, WW - 20); b.y = clamp(ny, 20, WH - 20);
  if (b.x !== nx || b.y !== ny) b.speed *= Math.max(0, 1 - 5 * dt);

  checkLine(b, px0, py0, dt);
  // walls: buildings, parked cars, bridge rails, the cable car
  const step = pw === 'giant' ? 32 : STEP;
  if (pw !== 'ghost' && (solids.length || dynSolids.length)) resolveSolids(b, step, pw === 'star');

  // terrain, jumps and landings
  const zq = b.gy + step - STEP;
  let th = terrainAt(b.x, b.y, zq);
  const wet = hilly && th < -0.5;
  const floats = wet && (pw === 'skim' || V.id === 'ufo');
  if (floats) th = WATER + 0.2;
  if (me && inp.hop && !b.hopHeld && !air && V.id !== 'ufo' && has('hop')) { b.zv = 300; b.air = 1; b.gy = th + 0.5; sfx('hop'); }
  b.hopHeld = !!inp.hop;
  if (V.id === 'ufo') {
    // the UFO hovers: Q / E (or the touch arrows) raise and lower it, and it glides over bumps
    b.alt = clamp((b.alt || 0) + ((inp.up ? 1 : 0) - (inp.down ? 1 : 0)) * 300 * dt, 0, 900);
    const goal = th + b.alt, k2 = Math.min(1, (b.alt > 0 ? 6 : 14) * dt);
    b.air = 0; b.zv = 0; b.gy += (goal - b.gy) * k2;
    if (b.gy < th) b.gy = th;
  } else if (b.air > 0) {
    b.zv -= GRAV * gMul * dt; b.gy += b.zv * dt;
    if (b.gy <= th) {
      const surfV = (th - b.th) / dt, impact = surfV - b.zv;
      b.gy = th; b.air = 0; b.zv = clamp(surfV, -300, 300);
      b.speed *= 1 - clamp((impact - 260) / 2200, 0, pw === 'star' ? 0 : 0.22);
      for (let i = 0; i < 9; i++) puff(b.x, b.y, (Math.random() - .5) * 120, (Math.random() - .5) * 120, 6, .6, floats ? 3 : (b.on && !hilly ? 0 : 1), th);
    }
  } else {
    const pred = b.gy + b.zv * dt - 0.5 * GRAV * gMul * dt * dt;
    // on the hills a crest launches you whenever the street drops away faster than you fall
    const lift = hilly ? pred > th + 0.08 : (b.zv > 70 && pred > th + 0.4);
    if (lift) { b.air = 1; b.gy = pred; b.zv -= GRAV * gMul * dt; }
    else { b.zv = clamp((th - b.gy) / dt, -600, 600); b.gy = th; }
  }
  // fell in the bay
  if (wet && !floats && b.gy < WATER - 3) { splash(b); return; }
  if (me && !b.air && !wet && (!hilly || th > 2.5) && time - b.safeT > 0.4) { b.safe = { x: b.x, y: b.y, h: b.h, gy: b.gy }; b.safeT = time; }

  const fx = Math.cos(b.h), fy = Math.sin(b.h);
  let ahead = terrainAt(b.x + fx * 18, b.y + fy * 18, zq);
  if (floats && ahead < WATER) ahead = th;
  b.slope = hilly ? clamp((baseH(b.x + fx * 18, b.y + fy * 18) - baseH(b.x, b.y)) / 18, -1, 1) : 0;
  let tp;
  if (V.id === 'ufo' && b.alt > 5) tp = 0;
  else if (b.air > 0) tp = Math.atan2(b.zv, Math.max(140, b.speed)) * 0.9;
  else tp = Math.atan2(ahead - th, 18);
  b.pitch += (tp - b.pitch) * Math.min(1, 10 * dt);
  b.th = th;

  // dust, spray and nitro flames
  if (!air && b.speed > 70 && Math.random() < 0.75 && (floats || !hilly || !b.on)) {
    puff(b.x - fx * 15, b.y - fy * 15, -fx * 25 + (Math.random() - .5) * 40, -fy * 25 + (Math.random() - .5) * 40, 4 + Math.random() * 3, .5 + Math.random() * .3, floats ? 3 : (b.on ? 0 : 1), th);
  }
  if (b.boost) puff(b.x - fx * 20, b.y - fy * 20, -fx * 90 + (Math.random() - .5) * 30, -fy * 90 + (Math.random() - .5) * 30, 3, .25, 2, b.gy);
  if (pw === 'star' && Math.random() < 0.6) puff(b.x, b.y, (Math.random() - .5) * 60, (Math.random() - .5) * 60, 3, .5, 5, b.gy + 10);
}
function splash(b) {
  for (let i = 0; i < 40; i++) puff(b.x, b.y, (Math.random() - .5) * 200, (Math.random() - .5) * 200, 7, 1, 3, WATER);
  if (b === player) { sfx('splash'); toast('SPLASH!', mode === 'free' ? 'Tip: a Water Skimmer item lets you drive on the bay' : ''); }
  if (mode === 'race' || b.ai) respawn(b); else respawn(b, true);
}

function collide() {
  for (let i = 0; i < bikes.length; i++) for (let j = i + 1; j < bikes.length; j++) {
    const a = bikes[i], b = bikes[j];
    if (a.air > 0 || b.air > 0) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    const rr = a.veh.rad * a.scale + b.veh.rad * b.scale;
    if (d > 0 && d < rr) {
      const o = (rr - d) / 2, nx = dx / d, ny = dy / d, wa = a.scale / (a.scale + b.scale), wb = 1 - wa;
      a.x -= nx * o * 2 * wb; a.y -= ny * o * 2 * wb; b.x += nx * o * 2 * wa; b.y += ny * o * 2 * wa;
      a.speed *= 0.99; b.speed *= 0.99;
    }
  }
}

function ranking() {
  return bikes.slice().sort((a, b) => ((a.fin ? 0 : 1) - (b.fin ? 0 : 1)) || (a.fin ? a.ft - b.ft : b.prog - a.prog));
}

/* ---------- update ---------- */
let time = 0;
function update(dt) {
  time += dt;
  if (state === 'countdown') {
    const before = Math.ceil(cd);
    cd -= dt;
    const n = Math.ceil(cd);
    if (cd > 0 && n !== before) { showBig(String(n)); beep(440, .18); }
    if (cd <= 0) { state = 'race'; raceTime = 0; goTimer = 0.9; showBig('GO!'); beep(880, .4); }
  } else if (state === 'race' || state === 'results') {
    raceTime += dt;
    if (goTimer > 0) { goTimer -= dt; if (goTimer <= 0) $('big').hidden = true; }
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').hidden = true; }
  if (hilly) moveCableCar(dt);
  const live = state === 'race' || state === 'results';
  if (live) {
    for (const b of bikes) {
      let inp;
      if (b.ai) inp = botInput(b, time);
      else {
        const brake = K.brake || T.brake;
        const gas = K.gas || T.gas || (touchMode() && save.autoGas && !brake), left = K.left || T.left, right = K.right || T.right;
        // keyboard keys first; otherwise the touch drag circle gives a smooth, variable steer
        const keyTgt = (right ? 1 : 0) - (left ? 1 : 0);
        const tgt = keyTgt || (T.stickOn ? T.steerX : 0);
        b.steerS += (tgt - b.steerS) * Math.min(1, 11 * dt);
        inp = { steer: b.steerS, gas, brake, nitro: K.nitro || T.nitro, up: K.up || T.up, down: K.down || T.down, hop: K.hop || T.hop };
      }
      const sub = clamp(Math.ceil(b.speed * dt / 40), 1, 60);   // small steps at high speed so walls and jumps are never skipped
      for (let q = 0; q < sub; q++) { b.stepEnd = raceTime - dt + (q + 1) * dt / sub; stepBike(b, inp, dt / sub); }
      // a computer rider pinned against a wall (overshot a corner at high speed) goes back on the track
      if (b.ai && !b.fin && mode === 'race' && state === 'race') {
        if (b.prog > (b.pmax ?? -1e9)) { b.pmax = b.prog; b.stuckT = 0; b.stuckN = 0; }
        else if ((b.stuckT = (b.stuckT || 0) + dt) > 3) {
          // first time: back onto the track where it is. Still stuck after that (the track line itself
          // is blocked there, so the same spot traps it again): move it a little way up the track.
          b.stuckN = (b.stuckN || 0) + 1;
          if (b.stuckN >= 2) skipAhead(b, 8); else respawn(b);
          b.stuckT = 0;
        }
      }
    }
    collide();
    if (state === 'race' && player.fin) {
      finishDelay -= dt;
      if (finishDelay <= 0) showResults();
    }
    updatePowers(dt);
    if (kartOn()) updateCollect(dt);
    if (LV) levelTick(dt);
    if (mode === 'free' && state === 'race') { freeTop = Math.max(freeTop, Math.hypot(player.vx, player.vy) * MPH); if (time - freeSaveT > 5) { freeSaveT = time; saveFree(); } }
    callHook('update', dt);
  }
  updateKnock(dt, live);
  if (hilly) townTick(dt, live);
  updateCrowd(dt);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 0.94; p.vy *= 0.94; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);

  // camera views
  const sp = Math.hypot(player.vx, player.vy);
  const vm = state === 'menu' ? 0 : viewMode;
  const fp = vm === 3, top = vm === 5;
  if (state === 'menu') cam.h += dt * 0.35;
  else cam.h += wrapPi(player.h - cam.h) * Math.min(1, (fp ? 16 : 5) * dt);
  const ch = Math.cos(cam.h), sh = Math.sin(cam.h), boost = player.boost ? 1 : 0;
  const pv = player.veh, ps = player.scale;
  const V = [
    state === 'menu' && hilly ? { d: 230, h: 150, look: 40, fov: 62 } : { d: (78 + sp * 0.045 + boost * 12) * pv.cam * ps * (hudFree.active ? 0.85 : 1), h: (34 + sp * 0.01) * pv.hc * ps * (hudFree.active ? 0.85 : 1), look: 70, fov: 66 },
    { d: (150 + sp * 0.08) * pv.cam * ps, h: (80 + sp * 0.02) * pv.hc * ps, look: 100, fov: 62 },
    { d: (46 + sp * 0.02) * pv.cam * ps, h: 15 * pv.hc * ps, look: 60, fov: 72 },
    null,
    { d: -90 * pv.cam * ps, h: 30 * pv.hc * ps, look: 0, fov: 62 },
    null
  ][vm];
  let tf = 66;
  camera.up.set(0, 1, 0);
  if (fp) {
    camera.position.set(player.x + ch * 9, player.gy + pv.fp * ps, player.y + sh * 9);
    camera.lookAt(player.x + ch * 120, player.gy + 30, player.y + sh * 120);
    camera.rotateZ(-player.lean * 0.7);
    cam.x = camera.position.x - ch * 80; cam.y = camera.position.z - sh * 80; cam.z = 40 + player.gy;
    tf = 78 + Math.min(1, sp / (MAX * SPD().race)) * 14 + boost * 8;
  } else if (top) {
    const lx = player.x + ch * 110, ly = player.y + sh * 110;
    camera.up.set(ch, 0, sh);
    camera.position.set(lx, 520 + (hilly ? player.gy : 0), ly);
    camera.lookAt(lx, hilly ? player.gy : 0, ly);
    cam.x = player.x - ch * 80; cam.y = player.y - sh * 80; cam.z = 40 + player.gy;
    tf = 58;
  } else {
    const ck = (state === 'menu' || player.speed * dt > 40) ? 1 : Math.min(1, 16 * dt), gk = player.veh.id === 'ufo' ? 0.95 : 0.5;
    // on the hills the camera follows the street height fully and the jump height partly
    const ref = hilly ? Math.min(player.th, player.gy) : 0, hg = V.h + ref + (player.gy - ref) * gk;
    cam.x += (player.x - ch * V.d - cam.x) * ck; cam.y += (player.y - sh * V.d - cam.y) * ck; cam.z += (hg - cam.z) * ck;
    const fl = terrainAt(cam.x, cam.y) + 14;
    cam.floor = fl > cam.floor ? fl : cam.floor + (fl - cam.floor) * Math.min(1, 6 * dt);
    camera.position.set(cam.x, Math.max(cam.z, cam.floor), cam.y);
    if (vm === 4) camera.lookAt(player.x, 22 * ps + player.gy, player.y);
    else camera.lookAt(player.x + ch * V.look, 12 + ref + (player.gy - ref) * (gk > 0.9 ? 0.9 : 0.6), player.y + sh * V.look);
    tf = V.fov + Math.min(1, sp / (MAX * SPD().race)) * 12 + boost * 8;
  }
  cam.fov += (tf - cam.fov) * Math.min(1, 4 * dt);
  applyCameraView(cam.fov);
  if (player.mesh) { player.mesh.visible = !fp || state === 'menu'; player.label.visible = !fp && !top && !hudFree.active; }   // on a phone your own name tag would sit under the tips

  // engine
  if (engGain && AC) {
    const sp = Math.hypot(player.vx, player.vy);
    const on = live && !muted;
    eng.frequency.value = 55 + Math.min(sp, 3000) * 0.38 + (K.gas || T.gas ? 14 : 0);
    engGain.gain.value = on ? 0.035 + Math.min(.03, sp / 9000) : 0;
  }
}

/* ---------- ui ---------- */
let bigEl = $('big');
function showBig(txt, secs) {
  const el = $('big'), clone = el.cloneNode(false);
  clone.textContent = txt; clone.hidden = false; el.replaceWith(clone);
  if (secs) { goTimer = Math.max(goTimer, secs); }
}
let toastT = 0;
function toast(title, sub, secs = 2.6) {
  const el = $('toast'); el.hidden = false; el.innerHTML = '';
  el.append(document.createTextNode(title));
  if (sub) { const s = document.createElement('small'); s.textContent = sub; el.append(s); }
  toastT = secs;
}
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || 'th');
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

function updateHud() {
  const rk = ranking(), pos = rk.indexOf(player) + 1;
  $('pos').innerHTML = pos + '<i>/' + bikes.length + '</i>';
  $('lap').innerHTML = clamp(player.laps + 1, 1, LAPS) + '<i>/' + LAPS + '</i>';
  $('time').textContent = fmt(Math.max(0, raceTime));
  $('spd').textContent = Math.round(Math.hypot(player.vx, player.vy) * MPH);
  $('nbar').style.width = player.nitro + '%';
  $('nbar').style.opacity = player.boost ? 1 : (player.nitro < 100 ? .75 : 1);
  if (mode === 'free') {
    $('coins').textContent = coinsRide;
    if (spinT <= 0) $('item').textContent = heldItem ? heldItem.icon : '–';
    $('eggs').innerHTML = eggCount() + '<i>/5</i>';
    const pw = $('pw');
    if (power.id) { const it = ITEMS.find(i => i.id === power.id); pw.hidden = false; pw.textContent = it.icon + ' ' + it.name + ' ' + Math.ceil(power.t); }
    else pw.hidden = true;
  }
  drawMini(rk);
}
let mctx = null, mw = 0, mh = 0;
function sizeMini() {
  const m = $('mini'), r = m.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
  mw = r.width; mh = r.height; m.width = mw * d; m.height = mh * d; mctx = m.getContext('2d'); mctx.setTransform(d, 0, 0, d, 0, 0);
}
let miniView = null;
function drawMini() {
  if (!mctx) return;
  if (mode === 'free' && player) {
    // widen the map smoothly so wherever you roam you stay on it
    const m = 500, x0 = Math.min(mb.x, player.x - m), y0 = Math.min(mb.y, player.y - m);
    const tgt = { x: x0, y: y0, w: Math.max(mb.x + mb.w, player.x + m) - x0, h: Math.max(mb.y + mb.h, player.y + m) - y0 };
    if (!miniView || state === 'menu') miniView = { ...tgt };
    for (const k of ['x', 'y', 'w', 'h']) miniView[k] += (tgt[k] - miniView[k]) * 0.08;
    // hard guarantee: even at Mega Fast the rider never outruns the smooth zoom
    const v = miniView, e = 150;
    if (player.x - e < v.x) { v.w += v.x - (player.x - e); v.x = player.x - e; }
    if (player.y - e < v.y) { v.h += v.y - (player.y - e); v.y = player.y - e; }
    if (player.x + e > v.x + v.w) v.w = player.x + e - v.x;
    if (player.y + e > v.y + v.h) v.h = player.y + e - v.y;
  } else miniView = { ...mb };
  const view = miniView;
  const pad = 12, sc = Math.min((mw - pad * 2) / view.w, (mh - pad * 2) / view.h);
  const ox = (mw - view.w * sc) / 2 - view.x * sc, oy = (mh - view.h * sc) / 2 - view.y * sc;
  const g = mctx; g.clearRect(0, 0, mw, mh);
  if (hilly) {
    const L = TOWN.land, I = TOWN.island;
    g.fillStyle = 'rgba(160,190,130,.28)';
    g.fillRect(L.x0 * sc + ox, L.y0 * sc + oy, (L.x1 - L.x0) * sc, (L.y1 - L.y0) * sc);
    g.beginPath(); g.arc(I.x * sc + ox, I.y * sc + oy, I.r * sc, 0, TAU); g.fill();
    g.fillRect(3850 * sc + ox, (lineY(3) - 30) * sc + oy, 600 * sc, 60 * sc);
  }
  g.beginPath(); for (let k = 0; k < N; k++) { const x = center[k].x * sc + ox, y = center[k].y * sc + oy; k ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath(); g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,240,220,.35)'; g.lineWidth = hilly ? 3 : 6; g.stroke();
  g.fillStyle = '#f6efe4'; g.fillRect(center[0].x * sc + ox - 1.5, center[0].y * sc + oy - 4, 3, 8);
  g.fillStyle = 'rgba(255,106,26,.85)';
  for (const f of jumps) if (f.straight) { const q = jumpPoint(f, f.L / 2, 0); g.fillRect(q.x * sc + ox - 1.5, q.y * sc + oy - 1.5, 3, 3); }
  if (mode === 'free') {
    g.fillStyle = '#ffd34a';
    for (const c of coins) if (c.alive) g.fillRect(c.x * sc + ox - 0.75, c.y * sc + oy - 0.75, 1.5, 1.5);
  }
  for (const b of bikes.slice().reverse()) {
    g.fillStyle = b.color; g.strokeStyle = b === player ? '#fff' : 'rgba(0,0,0,.5)'; g.lineWidth = b === player ? 1.5 : 1;
    // never let a dot slide off the map: pin it to the edge if it ever gets there
    const dx = clamp(b.x * sc + ox, 5, mw - 5), dy = clamp(b.y * sc + oy, 5, mh - 5);
    g.beginPath(); g.arc(dx, dy, b === player ? 4.5 : 3.2, 0, TAU); g.fill(); g.stroke();
  }
}

/* ---------- records: best times per track and mode, per rider ---------- */
let freeTop = 0, freeSaveT = 0, riding = false;
// keep the best free-roam ride: most coins and top speed
function saveFree() {
  if (!riding || mode !== 'free' || trackIdx < 0) return;
  const f = recFor(TRACKS[trackIdx].id, 'free'); let ch = false;
  if (save.kart && coinsRide > (f.coins || 0)) { f.coins = coinsRide; ch = true; }
  if (Math.round(freeTop) > (f.top || 0)) { f.top = Math.round(freeTop); f.veh = player.veh.name; ch = true; }
  if (ch) writeSave();
}
function endRide() { saveFree(); riding = false; freeTop = 0; }
addEventListener('pagehide', saveFree);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveFree(); });
function recordRace(pos) {
  const rc = recFor(TRACKS[trackIdx].id, raceKey()), msgs = [];
  rc.races = (rc.races || 0) + 1;
  if (pos === 1) rc.wins = (rc.wins || 0) + 1;
  if (!rc.best || player.ft < rc.best) { msgs.push(rc.best ? 'New best time!' : 'First record set!'); rc.best = player.ft; rc.veh = player.veh.name; }
  if (player.bestLap && (!rc.lap || player.bestLap < rc.lap)) { if (rc.lap) msgs.push('New best lap!'); rc.lap = player.bestLap; }
  if (!rc.pos || pos < rc.pos) rc.pos = pos;
  writeSave();
  return msgs;
}
function trackRecText(id) {
  const r = (R().rec || {})[id] || {}, rc = r[raceKey()], f = r.free, parts = [];
  if (rc && rc.best) parts.push(SPD().name + ' race best ' + fmt(rc.best) + (rc.lap ? ', lap ' + fmt(rc.lap) : '') + ', ' + (rc.wins || 0) + ' win' + (rc.wins === 1 ? '' : 's'));
  if (f && (f.coins || f.top)) parts.push('Free roam ' + (f.coins ? f.coins + ' coins, ' : '') + 'top ' + (f.top || 0) + ' mph');
  return save.cur + ' on ' + TRACKS.find(t => t.id === id).name + ': ' + (parts.length ? parts.join('. ') + '.' : 'no runs yet.');
}
function updateTrackRec() { if (trackIdx >= 0 && trackIdx < TRACKS.length) $('trackrec').textContent = trackRecText(TRACKS[trackIdx].id); }
// one row per rider and speed that has a race record, plus that rider's free-roam bests
function showRecords() {
  const names = Object.keys(save.riders), cell = s => '<td>' + s + '</td>';
  const keys = [['race', 'regular'], ['race:fast', 'fast'], ['race:mega', 'mega']];
  let h = '';
  for (const t of TRACKS) {
    h += '<tr class="rh"><td colspan="5">' + t.name + '</td></tr><tr class="rl"><td>Rider</td><td>Race best</td><td>Best lap</td><td>Wins</td><td>Free roam</td></tr>';
    let any = false;
    for (const n of names) {
      const r = (save.riders[n].rec || {})[t.id]; if (!r) continue;
      const f = r.free || {}, rows = keys.filter(([k]) => r[k] && r[k].best);
      const freeCell = (f.coins ? f.coins + ' coins<br>' : '') + (f.top ? f.top + ' mph' : '–');
      if (!rows.length && !f.top && !f.coins) continue;
      any = true;
      const me = n === save.cur ? 'me' : '';
      if (!rows.length) h += '<tr class="' + me + '">' + cell(escapeHtml(n)) + cell('–') + cell('–') + cell('–') + cell(freeCell) + '</tr>';
      rows.forEach(([k, sp], i) => {
        const rc = r[k];
        h += '<tr class="' + me + '">' + cell(escapeHtml(n) + '<small>' + SPEEDS[sp].name + '</small>') + cell(fmt(rc.best) + '<small>' + escapeHtml(rc.veh || '') + '</small>') +
          cell(rc.lap ? fmt(rc.lap) : '–') + cell((rc.wins || 0) + ' of ' + (rc.races || 0)) + cell(i === 0 ? freeCell : '') + '</tr>';
      });
    }
    if (!any) h += '<tr><td colspan="5" class="none">No runs yet</td></tr>';
  }
  $('rectable').innerHTML = h;
  $('records').hidden = false; $('records').querySelector('.card').scrollTop = 0; $('recClose').focus({ preventScroll: true });
}
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* ---------- rider names ---------- */
let nameMode = null;
function fillRiders() {
  const sel = $('riderSel'); sel.innerHTML = '';
  for (const n of Object.keys(save.riders)) { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); }
  sel.value = save.cur;
}
function pickRider(n) {
  if (!save.riders[n]) return;
  save.cur = n; writeSave(); fillRiders(); updateProgress(); updateTrackRec();
  if (state === 'menu') resetRace();
}
function showNameRow(kind) {
  nameMode = kind; $('nameRow').hidden = false;
  $('nameIn').value = kind === 'rename' ? save.cur : ''; $('nameIn').focus(); $('nameMsg').textContent = '';
}
function hideNameRow() { nameMode = null; $('nameRow').hidden = true; }
function saveName() {
  const n = $('nameIn').value.trim().replace(/\s+/g, ' ').slice(0, 14);
  if (!n) { $('nameMsg').textContent = 'Type a name first.'; return; }
  if (save.riders[n] && (nameMode === 'new' || n !== save.cur)) { $('nameMsg').textContent = 'That name is taken. Pick it from the list instead.'; return; }
  if (nameMode === 'rename') { const d = save.riders[save.cur]; delete save.riders[save.cur]; save.riders[n] = d; }
  else if (!save.riders[n]) save.riders[n] = { bank: 0, eggs: {}, gold: false, rec: {} };
  hideNameRow(); pickRider(n);
}
$('riderSel').addEventListener('change', e => pickRider(e.target.value));
$('riderNew').addEventListener('click', () => showNameRow('new'));
$('riderRen').addEventListener('click', () => showNameRow('rename'));
$('nameOk').addEventListener('click', saveName);
$('nameCancel').addEventListener('click', hideNameRow);
$('recBtn').addEventListener('click', showRecords);
$('recClose').addEventListener('click', () => { $('records').hidden = true; });
/* ---------- free roam power-ups switch ---------- */
function setKart(on) {
  save.kart = on; writeSave();
  document.body.dataset.kart = on ? '1' : '0';
  document.querySelectorAll('.kt').forEach(b => b.setAttribute('aria-checked', String((b.dataset.kart === '1') === on)));
  if (state === 'menu') resetRace();
}
document.querySelectorAll('.kt').forEach(b => b.addEventListener('click', () => setKart(b.dataset.kart === '1')));

function showResults() {
  state = 'results';
  if (LV) { levelResults(); return; }
  $('lvNext').hidden = true; $('lvMapB').hidden = true; $('again').textContent = 'Race again';
  const rk = ranking(), pos = rk.indexOf(player) + 1, msgs = recordRace(pos);
  $('rtitle').textContent = pos === 1 ? 'You won the race' : 'You finished ' + ord(pos);
  $('rsub').textContent = LAPS + ' laps, ' + fmt(player.ft) + (player.bestLap ? '. Best lap ' + fmt(player.bestLap) : '') + '.' + (msgs.length ? '  ' + msgs.join(' ') : '');
  $('rtable').innerHTML = rk.map((b, i) =>
    '<tr class="' + (b === player ? 'me' : '') + '"><td>' + (i + 1) + '</td><td><span class="dot" style="background:' + b.color + '"></span>' + b.name + '</td><td>' + (b.fin ? fmt(b.ft) : 'Still racing') + '</td></tr>').join('');
  $('results').hidden = false;
  $('again').focus();
  callHook('results', pos);
}
let sidewaysTipShown = false;   // the phone "turn sideways" tip shows once per visit
function startRace() {
  initAudio(); endRide();
  ctlUsed.keys = false; ctlUsed.touch = false;
  $('menu').hidden = true; $('results').hidden = true;
  document.body.dataset.mode = mode;
  document.body.dataset.level = LV ? '1' : '';
  resetRace();
  if (mode === 'free') {
    state = 'race'; raceTime = 0; goTimer = 0; $('big').hidden = true; showBig('FREE ROAM'); goTimer = 1.2; beep(660, .2);
    riding = true; freeTop = 0; freeSaveT = time;
    if (coins.length) setTimeout(() => toast('Grab coins and ? boxes', hilly ? 'There are 5 secrets hidden in Bay City' : 'Coins unlock new powers'), 1300);
  }
  else { state = 'countdown'; cd = 3; showBig('3'); beep(440, .18); }
  // phones only (never tablets), and only once per visit
  if (touchMode() && isPhone() && innerHeight > innerWidth && !sidewaysTipShown && (sidewaysTipShown = true)) setTimeout(() => toast('Turn your phone sideways', 'for a wider view of the road'), mode === 'free' ? 4200 : 3300);
  layoutHud();
  if (LV) levelIntro();
  callHook('start');
}
let menuLevels = false;   // the Levels mode card is picked: Start opens the level map (levels race in mode 'race')
function setMode(m) {
  menuLevels = m === 'levels';
  if (menuLevels) m = 'race';
  mode = m;
  document.querySelectorAll('.mode').forEach(b => b.setAttribute('aria-checked', String(menuLevels ? b.dataset.m === 'levels' : b.dataset.m === m)));
  $('start').textContent = menuLevels ? 'Pick a level' : m === 'free' ? 'Start free roam' : 'Start race';
  $('kartpick').hidden = m !== 'free'; speedLabels();
  if (state === 'menu') resetRace();
}
function showMenu() {
  if (LV) levelExit();   // back to the map and vehicle picked in the menu
  endRide();
  state = 'menu'; $('results').hidden = true; $('menu').hidden = false; $('big').hidden = true; $('toast').hidden = true;
  document.body.dataset.mode = 'race';
  resetRace();
  updateProgress(); updateTrackRec();
  layoutHud();
  callHook('menu');
}
function updateProgress() {
  const next = UNLOCKS.find(u => R().bank < u.at);
  const got = UNLOCKS.filter(u => R().bank >= u.at).map(u => u.name);
  $('progress').textContent = save.cur + "'s coin bank: " + R().bank + '  ·  Secrets: ' + eggCount() + '/5  ·  ' +
    (got.length ? 'Unlocked: ' + got.join(', ') + '.  ' : '') + (next ? 'Next: ' + next.name + ' at ' + next.at + ' coins.' : 'Every power unlocked!');
}
document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.m)));
function setSpeed(k) {
  if (!SPEEDS[k]) return;
  save.speed = k; writeSave();
  document.querySelectorAll('.spd').forEach(x => x.setAttribute('aria-checked', String(x.dataset.sp === k)));
  speedLabels(); updateTrackRec();
}
// each button shows the top speed for the chosen mode (dirt bike in a race)
function speedLabels() {
  document.querySelectorAll('.spd').forEach(x => {
    const s = SPEEDS[x.dataset.sp], mph = mode === 'free' ? s.free : Math.round(MAX * s.race * MPH);
    x.querySelector('small').textContent = 'up to ' + mph + ' mph';
  });
}
document.querySelectorAll('.spd').forEach(b => b.addEventListener('click', () => setSpeed(b.dataset.sp)));
$('menuBtn').addEventListener('click', e => { showMenu(); e.currentTarget.blur(); });
$('change').addEventListener('click', showMenu);
$('start').addEventListener('click', () => menuLevels ? openLevelMap() : startRace());
$('again').addEventListener('click', startRace);

/* ---------- track menu ---------- */
function drawPreview(c, def) {
  const g = c.getContext('2d'), pts = splinePoints(def.cp), th = def.theme;
  g.fillStyle = def.town ? '#3b7a92' : th.grass; g.fillRect(0, 0, c.width, c.height);
  let a = 1e9, b = 1e9, e = -1e9, f = -1e9;
  for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); e = Math.max(e, p[0]); f = Math.max(f, p[1]); }
  if (def.town) { a = 150; b = 150; e = 5050; f = 3100; }
  const pad = def.town ? 8 : 20, sc = Math.min((c.width - pad * 2) / (e - a), (c.height - pad * 2) / (f - b));
  const ox = (c.width - (e - a) * sc) / 2 - a * sc, oy = (c.height - (f - b) * sc) / 2 - b * sc;
  if (def.town) {
    const L = TOWN.land, I = TOWN.island;
    g.fillStyle = '#d9c896'; g.fillRect(L.x0 * sc + ox, L.y0 * sc + oy, (L.x1 - L.x0) * sc, (L.y1 - L.y0) * sc);
    g.fillStyle = '#8fa86a'; g.fillRect((L.x0 + 160) * sc + ox, (L.y0 + 160) * sc + oy, (L.x1 - L.x0 - 320) * sc, (L.y1 - L.y0 - 380) * sc);
    g.fillStyle = '#d9c896'; g.beginPath(); g.arc(I.x * sc + ox, I.y * sc + oy, I.r * sc, 0, TAU); g.fill();
    g.fillStyle = '#c0362c'; g.fillRect(3700 * sc + ox, (lineY(3) - 25) * sc + oy, 900 * sc, 50 * sc);
    g.fillStyle = '#8a6a4a'; g.fillRect((lineX(4) - 50) * sc + ox, 2900 * sc + oy, 100 * sc, 600 * sc);
  }
  const path = () => { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0] * sc + ox, p[1] * sc + oy) : g.moveTo(p[0] * sc + ox, p[1] * sc + oy)); g.closePath(); };
  g.lineJoin = 'round'; g.lineCap = 'round';
  path(); g.strokeStyle = th.berm1; g.lineWidth = def.town ? 9 : 16; g.stroke();
  path(); g.strokeStyle = def.town ? '#4a4c52' : th.dirt; g.lineWidth = def.town ? 6 : 11; g.stroke();
  g.fillStyle = '#ff6a1a'; for (const q of def.park || []) g.fillRect(q.x * sc + ox - 3, q.y * sc + oy - 3, 6, 6);
  const p0 = pts[0], p1 = pts[3], ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
  g.save(); g.translate(p0[0] * sc + ox, p0[1] * sc + oy); g.rotate(ang); g.fillStyle = '#f4efe6'; g.fillRect(-1.5, -9, 3, 18); g.restore();
}
function buildMenu() {
  const wrap = $('tracks'); wrap.innerHTML = '';
  TRACKS.forEach((def, i) => {
    buildTrackData(def); def.nJumps = jumps.length;
    const pts = splinePoints(def.cp); let len = 0;
    for (let k = 0; k < pts.length; k++) { const q = pts[(k + 1) % pts.length]; len += Math.hypot(q[0] - pts[k][0], q[1] - pts[k][1]); }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'trk'; b.setAttribute('role', 'radio'); b.dataset.i = i;
    b.dataset.tip = 'Ride ' + def.name + ': ' + def.laps + ' laps in a race';
    const c = document.createElement('canvas'); c.className = 'pv'; c.width = 256; c.height = 168; drawPreview(c, def);
    const info = document.createElement('div'); info.className = 'ti';
    info.innerHTML = '<small>' + def.tag + '</small><b>' + def.name + '</b><span>' + def.blurb + '</span><small style="color:var(--muted)">' +
      (len / 10000 * 0.621371).toFixed(1) + ' mi lap &middot; ' + def.laps + ' laps &middot; ' + def.nJumps + ' jumps' + (def.town ? ' &middot; hills, coins and secrets' : '') + '</small>';
    b.append(c, info);
    b.addEventListener('click', () => selectTrack(i));
    wrap.appendChild(b);
  });
  buildTrackData(TRACKS[trackIdx]);
  markTrack();
}
function buildVehicles() {
  const wrap = $('vehicles'); wrap.innerHTML = '';
  const labels = ['Speed', 'Accel', 'Handling', 'Off-road'];
  VEHICLES.forEach((v, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'veh'; b.setAttribute('role', 'radio'); b.dataset.i = i;
    b.dataset.tip = 'Ride the ' + v.name + ' (or press ' + (i + 1) + ')';
    b.innerHTML = '<b>' + v.name + '</b><span>' + v.blurb + '</span>' + v.bars.map((n, k) =>
      '<div class="sb"><em style="font-style:normal">' + labels[k] + '</em><div class="pips">' + [1, 2, 3, 4, 5].map(p => '<i' + (p <= n ? ' class="on"' : '') + '></i>').join('') + '</div></div>').join('');
    b.addEventListener('click', () => selectVehicle(i));
    wrap.appendChild(b);
  });
  markVehicle();
}
function markVehicle() { document.querySelectorAll('.veh').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.i === vehIdx))); }
function selectVehicle(i) {
  vehIdx = i; markVehicle();
  if (state === 'menu') resetRace();
}
function markTrack() {
  document.querySelectorAll('.trk').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.i === trackIdx)));
}
function selectTrack(i) {
  if (state !== 'menu') return;
  if (i !== trackIdx) loadTrack(i);
  markTrack(); updateTrackRec();
}
