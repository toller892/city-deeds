// All physical shop overlays use the same transform as their architecture.
// They read the authoritative owner and level; no money lives in the renderer.
const palette = [
  '#b33119',
  '#12745f',
  '#234385',
  '#8e3170',
  '#db862a',
  '#135965',
  '#ac4b25',
  '#774999',
  '#26794d',
  '#933540',
  '#315b95',
  '#714932',
  '#98518c',
  '#2e5b21',
  '#92431d',
  '#3b5261',
  '#4b418c',
  '#96501f',
  '#b02947',
  '#2f534a',
];
const shops = new Map();
for (const [i, t] of CityWorld.tiles.entries()) {
  if (!t.facade) continue;
  const info = shopfronts.get(t.facade);
  const root = obj(voyage ? blocks[districtOf(i)] : scene, info.x, 0, info.z, info.ang),
    plate = obj(root),
    balcony = obj(root),
    penthouse = obj(root);
  root.scale.x = info.scaleX || 1;
  const unit = new T.Group();
  const face = tex(512, 118, () => {});
  const pm = material({ map: face, emissive: 0xffe9ad, emissiveMap: face, emissiveIntensity: 0.39 });
  cube(unit, 0, 3.067, 0.587, 2.466, 0.518, 0.16, gold, metals);
  panel(unit, 0, 3.067, 0.676, 2.386, 0.459, pm);
  for (let x of [-1.128, 1.128]) rod(unit, [x, 2.52, 0.502], [x, 3.138, 0.536], 0.035, brass, metals);
  finish(plate);
  cube(unit, 0, 3.365, 0.454, 3.37, 0.108, 0.723, cream);
  cube(unit, 0, 3.92, 0.77, 3.294, 0.069, 0.077, brass, metals);
  for (let n = 0; n <= 18; n++) {
    const x = (n - 9) * 0.18;
    post(unit, x, 3.63, 0.763, 0.031, 0.039, 0.514, 0x352822, 6, metals);
    if (n % 3 === 0) oval(unit, x, 3.921, 0.764, 0.061, 0.079, 0.062, gold, metals);
  }
  for (let x of [-1.628, 1.628]) rod(unit, [x, 3.92, 0.754], [x, 3.92, 0.11], 0.036, brass, metals);
  // Potted flowering plants stand clear of the original shop plaque.
  for (let s of [-1, 1])
    for (let j = 0; j < 4; j++) jar(unit, s * (0.88 + j * 0.168), 3.433, 0.48, 0.245, j % 2 ? green : red);
  finish(balcony);
  const h = info.h;
  if (voyage && districtOf(i) !== 3) roofTrade(unit, i, h);
  else {
    for (let s of [-1, 1]) {
      post(unit, 1.46 * s, h + 0.84, -0.125, 0.048, 0.052, 1.72, brass, 8, metals);
      oval(unit, 1.46 * s, h + 1.752, -0.125, 0.115, 0.162, 0.115, gold, metals);
      for (let j = 0; j < 3; j++) {
        const x = s * 1.46;
        oval(unit, x, h + 0.495 + j * 0.4, -0.094, 0.169, 0.201, 0.177, 0xff3510, ambientMat);
        post(unit, x, h + 0.69 + j * 0.4, -0.094, 0.066, 0.082, 0.046, gold, 8, metals);
      }
    }
    const top = h + 1.06;
    cube(unit, 0, h + 0.88, -1.12, 1.839, 1.714, 1.68, 0x254839);
    cube(unit, 0, top + 0.833, -1.12, 1.783, 1.44, 1.653, 0x275441);
    cube(unit, 0, top + 0.19, -1.12, 1.984, 0.11, 1.85, brass, metals);
    for (let j of [-1, 0, 1]) {
      shadeArc(unit, j * 0.534, top + 0.354, -0.268, 0.194, 0.71, 0xf7ac36, gold);
      cube(unit, j * 0.534, top + 0.638, -0.218, 0.023, 0.578, 0.032, brass);
    }
    for (let s of [-1, 1]) {
      cube(unit, 0.538 * s, top + 1.728, -1.12, 1.343, 0.142, 2.07, green, normalMat, 0, 0, -s * 0.58);
      rod(unit, [0, top + 2.136, -0.043], [s * 1.14, top + 1.414, -0.043], 0.078, gold, metals, 10);
    }
    post(unit, 0, top + 2.352, -0.63, 0.038, 0.081, 0.62, gold, 8, metals);
    oval(unit, 0, top + 2.676, -0.63, 0.106, 0.138, 0.107, gold, metals);
  }
  finish(penthouse);
  const area = new T.Mesh(
    new T.BoxGeometry(info.w - 0.12, h + 0.42, 3.85),
    new T.MeshBasicMaterial({ visible: false }),
  );
  area.position.set(0, h * 0.5, -1.7);
  root.add(area);
  area.userData.slot = i;
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  plate.visible = balcony.visible = penthouse.visible = false;
  shops.set(i, { ...info, root, area, plate, face, balcony, penthouse, version: '-', born: -100 });
}
function syncShops(game, celebrate = false) {
  for (const [idx, s] of shops) {
    const q = game.tiles[idx],
      pos = game.players.findIndex((x) => x.id === q.owner),
      version = String(pos) + '/' + q.level;
    if (s.version === version) continue;
    s.version = version;
    s.plate.visible = pos >= 0;
    s.balcony.visible = pos >= 0 && q.level > 0;
    s.penthouse.visible = pos >= 0 && q.level > 1;
    s.born = celebrate ? clock : -100;
    if (pos < 0) continue;
    const g = s.face.image.getContext('2d');
    g.fillStyle = palette[pos];
    g.fillRect(0, 0, 512, 118);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 63px "Songti SC", serif';
    g.fillStyle = '#fff1c1';
    g.fillText(game.players[pos].name + (q.level ? ' ' + '★'.repeat(q.level) : ''), 256, 60, 480);
    s.face.needsUpdate = true;
  }
}
function shopShot(i) {
  const s = shops.get(i),
    a = s.ang * 0.81;
  const high = battle.game.tiles[i].level === 2,
    dist = high ? 26.8 : 23.48;
  const p = s.root.localToWorld(v(0, 3.28, 0));
  return [p.x + sin(a) * dist, high ? 9.45 : 8.24, p.z + cos(a) * dist, p.x, high ? 4.18 : 3.12, p.z + 1.2, 35];
}
const droplets = 2100,
  rainCoords = new Float32Array(droplets * 6);
const dropOrigins = Array.from({ length: droplets }, () => [
  rnd() * 42 - 21,
  rnd() * 17,
  rnd() * 29 - 13,
  0.16 + 0.31 * rnd(),
]);
const rainGeo = new T.BufferGeometry();
rainGeo.setAttribute('position', new T.BufferAttribute(rainCoords, 3).setUsage(T.DynamicDrawUsage));
const rainfall = new T.LineSegments(
  rainGeo,
  new T.LineBasicMaterial({ color: 0xbbecff, opacity: 0.41, depthWrite: false, transparent: true }),
);
rainfall.frustumCulled = false;
scene.add(rainfall);
let shower = 0,
  afterRain = 0,
  twilight = 0;
const gleam = new T.Mesh(
  new T.RingGeometry(0.762, 0.841, 48),
  new T.MeshBasicMaterial({ color: 0xffce64, transparent: true, side: T.DoubleSide, depthWrite: false }),
);
gleam.rotation.x = -PI / 2;
scene.add(gleam);
const coins = new T.InstancedMesh(
  new T.CylinderGeometry(0.117, 0.117, 0.039, 12),
  new T.MeshStandardMaterial({ color: 0xffbb38, metalness: 0.56, roughness: 0.21, emissive: 0xaa4b00 }),
  34,
);
coins.frustumCulled = false;
scene.add(coins);
let burstStart = -10,
  burstAt = v(),
  burstTarget = null;
function coinBurst(at, to) {
  burstAt.copy(at);
  burstTarget = to?.clone();
  burstStart = clock;
}
function decorate(t, dt) {
  const kind = battle.game.weather.kind;
  shower = mix(shower, kind === 'rain' ? 1 : 0, min(1, dt * 3.7));
  afterRain = mix(afterRain, kind === 'lantern' ? 1 : 0, min(1, dt * 2.7));
  rainfall.visible = shower > 0.014;
  if (rainfall.visible) {
    const flash = pow(max(0, sin(t * 1.71)), 64) * pow(max(0, cos(t * 3.618)), 2);
    skyLight.intensity += flash * shower * 1.2;
    key.intensity *= 1 - shower * 0.59;
    scene.fog.density = 0.006 + shower * 0.011;
    for (let j = 0; j < droplets; j++) {
      const [x, y, z, len] = dropOrigins[j],
        height = 16 - ((y + t * (13 + len * 7)) % 17);
      const i = 6 * j;
      rainCoords[i] = x + 0.082 * height;
      rainCoords[i + 1] = height;
      rainCoords[i + 2] = z;
      rainCoords[i + 3] = rainCoords[i] - 0.082 * len;
      rainCoords[i + 4] = height - len;
      rainCoords[i + 5] = z + 0.036;
    }
    rainGeo.attributes.position.needsUpdate = true;
    rainfall.material.opacity = 0.47 * shower;
  } else scene.fog.density = 0.006;
  paving.roughness = 0.76 - 0.68 * shower - 0.32 * afterRain;
  paving.metalness = 0.015 + 0.24 * shower + 0.122 * afterRain;
  ambientMat.emissiveIntensity += 0.7 * afterRain;
  const swing = sin(t * 0.234);
  beca.position.set(11.98 + 2.32 * swing, 0.017, 4.59 + 0.557 * swing);
  beca.rotation.y = 0.67 + 0.77 * Math.tanh(cos(t * 0.234) * 6);
  for (const s of shops.values()) {
    let pop = sat((t - s.born) / 0.56);
    if (pop < 1 || s.plate.scale.y !== 1) {
      const k = 0.046 + 0.954 * smooth(pop) + sin(pop * PI) * 0.165;
      s.plate.scale.y = s.balcony.scale.y = s.penthouse.scale.y = k;
      s.plate.position.y = (1 - k) * 3.04;
      s.balcony.position.y = (1 - k) * 3.366;
      s.penthouse.position.y = (1 - k) * s.h;
    }
  }
  const active = agentModels.find((p) => p.seat === battle.focus);
  gleam.visible = !!active && active.root.visible;
  if (gleam.visible) {
    gleam.position.copy(active.root.position);
    gleam.position.y += 0.065;
    gleam.scale.setScalar(active.root.scale.x * (0.847 + 0.07 * sin(3.1 * t)));
    gleam.material.opacity = 0.69 + 0.28 * sin(3.1 * t);
  }
  coins.visible = t - burstStart < 1.38;
  if (coins.visible) {
    const d = new T.Object3D();
    for (let j = 0; j < coins.count; j++) {
      const f = sat((t - burstStart - j * 0.011) / 0.992),
        k = sin(f * PI),
        deg = j * 2.41;
      d.position.copy(burstAt);
      if (burstTarget) d.position.lerp(burstTarget, smooth(f));
      d.position.x += sin(deg) * k * (burstTarget ? 0.325 : 1.31);
      d.position.z += cos(deg) * k;
      d.position.y += 0.23 + k * (1.5 + (j % 7) * 0.235);
      d.rotation.set(f * 8.77, deg, f * 11);
      d.scale.setScalar(k);
      d.updateMatrix();
      coins.setMatrixAt(j, d.matrix);
    }
    coins.instanceMatrix.needsUpdate = true;
  }
}
let inspectStart;
$('stage').addEventListener('pointerdown', (e) => {
  inspectStart = [e.clientX, e.clientY];
});
$('stage').addEventListener('pointerup', (e) => {
  if (
    !inspectStart ||
    Math.hypot(e.clientX - inspectStart[0], e.clientY - inspectStart[1]) > 5 ||
    acting ||
    battle.pending ||
    hidden
  )
    return;
  const hit = pickShop(e);
  if (hit) inspectShop(hit.object.userData.slot);
});

function pickShop(e) {
  const ray = new T.Raycaster();
  ray.setFromCamera({ x: (e.clientX / innerWidth) * 2 - 1, y: 1 - (e.clientY / innerHeight) * 2 }, camera);
  return ray.intersectObjects(
    [...shops.values()].filter((s) => s.root.parent.visible).map((s) => s.area),
    false,
  )[0];
}
