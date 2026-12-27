"use strict";
/* =====================================================================
   Dust Devil MX
   Part 1: helpers, save data, track list, the Bay City town layout,
   terrain (hills + jumps + solids) and collision.
   ===================================================================== */
const $ = id => document.getElementById(id);
const cv = $('game');
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapPi = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- version ----------
   Bump GAME_VERSION and add a CHANGELOG entry with every change.
   SAVE_SCHEMA only goes up when the saved-data layout changes (add a migration below). */
const GAME_VERSION = 'v15';
const CHANGELOG = [
  ['v15', 'New: Levels! Work your way up through 12 races in 3 cups: flat track at the county fair, motocross, a hare scramble in the woods where you chase the Hare, time trials, supercross and city street races. Grab coins and nitro cans, find the 3 big gold coins on every level, and earn up to 3 stars.'],
  ['v14', 'New: a big More games button next to Start race, so you can hop back to the arcade any time.'],
  ['v13', 'New: your name works in Operation Bot Nap too, our new spy laser-tag game. Find it on More games.'],
  ['v12', 'New: a big Play now button at the top of My rider, so you can jump straight into a race right after you pick your name.'],
  ['v11', 'New: a More games link at the bottom of the menu opens Launch Pad, where all our games live. And Beat the leader on Launch Pad now opens Dust Devil MX right on that track.'],
  ['v10', 'Behind the scenes: the online part of the game (rider names, leaderboards, family boards and challenges) now comes from the same shared code as Sky Spangled, so fixes reach both games at once. Nothing changes in how you ride.'],
  ['v9', 'Online leaderboards! On the web version, pick a rider name made from fun words (the same name works in Sky Spangled), race onto the Everyone board, join your family board with its code, and send a friend a challenge link with your ghost to race. Phones get a roomier screen: the bike sits in the open space between the buttons, pop-up tips stay out of the way, and the "turn sideways" tip only shows on phones. Hold any menu button (or hover over it) to see what it does.'],
  ['v8', 'Race times now stop at the exact moment you cross the finish line, even if you are off the track or in the air. The minimap always shows where you are in free roam. Touch mode works on iPads.'],
  ['v7', 'Graphics setting. High (the default) adds real sun shadows that follow you, glossy paint, sparkling water and a lower, stronger sun. Low is the original flat look and the fastest. If High runs slowly the game switches itself to Low and tells you.'],
  ['v6', 'Easier touch steering: a bigger drag circle, and a thumb anywhere in the lower-left corner steers. Full turn needs a shorter slide.'],
  ['v5', 'Touch screen steering is now a drag circle: drag the knob left or right, and the further you drag, the harder you turn.'],
  ['v4', 'Speed settings are now Regular, Fast and Mega Fast, for races and free roam. Race records are kept separately for each speed. Funny spectators line every track, and a chicken mascot sometimes runs across the road. Fixes: computer riders no longer get stuck on walls at high speed, memory no longer builds up when switching maps, and the UFO is back on key 5 with the Golden Bolt on key 6.'],
  ['v3', 'Miles per hour. Rider names with saved best times and scores for every map and mode. Power-ups on/off switch for free roam. Golden Bolt gold supercar.'],
  ['v2', 'Bay City town map with hills, pier, barges, bridge and island. Coins, ? box items and unlockable powers in free roam. 5 hidden secrets. Touch screen mode for phones. Runs fully offline.'],
  ['v1', 'The original game: 4 maps, 5 vehicles, race and free roam.']
];
const SAVE_SCHEMA = 4;
/* hooks: the online layer (dd_online.js) plugs in here. The game calls each one at a fixed
   moment and never depends on what they do, so the offline copy plays exactly the same. */
const hooks = { start() {}, update() {}, draw() {}, finish() {}, menu() {}, results() {} };
// Levels mode is offline-style play: no ghosts, challenges or leaderboard posts, so only the menu hook runs
const callHook = (name, ...a) => { if (LV && name !== 'menu') return; try { hooks[name](...a); } catch (e) { console.warn('hook ' + name, e); } };
/* speed settings: race multiplies the tuned race physics, free is the free-roam top speed in mph */
const SPEEDS = {
  regular: { name: 'Regular', race: 1, free: 150 },
  fast: { name: 'Fast', race: 1.45, free: 320 },
  mega: { name: 'Mega Fast', race: 2, free: 1000 }
};

/* ---------- save data (coins bank, secrets found) ----------
   localStorage works for a file opened straight from a Chromebook's
   Downloads folder; every access is wrapped so a blocked store never
   breaks the game. */
const SAVE_KEY = 'dustdevilmx.v1';
const save = (() => {
  const fresh = { bank: 0, eggs: {}, gold: false };
  try { return Object.assign(fresh, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (_) { return fresh; }
})();
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) {} }
/* riders: each name keeps its own coin bank, secrets, gold paint and records.
   Older saves (one shared bank) move into the first rider. */
if (!save.riders || typeof save.riders !== 'object') save.riders = {};
if (!Object.keys(save.riders).length) save.riders['Rider 1'] = { bank: save.bank || 0, eggs: save.eggs || {}, gold: !!save.gold, rec: {} };
delete save.bank; delete save.eggs; delete save.gold;
if (!save.riders[save.cur]) save.cur = Object.keys(save.riders)[0];
if (typeof save.kart !== 'boolean') save.kart = true;
if (!SPEEDS[save.speed]) save.speed = 'regular';
if (save.gfx !== 'high' && save.gfx !== 'low') save.gfx = 'high';   // graphics quality, High by default
/* LV: the level being played in Levels mode (set by g4_levels.js), or null in Race and Free roam.
   A level picks its own speed, so its goals stay fair whatever speed the menu is set to. */
let LV = null;
const SPD = () => SPEEDS[(LV && LV.speed) || save.speed];
// race records: 'race' is Regular (all v3 races were Regular), the others get their own slot
const raceKey = () => save.speed === 'regular' ? 'race' : 'race:' + save.speed;
save.v = SAVE_SCHEMA;   // future layout changes migrate from here   // free roam power-ups (coins, ? boxes, items)
const R = () => save.riders[save.cur];
function recFor(trackId, m) {
  const r = R(); r.rec = r.rec || {};
  const t = r.rec[trackId] = r.rec[trackId] || {};
  return t[m] = t[m] || {};
}
const MPH = 0.4 * 0.621371;   // game units per second to miles per hour

/* ---------- constants ---------- */
let LAPS = 3;
const TW = 150, SP = 12;
let WW = 3600, WH = 2400, WS = 1.1, TX = 0, TY = 0, TWW = 3600, THH = 2400; // WW/WH: play area; TX..THH: the part covered by the ground texture
const MAX = 540, ACC = 520, BRAKE = 640, TURN = 3.5, RAMP_H = 18;
let GRASS = '#4f6d3b', DIRT = '#c48a4e', theme = null;
const WATER = 0.4;      // sea level on the town map
const STEP = 9;         // how tall a ledge the wheels can roll up onto

/* ---------- Bay City: the hilly town ----------
   Streets run on a 320-unit grid. Hill heights are set at each
   intersection and blended across the blocks with flat spots at the
   crossings, the way San Francisco streets level off at each corner.
   That flat-then-drop shape is what throws you into the air. */
const TOWN = {
  G: 320, GX: 400, GY: 360, NI: 10, NJ: 7,          // grid lines i = 0..NI, j = 0..NJ
  land: { x0: 200, y0: 200, x1: 3900, y1: 3000, r: 300 },
  island: { x: 4760, y: 1300, r: 280 },
  hills: [[950, 650, 110, 380], [1500, 1350, 128, 480], [2800, 840, 136, 420], [3150, 1600, 94, 400]],
  cableX: 2000,                                     // cable car street (grid line i = 5)
  tower: { x: 2800, y: 840, r: 52, h: 210 },
  cow: { x: 880, y: 2120 },
  trophy: { x: 4690, y: 1400 },
  lighthouse: { x: 4830, y: 1220, r: 34, h: 150 },
  duck: { x: 2580, y: 3860 },
  dock: { x0: 1420, y0: 3130, x1: 1580, y1: 3210, top: 6 }
};
const lineX = i => TOWN.GX + i * TOWN.G;
const lineY = j => TOWN.GY + j * TOWN.G;
// block (i, j) sits between grid lines i..i+1 and j..j+1
const BLOCK = { '7,1': 'tower', '5,2': 'garden', '6,2': 'garden', '5,3': 'garden', '6,3': 'garden',
  '1,5': 'cow', '2,2': 'park', '4,5': 'park', '6,5': 'construction',
  '8,3': 'downtown', '9,3': 'downtown', '8,4': 'downtown', '9,4': 'downtown', '8,5': 'downtown', '9,5': 'downtown' };
const blockType = (i, j) => BLOCK[i + ',' + j] || 'build';
// the crooked street replaces this straight block of grid line i = 6
const isCrookedGap = (x, y) => Math.abs(x - lineX(6)) < 70 && y > lineY(2) + 40 && y < lineY(4) - 40;

const HG = []; // hill height at each intersection
for (let i = 0; i <= TOWN.NI; i++) {
  HG.push([]);
  for (let j = 0; j <= TOWN.NJ; j++) {
    const x = lineX(i), y = lineY(j);
    HG[i].push(TOWN.hills.reduce((h, [cx, cy, A, s]) => h + A * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s)), 0));
  }
}
function hillsAt(x, y) {
  const u = clamp((x - TOWN.GX) / TOWN.G, 0, TOWN.NI - 1e-6), v = clamp((y - TOWN.GY) / TOWN.G, 0, TOWN.NJ - 1e-6);
  const i = Math.floor(u), j = Math.floor(v), fu = smooth(0.18, 0.82, u - i), fv = smooth(0.18, 0.82, v - j);
  return (HG[i][j] * (1 - fu) + HG[i + 1][j] * fu) * (1 - fv) + (HG[i][j + 1] * (1 - fu) + HG[i + 1][j + 1] * fu) * fv;
}
// signed distance to the coastline, positive on land
function coastD(x, y) {
  const L = TOWN.land, cx = (L.x0 + L.x1) / 2, cy = (L.y0 + L.y1) / 2;
  const qx = Math.abs(x - cx) - (L.x1 - L.x0) / 2 + L.r, qy = Math.abs(y - cy) - (L.y1 - L.y0) / 2 + L.r;
  const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - L.r;
  const d = -sd + 12 * Math.sin(x / 173 + 0.7) + 9 * Math.sin(y / 131 + 2.1);
  const I = TOWN.island, di = I.r - Math.hypot(x - I.x, y - I.y) + 14 * Math.sin(Math.atan2(y - I.y, x - I.x) * 5);
  return Math.max(d, di);
}
let hilly = false; // true while the town map is loaded
function baseH(x, y) {
  if (!hilly) return 0;
  const d = coastD(x, y);
  if (d < 0) return -45 * smooth(0, 200, -d);                 // sea floor
  const I = TOWN.island, isl = 26 * Math.max(0, 1 - Math.hypot(x - I.x, y - I.y) / 200);
  return 7 * smooth(0, 220, d) + hillsAt(x, y) * smooth(150, 520, d) + isl;
}
function onStreet(x, y) {
  const T = TOWN, u = (x - T.GX) / T.G, v = (y - T.GY) / T.G;
  if (u < -0.25 || u > T.NI + 0.25 || v < -0.25 || v > T.NJ + 0.25) return false;
  const dx = Math.abs(x - lineX(Math.round(clamp(u, 0, T.NI)))), dy = Math.abs(y - lineY(Math.round(clamp(v, 0, T.NJ))));
  return (dx < 62 && !isCrookedGap(x, y)) || dy < 62;
}

// Race route through the town: grid intersections in driving order. 'Z' is the crooked street.
const ZIG = [[2250, 1080], [2410, 1200], [2230, 1330], [2410, 1460], [2310, 1570]];
function townCP() {
  const R = 70, route = [[2,7],[3,7],[4,7],[5,7],[6,7],[7,7],[8,7],[8,6],[8,5],[8,4],[8,3],[8,2],[7,2],[6,2],'Z',[6,4],[5,4],[4,4],[3,4],[3,3],[3,2],[3,1],[2,1],[1,1],[1,2],[1,3],[1,4],[1,5],[0,5],[0,6],[0,7],[1,7]];
  const zAt = route.indexOf('Z') - 1;
  const pts = route.filter(r => r !== 'Z').map(([i, j]) => [lineX(i), lineY(j)]);
  const n = pts.length, cp = [];
  const unit = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; };
  for (let k = 0; k < n; k++) {
    const p = pts[k], din = unit(pts[(k + n - 1) % n], p), dout = unit(p, pts[(k + 1) % n]);
    if (k === zAt) { cp.push([p[0] - din[0] * R, p[1] - din[1] * R], ...ZIG); continue; }
    if (k === zAt + 1) { cp.push([p[0] + dout[0] * R, p[1] + dout[1] * R]); continue; }
    if (Math.abs(din[0] * dout[0] + din[1] * dout[1]) < 0.5) cp.push([p[0] - din[0] * R, p[1] - din[1] * R], [p[0] + dout[0] * R, p[1] + dout[1] * R]);
    else cp.push(p);
  }
  return cp;
}

/* ---------- tracks ---------- */
const TRACKS = [
  {
    id: 'pine', name: 'Pine Ridge', tag: 'Flowing', laps: 3, seed: 7,
    blurb: 'Long, fast forest loop with a hairpin and a jump section on every straight.',
    theme: { grass: '#4f6d3b', dirt: '#c48a4e', berm1: '#7b4e2a', berm2: '#a56d3a', blotchA: 'rgba(30,60,25,.07)', blotchB: 'rgba(150,180,90,.06)',
      sky: 0xa9cce0, fogNear: 450, fogFar: 2300, hemi: .95, sun: .85, hemiGround: 0x7a6a48, tint: 0xffffff,
      trees: 'pine', treeCount: 280, treeShare: .78, trunk: '#5a3b22', leafA: '#2d4a24', leafB: '#3d6330', rock: 0x8a8378, bale: [0xd9b85a, 0xc9a548], baleStep: 4 },
    cp: [[500,500],[1200,320],[1900,420],[2500,300],[3150,520],[3300,1000],[2850,1300],[2300,1050],[1800,1450],[2300,1850],[2900,1900],[2700,2150],[1900,2100],[1100,2050],[500,1850],[350,1300],[900,1050],[500,800]],
    jumps: [
      { f: .07, type: 'table', H: 30 }, { f: .14, type: 'whoops' }, { f: .22, type: 'double', H: 34 },
      { f: .31, type: 'table', H: 42 }, { f: .40, type: 'whoops' }, { f: .48, type: 'double', H: 38 },
      { f: .57, type: 'table', H: 34 }, { f: .64, type: 'double', H: 44 }, { f: .72, type: 'whoops' },
      { f: .79, type: 'table', H: 38 }, { f: .87, type: 'double', H: 30 }
    ]
  },
  {
    id: 'gulch', name: 'Dry Gulch', tag: 'Wide open', laps: 3, seed: 21,
    blurb: 'Red desert dirt with big sweeping bends and fewer, bigger jumps. Top speed matters here.',
    theme: { grass: '#d2b07a', dirt: '#b9693a', berm1: '#7a3f20', berm2: '#93522c', blotchA: 'rgba(150,100,50,.08)', blotchB: 'rgba(255,232,170,.10)',
      sky: 0xf0d9b0, fogNear: 500, fogFar: 2700, hemi: 1.0, sun: .9, hemiGround: 0xb0845a, tint: 0xffffff,
      trees: 'cactus', treeCount: 150, treeShare: .5, trunk: '#6b4a2a', leafA: '#5d7a3a', leafB: '#7a9a4a', rock: 0xa8643e, bale: [0xe6e2d4, 0xc9482e], baleStep: 4 },
    cp: [[700,800],[1100,450],[1900,350],[2700,450],[3250,800],[3300,1300],[2800,1700],[2100,1650],[1700,1300],[1200,1500],[1500,2000],[800,2050],[450,1500]],
    jumps: [
      { f: .08, type: 'double', H: 38 }, { f: .20, type: 'table', H: 40 }, { f: .31, type: 'whoops' },
      { f: .42, type: 'double', H: 46 }, { f: .56, type: 'table', H: 36 }, { f: .68, type: 'double', H: 42 },
      { f: .80, type: 'whoops' }, { f: .88, type: 'table', H: 32 }
    ]
  },
  {
    id: 'arena', name: 'Night Stadium', tag: 'Supercross', laps: 4, seed: 33,
    blurb: 'Short, tight stadium course under the lights. Back-to-back jumps and a lap comes quickly.',
    theme: { grass: '#4a392d', dirt: '#7c5636', berm1: '#4b3220', berm2: '#654328', blotchA: 'rgba(20,12,8,.10)', blotchB: 'rgba(140,100,70,.07)',
      sky: 0x151b2e, fogNear: 320, fogFar: 1900, hemi: .65, sun: .5, hemiGround: 0x3a3550, tint: 0xb4bfe0,
      trees: 'none', treeCount: 0, treeShare: 1, trunk: '#000000', leafA: '#000000', leafB: '#000000', rock: 0x555566, bale: [0x2f6bd0, 0xe8e8ec], baleStep: 3 },
    cp: [[800,700],[1500,520],[2300,520],[3000,640],[3250,1000],[2900,1300],[2300,1250],[1900,1550],[1250,1600],[800,1450],[500,1050]],
    jumps: [
      { f: .06, type: 'table', H: 28 }, { f: .20, type: 'double', H: 32 }, { f: .33, type: 'whoops' },
      { f: .45, type: 'table', H: 34 }, { f: .58, type: 'double', H: 36 }, { f: .73, type: 'whoops' },
      { f: .84, type: 'table', H: 30 }
    ]
  },
  {
    id: 'country', name: 'Big Country', tag: 'Open world', laps: 2, seed: 55,
    blurb: 'An endless open prairie, 30 miles across, with a huge dirt loop and a jump park in the middle. Built for free roaming.',
    world: { w: 48000, h: 32000, s: 0.165, tex: { x: 12000, y: 8000, w: 24000, h: 16000 } },
    theme: { grass: '#7d8c4a', dirt: '#b98a55', berm1: '#7b5430', berm2: '#a07442', blotchA: 'rgba(60,80,30,.08)', blotchB: 'rgba(190,200,120,.09)',
      sky: 0xb7d6ea, fogNear: 1200, fogFar: 8000, hemi: .95, sun: .85, hemiGround: 0x8a7a50, tint: 0xffffff,
      trees: 'pine', treeCount: 5000, treeShare: .75, trunk: '#5a3b22', leafA: '#34542a', leafB: '#4a7236', rock: 0x8f8a80, bale: [0xd9b85a, 0xc9a548], baleStep: 5 },
    cp: [[15000,11000],[19200,9650],[24000,10400],[28200,9650],[32700,10700],[34200,14000],[32400,17000],[33600,20000],[30000,22100],[25800,20900],[22200,22400],[18000,21800],[14700,19400],[15900,16400],[14400,13700]],
    jumps: [
      { f: 0.03, type: 'table', H: 34 }, { f: 0.09, type: 'double', H: 42 }, { f: 0.151, type: 'whoops' },
      { f: 0.211, type: 'table', H: 40 }, { f: 0.272, type: 'double', H: 40 }, { f: 0.333, type: 'whoops' },
      { f: 0.393, type: 'table', H: 36 }, { f: 0.454, type: 'double', H: 44 }, { f: 0.514, type: 'table', H: 34 },
      { f: 0.575, type: 'double', H: 42 }, { f: 0.635, type: 'whoops' }, { f: 0.696, type: 'table', H: 40 },
      { f: 0.756, type: 'double', H: 40 }, { f: 0.817, type: 'whoops' }, { f: 0.877, type: 'table', H: 36 },
      { f: 0.938, type: 'double', H: 44 }
    ],
    freeStart: { x: 14000, y: 10050, ang: 0 },
    park: [
      { type: 'table', H: 34, x: 22400, y: 15000, ang: 0 }, { type: 'double', H: 38, x: 23000, y: 15000, ang: 0 },
      { type: 'whoops', x: 23800, y: 15000, ang: 0 }, { type: 'table', H: 42, x: 24500, y: 15000, ang: 0 },
      { type: 'double', H: 44, x: 25100, y: 15000, ang: 0 },
      { type: 'double', H: 36, x: 25600, y: 15700, ang: Math.PI }, { type: 'table', H: 30, x: 24700, y: 15700, ang: Math.PI },
      { type: 'whoops', x: 24000, y: 15700, ang: Math.PI }, { type: 'table', H: 40, x: 23250, y: 15700, ang: Math.PI },
      { type: 'table', H: 38, x: 23100, y: 16150, ang: Math.PI / 2 }, { type: 'table', H: 34, x: 25500, y: 16200, ang: -Math.PI / 2 },
      { type: 'double', H: 40, x: 24300, y: 16600, ang: 0 }, { type: 'whoops', x: 22400, y: 16600, ang: 0 }
    ]
  },
  {
    id: 'town', name: 'Bay City', tag: 'Street circuit', laps: 3, seed: 91, town: true,
    blurb: 'Steep city hills that launch you at every corner, a crooked street, a cable car, a pier, barges and a bridge out to an island.',
    world: { w: 5200, h: 4200, s: 0.76 },
    theme: { grass: '#86a062', dirt: '#47494f', berm1: '#e6e1d6', berm2: '#c8352b', curbs: true, asphalt: true,
      parkDirt: '#d8c08a', parkBerm1: '#a98a55', parkBerm2: '#c2a46c', blotchA: 'rgba(0,0,0,0)', blotchB: 'rgba(0,0,0,0)',
      sky: 0xc2d6e2, fogNear: 700, fogFar: 3800, hemi: 1.0, sun: .85, hemiGround: 0x8a8a80, tint: 0xffffff,
      trees: 'pine', treeCount: 0, treeShare: 1, trunk: '#5a3b22', leafA: '#2f5a34', leafB: '#3f7442', rock: 0x8a8378, bale: [0xd9b85a, 0xc9a548], baleStep: 0 },
    cp: townCP(),
    jumps: [{ f: .05, type: 'table', H: 30 }, { f: .12, type: 'double', H: 34 }, { f: .58, type: 'whoops' }, { f: .93, type: 'table', H: 28 }],
    freeStart: { x: 1450, y: lineY(7), ang: 0 },
    // beach jump park, east of the pier
    park: [{ type: 'table', H: 30, x: 1900, y: 2860, ang: 0 }, { type: 'double', H: 34, x: 2350, y: 2860, ang: 0 },
      { type: 'table', H: 38, x: 3000, y: 2860, ang: 0 }, { type: 'whoops', x: 3420, y: 2860, ang: 0 }]
  }
];
/* ---------- level-only tracks ----------
   These two maps are only ridden in Levels mode. They live outside TRACKS on purpose: TRACKS is the
   list the menu, the records table, Launch Pad links and the online leaderboards use, and none of
   those know about these maps (levels never post times online). ALL_TRACKS is what loadTrack reads. */
const LEVEL_TRACKS = [
  {
    id: 'oval', name: 'County Fair Oval', tag: 'Flat track', laps: 4, seed: 63, levelOnly: true,
    blurb: 'A flat clay oval at the county fair. No jumps: slide the turns and keep the throttle on.',
    theme: { grass: '#5f8a3e', dirt: '#a8643a', berm1: '#f2ede2', berm2: '#c8352b', blotchA: 'rgba(30,60,25,.06)', blotchB: 'rgba(170,200,110,.07)',
      sky: 0xbcd8ea, fogNear: 600, fogFar: 2600, hemi: .95, sun: .85, hemiGround: 0x7a6a48, tint: 0xffffff,
      trees: 'pine', treeCount: 70, treeShare: .6, trunk: '#5a3b22', leafA: '#2d4a24', leafB: '#3d6330', rock: 0x8a8378, bale: [0xe8e8ec, 0xc8352b], baleStep: 3 },
    // a stadium-shaped oval run counterclockwise (left turns only, like real flat track); the line is mid-straight
    cp: [[1800,1700],[2400,1700],[2700,1700],[3054,1554],[3200,1200],[3054,846],[2700,700],[2100,700],[1500,700],[900,700],[546,846],[400,1200],[546,1554],[900,1700],[1200,1700]],
    jumps: []
  },
  {
    id: 'hollow', name: 'Hare Hollow', tag: 'Hare scramble', laps: 2, seed: 77, levelOnly: true,
    blurb: 'A twisty trail through thick woods, with whoops and logs-and-dirt tabletops. Chase down the Hare.',
    theme: { grass: '#3f5a2e', dirt: '#8a5a32', berm1: '#5a3a1e', berm2: '#7a5030', blotchA: 'rgba(20,40,15,.10)', blotchB: 'rgba(120,150,70,.06)',
      sky: 0x9fbfcf, fogNear: 380, fogFar: 1900, hemi: .9, sun: .8, hemiGround: 0x5a5038, tint: 0xf4f6ea,
      trees: 'pine', treeCount: 520, treeShare: .9, trunk: '#4a3020', leafA: '#24401e', leafB: '#335a28', rock: 0x7a756a, bale: [0x8a6a3a, 0x6a4a2a], baleStep: 6 },
    cp: [[700,450],[1300,550],[1700,350],[2200,450],[2600,300],[3150,450],[3250,900],[2900,1100],[3200,1450],[3150,1950],[2600,2100],[2250,1750],[1850,2050],[1350,1900],[1100,1500],[1500,1200],[1150,950],[700,1150],[450,1600],[750,2000],[330,2030],[260,1250],[330,620]],
    jumps: [{ f: .08, type: 'whoops' }, { f: .24, type: 'table', H: 24 }, { f: .42, type: 'whoops' }, { f: .6, type: 'table', H: 28 }, { f: .78, type: 'whoops' }]
  }
];
const ALL_TRACKS = TRACKS.concat(LEVEL_TRACKS);
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
}
function splinePoints(cp) {
  const out = [];
  for (let i = 0; i < cp.length; i++) {
    const p0 = cp[(i + cp.length - 1) % cp.length], p1 = cp[i], p2 = cp[(i + 1) % cp.length], p3 = cp[(i + 2) % cp.length];
    for (let s = 0; s < 30; s++) out.push(cr(p0, p1, p2, p3, s / 30));
  }
  return out;
}
let raw = [], cum = [0], LEN = 1, N = 1, center = [], tang = [], nor = [], tAng = [], curv = [], jumps = [];
let mb = { x: 0, y: 0, w: 1, h: 1 }, trackMB = mb;
const mod = k => ((k % N) + N) % N;
function buildTrackData(def) {
  raw = splinePoints(def.cp);
  cum = [0];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  LEN = cum[raw.length]; N = Math.round(LEN / SP);
  center = []; let j = 0;
  for (let k = 0; k < N; k++) {
    const d = k * LEN / N;
    while (cum[j + 1] < d) j++;
    const a = raw[j], b = raw[(j + 1) % raw.length], f = (d - cum[j]) / (cum[j + 1] - cum[j]);
    center.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f });
  }
  tang = center.map((_, k) => {
    const a = center[(k + N - 1) % N], b = center[(k + 1) % N];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    return { x: dx / l, y: dy / l };
  });
  nor = tang.map(t => ({ x: -t.y, y: t.x }));
  tAng = tang.map(t => Math.atan2(t.y, t.x));
  curv = tAng.map((a, k) => wrapPi(tAng[(k + 6) % N] - a));
  jumps = []; let jumpEnd = 40;
  for (const d of def.jumps) {
    const L = JLEN[d.type], span = Math.ceil(L / SP), base = Math.floor(d.f * N);
    const lo = Math.max(jumpEnd + 14, base - 140), hi = Math.min(base + 140, N - 30 - span);
    let best = -1, bc = Infinity;
    for (let k = lo; k <= hi; k++) {
      let dev = 0;
      for (let o = 6; o <= span; o += 6) {
        const c = center[mod(k + o)], rx = c.x - center[k].x, ry = c.y - center[k].y;
        dev = Math.max(dev, Math.abs(rx * nor[k].x + ry * nor[k].y));
      }
      const cost = dev * 0.4 + Math.abs(k - base) * 0.15;
      if (cost < bc) { bc = cost; best = k; }
    }
    if (best < 0) continue;
    jumpEnd = best + span;
    jumps.push({ ...d, L, span, idx: best, x: center[best].x, y: center[best].y, t: tang[best], n: nor[best] });
  }
  for (const p of def.park || []) {
    const L = JLEN[p.type], ca = Math.cos(p.ang), sa = Math.sin(p.ang);
    jumps.push({ type: p.type, H: p.H, L, span: Math.ceil(L / SP), idx: 0, x: p.x, y: p.y, t: { x: ca, y: sa }, n: { x: -sa, y: ca }, straight: true });
  }
  let a = 1e9, b = 1e9, c = -1e9, d2 = -1e9;
  for (const p of center) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d2 = Math.max(d2, p.y); }
  mb = trackMB = { x: a, y: b, w: c - a, h: d2 - b };
}

function nearest(x, y, idx, full) {
  let best = idx, bd = Infinity;
  const from = full ? 0 : -26, to = full ? N - 1 : 26;
  for (let o = from; o <= to; o++) {
    const k = full ? o : mod(idx + o), c = center[k];
    const d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y);
    if (d < bd) { bd = d; best = k; }
  }
  return { i: best, d: Math.sqrt(bd) };
}
// distance from a rectangle to the nearest point on the track centerline
function trackRectDist(x0, y0, x1, y1) {
  let bd = Infinity;
  for (let k = 0; k < N; k += 2) {
    const c = center[k], dx = Math.max(x0 - c.x, 0, c.x - x1), dy = Math.max(y0 - c.y, 0, c.y - y1);
    const d = dx * dx + dy * dy; if (d < bd) bd = d;
  }
  return Math.sqrt(bd);
}

/* jump terrain: tabletops, doubles and whoops the bikes ride over */
const GRAV = 520;
const JLEN = { table: 340, double: 526, whoops: 434 };
function jumpProfile(f, s) {
  if (s < 0) return 0;
  const H = f.H;
  if (f.type === 'whoops') return s > 434 ? 0 : 5 * (1 - Math.cos(TAU * s / 62)) / 2;
  if (s < 120) return H * Math.pow(s / 120, 1.4);
  if (f.type === 'table') {
    if (s < 190) return H;
    if (s < 340) return H * (0.5 + 0.5 * Math.cos(Math.PI * (s - 190) / 150));
    return 0;
  }
  if (s < 126) return H * (1 - (s - 120) / 6);
  if (s < 276) return 0;
  if (s < 386) return H * 0.9 * Math.sin((s - 276) / 110 * Math.PI / 2);
  if (s < 526) return H * 0.9 * (0.5 + 0.5 * Math.cos(Math.PI * (s - 386) / 140));
  return 0;
}
function jumpPoint(f, sv, av) {
  if (f.straight) return { x: f.x + f.t.x * sv + f.n.x * av, y: f.y + f.t.y * sv + f.n.y * av };
  const t = Math.max(0, sv) / SP, k0 = Math.floor(t), fr = t - k0;
  const i0 = mod(f.idx + k0), i1 = mod(f.idx + k0 + 1), c0 = center[i0], c1 = center[i1];
  let nx = nor[i0].x + (nor[i1].x - nor[i0].x) * fr, ny = nor[i0].y + (nor[i1].y - nor[i0].y) * fr;
  const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
  return { x: c0.x + (c1.x - c0.x) * fr + nx * av, y: c0.y + (c1.y - c0.y) * fr + ny * av };
}
function jumpHeightAt(x, y) {
  let h = 0;
  for (const f of jumps) {
    const dx = x - f.x, dy = y - f.y, reach = f.L + 120;
    if (dx * dx + dy * dy > reach * reach) continue;
    if (f.straight) {
      const sv0 = dx * f.t.x + dy * f.t.y, aa0 = Math.abs(dx * f.n.x + dy * f.n.y);
      if (sv0 < 0 || sv0 > f.L || aa0 > 88) continue;
      const v0 = jumpProfile(f, sv0) * Math.min(1, (88 - aa0) / 16);
      if (v0 > h) h = v0;
      continue;
    }
    let best = -3, bd = 1e12;
    for (let o = -2; o <= f.span + 3; o++) {
      const c = center[mod(f.idx + o)], d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y);
      if (d < bd) { bd = d; best = o; }
    }
    if (bd > 10000) continue;
    const k = mod(f.idx + best), c = center[k], rx = x - c.x, ry = y - c.y;
    const sv = best * SP + rx * tang[k].x + ry * tang[k].y;
    if (sv < 0 || sv > f.L) continue;
    const aa = Math.abs(rx * nor[k].x + ry * nor[k].y);
    if (aa > 88) continue;
    const v = jumpProfile(f, sv) * Math.min(1, (88 - aa) / 16);
    if (v > h) h = v;
  }
  return h;
}

/* ---------- solids: buildings, ramps, pier, bridge, parked cars ----------
   Each solid is an axis-aligned box (optionally with a sloped "ramp" top)
   or an upright cylinder. Wheels can drive on a solid's top; hitting it
   from below its top acts like a wall. A coarse grid hash keeps lookups fast. */
let solids = [], solidHash = new Map(), dynSolids = [];
const HC = 256;
const hkey = (cx, cy) => cx * 8192 + cy;
function addSolid(s) {
  s.k = s.k || 'box';
  if (s.k === 'cyl') { s.x0 = s.cx - s.r; s.x1 = s.cx + s.r; s.y0 = s.cy - s.r; s.y1 = s.cy + s.r; }
  solids.push(s);
  const m = 70;
  for (let cx = Math.floor((s.x0 - m) / HC); cx <= Math.floor((s.x1 + m) / HC); cx++)
    for (let cy = Math.floor((s.y0 - m) / HC); cy <= Math.floor((s.y1 + m) / HC); cy++) {
      const k = hkey(cx, cy); let l = solidHash.get(k); if (!l) solidHash.set(k, l = []); l.push(s);
    }
  return s;
}
function topOf(s, x, y) {
  if (s.topFn) return railTop(x);
  if (!s.ramp) return s.top;
  const R = s.ramp, c = R.axis === 'x' ? x : y, t = clamp((c - R.a0) / (R.a1 - R.a0), 0, 1);
  return R.h0 + (R.h1 - R.h0) * t;
}
function insideSolid(s, x, y, m) {
  if (s.k === 'cyl') { const dx = x - s.cx, dy = y - s.cy, r = s.r + m; return dx * dx + dy * dy < r * r; }
  return x > s.x0 - m && x < s.x1 + m && y > s.y0 - m && y < s.y1 + m;
}
const cellOf = (x, y) => solidHash.get(hkey(Math.floor(x / HC), Math.floor(y / HC)));
// highest solid top under (x, y) that is within STEP of height z (any height when z is undefined)
function solidTopAt(x, y, z) {
  let best = -1e9;
  const lim = z === undefined ? Infinity : z + STEP;
  const test = s => { if (!insideSolid(s, x, y, 0)) return; const t = topOf(s, x, y); if (t <= lim && t > best) best = t; };
  const l = cellOf(x, y); if (l) for (const s of l) test(s);
  for (const s of dynSolids) test(s);
  return best;
}
function terrainAt(x, y, z) {
  let h = jumpHeightAt(x, y);
  if (hilly) h += baseH(x, y);
  if (solids.length || dynSolids.length) { const s = solidTopAt(x, y, z); if (s > h) h = s; }
  return h;
}
// push a vehicle out of any wall it is touching
function resolveSolids(b, step, soft) {
  const m = b.veh.rad * 0.75 * (b.scale || 1);
  const check = s => {
    if (!insideSolid(s, b.x, b.y, m)) return;
    const top = s.k === 'cyl' ? s.top : topOf(s, clamp(b.x, s.x0, s.x1), clamp(b.y, s.y0, s.y1));
    if (b.gy >= top - step) return;                       // high enough to ride on top
    if (s.bottom !== undefined && b.gy + 30 < s.bottom) return; // passing underneath
    let nx, ny, pen;
    if (s.k === 'cyl') {
      const dx = b.x - s.cx, dy = b.y - s.cy, d = Math.hypot(dx, dy) || 1;
      nx = dx / d; ny = dy / d; pen = s.r + m - d;
    } else {
      const l = b.x - (s.x0 - m), r = s.x1 + m - b.x, t = b.y - (s.y0 - m), bt = s.y1 + m - b.y, mn = Math.min(l, r, t, bt);
      if (mn === l) { nx = -1; ny = 0; pen = l; } else if (mn === r) { nx = 1; ny = 0; pen = r; }
      else if (mn === t) { nx = 0; ny = -1; pen = t; } else { nx = 0; ny = 1; pen = bt; }
    }
    b.x += nx * pen; b.y += ny * pen;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= vn * nx * 1.4; b.vy -= vn * ny * 1.4;
      const hit = -vn;
      if (hit > 40 && !soft) b.speed *= clamp(1 - hit / (Math.abs(b.speed) + 60) * 0.75, 0.2, 1);
      if (b === player && hit > 160 && time - (b.bumpT || 0) > 0.25) { sfx('bump'); b.bumpT = time; }
    }
  };
  const l = cellOf(b.x, b.y); if (l) for (const s of l) check(s);
  for (const s of dynSolids) check(s);
}

/* ---------- town layout: buildings, cars, planters, special places ---------- */
let town = null;
function layoutTown(def) {
  solids = []; solidHash = new Map(); dynSolids = [];
  const T = TOWN, RH = 76;
  let seed = def.seed * 7 + 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const L = town = { houses: [], towers: [], cars: [], planters: [], knock: [], special: [], ramps: [], rails: [], legs: [] };
  const HOUSE = ['#e8b4b8', '#a8d5e2', '#f6e3a1', '#b8e0b5', '#d7c0e8', '#f4c095', '#efe9e1', '#9fc4d9', '#e7a3a0', '#c9e4c5'];
  const GLASS = ['#8fa3b5', '#b7c2cc', '#6f8496', '#c9c2b3', '#9aa9a0'];
  function addBuilding(x0, y0, x1, y1, h, kind) {
    // set the building back from the race track: shrink the side that faces it
    for (let n = 0; n < 6 && trackRectDist(x0, y0, x1, y1) < TW / 2 + 26; n++) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = nearest(cx, cy, 0, true), c = center[r.i];
      const dx = c.x - cx, dy = c.y - cy;
      if (Math.abs(dx) > Math.abs(dy)) { if (dx > 0) x1 -= 22; else x0 += 22; } else { if (dy > 0) y1 -= 22; else y0 += 22; }
    }
    if (x1 - x0 < 34 || y1 - y0 < 34 || trackRectDist(x0, y0, x1, y1) < TW / 2 + 26) return;
    const bs = [baseH(x0, y0), baseH(x1, y0), baseH(x0, y1), baseH(x1, y1)];
    const s = addSolid({ x0, y0, x1, y1, bottom: Math.min(...bs) - 10, top: Math.max(...bs) + h, kind,
      color: kind === 'house' ? HOUSE[Math.floor(rnd() * HOUSE.length)] : GLASS[Math.floor(rnd() * GLASS.length)] });
    (kind === 'house' ? L.houses : L.towers).push(s);
  }
  for (let i = 0; i < T.NI; i++) for (let j = 0; j < T.NJ; j++) {
    const type = blockType(i, j), bx0 = lineX(i) + RH, bx1 = lineX(i + 1) - RH, by0 = lineY(j) + RH, by1 = lineY(j + 1) - RH;
    if (type === 'build') {
      const my = (by0 + by1) / 2;
      for (const [ry0, ry1] of [[by0, my - 2], [my + 2, by1]]) {
        const n = 2 + Math.floor(rnd() * 3), w = (bx1 - bx0) / n;
        for (let k = 0; k < n; k++) addBuilding(bx0 + k * w + 1.5, ry0, bx0 + (k + 1) * w - 1.5, ry1, 42 + rnd() * 62, 'house');
      }
    } else if (type === 'downtown') {
      if (rnd() < 0.45) addBuilding(bx0, by0, bx1, by1, 230 + rnd() * 190, 'tower');
      else { const mx = (bx0 + bx1) / 2; addBuilding(bx0, by0, mx - 3, by1, 160 + rnd() * 170, 'tower'); addBuilding(mx + 3, by0, bx1, by1, 190 + rnd() * 210, 'tower'); }
    }
  }
  // parked cars along the curbs of side streets
  const CARS = ['#c0392b', '#2e86c1', '#f4d03f', '#ecf0f1', '#27ae60', '#34495e', '#e67e22', '#8e44ad'];
  const addCar = (x, y, vert) => {
    if (trackRectDist(x - 24, y - 24, x + 24, y + 24) < TW / 2 + 24 || isCrookedGap(x, y)) return;
    if (Math.abs(x - T.cableX) < 70 && vert) return;
    const hw = vert ? 10 : 20, hd = vert ? 20 : 10;
    const b0 = baseH(x - (vert ? 0 : 20), y - (vert ? 20 : 0)), b1 = baseH(x + (vert ? 0 : 20), y + (vert ? 20 : 0));
    const s = addSolid({ x0: x - hw, y0: y - hd, x1: x + hw, y1: y + hd, top: Math.max(b0, b1) + 20, bottom: Math.min(b0, b1) - 4, kind: 'car' });
    L.cars.push({ x, y, vert, b0, b1, color: CARS[Math.floor(rnd() * CARS.length)], s });
  };
  for (let i = 0; i <= T.NI; i++) for (let j = 0; j < T.NJ; j++) for (const side of [-1, 1])
    for (let y = lineY(j) + 90; y < lineY(j + 1) - 90; y += 64) if (rnd() < 0.32) addCar(lineX(i) + side * 44, y, true);
  for (let j = 0; j <= T.NJ; j++) for (let i = 0; i < T.NI; i++) for (const side of [-1, 1])
    for (let x = lineX(i) + 90; x < lineX(i + 1) - 90; x += 64) if (rnd() < 0.32) addCar(x, lineY(j) + side * 44, false);
  // flower planters in the crooked-street garden: cut straight down and you hit them
  for (let x = lineX(5) + 80; x < lineX(7) - 70; x += 38) for (let y = lineY(2) + 80; y < lineY(4) - 70; y += 38) {
    if (Math.abs(y - lineY(3)) < 70 || Math.abs(x - lineX(6)) > 150) continue;
    if (trackRectDist(x - 12, y - 12, x + 12, y + 12) < TW / 2 + 10) continue;
    const b = baseH(x, y);
    L.planters.push(addSolid({ x0: x - 12, y0: y - 12, x1: x + 12, y1: y + 12, top: b + 11, bottom: b - 6, kind: 'planter' }));
  }

  // pier, kicker ramp, barges and the sea lion dock
  const px = lineX(4);
  L.pier = addSolid({ x0: px - 60, y0: 2920, x1: px + 60, y1: 3500, top: 14, bottom: 9, kind: 'pier' });
  L.ramps.push(addSolid({ x0: px - 60, y0: 2850, x1: px + 60, y1: 2920, ramp: { axis: 'y', a0: 2850, a1: 2920, h0: 0, h1: 14 }, bottom: -2, kind: 'wood' }));
  L.ramps.push(addSolid({ x0: px - 50, y0: 3500, x1: px + 50, y1: 3600, ramp: { axis: 'y', a0: 3500, a1: 3600, h0: 14, h1: 48 }, bottom: 9, kind: 'kicker' }));
  L.barges = [
    addSolid({ x0: px - 160, y0: 3710, x1: px + 160, y1: 4110, top: 10, bottom: -8, kind: 'barge' }),
    addSolid({ x0: 1980, y0: 3760, x1: 2180, y1: 3960, top: 10, bottom: -8, kind: 'barge' }),
    addSolid({ x0: 2310, y0: 3750, x1: 2530, y1: 3970, top: 10, bottom: -8, kind: 'barge' })
  ];
  L.ramps.push(addSolid({ x0: px + 80, y0: 3820, x1: px + 160, y1: 3900, ramp: { axis: 'x', a0: px + 80, a1: px + 160, h0: 10, h1: 36 }, bottom: 4, kind: 'kicker' }));
  L.ramps.push(addSolid({ x0: 2110, y0: 3820, x1: 2180, y1: 3900, ramp: { axis: 'x', a0: 2110, a1: 2180, h0: 10, h1: 34 }, bottom: 4, kind: 'kicker' }));
  L.dock = addSolid({ ...T.dock, bottom: -4, kind: 'dock' });

  // bridge out to the island
  const by = lineY(3), deck = 52;
  L.bridge = { y: by, x0: 3850, x1: 4430, deck, towers: [3990, 4290] };
  L.ramps.push(addSolid({ x0: 3650, y0: by - 65, x1: 3850, y1: by + 65, ramp: { axis: 'x', a0: 3650, a1: 3850, h0: 0, h1: deck }, bottom: -2, kind: 'road' }));
  L.deck = addSolid({ x0: 3850, y0: by - 65, x1: 4430, y1: by + 65, top: deck, bottom: deck - 8, kind: 'road' });
  L.ramps.push(addSolid({ x0: 4430, y0: by - 65, x1: 4620, y1: by + 65, ramp: { axis: 'x', a0: 4430, a1: 4620, h0: deck, h1: 0 }, bottom: -2, kind: 'road' }));
  for (const sy of [-1, 1]) {
    L.rails.push(addSolid({ x0: 3700, y0: by + sy * 69 - 4, x1: 4560, y1: by + sy * 69 + 4, topFn: true, top: deck + 12, kind: 'rail' }));
    for (const tx of L.bridge.towers) L.legs.push(addSolid({ x0: tx - 9, y0: by + sy * 86 - 9, x1: tx + 9, y1: by + sy * 86 + 9, top: 240, bottom: -45, kind: 'leg' }));
  }

  // landmarks
  const tw = T.tower;
  L.tower = addSolid({ k: 'cyl', cx: tw.x, cy: tw.y, r: tw.r, top: baseH(tw.x, tw.y) + tw.h, kind: 'tower' });
  const lh = T.lighthouse;
  L.lighthouse = addSolid({ k: 'cyl', cx: lh.x, cy: lh.y, r: lh.r, top: baseH(lh.x, lh.y) + lh.h, kind: 'lighthouse' });
  // construction lot: excavator and a plywood kicker
  const ex = { x: 2530, y: 2190 };
  L.excavator = addSolid({ x0: ex.x - 30, y0: ex.y - 20, x1: ex.x + 30, y1: ex.y + 20, top: baseH(ex.x, ex.y) + 40, kind: 'excavator', ex });
  const rb = baseH(2420, 2080);
  L.ramps.push(addSolid({ x0: 2400, y0: 2050, x1: 2490, y1: 2110, ramp: { axis: 'x', a0: 2400, a1: 2490, h0: rb - 2, h1: rb + 26 }, bottom: rb - 6, kind: 'wood' }));

  // cable car (moving solid)
  L.cable = { x: T.cableX, y: lineY(1) + 30, dir: 1, wait: 0, y0: lineY(1) + 30, y1: lineY(6) - 30 };
  L.cable.s = { k: 'box', dyn: true, x0: 0, y0: 0, x1: 0, y1: 0, top: 0, kind: 'cable' };
  dynSolids.push(L.cable.s);

  // things to knock over: cones, trash cans, crates
  const knock = (x, y, kind) => L.knock.push({ x, y, kind });
  for (let n = 0; n < 16; n++) knock(2400 + rnd() * 160, 2040 + rnd() * 160, 'cone');
  for (let n = 0; n < 8; n++) knock(2410 + rnd() * 140, 2140 + rnd() * 60, 'crate');
  for (const z of ZIG) for (let n = 0; n < 3; n++) knock(z[0] + (rnd() - .5) * 60, z[1] + (rnd() - .5) * 60, 'cone');
  for (let n = 0; n < 6; n++) knock(px - 40 + rnd() * 80, 3420 + rnd() * 60, 'crate');
  for (let i = 0; i <= T.NI; i++) for (let j = 0; j <= T.NJ; j++) if (rnd() < 0.35) {
    const sx = rnd() < .5 ? -1 : 1, sy = rnd() < .5 ? -1 : 1;
    knock(lineX(i) + sx * 70, lineY(j) + sy * 70, 'can');
  }
  for (let x = 650; x < 3500; x += 260) knock(x, lineY(7) - 90, 'cone');
}
// bridge rails dip with the ramps at both ends
function railTop(x) {
  const b = town.bridge;
  if (x < b.x0) return clamp((x - 3650) / 200, 0, 1) * b.deck + 12;
  if (x > b.x1) return clamp(1 - (x - 4430) / 190, 0, 1) * b.deck + 12;
  return b.deck + 12;
}
