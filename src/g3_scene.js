/* =====================================================================
   Part 3: 3D scene, Bay City models, collectibles, secrets, main loop
   ===================================================================== */
let vw = 0, vh = 0, dpr = 1;

/* ---------- 3D scene ---------- */
const col = hex => new THREE.Color(hex).convertSRGBToLinear();
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
renderer.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9cce0);
scene.fog = new THREE.Fog(col(0xa9cce0), 450, 2300);
const camera = new THREE.PerspectiveCamera(68, 1, 2, 12000);
const hemi = new THREE.HemisphereLight(0xffffff, 0x7a6a48, 0.95); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 0.85); sun.position.set(-500, 900, 300); scene.add(sun); scene.add(sun.target);
/* ---------- graphics quality ----------
   High: a shadow-casting sun that follows the player, glossy vehicle paint,
   shiny water and a lower, stronger sun. Low: the original flat look at one
   pixel per screen pixel. The ground and jumps keep their baked look; a
   see-through shadow layer laid over them is what shows the shadows. */
const isHigh = () => save.gfx === 'high';
renderer.shadowMap.type = THREE.PCFShadowMap;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -650, right: 650, top: 650, bottom: -650, near: 20, far: 2600 });
sun.shadow.camera.updateProjectionMatrix();   // the shadow box only takes the new size once this runs
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
const SUN_HIGH = new THREE.Vector3(-520, 620, 340);       // lower in the sky: longer shadows
const sunShadowMat = new THREE.ShadowMaterial({ opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const shadowLayers = [];                                   // shadow overlays for the ground and jump mounds
function addShadowLayer(geo, parent) {
  const m = new THREE.Mesh(geo, sunShadowMat); m.receiveShadow = true; m.visible = isHigh(); m.renderOrder = 1;
  parent.add(m); shadowLayers.push(m); return m;
}
// every solid thing in a group casts a sun shadow; lit materials also receive them
function markShadows(root) {
  root.traverse(o => {
    if (!o.isMesh || o.material === sunShadowMat || o.material === moundMat || o === ground || o === farGround || o === water) return;
    if (o.material && o.material.transparent && o.material.opacity < 0.5) return;   // beams and glass stay shadowless
    o.castShadow = true;
    o.receiveShadow = !!(o.material && (o.material.isMeshLambertMaterial || o.material.isMeshPhongMaterial));
  });
}

const gtex = new THREE.CanvasTexture(world);
gtex.encoding = THREE.sRGBEncoding; gtex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const groundMat = new THREE.MeshBasicMaterial({ map: gtex });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), groundMat);
ground.rotation.x = -Math.PI / 2; ground.position.set(WW / 2, 0, WH / 2); scene.add(ground);
const farGround = new THREE.Mesh(new THREE.PlaneGeometry(200000, 200000), new THREE.MeshBasicMaterial({ color: col(GRASS) }));
farGround.rotation.x = -Math.PI / 2; farGround.position.set(WW / 2, -1, WH / 2); scene.add(farGround);
// the bay: a see-through sheet at sea level with a faint ripple texture
const waterTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(170,210,230,.5)' : 'rgba(255,255,255,.9)'; g.fillRect(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 14, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(500, 500); return t;
})();
const waterLow = new THREE.MeshLambertMaterial({ color: col('#3d8fb4'), map: waterTex, transparent: true, opacity: 0.8 });
// High: the ripple texture doubles as a bump map so the sun glints off the waves
const waterHigh = new THREE.MeshPhongMaterial({ color: col('#3a8cb2'), map: waterTex, bumpMap: waterTex, bumpScale: 0.9, specular: col('#ffffff'), shininess: 140, transparent: true, opacity: 0.82 });
const water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), waterLow);
water.rotation.x = -Math.PI / 2; water.position.set(2600, WATER, 2100); water.visible = false; scene.add(water);

const lam = hex => new THREE.MeshLambertMaterial({ color: col(hex) });
const dummy = new THREE.Object3D(); dummy.rotation.order = 'YXZ';
function instanced(geo, mat, list, place) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  m.count = list.length;
  // r128 culls instanced meshes by the base geometry's bounds at the origin, which hides them; draw always
  m.frustumCulled = false;
  list.forEach((o, i) => { dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); place(dummy, o, i, m); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); });
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  trackGroup.add(m); return m;
}
const unitBox = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
// release GPU memory for a removed object tree; shared materials and geometries
// are safe to dispose too, three.js re-uploads them the next time they are drawn
function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { if (m.map && m.map !== gtex) m.map.dispose(); m.dispose(); }
  });
}
let trackGroup = null;
const moundMat = new THREE.MeshBasicMaterial({ map: gtex, vertexColors: true });
const sunDir = new THREE.Vector3(-0.45, 0.81, 0.27);
const markMat = new THREE.MeshLambertMaterial({ color: col(0xffc233) });

// heightfield ground for the town, shaded so the hills read clearly
function makeHillGeometry() {
  const S = 20, nx = Math.floor(WW / S) + 1, ny = Math.floor(WH / S) + 1, n = nx * ny;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), cl = new Float32Array(n * 3), idx = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = i * S, y = j * S, h = baseH(x, y);
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = y;
    const hx = (baseH(x + 5, y) - baseH(x - 5, y)) / 10, hy = (baseH(x, y + 5) - baseH(x, y - 5)) / 10, l = Math.hypot(hx, 1, hy);
    const dot = (-hx * sunDir.x + sunDir.y - hy * sunDir.z) / l, sh = clamp(1 + 1.15 * (dot - 0.81), 0.55, 1.2);
    cl[k * 3] = cl[k * 3 + 1] = cl[k * 3 + 2] = sh;
    uv[k * 2] = (x - TX) / TWW; uv[k * 2 + 1] = 1 - (y - TY) / THH;
  }
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(cl, 3)); geo.setIndex(idx); geo.computeBoundingSphere();
  return geo;
}

function buildTrack3D() {
  if (trackGroup) { scene.remove(trackGroup); disposeTree(trackGroup); }
  for (let i = shadowLayers.length - 1; i >= 0; i--) if (shadowLayers[i] !== groundShadow) shadowLayers.splice(i, 1);
  trackGroup = new THREE.Group(); scene.add(trackGroup);
  const th = theme;
  if (th.trees === 'pine' && props.trees.length) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 1, 6); trunkGeo.translate(0, 0.5, 0);
    const cone = new THREE.ConeGeometry(1, 1, 8); cone.translate(0, 0.5, 0);
    instanced(trunkGeo, lam(th.trunk), props.trees, (d, o) => { d.position.set(o.x, baseH(o.x, o.y), o.y); d.scale.set(o.r * 0.5, o.r * 1.4 * o.h, o.r * 0.5); });
    instanced(cone, lam(th.leafA), props.trees, (d, o) => { d.position.set(o.x, baseH(o.x, o.y) + o.r * 0.9 * o.h, o.y); d.scale.set(o.r * 1.25, o.r * 2.3 * o.h, o.r * 1.25); d.rotation.set(0, o.x, 0); });
    instanced(cone, lam(th.leafB), props.trees, (d, o) => { d.position.set(o.x, baseH(o.x, o.y) + o.r * 1.9 * o.h, o.y); d.scale.set(o.r * 0.9, o.r * 1.9 * o.h, o.r * 0.9); d.rotation.set(0, o.y, 0); });
  } else if (th.trees === 'cactus' && props.trees.length) {
    const body = new THREE.CylinderGeometry(0.5, 0.6, 1, 8); body.translate(0, 0.5, 0);
    const cap = new THREE.SphereGeometry(0.5, 8, 6);
    const arms = []; props.trees.forEach(o => { arms.push({ ...o, side: 1, hh: 1.0 }, { ...o, side: -1, hh: 1.5 }); });
    const m = lam(th.leafA);
    instanced(body, m, props.trees, (d, o) => { d.position.set(o.x, 0, o.y); d.scale.set(o.r * 0.55, o.r * 2.6 * o.h, o.r * 0.55); });
    instanced(cap, m, props.trees, (d, o) => { d.position.set(o.x, o.r * 2.6 * o.h, o.y); d.scale.set(o.r * 0.55, o.r * 0.55, o.r * 0.55); });
    instanced(body, m, arms, (d, o) => { d.position.set(o.x + o.side * o.r * 0.42, o.r * o.hh * o.h, o.y); d.scale.set(o.r * 0.3, o.r * 0.9 * o.h, o.r * 0.3); });
  }
  if (props.rocks.length) {
    const rockMat = new THREE.MeshLambertMaterial({ color: col(th.rock), flatShading: true });
    instanced(new THREE.DodecahedronGeometry(1), rockMat, props.rocks, (d, o) => { d.position.set(o.x, baseH(o.x, o.y) + o.r * 0.3, o.y); d.scale.set(o.r, o.r * 0.7, o.r); d.rotation.set(0, o.x, 0); });
  }
  if (props.bales.length) instanced(new THREE.BoxGeometry(36, 16, 16).translate(0, 8, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), props.bales, (d, o, i, m) => {
    d.position.set(o.x, baseH(o.x, o.y), o.y); d.rotation.set(0, -o.a, 0);
    m.setColorAt(i, col(o.alt ? th.bale[0] : th.bale[1]));
  });

  for (const f of jumps) {
    const ds = 3, cols = Math.ceil(f.L / ds) + 1, rows = 21, lift = hilly ? 0.9 : 0.12;
    const pos = new Float32Array(cols * rows * 3), hs = new Float32Array(cols * rows);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const s = Math.min(f.L, i * ds), a = -88 + j * 8.8;
      const h = jumpProfile(f, s) * Math.min(1, (88 - Math.abs(a)) / 16), o = i * rows + j;
      hs[o] = h;
      const q = jumpPoint(f, s, a); pos[o * 3] = q.x; pos[o * 3 + 1] = baseH(q.x, q.y) + h + lift; pos[o * 3 + 2] = q.y;
    }
    const idx = [];
    for (let i = 0; i < cols - 1; i++) for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j, b = (i + 1) * rows + j, c = i * rows + j + 1, d = (i + 1) * rows + j + 1;
      if (Math.max(hs[a], hs[b], hs[c], hs[d]) < 0.05) continue;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const nrm = geo.attributes.normal, cl = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2);
    for (let o = 0; o < cols * rows; o++) {
      const sh = clamp(0.62 + 0.55 * Math.max(0, nrm.getX(o) * sunDir.x + nrm.getY(o) * sunDir.y + nrm.getZ(o) * sunDir.z), 0, 1.15);
      cl[o * 3] = cl[o * 3 + 1] = cl[o * 3 + 2] = sh;
      uv[o * 2] = (pos[o * 3] - TX) / TWW; uv[o * 2 + 1] = 1 - (pos[o * 3 + 2] - TY) / THH;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cl, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    trackGroup.add(new THREE.Mesh(geo, moundMat)); addShadowLayer(geo, trackGroup);
    if (f.type !== 'whoops') for (const a of [-72, 72]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(3, 24, 3), markMat);
      const q = jumpPoint(f, 118, a); post.position.set(q.x, baseH(q.x, q.y) + f.H + 12, q.y); trackGroup.add(post);
    }
  }

  // start gantry
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#f4efe6' : '#16110d'; g.fillRect(i * 16, j * 16, 16, 16); }
  const tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding;
  const grp = new THREE.Group(); grp.position.set(center[0].x, baseH(center[0].x, center[0].y), center[0].y); grp.rotation.y = -tAng[0];
  const postMat = lam('#2a2420');
  for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(8, 90, 8), postMat); p.position.set(0, 45, z * (TW / 2 + 22)); grp.add(p); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(8, 18, TW + 52), new THREE.MeshLambertMaterial({ map: tx })); bar.position.set(0, 88, 0); grp.add(bar);
  trackGroup.add(grp);
  if (hilly) buildTown3D();
  buildCrowd();
  markShadows(trackGroup);
}

/* ---------- Bay City models ---------- */
let T3 = null; // moving parts of the town
function canvasTex(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
}
// a box with the top face mapped to a plain strip at the top of the texture
function wallBox() {
  const g = unitBox(), uv = g.attributes.uv;
  for (let i = 8; i < 12; i++) uv.setXY(i, 0.5, 0.97);
  return g;
}
function makeSolidMesh(s, mat) {
  const w = s.x1 - s.x0, d = s.y1 - s.y0, cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2;
  const segX = (s.topFn || (s.ramp && s.ramp.axis === 'x')) ? Math.ceil(w / 30) : 1, segZ = s.ramp && s.ramp.axis === 'y' ? Math.ceil(d / 30) : 1;
  const geo = new THREE.BoxGeometry(w, 1, d, segX, 1, segZ), p = geo.attributes.position;
  const bot = s.bottom !== undefined ? s.bottom : -10;
  for (let i = 0; i < p.count; i++) { const x = cx + p.getX(i), z = cy + p.getZ(i); p.setY(i, p.getY(i) > 0 ? topOf(s, x, z) : (s.topFn ? railTop(x) - 12 : bot)); }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.position.set(cx, 0, cy); trackGroup.add(m); return m;
}
function buildTown3D() {
  const L = town, TW_ = TOWN;
  T3 = {};
  // houses: painted-lady colors with white window trim; tall glass towers downtown
  const houseTex = canvasTex(64, 128, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 128);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) {
      const x = 9 + k * 30, y = 24 + r * 34;
      g.fillStyle = '#f7f5f0'; g.fillRect(x - 3, y - 3, 22, 27); g.fillStyle = '#3e4f63'; g.fillRect(x, y, 16, 21);
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 2, y + 2, 4, 17);
    }
    g.fillStyle = '#d9d4cc'; g.fillRect(0, 12, 64, 5);
  });
  const towerTex = canvasTex(64, 128, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 128);
    for (let r = 0; r < 14; r++) { g.fillStyle = '#4c5f74'; g.fillRect(0, 12 + r * 8, 64, 5); }
    g.fillStyle = 'rgba(255,255,255,.5)'; for (let k = 0; k < 64; k += 8) g.fillRect(k, 12, 1, 116);
  });
  instanced(wallBox(), new THREE.MeshLambertMaterial({ map: houseTex }), L.houses, (d, s, i, m) => {
    d.position.set((s.x0 + s.x1) / 2, s.bottom, (s.y0 + s.y1) / 2); d.scale.set(s.x1 - s.x0, s.top - s.bottom, s.y1 - s.y0); m.setColorAt(i, col(s.color));
  });
  instanced(unitBox(), new THREE.MeshLambertMaterial({ color: 0xffffff }), L.houses, (d, s, i, m) => {
    d.position.set((s.x0 + s.x1) / 2, s.top, (s.y0 + s.y1) / 2); d.scale.set(s.x1 - s.x0 + 4, 4, s.y1 - s.y0 + 4); m.setColorAt(i, col(s.color).multiplyScalar(0.62));
  });
  instanced(wallBox(), new THREE.MeshLambertMaterial({ map: towerTex }), L.towers, (d, s, i, m) => {
    d.position.set((s.x0 + s.x1) / 2, s.bottom, (s.y0 + s.y1) / 2); d.scale.set(s.x1 - s.x0, s.top - s.bottom, s.y1 - s.y0); m.setColorAt(i, col(s.color));
  });
  instanced(unitBox(), lam('#3a3f46'), L.towers, (d, s) => { d.position.set((s.x0 + s.x1) / 2, s.top, (s.y0 + s.y1) / 2); d.scale.set((s.x1 - s.x0) * 0.4, 14, (s.y1 - s.y0) * 0.4); });
  // parked cars
  const carPose = (d, c, dy, sx, sy, sz) => {
    d.position.set(c.x, (c.b0 + c.b1) / 2 + dy, c.y); d.rotation.set(0, c.vert ? -Math.PI / 2 : 0, Math.atan((c.b1 - c.b0) / 40)); d.scale.set(sx, sy, sz);
  };
  instanced(unitBox(), lam('#1d1d20'), L.cars, (d, c) => carPose(d, c, 0, 34, 6, 21));
  instanced(unitBox(), new THREE.MeshLambertMaterial({ color: 0xffffff }), L.cars, (d, c, i, m) => { carPose(d, c, 4, 40, 9, 20); m.setColorAt(i, col(c.color)); });
  instanced(unitBox(), lam('#26323d'), L.cars, (d, c) => carPose(d, c, 12, 22, 8, 18));
  // garden planters
  instanced(unitBox(), lam('#7a6a5a'), L.planters, (d, s) => { d.position.set((s.x0 + s.x1) / 2, s.bottom, (s.y0 + s.y1) / 2); d.scale.set(24, s.top - s.bottom, 24); });
  instanced(unitBox(), new THREE.MeshLambertMaterial({ color: 0xffffff }), L.planters, (d, s, i, m) => {
    d.position.set((s.x0 + s.x1) / 2, s.top, (s.y0 + s.y1) / 2); d.scale.set(22, 4, 22); m.setColorAt(i, col(['#e0507a', '#f2c230', '#f07a3a', '#c45ad8'][i % 4]));
  });
  // palms
  if (props.palms.length) {
    const trunk = new THREE.CylinderGeometry(2.2, 3.4, 1, 6).translate(0, 0.5, 0);
    instanced(trunk, lam('#8a6a48'), props.palms, (d, o) => { d.position.set(o.x, baseH(o.x, o.y), o.y); d.scale.set(1, 70 * o.h, 1); });
    const fr = []; props.palms.forEach(o => { for (let k = 0; k < 7; k++) fr.push({ o, a: o.a + k / 7 * TAU }); });
    instanced(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0), lam('#3f7d3a'), fr, (d, f) => {
      const o = f.o; d.position.set(o.x, baseH(o.x, o.y) + 70 * o.h, o.y); d.rotation.set(0, f.a, -0.45); d.scale.set(32 * o.h, 1.6, 8);
    });
  }
  // pier, ramps, barges, dock, bridge deck
  const wood = lam('#8a6a4a'), yellow = lam('#e8b923'), rust = lam('#8b3a2a'), red = lam('#c0362c'), roadM = lam('#5a5d63');
  makeSolidMesh(L.pier, wood); makeSolidMesh(L.dock, lam('#76695a'));
  for (const s of L.ramps) makeSolidMesh(s, s.kind === 'kicker' ? yellow : s.kind === 'road' ? roadM : wood);
  for (const s of L.barges) makeSolidMesh(s, rust);
  makeSolidMesh(L.deck, roadM);
  for (const s of L.rails) makeSolidMesh(s, red);
  for (const s of L.legs) makeSolidMesh(s, red);
  const piles = []; for (let y = 2940; y < 3500; y += 60) for (const sx of [-55, 55]) piles.push({ x: L.pier.x0 + 60 + sx, y });
  instanced(new THREE.CylinderGeometry(5, 5, 1, 8).translate(0, 0.5, 0), lam('#5a4636'), piles, (d, o) => { d.position.set(o.x, -45, o.y); d.scale.set(1, 54, 1); });
  // bridge towers: cross beams, main cables and hangers
  const B = L.bridge;
  for (const tx of B.towers) for (const hgt of [150, 228]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(14, 12, 190), red); beam.position.set(tx, hgt, B.y); trackGroup.add(beam); }
  const segs = [], hang = [], cableAt = x => {
    const [t0, t1] = B.towers;
    if (x < t0) return B.deck + 6 + (238 - B.deck - 6) * ((x - B.x0) / (t0 - B.x0)) ** 1.6;
    if (x > t1) return B.deck + 6 + (238 - B.deck - 6) * ((B.x1 - x) / (B.x1 - t1)) ** 1.6;
    const u = (x - (t0 + t1) / 2) / ((t1 - t0) / 2); return B.deck + 24 + (238 - B.deck - 24) * u * u;
  };
  for (const sy of [-86, 86]) {
    for (let x = B.x0; x < B.x1; x += 15) segs.push({ a: [x, cableAt(x), B.y + sy], b: [x + 15, cableAt(x + 15), B.y + sy] });
    for (let x = B.x0 + 20; x < B.x1; x += 30) if (Math.abs(x - B.towers[0]) > 15 && Math.abs(x - B.towers[1]) > 15) hang.push({ x, y: B.y + sy, h: cableAt(x) });
  }
  const tmp = new THREE.Vector3();
  instanced(new THREE.BoxGeometry(1, 1, 1), red, segs, (d, s) => {
    d.position.set((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, s.a[2]); tmp.set(s.b[0], s.b[1], s.b[2]); d.lookAt(tmp);
    d.scale.set(4, 4, Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) + 1);
  });
  instanced(unitBox(), red, hang, (d, o) => { d.position.set(o.x, B.deck, o.y); d.scale.set(1.5, o.h - B.deck, 1.5); });

  // Hilltop Tower
  const tw = TW_.tower, tb = baseH(tw.x, tw.y), stone = lam('#e9dfc8');
  const tower = new THREE.Group(); tower.position.set(tw.x, tb, tw.y);
  const tc = new THREE.Mesh(new THREE.CylinderGeometry(46, 52, 200, 20).translate(0, 100, 0), stone); tower.add(tc);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(47.5, 47.5, 16, 20).translate(0, 180, 0), lam('#3a4250')); tower.add(band);
  const capm = new THREE.Mesh(new THREE.CylinderGeometry(60, 56, 10, 20).translate(0, 205, 0), stone); tower.add(capm);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(2, 40, 2).translate(0, 230, 0), lam('#555555')); tower.add(flag);
  trackGroup.add(tower);
  // lighthouse with a turning beam
  const lh = TW_.lighthouse, lb = baseH(lh.x, lh.y), light = new THREE.Group(); light.position.set(lh.x, lb, lh.y);
  for (let k = 0; k < 5; k++) light.add(new THREE.Mesh(new THREE.CylinderGeometry(29 - k * 1.5, 34 - k * 1.5, 26, 16).translate(0, 13 + k * 26, 0), lam(k % 2 ? '#c0362c' : '#f4f1ea')));
  light.add(new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 16, 12).translate(0, 138, 0), new THREE.MeshBasicMaterial({ color: col('#fff3a0') })));
  light.add(new THREE.Mesh(new THREE.ConeGeometry(26, 20, 12).translate(0, 156, 0), lam('#c0362c')));
  const beam = new THREE.Group(); beam.position.y = 138;
  const beamMat = new THREE.MeshBasicMaterial({ color: col('#fff6c0'), transparent: true, opacity: 0.18, depthWrite: false });
  for (const s of [-1, 1]) { const cone = new THREE.Mesh(new THREE.ConeGeometry(40, 420, 16, 1, true), beamMat); cone.rotation.z = s * Math.PI / 2; cone.position.x = -s * 215; beam.add(cone); }
  light.add(beam); trackGroup.add(light); T3.beam = beam;
  // island trophy
  const tr = TW_.trophy, trb = baseH(tr.x, tr.y), gold = new THREE.MeshLambertMaterial({ color: col('#f2c230'), emissive: col('#5a3c00') });
  const trophy = new THREE.Group(); trophy.position.set(tr.x, trb, tr.y);
  trophy.add(new THREE.Mesh(new THREE.BoxGeometry(34, 18, 34).translate(0, 9, 0), lam('#8a8378')));
  const cup = new THREE.Group(); cup.position.y = 18; trophy.add(cup);
  cup.add(new THREE.Mesh(new THREE.BoxGeometry(18, 4, 18).translate(0, 2, 0), gold));
  cup.add(new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 14, 8).translate(0, 11, 0), gold));
  cup.add(new THREE.Mesh(new THREE.CylinderGeometry(13, 5, 20, 14).translate(0, 28, 0), gold));
  for (const s of [-1, 1]) { const hdl = new THREE.Mesh(new THREE.TorusGeometry(6, 1.6, 6, 12), gold); hdl.position.set(s * 14, 30, 0); cup.add(hdl); }
  trackGroup.add(trophy); T3.cup = cup;
  // giant rubber duck
  const duck = new THREE.Group(), dy = lam('#ffd21f');
  duck.add(new THREE.Mesh(new THREE.SphereGeometry(26, 16, 12).scale(1.3, 0.8, 1).translate(0, 10, 0), dy));
  duck.add(new THREE.Mesh(new THREE.SphereGeometry(15, 14, 10).translate(18, 34, 0), dy));
  duck.add(new THREE.Mesh(new THREE.BoxGeometry(14, 5, 10).translate(35, 32, 0), lam('#f07a1a')));
  for (const s of [-1, 1]) duck.add(new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 6).translate(26, 39, s * 8), lam('#111111')));
  duck.position.set(TW_.duck.x, WATER, TW_.duck.y); duck.rotation.y = Math.PI * 0.85; trackGroup.add(duck); T3.duck = duck;
  // cow in the park, and the UFO's beam
  const cow = new THREE.Group(), white = lam('#f4f1ea'), black = lam('#1b1713');
  cow.add(new THREE.Mesh(new THREE.BoxGeometry(34, 18, 16).translate(0, 22, 0), white));
  for (const [x, y, z] of [[-6, 26, 8.1], [8, 20, -8.1], [-10, 18, -8.1], [4, 29, 8.1]]) cow.add(new THREE.Mesh(new THREE.BoxGeometry(9, 7, 0.6).translate(x, y, z), black));
  cow.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12).translate(21, 28, 0), white));
  cow.add(new THREE.Mesh(new THREE.BoxGeometry(5, 6, 10).translate(28, 25, 0), lam('#e8a0a8')));
  for (const s of [-1, 1]) cow.add(new THREE.Mesh(new THREE.BoxGeometry(2, 5, 2).translate(21, 36, s * 5), lam('#d9cfb0')));
  for (const [x, z] of [[-12, -5], [-12, 5], [12, -5], [12, 5]]) cow.add(new THREE.Mesh(new THREE.BoxGeometry(4, 14, 4).translate(x, 7, z), white));
  const cb = baseH(TW_.cow.x, TW_.cow.y); cow.position.set(TW_.cow.x, cb, TW_.cow.y); cow.rotation.y = 0.6;
  trackGroup.add(cow); T3.cow = cow; T3.cowBase = cb;
  const beamCone = new THREE.Mesh(new THREE.CylinderGeometry(10, 46, 1, 20, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: col('#7dffb0'), transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  beamCone.visible = false; trackGroup.add(beamCone); T3.ufoBeam = beamCone;
  // sea lions on the floating dock
  T3.seals = [];
  const dk = TW_.dock, sealMat = lam('#6b4f3a');
  for (let k = 0; k < 6; k++) {
    const s = new THREE.Group();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(9, 10, 8).scale(1.8, 0.7, 1).translate(0, 6, 0), sealMat));
    const head = new THREE.Mesh(new THREE.SphereGeometry(5.5, 10, 8), sealMat); head.position.set(14, 11, 0); s.add(head);
    s.position.set(dk.x0 + 20 + (k % 3) * 55, dk.top, dk.y0 + 22 + Math.floor(k / 3) * 36); s.rotation.y = k * 1.3;
    trackGroup.add(s); T3.seals.push({ g: s, head, ph: k * 1.7 });
  }
  // excavator in the construction lot
  const ex = L.excavator.ex, eb = baseH(ex.x, ex.y), ecat = lam('#e8b923');
  const exc = new THREE.Group(); exc.position.set(ex.x, eb, ex.y); exc.rotation.y = Math.PI * 0.75;
  for (const s of [-1, 1]) exc.add(new THREE.Mesh(new THREE.BoxGeometry(56, 10, 12).translate(0, 5, s * 15), lam('#2a2a2a')));
  exc.add(new THREE.Mesh(new THREE.BoxGeometry(40, 18, 34).translate(-4, 19, 0), ecat));
  exc.add(new THREE.Mesh(new THREE.BoxGeometry(16, 18, 16).translate(8, 37, 9), lam('#2c3540')));
  const boom = new THREE.Group(); boom.position.set(12, 26, -6); exc.add(boom);
  boom.add(new THREE.Mesh(new THREE.BoxGeometry(60, 7, 7).translate(30, 0, 0), ecat));
  const stick = new THREE.Group(); stick.position.set(60, 0, 0); boom.add(stick);
  stick.add(new THREE.Mesh(new THREE.BoxGeometry(6, 40, 6).translate(0, -20, 0), ecat));
  stick.add(new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14).translate(4, -42, 0), lam('#444444')));
  trackGroup.add(exc); T3.boom = boom; T3.stick = stick;
  // cable car
  const cc = new THREE.Group(), cream = lam('#f1e6c8'), wine = lam('#9c2a2a'), dark = lam('#2b2b2b');
  cc.add(new THREE.Mesh(new THREE.BoxGeometry(80, 10, 32).translate(0, 8, 0), dark));
  cc.add(new THREE.Mesh(new THREE.BoxGeometry(78, 12, 32).translate(0, 19, 0), wine));
  cc.add(new THREE.Mesh(new THREE.BoxGeometry(76, 12, 31).translate(0, 31, 0), cream));
  for (let k = -3; k <= 3; k++) cc.add(new THREE.Mesh(new THREE.BoxGeometry(7, 7, 31.6).translate(k * 10.5, 31, 0), lam('#36495c')));
  cc.add(new THREE.Mesh(new THREE.BoxGeometry(84, 4, 36).translate(0, 39, 0), wine));
  trackGroup.add(cc); T3.cable = cc;
  // knockables: one instanced mesh per kind
  knocks = town.knock.map(k => ({ ...k, z: baseH(k.x, k.y) }));
  T3.kn = {};
  const kgeo = { cone: new THREE.ConeGeometry(6, 18, 10).translate(0, 9, 0), can: new THREE.CylinderGeometry(6, 6, 16, 10).translate(0, 8, 0), crate: new THREE.BoxGeometry(16, 16, 16).translate(0, 8, 0) };
  const kmat = { cone: lam('#ff6a1a'), can: lam('#4f6b58'), crate: lam('#a5733f') };
  for (const kind of ['cone', 'can', 'crate']) {
    const list = knocks.filter(k => k.kind === kind);
    const m = new THREE.InstancedMesh(kgeo[kind], kmat[kind], Math.max(1, list.length)); m.count = list.length; m.frustumCulled = false;
    list.forEach((k, i) => { k.mi = i; k.mesh = m; });
    trackGroup.add(m); T3.kn[kind] = m;
  }
}

/* ---------- things to knock over ---------- */
let knocks = [];
function resetTownState() {
  if (!hilly || !town) { knocks = []; return; }
  for (const k of knocks) { k.st = 0; k.px = k.x; k.py = k.y; k.pz = k.z; k.rx = 0; k.rz = 0; k.ry = k.x; k.vx = k.vy = k.vz = 0; k.t = 0; }
  if (T3 && T3.kn) for (const k of knocks) placeKnock(k);
  townFx.cowLift = 0; townFx.duckT = 0;
  if (T3 && T3.cow) { T3.cow.visible = true; T3.cow.position.y = T3.cowBase; }
}
function placeKnock(k) {
  dummy.position.set(k.px, k.pz, k.py); dummy.rotation.set(k.rx, k.ry, k.rz); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
  k.mesh.setMatrixAt(k.mi, dummy.matrix); k.mesh.instanceMatrix.needsUpdate = true;
}
function updateKnock(dt, live) {
  if (!knocks.length || !T3 || !T3.kn) return;
  for (const k of knocks) {
    if (k.st === 0 && live) {
      for (const b of bikes) {
        const r = b.veh.rad * b.scale + 9, dx = b.x - k.px, dy = b.y - k.py;
        if (dx * dx + dy * dy > r * r || Math.abs(b.gy - k.pz) > 30 * b.scale) continue;
        const sp = Math.hypot(b.vx, b.vy);
        k.st = 1; k.vx = b.vx * 1.1 + (Math.random() - .5) * 80; k.vy = b.vy * 1.1 + (Math.random() - .5) * 80; k.vz = 140 + sp * 0.35;
        k.spin = (Math.random() - .5) * 18; k.bounce = 0;
        if (b !== player || (power.id !== 'star' && power.id !== 'giant')) b.speed *= 0.96;
        if (b === player) sfx('knock');
        break;
      }
    } else if (k.st === 1) {
      k.vz -= GRAV * dt; k.px += k.vx * dt; k.py += k.vy * dt; k.pz += k.vz * dt; k.rx += k.spin * dt; k.rz += k.spin * 0.7 * dt;
      const gnd = Math.max(terrainAt(k.px, k.py, k.pz), WATER - 30);
      if (k.pz <= gnd && k.vz < 0) {
        if (k.bounce++ < 1 && gnd > WATER - 1) { k.pz = gnd; k.vz *= -0.35; k.vx *= 0.5; k.vy *= 0.5; }
        else { k.st = 2; k.pz = gnd; k.rx = Math.PI / 2; k.rz = 0; k.t = 0; }
      }
      placeKnock(k);
    } else if (k.st === 2) {
      k.t += dt;
      if (k.t > 12) { k.st = 0; k.px = k.x; k.py = k.y; k.pz = k.z; k.rx = k.rz = 0; placeKnock(k); }
    }
  }
}

/* ---------- moving cable car ---------- */
function moveCableCar(dt) {
  if (!town) return;
  const C = town.cable;
  if (C.wait > 0) {
    C.wait -= dt;
    if (C.wait <= 0 && player && Math.hypot(player.x - C.x, player.y - C.y) < 500) sfx('ding');
  } else {
    C.y += C.dir * 110 * dt;
    if (C.y > C.y1) { C.y = C.y1; C.dir = -1; C.wait = 2.5; }
    if (C.y < C.y0) { C.y = C.y0; C.dir = 1; C.wait = 2.5; }
  }
  const s = C.s, b = baseH(C.x, C.y);
  s.x0 = C.x - 17; s.x1 = C.x + 17; s.y0 = C.y - 41; s.y1 = C.y + 41; s.top = b + 40;
  if (T3 && T3.cable) {
    T3.cable.position.set(C.x, b, C.y); T3.cable.rotation.order = 'YXZ'; T3.cable.rotation.y = -Math.PI / 2;
    T3.cable.rotation.z = Math.atan((baseH(C.x, C.y + 30) - baseH(C.x, C.y - 30)) / 60);
  }
}

/* ---------- secrets and little town animations ---------- */
const townFx = { cowLift: 0, duckT: 0, mooT: 0, barkT: 0, hints: {} };
function hint(id, title, sub) { if (townFx.hints[id]) return; townFx.hints[id] = 1; toast(title, sub, 3.2); }
function townTick(dt, live) {
  if (!T3) return;
  const t = time, p = player, L = town;
  T3.beam.rotation.y = t * 0.8;
  T3.cup.rotation.y = t * 1.5;
  T3.boom.rotation.z = -0.25 + Math.sin(t * 0.7) * 0.25; T3.stick.rotation.z = -0.3 + Math.sin(t * 0.7 + 1) * 0.3;
  for (const s of T3.seals) s.head.position.y = 11 + Math.max(0, Math.sin(t * 2 + s.ph)) * 4;
  waterTex.offset.set(t * 0.004, t * 0.002);
  // duck bob, plus a happy hop once found
  townFx.duckT = Math.max(0, townFx.duckT - dt);
  T3.duck.position.y = WATER - 2 + Math.sin(t * 1.6) * 2 + Math.sin(Math.PI * townFx.duckT) * 60 * (townFx.duckT > 0 ? 1 : 0);
  T3.duck.rotation.y = Math.PI * 0.85 + (townFx.duckT > 0 ? (1 - townFx.duckT) * TAU : 0);
  T3.ufoBeam.visible = false;
  if (!live || !p) return;
  const near = (x, y, r) => (p.x - x) ** 2 + (p.y - y) ** 2 < r * r;
  // Island Trophy: drive across the bridge and touch it
  const tr = TOWN.trophy;
  if (near(tr.x, tr.y, 40 + p.veh.rad * p.scale) && p.gy < baseH(tr.x, tr.y) + 90) { if (eggFound('rock', 'Your ride is now gold!')) R().gold = true, writeSave(); }
  // Big Duck: out past the last barge
  const dk = TOWN.duck;
  if (near(dk.x, dk.y, 58 + p.veh.rad * p.scale) && p.gy < 90 && townFx.duckT <= 0) { townFx.duckT = 1; sfx('quack'); eggFound('duck', 'Quack!'); }
  // Cow Lift: hover over the cow in the UFO
  const cw = TOWN.cow;
  if (T3.cow.visible && townFx.cowLift < 1) {
    if (p.veh.id === 'ufo' && near(cw.x, cw.y, 70) && p.gy > T3.cowBase + 30) {
      townFx.cowLift = Math.min(1, townFx.cowLift + dt / 1.8);
      T3.cow.position.y = T3.cowBase + (p.gy - T3.cowBase - 10) * townFx.cowLift;
      T3.cow.rotation.y += dt * 2;
      const bm = T3.ufoBeam; bm.visible = true; bm.position.set(p.x, p.gy + 8, p.y); bm.scale.set(1, p.gy + 8 - T3.cowBase, 1);
      if (townFx.cowLift >= 1) { T3.cow.visible = false; eggFound('cow', 'The cow is on board.'); }
    } else {
      if (townFx.cowLift > 0) { townFx.cowLift = Math.max(0, townFx.cowLift - dt); T3.cow.position.y = T3.cowBase + (T3.cow.position.y - T3.cowBase) * 0.9; }
      if (p.veh.id !== 'ufo' && near(cw.x, cw.y, 150) && t - townFx.mooT > 4) { townFx.mooT = t; sfx('moo'); hint('cow', 'The cow keeps staring at the sky...', 'Maybe something that flies could help'); }
    }
  }
  // Tower Top: get up there (UFO, or Moon Jump plus Super Hop)
  const tw = TOWN.tower;
  if (near(tw.x, tw.y, 100) && p.gy > L.tower.top - 15) eggFound('tower', 'What a view!');
  else if (near(tw.x, tw.y, 220) && p.gy < L.tower.top - 100) hint('tower', 'Something glitters on top of the tower...', 'A flying ride, or a Moon Jump and a hop, might reach it');
  // sea lions bark when you ride past on the pier
  if (near((TOWN.dock.x0 + TOWN.dock.x1) / 2, (TOWN.dock.y0 + TOWN.dock.y1) / 2, 280) && t > townFx.barkT) { sfx('bark'); townFx.barkT = t + 0.7 + Math.random() * 1.6; }
  if (near(lineX(4), 3420, 90)) hint('pier', 'Ramp ahead! Not too fast, not too slow', 'Land on the barges. Something yellow is out past them.');
}

/* ---------- coins and item boxes (free roam) ---------- */
let coins = [], boxes = [], coinMesh = null, boxGroup = null, freeSpots = { coins: [], boxes: [] };
const coinGeo = new THREE.CylinderGeometry(9, 9, 2.4, 18).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshLambertMaterial({ color: col('#ffc928'), emissive: col('#6a4400') });
const boxTex = canvasTex(64, 64, (g) => {
  const gr = g.createLinearGradient(0, 0, 64, 64);
  ['#ff5f5f', '#ffb347', '#ffe66d', '#6ee7a8', '#5fb4ff', '#b38bff'].forEach((c, i) => gr.addColorStop(i / 5, c));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 4; g.strokeRect(3, 3, 58, 58);
  g.fillStyle = '#ffffff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText('?', 32, 35); g.fillText('?', 32, 35);
});
const boxMat = new THREE.MeshLambertMaterial({ map: boxTex, transparent: true, opacity: 0.92, emissive: col('#222222') });
function computeFreeSpots(def) {
  let seed = def.seed * 13 + 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const C = [], Bx = [];
  const add = (x, y, val = 1, dz = 16) => C.push({ x, y, z: terrainAt(x, y) + dz, val });
  const addAbs = (x, y, z) => C.push({ x, y, z, val: 1 });
  const box = (x, y) => Bx.push({ x, y, z: terrainAt(x, y) + 22 });
  if (def.town) {
    const T = TOWN, L = town;
    for (let n = 0; n < 30; n++) {               // coin trails down the side streets
      const vert = rnd() < .5, i = Math.floor(rnd() * (vert ? T.NI + 1 : T.NI)), j = Math.floor(rnd() * (vert ? T.NJ : T.NJ + 1));
      for (let q = -1; q <= 1; q++) {
        const x = vert ? lineX(i) : (lineX(i) + lineX(i + 1)) / 2 + q * 55, y = vert ? (lineY(j) + lineY(j + 1)) / 2 + q * 55 : lineY(j);
        if (!isCrookedGap(x, y)) add(x, y);
      }
    }
    for (let x = 520; x <= 1520; x += 100) add(x, 2900);                       // beach
    for (let y = 2980; y <= 3460; y += 80) add(lineX(4), y);                    // pier
    for (const s of L.barges) { const cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2; add(cx - 50, cy); add(cx, cy); add(cx + 50, cy); }
    for (let y = 3640; y <= 3700; y += 30) addAbs(lineX(4), y, 70);             // in the air off the pier kicker
    addAbs(1930, 3860, 55); addAbs(2250, 3860, 55);                             // between the barges
    for (let x = 3700; x <= 4600; x += 90) add(x, lineY(3));                    // bridge
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; add(T.island.x + Math.cos(a) * 130, T.island.y + Math.sin(a) * 130); }
    for (const z of ZIG) add(z[0], z[1]);                                       // crooked street
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; add(T.cow.x + Math.cos(a) * 85, T.cow.y + Math.sin(a) * 85); }
    for (const [x, y] of [[2440, 2080], [2470, 2080], [2500, 2080], [2380, 2180]]) add(x, y, 1, 30);
    const roofs = L.houses.slice().sort((a, b) => ((a.x0 * 7 + a.y0 * 13) % 97) - ((b.x0 * 7 + b.y0 * 13) % 97)).slice(0, 14);
    for (const s of roofs) add((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2);           // rooftops: jump off a crest to reach them
    for (const f of jumps) if (f.straight && f.type !== 'whoops') { const s = f.type === 'table' ? 155 : 200; addAbs(f.x + f.t.x * s, f.y + f.t.y * s, baseH(f.x, f.y) + f.H + 50); }
    C.push({ x: T.tower.x, y: T.tower.y, z: L.tower.top + 28, val: 25, mega: true }); // mega coin on the tower
    for (const [i, j] of [[2, 3], [4, 2], [7, 4], [9, 6], [0, 2], [5, 6], [1, 7], [3, 5], [9, 1], [6, 0]]) box(lineX(i), lineY(j));
    box(lineX(4), 2960); box(3780, lineY(3)); box(T.island.x - 60, T.island.y + 60); box(2420, 3860); box(2560, 2120);
  } else {
    const step = Math.max(55, Math.floor(N / 70));
    for (let k = 30; k < N; k += step) {
      const lat = (rnd() - .5) * 80;
      for (let q = 0; q < 3; q++) { const i = mod(k + q * 4), c = center[i]; add(c.x + nor[i].x * lat, c.y + nor[i].y * lat); }
    }
    for (let n = 0; n < 30; n++) add(trackMB.x - 300 + rnd() * (trackMB.w + 600), trackMB.y - 300 + rnd() * (trackMB.h + 600));
    for (const f of jumps) if (f.type !== 'whoops') { const q = jumpPoint(f, f.type === 'table' ? 155 : 200, 0); addAbs(q.x, q.y, f.H + 50); }
    for (let k = 0; k < 10; k++) { const i = Math.floor((k + 0.5) / 10 * N), c = center[i], o = (rnd() - .5) * 60; box(c.x + nor[i].x * o, c.y + nor[i].y * o); }
  }
  return { coins: C, boxes: Bx };
}
function setupFree() {
  if (coinMesh) { scene.remove(coinMesh); coinMesh = null; }
  if (boxGroup) { scene.remove(boxGroup); if (boxGroup.children[0]) boxGroup.children[0].geometry.dispose(); boxGroup = null; }
  coins = []; boxes = [];
  if (!kartOn()) return;
  coins = freeSpots.coins.map(c => ({ ...c, alive: true, ox: c.x, oy: c.y, oz: c.z }));
  coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, Math.max(1, coins.length)); coinMesh.count = coins.length; coinMesh.frustumCulled = false;
  scene.add(coinMesh);
  boxGroup = new THREE.Group(); scene.add(boxGroup);
  const bg = new THREE.BoxGeometry(22, 22, 22);
  boxes = freeSpots.boxes.map(b => { const m = new THREE.Mesh(bg, boxMat); m.position.set(b.x, b.z, b.y); boxGroup.add(m); return { ...b, alive: true, t: 0, m }; });
}
function collectCoin(c) {
  c.alive = false; coinsRide += c.val;
  const before = R().bank; R().bank += c.val; writeSave();
  sfx(c.mega ? 'mega' : 'coin');
  for (let i = 0; i < (c.mega ? 30 : 6); i++) puff(c.x, c.y, (Math.random() - .5) * 120, (Math.random() - .5) * 120, 3, .5, 4, c.z - 6);
  for (const u of UNLOCKS) if (before < u.at && R().bank >= u.at) { sfx('unlock'); toast('UNLOCKED: ' + u.name, u.desc, 3.6); }
}
function updateCollect(dt) {
  const p = player, rr = 24 + p.veh.rad * p.scale, magnet = has('magnet'), pz = p.gy + 14 * p.scale;
  for (const c of coins) {
    if (!c.alive) continue;
    const dx = p.x - c.x, dy = p.y - c.y, dz = pz - c.z, d2 = dx * dx + dy * dy;
    if (magnet && !c.mega && d2 < 230 * 230 && Math.abs(dz) < 150) {
      const d = Math.sqrt(d2) || 1, st = Math.min(d, 700 * dt); c.x += dx / d * st; c.y += dy / d * st; c.z += dz * Math.min(1, 6 * dt);
    }
    const R = c.mega ? 80 : rr;
    if (d2 < R * R && Math.abs(dz) < (c.mega ? 70 : 40 + 14 * p.scale)) collectCoin(c);
  }
  for (const b of boxes) {
    if (!b.alive) { b.t -= dt; if (b.t <= 0) { b.alive = true; b.m.visible = true; } continue; }
    const dx = p.x - b.x, dy = p.y - b.y, dz = pz - b.z, R = rr + 12;
    if (dx * dx + dy * dy < R * R && Math.abs(dz) < 50) {
      b.alive = false; b.m.visible = false; b.t = 7;
      for (let i = 0; i < 14; i++) puff(b.x, b.y, (Math.random() - .5) * 160, (Math.random() - .5) * 160, 4, .6, 5, b.z);
      if (!grantItem()) { coinsRide += 2; R().bank += 2; writeSave(); sfx('coin'); }
    }
  }
}


/* ---------- spectators ----------
   Groups of fans along every track. Each has a personality that kicks in as
   you ride past: cheer, wave, dance, nap (and jump up startled), get blown
   flat, backflip, snap a selfie, or launch a party hat. A chicken mascot
   sometimes runs across the road ahead of you. */
const crowd = { list: [], mesh: null, flash: [], mascot: null, cheerT: 0 };
const C_SKIN = ['#f1c7a5', '#d9a27c', '#a86f4c', '#7a4a2e', '#ffdcb8'];
const C_SHIRT = ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71', '#9b59b6', '#ffffff', '#ff6a1a', '#1abc9c', '#e84393', '#34495e'];
const C_PANTS = ['#2c3e50', '#34495e', '#7f6a4f', '#1f2a44', '#5d4037'];
const C_TYPES = ['cheer', 'cheer', 'wave', 'dance', 'sleep', 'flop', 'flip', 'selfie', 'hat', 'cheer', 'wave', 'flop', 'hat'];
const _P = new THREE.Matrix4(), _A = new THREE.Matrix4(), _B = new THREE.Matrix4(), _R = new THREE.Matrix4();
const C_LOCAL = { legs: new THREE.Matrix4().makeTranslation(0, 6, 0), torso: new THREE.Matrix4().makeTranslation(0, 18, 0), head: new THREE.Matrix4().makeTranslation(0, 28.5, 0) };
const C_SHOULDER = [new THREE.Matrix4().makeTranslation(0, 23, 6.6), new THREE.Matrix4().makeTranslation(0, 23, -6.6)];
const C_HANG = new THREE.Matrix4().makeTranslation(0, -5, 0);
// is (x, y) a sensible place for a fan to stand?
function crowdSpotOK(x, y, k) {
  if (x < 30 || y < 30 || x > WW - 30 || y > WH - 30) return false;
  const r = N < 2500 ? nearest(x, y, 0, true) : nearest(x, y, k);
  if (r.d < TW / 2 + 16) return false;
  if (jumpHeightAt(x, y) > 0) return false;
  for (const [ox, oy] of [[0, 0], [9, 9], [-9, 9], [9, -9], [-9, -9]]) if (solidTopAt(x + ox, y + oy) > -1e8) return false;
  if (hilly && baseH(x, y) < 2) return false;
  return true;
}
function buildCrowd() {
  crowd.list = []; crowd.flash = [];
  const def = ALL_TRACKS[trackIdx];
  let seed = def.seed * 31 + 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const big = N > 2500, startZone = 60, pick = a => a[Math.floor(rnd() * a.length)];
  for (let k = 14; k < N - 10 && crowd.list.length < 460;) {
    const nearStart = k < startZone || k > N - startZone;
    const gap = nearStart ? 7 : (big ? 150 : 20 + Math.floor(rnd() * 16));
    const sides = nearStart || rnd() < 0.3 ? [-1, 1] : [rnd() < 0.5 ? -1 : 1];
    const n = 2 + Math.floor(rnd() * 4);
    for (const sd of sides) for (let q = 0; q < n; q++) for (let row = 0; row < (nearStart ? 2 : 1); row++) {
      const kk = mod(k + q), c = center[kk], nn = nor[kk], tt = tang[kk];
      const off = TW / 2 + (hilly ? 27 : 42) + row * 18 + rnd() * 7, along = (rnd() - 0.5) * 6;
      const x = c.x + nn.x * sd * off + tt.x * along, y = c.y + nn.y * sd * off + tt.y * along;
      if (!crowdSpotOK(x, y, kk)) continue;
      crowd.list.push({ x, y, base: baseH(x, y), face: Math.atan2(-nn.y * sd, -nn.x * sd), type: pick(C_TYPES),
        shirt: pick(C_SHIRT), skin: pick(C_SKIN), pants: pick(C_PANTS), hat: rnd() < 0.4 ? pick(C_SHIRT) : null,
        ph: rnd() * TAU, t: 99, fast: false, dirty: true });
    }
    k += gap;
  }
  const L = crowd.list, n = Math.max(1, L.length), white = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mk = geo => { const m = new THREE.InstancedMesh(geo, white(), n); m.count = L.length; m.frustumCulled = false; trackGroup.add(m); return m; };
  const M = crowd.mesh = {
    legs: mk(new THREE.BoxGeometry(6, 12, 7)), torso: mk(new THREE.BoxGeometry(6, 12, 10)), head: mk(new THREE.SphereGeometry(4.6, 10, 8)),
    armL: mk(new THREE.BoxGeometry(3, 11, 3)), armR: mk(new THREE.BoxGeometry(3, 11, 3)), hat: mk(new THREE.ConeGeometry(3.6, 8, 8))
  };
  L.forEach((p, i) => {
    M.legs.setColorAt(i, col(p.pants)); M.torso.setColorAt(i, col(p.shirt)); M.head.setColorAt(i, col(p.skin));
    M.armL.setColorAt(i, col(p.shirt)); M.armR.setColorAt(i, col(p.shirt)); M.hat.setColorAt(i, col(p.hat || '#ffffff'));
  });
  for (const k in M) if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true;
  // selfie flashes
  const fm = new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
  for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(fm); s.scale.set(26, 26, 1); s.visible = false; trackGroup.add(s); crowd.flash.push({ s, life: 0 }); }
  buildMascot();
  updateCrowd(0, true);
}
function poseFan(p, i, jy, roll, pivot, yaw, aL, aR, hatY, hatSpin) {
  const M = crowd.mesh;
  _P.makeRotationY(yaw); _P.setPosition(p.x, p.base + jy, p.y);
  if (roll) { _A.makeTranslation(0, pivot, 0); _R.makeRotationZ(roll); _A.multiply(_R); _B.makeTranslation(0, -pivot, 0); _A.multiply(_B); _P.multiply(_A); }
  _A.multiplyMatrices(_P, C_LOCAL.legs); M.legs.setMatrixAt(i, _A);
  _A.multiplyMatrices(_P, C_LOCAL.torso); M.torso.setMatrixAt(i, _A);
  _A.multiplyMatrices(_P, C_LOCAL.head); M.head.setMatrixAt(i, _A);
  for (let s = 0; s < 2; s++) {
    _A.multiplyMatrices(_P, C_SHOULDER[s]); _R.makeRotationX(s === 0 ? -aL : aR); _A.multiply(_R); _A.multiply(C_HANG);
    (s === 0 ? M.armL : M.armR).setMatrixAt(i, _A);
  }
  if (p.hat) { _B.makeTranslation(0, 36 + hatY, 0); _R.makeRotationZ(hatSpin); _B.multiply(_R); _A.multiplyMatrices(_P, _B); }
  else _A.makeScale(0, 0, 0);
  M.hat.setMatrixAt(i, _A);
}
function updateCrowd(dt, force) {
  if (!crowd.mesh || !player) return;
  const L = crowd.list, live = state === 'race' || state === 'results', t = time, cx = camera.position.x, cz = camera.position.z;
  let triggered = 0;
  for (let i = 0; i < L.length; i++) {
    const p = L[i], dx = player.x - p.x, dy = player.y - p.y, d2 = dx * dx + dy * dy;
    if (live && d2 < 240 * 240 && p.t > 3.5 && Math.abs(player.gy - p.base) < 160) {
      p.t = 0; p.fast = Math.hypot(player.vx, player.vy) > 230; triggered++;
      if (p.type === 'selfie') { const f = crowd.flash.find(f => f.life <= 0); if (f) { f.life = 0.14; f.s.position.set(p.x, p.base + 40, p.y); f.s.visible = true; } }
    }
    p.t += dt;
    const far = (p.x - cx) ** 2 + (p.y - cz) ** 2 > 1700 * 1700;
    if (far && !p.dirty && !force) continue;
    p.dirty = false;
    let jy = Math.abs(Math.sin(t * 2 + p.ph)) * 0.8, roll = 0, pivot = 0, aL = 0.15, aR = 0.15, hatY = 0, hatSpin = 0, yaw = -p.face;
    // fans turn to watch you go by
    if (d2 < 520 * 520 && p.type !== 'dance' && p.type !== 'selfie' && p.type !== 'sleep') yaw = -(p.face + 0.65 * wrapPi(Math.atan2(dy, dx) - p.face));
    const T_ = p.t;
    switch (p.type) {
      case 'cheer':
        if (T_ < 1.6) { jy = Math.abs(Math.sin(T_ * 9)) * 7; aL = aR = 2.6 + Math.sin(T_ * 18) * 0.3; }
        break;
      case 'wave':
        aR = 2.4 + Math.sin(t * 8 + p.ph) * 0.5;
        if (T_ < 1.6) { aL = 2.5; jy = Math.abs(Math.sin(T_ * 8)) * 5; }
        break;
      case 'dance': {
        const sp = T_ < 2 ? 9 : 3;
        yaw = -p.face + t * sp + p.ph; jy = Math.abs(Math.sin(t * 6 + p.ph)) * 3;
        aL = 1.4 + Math.sin(t * 6 + p.ph) * 1.2; aR = 1.4 - Math.sin(t * 6 + p.ph) * 1.2;
        break;
      }
      case 'sleep': {   // napping on the grass, jumps up startled, then lies back down
        const up = T_ < 1.8 ? smooth(0, 0.15, T_) * (1 - smooth(1.2, 1.8, T_)) : 0;
        roll = Math.PI / 2 * (1 - up); aL = aR = 0.15 + 2.7 * up; jy = up * Math.abs(Math.sin(T_ * 10)) * 4;
        break;
      }
      case 'flop':     // blown flat by a fast pass
        if (T_ < 2.6 && p.fast) {
          const down = smooth(0, 0.3, T_) * (1 - smooth(1.9, 2.6, T_));
          roll = Math.PI / 2 * 0.95 * down; aL = aR = 1.5 + Math.sin(T_ * 20) * down;
        } else if (T_ < 1.6) { jy = Math.abs(Math.sin(T_ * 9)) * 6; aL = aR = 2.6; }
        break;
      case 'flip':
        if (T_ < 0.9) { const u = T_ / 0.9; jy = Math.sin(Math.PI * u) * 24; roll = TAU * smooth(0, 1, u); pivot = 17; aL = aR = 2.8; }
        break;
      case 'selfie':   // back to the track, phone up, flash as you pass
        yaw = -(p.face + Math.PI); aR = 2.9; aL = T_ < 1 ? 2.2 : 0.3;
        break;
      case 'hat':
        if (T_ < 1.3) { hatY = Math.sin(Math.PI * T_ / 1.3) * 75; hatSpin = T_ * 14; aL = aR = 2.7; jy = Math.abs(Math.sin(T_ * 9)) * 5; }
        break;
    }
    poseFan(p, i, jy, roll, pivot, yaw, aL, aR, hatY, hatSpin);
  }
  for (const k in crowd.mesh) crowd.mesh[k].instanceMatrix.needsUpdate = true;
  for (const f of crowd.flash) if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.s.visible = false; }
  if (triggered && time - crowd.cheerT > 1.4) { crowd.cheerT = time; sfx('cheer'); }
  updateMascot(dt, live);
}

/* the chicken mascot: runs across the road ahead of you; bonk it and it flies */
function buildMascot() {
  const g = new THREE.Group(), yel = lam('#ffd21f'), org = lam('#f07a1a'), red = lam('#d62828'), blk = lam('#111111'), wht = lam('#ffffff');
  g.add(new THREE.Mesh(new THREE.SphereGeometry(14, 14, 10).scale(1.1, 1.25, 1).translate(0, 30, 0), yel));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(9, 12, 10).translate(4, 52, 0), yel));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 5).translate(15, 51, 0), org));
  for (const [x, y] of [[0, 62], [4, 63], [-4, 61]]) g.add(new THREE.Mesh(new THREE.BoxGeometry(3, 6, 2).translate(x, y, 0), red));
  for (const z of [-4, 4]) { g.add(new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6).translate(10, 55, z), wht)); g.add(new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 5).translate(11.8, 55, z), blk)); }
  const wings = [], legs = [];
  for (const z of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0, 36, z * 14); w.add(new THREE.Mesh(new THREE.BoxGeometry(14, 4, 12).translate(0, 0, z * 6), yel)); g.add(w); wings.push(w);
    const l = new THREE.Group(); l.position.set(0, 16, z * 6); l.add(new THREE.Mesh(new THREE.BoxGeometry(2.5, 16, 2.5).translate(0, -8, 0), org)); l.add(new THREE.Mesh(new THREE.BoxGeometry(8, 2, 6).translate(3, -16, 0), org)); g.add(l); legs.push(l);
  }
  g.rotation.order = 'YXZ'; g.visible = false; trackGroup.add(g);
  crowd.mascot = { g, wings, legs, state: 'idle', next: time + 14, t: 0, x: 0, y: 0, z: 0 };
}
function updateMascot(dt, live) {
  const m = crowd.mascot; if (!m) return;
  m.t += dt;
  if (m.state === 'idle') {
    if (!live || state !== 'race' || time < m.next || player.speed < 120 || player.dist > TW) return;
    const ahead = clamp(player.speed * 2.1 + 160, 300, 1400), k = mod(player.idx + Math.round(ahead / SP));
    const c = center[k], nn = nor[k], w = TW / 2 + 36, s = Math.random() < .5 ? 1 : -1;
    m.ax = c.x - nn.x * w * s; m.ay = c.y - nn.y * w * s; m.bx = c.x + nn.x * w * s; m.by = c.y + nn.y * w * s;
    m.next = time + 18 + Math.random() * 18;
    if (hilly && (baseH(m.ax, m.ay) < 2 || baseH(m.bx, m.by) < 2)) return;
    if (solidTopAt(m.ax, m.ay) > -1e8 || solidTopAt(m.bx, m.by) > -1e8) return;
    m.state = 'run'; m.t = 0; m.g.visible = true; m.dur = 2.6;
    return;
  }
  const g = m.g;
  if (m.state === 'run') {
    const u = clamp(m.t / m.dur, 0, 1);
    m.x = m.ax + (m.bx - m.ax) * u; m.y = m.ay + (m.by - m.ay) * u; m.z = terrainAt(m.x, m.y, -1e9);
    g.position.set(m.x, m.z + Math.abs(Math.sin(m.t * 12)) * 4, m.y); g.rotation.set(0, -Math.atan2(m.by - m.ay, m.bx - m.ax), 0);
    m.wings.forEach((w, i) => { w.rotation.x = (i ? 1 : -1) * (0.4 + Math.sin(m.t * 24) * 0.5); });
    m.legs.forEach((l, i) => { l.rotation.z = Math.sin(m.t * 14 + i * Math.PI) * 0.7; });
    for (const b of bikes) {
      const r = b.veh.rad * b.scale + 16;
      if ((b.x - m.x) ** 2 + (b.y - m.y) ** 2 > r * r || Math.abs(b.gy - m.z) > 45) continue;
      m.state = 'fly'; m.t = 0; m.vx = b.vx * 0.8 + (Math.random() - .5) * 80; m.vy = b.vy * 0.8 + (Math.random() - .5) * 80; m.vz = 380; m.spin = 8 + Math.random() * 6;
      for (let i = 0; i < 28; i++) puff(m.x, m.y, (Math.random() - .5) * 220, (Math.random() - .5) * 220, 5, 1.2, 3, m.z + 30);
      if (b === player) { sfx('bawk'); toast('BAWK!', 'You bonked the mascot', 1.6); }
      if (b !== player || power.id !== 'star') b.speed *= 0.93;
      break;
    }
    if (m.state === 'run' && u >= 1) { m.state = 'idle'; g.visible = false; }
  } else if (m.state === 'fly') {
    m.vz -= GRAV * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
    g.position.set(m.x, m.z, m.y); g.rotation.z += m.spin * dt; g.rotation.x += m.spin * 0.6 * dt;
    const gnd = Math.max(terrainAt(m.x, m.y), hilly ? WATER : -1e9);
    if (m.z <= gnd && m.vz < 0) { m.state = 'dizzy'; m.t = 0; m.z = gnd; g.position.y = gnd; g.rotation.set(0, g.rotation.y, Math.PI / 2); }
  } else if (m.state === 'dizzy') {
    g.rotation.y += dt * 3;
    if (m.t > 1.6) { m.state = 'idle'; g.visible = false; }
  }
}

/* ---------- vehicles ---------- */
const bikeCone = new THREE.ConeGeometry(2.6, 1, 8); bikeCone.translate(0, 0.5, 0); bikeCone.rotateZ(Math.PI / 2);
const flameMat = new THREE.MeshBasicMaterial({ color: col(0xffb02e) });
const shadowGeo = new THREE.CircleGeometry(1, 20); shadowGeo.rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
function bx(w, h, d, mat, x, y, z, rz) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); if (rz) m.rotation.z = rz; return m;
}
function makeBikeMesh(b) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const paint = lam(b.color), shirt = lam(b.shirt), dark = lam('#1b1713'), grey = lam('#cfcac0');
  const wheels = [];
  for (const x of [-14, 14]) {
    const w = new THREE.Group(); w.position.set(x, 8, 0);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 4.5, 18), dark); tire.rotation.x = Math.PI / 2; w.add(tire);
    w.add(bx(12.5, 2, 5.2, grey, 0, 0, 0));
    g.add(w); wheels.push(w);
  }
  g.add(bx(26, 4, 4, paint, 0, 11, 0, 0.05));
  g.add(bx(14, 8, 7, paint, -1, 15, 0));
  g.add(bx(13, 3, 6.5, dark, -9, 19.5, 0));
  g.add(bx(2.6, 17, 2.6, grey, 11, 15.5, 0, 0.32));
  g.add(bx(10, 2, 6, paint, 15, 19, 0));
  g.add(bx(2, 2, 19, grey, 8, 24, 0));
  g.add(bx(7, 13, 8, shirt, -3, 28, 0, -0.35));
  for (const z of [-1, 1]) {
    g.add(bx(11, 3.2, 3.2, shirt, 3, 26, z * 5.5, -0.25));
    g.add(bx(11, 3.6, 3.6, shirt, -3, 18, z * 4.5, 0.5));
  }
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(5.4, 14, 10), paint); helmet.position.set(0, 37, 0); g.add(helmet);
  g.add(bx(2.6, 3.4, 7, lam('#111111'), 4.4, 36.5, 0));
  const flame = new THREE.Mesh(bikeCone, flameMat); flame.position.set(-24, 12, 0); flame.visible = false; g.add(flame);
  g.userData = { wheels, flame, paint };
  return g;
}

function wheelAt(g, wheels, x, y, z, r, w, tireMat, hubMat) {
  const grp = new THREE.Group(); grp.position.set(x, y, z);
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 18), tireMat); tire.rotation.x = Math.PI / 2; grp.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.6, 12), hubMat); hub.rotation.x = Math.PI / 2; grp.add(hub);
  grp.add(bx(r * 1.5, 1.6, w + 1, hubMat, 0, 0, 0));
  g.add(grp); wheels.push(grp);
}
function addFlame(g, x, y) {
  const flame = new THREE.Mesh(bikeCone, flameMat); flame.position.set(x, y, 0); flame.visible = false; g.add(flame); return flame;
}
function makeQuadMesh(b) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const paint = lam(b.color), shirt = lam(b.shirt), dark = lam('#1b1713'), grey = lam('#cfcac0'), wheels = [];
  for (const x of [-15, 15]) for (const z of [-13, 13]) wheelAt(g, wheels, x, 9, z, 9, 8, dark, grey);
  g.add(bx(36, 6, 16, dark, 0, 12, 0));
  g.add(bx(24, 9, 14, paint, -1, 18, 0));
  g.add(bx(11, 3, 24, paint, 17, 16, 0));
  g.add(bx(11, 3, 24, paint, -19, 17, 0));
  g.add(bx(14, 3, 9, dark, -8, 23, 0));
  g.add(bx(2.4, 10, 2.4, grey, 9, 22, 0));
  g.add(bx(2, 2, 24, grey, 9, 27, 0));
  g.add(bx(7, 13, 8, shirt, -6, 31, 0, -0.3));
  for (const z of [-1, 1]) { g.add(bx(11, 3.2, 3.2, shirt, 0, 30, z * 6, -0.3)); g.add(bx(10, 3.6, 3.6, shirt, -4, 23, z * 5.5, 0.2)); }
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(5.4, 14, 10), paint); helmet.position.set(-2, 41, 0); g.add(helmet);
  g.add(bx(2.6, 3.4, 7, lam('#111111'), 2.4, 40.5, 0));
  g.userData = { wheels, flame: addFlame(g, -26, 13), paint };
  return g;
}
function makeBuggyMesh(b) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const paint = lam(b.color), shirt = lam(b.shirt), dark = lam('#1b1713'), grey = lam('#cfcac0'), wheels = [];
  for (const z of [-16, 16]) { wheelAt(g, wheels, 18, 10, z, 10, 8, dark, grey); wheelAt(g, wheels, -18, 11, z, 11, 10, dark, grey); }
  g.add(bx(44, 5, 22, dark, 0, 12, 0));
  g.add(bx(14, 6, 20, paint, 25, 15, 0));
  g.add(bx(26, 7, 26, paint, 2, 16, 0));
  g.add(bx(14, 10, 16, dark, -25, 18, 0));
  g.add(bx(8, 12, 12, dark, -9, 21, 0));
  for (const z of [-10, 10]) { g.add(bx(2.4, 32, 2.4, grey, 6, 28, z)); g.add(bx(2.4, 32, 2.4, grey, -13, 28, z)); g.add(bx(22, 2.4, 2.4, grey, -3.5, 44, z)); }
  g.add(bx(2.4, 2.4, 22, grey, 6, 44, 0)); g.add(bx(2.4, 2.4, 22, grey, -13, 44, 0));
  g.add(bx(1.6, 6, 7, dark, 3, 29, 0, 0.5));
  g.add(bx(7, 11, 9, shirt, -7, 28, 0));
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(5.2, 14, 10), paint); helmet.position.set(-6, 38, 0); g.add(helmet);
  g.add(bx(2.4, 3.2, 7, lam('#111111'), -2, 37.5, 0));
  g.add(bx(2, 2, 32, paint, -33, 33, 0));
  for (const z of [-8, 8]) g.add(bx(2, 12, 2, grey, -33, 27, z));
  g.userData = { wheels, flame: addFlame(g, -34, 16), paint };
  return g;
}
function makeTruckMesh(b) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const paint = lam(b.color), dark = lam('#1b1713'), grey = lam('#cfcac0'), glass = lam('#1c2a3a'), lamp = new THREE.MeshBasicMaterial({ color: col(0xfff2a8) }), wheels = [];
  for (const x of [-24, 24]) for (const z of [-19, 19]) wheelAt(g, wheels, x, 17, z, 17, 13, dark, grey);
  g.add(bx(56, 6, 24, dark, 0, 27, 0));
  g.add(bx(56, 12, 30, paint, 0, 37, 0));
  g.add(bx(22, 6, 28, paint, 17, 46, 0));
  g.add(bx(24, 15, 28, paint, -7, 51, 0));
  g.add(bx(2, 9, 24, glass, 5.6, 52, 0, -0.3));
  for (const z of [-14.2, 14.2]) g.add(bx(14, 8, 0.8, glass, -7, 53, z));
  g.add(bx(4, 6, 34, grey, 29, 32, 0)); g.add(bx(4, 6, 34, grey, -29, 32, 0));
  for (const z of [-10, 10]) { g.add(bx(1, 4, 6, lamp, 28.4, 39, z)); g.add(bx(3, 16, 3, grey, -20, 62, z)); }
  g.add(bx(26, 2, 30, lam('#2a2420'), -7, 59.5, 0));
  g.userData = { wheels, flame: addFlame(g, -32, 30), paint };
  return g;
}
// Golden Bolt: an original low-slung gold supercar
function makeCarMesh(b) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const paint = new THREE.MeshLambertMaterial({ color: col(b.veh.paint), emissive: col('#3a2600') });
  const dark = lam('#141414'), glass = lam('#1b2633'), rim = lam('#c9c9c9'), wheels = [];
  const head = new THREE.MeshBasicMaterial({ color: col('#fff6d0') }), tail = new THREE.MeshBasicMaterial({ color: col('#ff3030') });
  for (const x of [-17, 17]) for (const z of [-12.5, 12.5]) wheelAt(g, wheels, x, 7, z, 7, 6, dark, rim);
  g.add(bx(52, 7, 25, paint, 0, 9, 0));                 // main body
  g.add(bx(16, 4, 24, paint, 23, 9, 0, -0.16));         // wedge nose
  g.add(bx(34, 3, 26, dark, -2, 5.5, 0));               // dark underbody
  for (const z of [-12.8, 12.8]) g.add(bx(16, 5, 1, dark, -6, 10.5, z));   // side intakes
  g.add(bx(14, 1.2, 19, glass, 9, 14.5, 0, -0.5));      // raked windscreen
  g.add(bx(14, 5, 19, glass, -1, 15, 0));               // cabin glass
  g.add(bx(13, 1.6, 18, paint, -1, 17.8, 0));           // roof
  g.add(bx(16, 3, 22, paint, -16, 13.5, 0, 0.12));      // engine cover
  g.add(bx(6, 1.4, 27, dark, -25, 20, 0));              // rear wing
  for (const z of [-8, 8]) g.add(bx(2, 6, 1.5, dark, -24, 16.5, z));
  for (const z of [-8, 8]) g.add(bx(1, 1.5, 6, head, 29.6, 10, z));
  g.add(bx(1, 2, 20, tail, -26.1, 11, 0));
  g.userData = { wheels, flame: addFlame(g, -30, 8), paint };
  return g;
}
function makeUfoMesh(b) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const paint = lam(b.color), shirt = lam(b.shirt), metal = lam('#b9c0c8'), darkm = lam('#3a4048');
  const glow = new THREE.MeshBasicMaterial({ color: col(0x7dffb0) }), glass = new THREE.MeshLambertMaterial({ color: col(0x9fe8ff), transparent: true, opacity: 0.45 });
  const hover = new THREE.Group(); hover.position.y = 17; g.add(hover);
  const cyl = (rt, rb, h, m, y) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 24), m); c.position.y = y; return c; };
  hover.add(cyl(30, 30, 3, metal, 0));
  hover.add(cyl(30, 17, 6, darkm, -4));
  hover.add(cyl(11, 14, 3, paint, -9));
  const lights = new THREE.Group(); lights.position.y = 0;
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, l = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), glow); l.position.set(Math.cos(a) * 28, 0, Math.sin(a) * 28); lights.add(l); }
  hover.add(lights);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(15, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass); dome.position.y = 1.5; hover.add(dome);
  hover.add(bx(8, 9, 8, shirt, -1, 6, 0));
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(5.2, 14, 10), paint); helmet.position.set(-1, 15, 0); hover.add(helmet);
  g.add(bx(2, 2, 2, darkm, 0, 0, 0));
  g.userData = { wheels: [], flame: addFlame(g, -36, 15), hover, lights, paint };
  return g;
}
function makeVehicleMesh(b) {
  const g = ({ bike: makeBikeMesh, quad: makeQuadMesh, buggy: makeBuggyMesh, truck: makeTruckMesh, car: makeCarMesh, ufo: makeUfoMesh })[b.veh.id](b);
  // High: swap the body paint for a glossy material (same colour, adds a sun highlight)
  if (isHigh() && g.userData.paint) {
    const old = g.userData.paint, gloss = new THREE.MeshPhongMaterial({ color: old.color.clone(), emissive: old.emissive.clone(), specular: col('#ffffff'), shininess: 70 });
    g.traverse(o => { if (o.material === old) o.material = gloss; });
    old.dispose(); g.userData.paint = gloss;
  }
  markShadows(g);
  const mats = new Set(); g.traverse(o => { if (o.material && o.material !== flameMat) mats.add(o.material); });
  g.userData.mats = [...mats]; g.userData.baseOpacity = g.userData.mats.map(m => m.opacity);
  return g;
}
function makeLabel(name, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  // long names (online names can be three words and a number) get a smaller font so they fit the tag
  let px = 40; g.font = '700 40px "Barlow Semi Condensed", "Arial Narrow", sans-serif';
  while (px > 18 && g.measureText(name).width > 236) { px -= 2; g.font = '700 ' + px + 'px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(name, 128, 34); g.fillStyle = color; g.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(44, 11, 1); return s;
}
let rig = [];
function attach3d() {
  for (const b of rig) { scene.remove(b.mesh, b.shadow, b.label); disposeTree(b.mesh); b.label.material.map.dispose(); b.label.material.dispose(); }
  rig = bikes.slice();
  for (const b of bikes) {
    b.mesh = makeVehicleMesh(b); b.shadow = new THREE.Mesh(shadowGeo, shadowMat); b.label = makeLabel(b.name, b.id === 0 ? '#ff6a1a' : '#f6efe4');
    scene.add(b.mesh, b.shadow, b.label);
  }
}

// dust and nitro sparks as soft points
const MAXP = 440;
const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 4), pSize = new Float32Array(MAXP);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('col', new THREE.BufferAttribute(pCol, 4));
pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
const pMat = new THREE.ShaderMaterial({
  uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false,
  vertexShader: 'attribute vec4 col; attribute float size; uniform float uScale; varying vec4 vc; void main(){ vc = col; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'varying vec4 vc; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vc.rgb, vc.a * smoothstep(0.5, 0.1, d)); }'
});
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);

/* ---------- phone screen layout ----------
   On a phone in touch mode the HUD covers the top of the screen and the thumb controls and
   gauge cover the bottom. layoutHud() measures the open road left between them, then:
   - publishes it as CSS variables (--free-top, --free-mid, --free-bottom, --free-gap, and
     --top-gap / --top-mid for the gap between the race stats and the buttons) so pop-ups
     and the countdown land in open space, never on top of buttons, and
   - applyCameraView() shifts the camera's view so the bike sits in the middle of that open
     area, with a slightly narrower view so it doesn't look tiny on a small screen.
   Keyboard play, tablets and computers keep the plain, centred view exactly as before. */
const hudFree = { top: 0, bottom: 0, active: false };
const isPhone = () => Math.min(innerWidth, innerHeight) < 600;
function layoutHud() {
  const phone = touchMode() && isPhone();
  document.body.classList.toggle('phone', phone);
  const B = document.body.style, bot = document.querySelector('.bottom');
  hudFree.active = false;
  bot.style.paddingBottom = '';
  const rect = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  const H = innerHeight, upright = H > innerWidth;
  if (phone && upright) {   // the gauge stacks right above whichever thumb control is tallest (free roam and the UFO add buttons)
    let ctop = H;
    for (const sl of ['.tleft', '.tright']) { const r = rect(sl); if (r) ctop = Math.min(ctop, r.top); }
    if (ctop < H) bot.style.paddingBottom = Math.round(H - ctop + 6) + 'px';
  }
  if (phone) {
    let top = 0, bottom = H;
    for (const sl of ['.stats.raceonly', '.stats.freeonly', '#mini', '.sbtns']) { const r = rect(sl); if (r && r.top < H / 2) top = Math.max(top, r.bottom); }
    const gr = rect('.gauge'); if (gr) bottom = Math.min(bottom, gr.top - 4);   // (the power chip floats inside the open area, so it isn't measured)
    if (upright) for (const sl of ['.tleft', '.tright']) { const r = rect(sl); if (r) bottom = Math.min(bottom, r.top); }
    if (state !== 'menu' && bottom - top > 80) { hudFree.top = top + 6; hudFree.bottom = bottom - 6; hudFree.active = true; }
  }
  if (hudFree.active) {
    B.setProperty('--free-top', hudFree.top + 'px'); B.setProperty('--free-bottom', hudFree.bottom + 'px');
    B.setProperty('--free-mid', ((hudFree.top + hudFree.bottom) / 2) + 'px');
    B.setProperty('--free-gap', (H - hudFree.bottom) + 'px');   // from the bottom of the open area to the bottom of the screen
    // landscape: tips use the gap between the stats and the buttons along the top; measure it
    const st = rect('.stats.raceonly') || rect('.stats.freeonly'), sd = rect('.side');
    if (st && sd) {
      B.setProperty('--top-gap', Math.max(90, sd.left - st.right - 12) + 'px');
      B.setProperty('--top-mid', Math.round((st.right + sd.left) / 2) + 'px');
    }
  } else for (const v of ['--free-top', '--free-bottom', '--free-mid', '--free-gap', '--top-gap', '--top-mid']) B.removeProperty(v);
  if (typeof placeChHud === 'function') placeChHud();
}
/* The camera's frame for this moment. fovGoal is the view the game wants for the open area.
   Menu on a wide screen: the scene slides right of the menu card. Phone: the frame is made
   taller and shifted so its centre is the middle of the open area. Otherwise: plain. */
function applyCameraView(fovGoal) {
  if (state === 'menu' && vw >= 1000) {
    const shift = (0.05 * vw + 620 + vw) / 2 - vw / 2;
    camera.setViewOffset(vw, vh, -shift, 0, vw, vh); camera.aspect = vw / vh; camera.fov = fovGoal;
  } else if (hudFree.active) {
    const cy = (hudFree.top + hudFree.bottom) / 2, s = Math.max(0, vh / 2 - cy);
    if (s > 2) { camera.setViewOffset(vw, vh + 2 * s, 0, 2 * s, vw, vh); camera.aspect = vw / (vh + 2 * s); }
    else { if (camera.view && camera.view.enabled) camera.clearViewOffset(); camera.aspect = vw / vh; }
    camera.fov = phoneFov(fovGoal);
  } else {
    if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.aspect = vw / vh; camera.fov = fovGoal;
  }
  camera.updateProjectionMatrix();
}
/* Turn the open area's field of view into the full frame's. A phone screen is small, so the
   view is a little narrower (x0.9) to keep the bike and track big enough to read; a tall,
   narrow open area (phone held upright) widens a little so the turns stay in view. */
function phoneFov(fovFree) {
  const freeH = hudFree.bottom - hudFree.top, aspect = vw / freeH, rad = Math.PI / 180;
  let f = fovFree * 0.9;
  if (aspect < 1) f = clamp(2 * Math.atan(Math.tan(f * 0.82 * rad / 2) / aspect) / rad, f, f * 1.12);
  const halfFull = vh - (hudFree.top + hudFree.bottom) / 2;   // the frame reaches this far below the open area's middle, and as far above it
  return clamp(2 * Math.atan(Math.tan(f * rad / 2) * (2 * halfFull / freeH)) / rad, 20, 150);
}
function resize() {
  // Low draws one pixel per screen pixel (fastest); High allows sharper screens, less on phones
  dpr = isHigh() ? Math.min(window.devicePixelRatio || 1, touchMode() ? 1.5 : 2) : 1;
  vw = innerWidth; vh = innerHeight;
  renderer.setPixelRatio(dpr); renderer.setSize(vw, vh, false);
  camera.aspect = vw / vh; camera.updateProjectionMatrix();
  sizeMini();
  layoutHud();
}
addEventListener('resize', resize);
// the free roam buttons, the UFO's up/down pair and the power chip change the layout: measure again
new MutationObserver(() => { if (vw) layoutHud(); }).observe(document.body, { attributes: true, attributeFilter: ['data-mode', 'data-ufo', 'data-kart', 'data-ctl'] });

let trackIdx = -1;
function loadTrack(i) {
  trackIdx = i;
  const def = ALL_TRACKS[i]; theme = def.theme; GRASS = theme.grass; DIRT = theme.dirt; LAPS = def.laps;
  hilly = !!def.town;
  const wd = def.world || { w: 3600, h: 2400, s: 1.1 };
  WW = wd.w; WH = wd.h; WS = wd.s;
  const tx = wd.tex || { x: 0, y: 0, w: wd.w, h: wd.h }; TX = tx.x; TY = tx.y; TWW = tx.w; THH = tx.h;
  buildTrackData(def);
  if (def.town) layoutTown(def); else { solids = []; solidHash = new Map(); dynSolids = []; town = null; T3 = null; }
  knocks = [];
  buildWorld(def); gtex.dispose(); gtex.needsUpdate = true;
  ground.geometry.dispose();
  if (hilly) { ground.geometry = makeHillGeometry(); ground.rotation.x = 0; ground.position.set(0, 0, 0); }
  else { ground.geometry = new THREE.PlaneGeometry(TWW, THH); ground.rotation.x = -Math.PI / 2; ground.position.set(TX + TWW / 2, 0, TY + THH / 2); }
  groundMat.vertexColors = hilly; groundMat.needsUpdate = true;
  groundShadow.geometry = ground.geometry; groundShadow.rotation.copy(ground.rotation); groundShadow.position.copy(ground.position);
  farGround.position.set(WW / 2, hilly ? -46 : -1, WH / 2);
  water.visible = hilly;
  scene.background.set(theme.sky); scene.fog.color.copy(col(theme.sky)); scene.fog.near = theme.fogNear; scene.fog.far = theme.fogFar;
  hemi.groundColor.set(theme.hemiGround); applyLights();
  groundMat.color.copy(col(theme.tint)); moundMat.color.copy(col(theme.tint));
  farGround.material.color.copy(col(hilly ? '#1d4a5c' : GRASS));
  buildTrack3D();
  freeSpots = computeFreeSpots(def);
  resetRace();
}

const GOLD = col('#f2c230'), GOLD_GLOW = col('#4a3000'), NO_GLOW = new THREE.Color(0);
// the ground's shadow layer (its geometry is swapped in whenever a map loads)
const groundShadow = new THREE.Mesh(ground.geometry, sunShadowMat); groundShadow.receiveShadow = true; groundShadow.renderOrder = 1;
scene.add(groundShadow); shadowLayers.push(groundShadow);
// High: a lower, stronger sun with less fill light, so shapes read as solid
function applyLights() {
  if (!theme) return;
  const hi = isHigh();
  sun.intensity = theme.sun * (hi ? 1.4 : 1); hemi.intensity = theme.hemi * (hi ? 0.72 : 1);
  if (!hi) { sun.position.set(-500, 900, 300); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); }
}
function applyGfx(g) {
  save.gfx = g; writeSave();
  const hi = g === 'high';
  document.querySelectorAll('.gx').forEach(b => b.setAttribute('aria-checked', String(b.dataset.gx === g)));
  renderer.shadowMap.enabled = hi; sun.castShadow = hi;
  for (const m of shadowLayers) m.visible = hi;
  water.material = hi ? waterHigh : waterLow;
  applyLights();
  // switching shadows on or off rebuilds every lit material's shader
  scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
  resize();
  if (bikes.length) attach3d();                            // repaint vehicles with or without gloss
  perfMon.reset();
}
// watches the frame rate while riding on High; under ~30 fps for 10 s it drops to Low
const perfMon = {
  warm: 0, wf: 0, t: 0, n: 0,
  reset() { this.warm = 0; this.wf = 0; this.t = 0; this.n = 0; },
  tick(raw) {
    const riding = state === 'race' || state === 'countdown';
    if (!isHigh() || !riding) { this.reset(); return; }
    if (document.hidden || raw > 3) return;                 // a hidden tab or a long stall is a pause, not slowness
    // the first frames compile shaders; skip 2 s, but never more than 6 frames on a very slow machine
    this.warm += raw; if (this.warm < 2 && ++this.wf < 6) return;
    this.t += raw; this.n++;
    if (this.t >= 10) {
      const fps = this.n / this.t; this.t = 0; this.n = 0;
      if (fps < 28) { applyGfx('low'); toast('Switched to Low graphics', 'High was running at ' + Math.round(fps) + ' frames a second. You can switch back in the menu.', 4.5); }
    }
  }
};
document.querySelectorAll('.gx').forEach(b => b.addEventListener('click', () => applyGfx(b.dataset.gx)));
function draw() {
  // High: the shadow-casting sun rides along with the player so shadows stay sharp nearby
  if (isHigh() && player) {
    sun.position.set(player.x + SUN_HIGH.x, player.gy + SUN_HIGH.y, player.y + SUN_HIGH.z);
    sun.target.position.set(player.x, player.gy, player.y); sun.target.updateMatrixWorld();
  }
  for (const b of bikes) {
    const m = b.mesh;
    b.shadow.visible = !isHigh();                          // real shadows replace the round blob on High
    m.position.set(b.x, b.gy, b.y); m.rotation.y = -b.h; m.rotation.x = b.lean;
    m.rotation.z = b.pitch; m.scale.setScalar(b.scale);
    for (const w of m.userData.wheels) w.rotation.z = b.wheel;
    if (m.userData.hover) { m.userData.hover.position.y = 17 + Math.sin(performance.now() / 260 + b.id) * 2.2; m.userData.lights.rotation.y = performance.now() / 400; }
    const fl = m.userData.flame; fl.visible = b.boost; if (b.boost) fl.scale.x = 12 + Math.random() * 12;
    const k = 1 - Math.min(0.6, (b.gy - b.th) / 120);
    b.shadow.position.set(b.x, b.th + (hilly ? 1.5 : 0.4), b.y); b.shadow.rotation.y = -b.h; b.shadow.scale.set(b.veh.shadow[0] * k * b.scale, 1, b.veh.shadow[1] * k * b.scale);
    b.label.position.set(b.x, b.gy + b.veh.label * b.scale, b.y);
  }
  // player paint: invincible flashes, rainbow code cycles, island trophy turns it gold
  if (player && player.mesh) {
    const P = player.mesh.userData.paint, ud = player.mesh.userData;
    if (power.id === 'star') { P.color.setHSL((time * 2) % 1, 0.9, 0.55); P.emissive.copy(P.color).multiplyScalar(0.35); }
    else if (rainbow) { P.color.setHSL((time * 0.3) % 1, 0.85, 0.55); P.emissive.copy(NO_GLOW); }
    else if (R().gold) { P.color.copy(GOLD); P.emissive.copy(GOLD_GLOW); }
    else if (player.veh.paint) { P.color.copy(col(player.veh.paint)); P.emissive.copy(GOLD_GLOW); }
    else { P.color.copy(col(player.color)); P.emissive.copy(NO_GLOW); }
    const ghost = power.id === 'ghost';
    if (ud.ghost !== ghost) {
      ud.ghost = ghost;
      ud.mats.forEach((mt, i) => { mt.transparent = ghost || ud.baseOpacity[i] < 1; mt.opacity = ghost ? 0.3 : ud.baseOpacity[i]; mt.needsUpdate = true; });
    }
  }
  if (coinMesh) {
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      dummy.position.set(c.x, c.z + Math.sin(time * 3 + i) * 2, c.y); dummy.rotation.set(0, time * 3 + i, 0);
      dummy.scale.setScalar(c.alive ? (c.mega ? 3 : 1) : 0); dummy.updateMatrix(); coinMesh.setMatrixAt(i, dummy.matrix);
    }
    coinMesh.instanceMatrix.needsUpdate = true;
  }
  for (const b of boxes) if (b.alive) { b.m.rotation.set(time * 0.7, time * 1.1, 0); b.m.position.y = b.z + Math.sin(time * 2 + b.x) * 3; }
  const n = Math.min(MAXP, particles.length);
  for (let i = 0; i < n; i++) {
    const p = particles[i], f = p.life / p.max;
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.z; pPos[i * 3 + 2] = p.y;
    let r = 226, g = 190, b2 = 140, a = f * 0.5;
    if (p.col === 1) { r = 110; g = 125; b2 = 70; a = f * 0.45; }
    else if (p.col === 2) { r = 255; g = 170; b2 = 60; a = f * 0.85; }
    else if (p.col === 3) { r = 225; g = 242; b2 = 255; a = f * 0.75; }
    else if (p.col === 4) { r = 255; g = 214; b2 = 80; a = f * 0.95; }
    else if (p.col === 5) { const h = (i * 0.137) % 1; r = 255 * (0.5 + 0.5 * Math.cos(TAU * h)); g = 255 * (0.5 + 0.5 * Math.cos(TAU * (h - 0.33))); b2 = 255 * (0.5 + 0.5 * Math.cos(TAU * (h - 0.66))); a = f; }
    pCol[i * 4] = r / 255; pCol[i * 4 + 1] = g / 255; pCol[i * 4 + 2] = b2 / 255; pCol[i * 4 + 3] = a;
    pSize[i] = p.r * (1.6 - f * 0.6) * 2.6;
  }
  pGeo.setDrawRange(0, n);
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.col.needsUpdate = true; pGeo.attributes.size.needsUpdate = true;
  pMat.uniforms.uScale.value = vh * dpr / (2 * Math.tan(camera.fov * Math.PI / 360));
  callHook('draw');
  renderer.render(scene, camera);
}

/* ---------- loop ---------- */
let last = performance.now();
let loopOn = true;   // tests set this false and step update() by hand
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.033, raw); last = now;
  if (loopOn) { perfMon.tick(raw); update(dt); draw(); updateHud(); }
  requestAnimationFrame(frame);
}
setCtl(save.ctl);
applyGfx(save.gfx);
document.body.dataset.kart = save.kart ? '1' : '0';
document.querySelectorAll('.kt').forEach(b => b.setAttribute('aria-checked', String((b.dataset.kart === '1') === save.kart)));
fillRiders();
setSpeed(save.speed);
$('ver').textContent = 'Version ' + GAME_VERSION.slice(1);
$('whatsnew').innerHTML = CHANGELOG.map(([v, t]) => '<li><b>' + v + '</b> ' + t + '</li>').join('');
$('verBtn').addEventListener('click', e => { const w = $('whatsnew'); w.hidden = !w.hidden; e.currentTarget.textContent = w.hidden ? "What's new" : 'Hide'; });
document.title = 'Dust Devil MX ' + GAME_VERSION;
/* Launch Pad (https://dirtmxflight.github.io/) links here with ?map=<track id> ("Beat the leader"). A known id
   opens on that track; anything else starts on the first track as before. A challenge link (#ch=) still wins,
   because it selects its own track after start-up. */
function startTrackIdx() {
  let id = null;
  try { id = new URLSearchParams(location.search).get('map'); } catch (_) { id = null; }
  const linked = typeof id === 'string' ? TRACKS.findIndex(t => t.id === id) : -1;
  return linked >= 0 ? linked : 0;
}
// "More games" goes to Launch Pad in the same tab on the web copy; the offline file and the artifact open it in a new tab
function moreGamesLink() {
  const a = $('moreGames'); if (!a) return;
  if (location.protocol !== 'https:' || location.hostname !== 'dirtmxflight.github.io') { a.target = '_blank'; a.rel = 'noopener'; }
}
loadTrack(startTrackIdx());
moreGamesLink();
buildMenu();
buildVehicles();
updateProgress(); updateTrackRec();
resize();
// redraw name tags once the embedded fonts are ready
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (state === 'menu') resetRace(); });
requestAnimationFrame(frame);
