const waterY = -0.45,
  backZ = -13.1;
const page = material({
  map: tex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#e6c087';
    g.fillRect(0, 0, w, h);
    noise(g, w, h, 29);
    for (let i = 0; i < 170; i++) {
      g.strokeStyle = 'rgba(121,74,26,.24)';
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(rnd() * w, rnd() * h);
      g.lineTo(rnd() * w, rnd() * h);
      g.stroke();
    }
    for (let i = 0; i < 44; i++) {
      g.fillStyle = 'rgba(99,54,14,.26)';
      g.font = 'italic 13px Georgia';
      g.fillText(
        pick(['Malacca', 'Mar di India', 'Straits', 'Peninsula', 'Mare', 'Oriente']),
        rnd() * w,
        rnd() * h,
      );
    }
  }),
});
const lines = material({
  map: tex(512, 256, (g, w, h) => {
    g.fillStyle = '#da883e';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 256; i++) {
      g.fillStyle = pick(['#fbd77c', '#ce7b1b', '#f09a40', '#99602c', '#ecc073', '#72401c']);
      g.fillRect(0, rnd() * 256, 512, 0.4 + rnd() * 1.8);
    }
    noise(g, w, h);
  }),
  metalness: 0.33,
  roughness: 0.46,
});
const paving = material({
  map: tex(1024, 1024, (g, w, h) => {
    for (let y = 0; y < 32; y++)
      for (let x = -1; x < 16; x++) {
        let a = x * 64 + (y % 2) * 32,
          b = y * 32;
        g.fillStyle = '#9b7758';
        g.fillRect(a, b, 64, 32);
        g.fillStyle = pick(['#dfc29f', '#e6cfae', '#ead1b0', '#f2d8b2', '#e4c3a2']);
        g.fillRect(a + 0.85, b + 0.78, 63.1, 30.91);
        g.fillStyle = '#fff1d7';
        g.fillRect(a + 1, b + 1, 63, 1);
      }
    noise(g, w, h, 36);
  }),
});
function pageY(x) {
  return -1.29 + 0.51 * (1 - Math.exp(-abs(x) * 0.87)) + 0.191 * sin(abs(x) * 0.486);
}
function pageZ(x) {
  return front + 1.393 - 1.436 * Math.exp(-0.425 * abs(x)) - 0.005 * x * x + 0.09 * cos(x);
}
function edge(y) {
  return ab(-20, 20, 160, (x) => [x, pageY(x) + y, pageZ(x)]);
}
const gutter = ab(-20, 20, 160, (x) => [
  [x, pageY(x), pageZ(x)],
  [x, pageY(x), backZ - 0.7],
]);
// Surface strips follow the curved binding across the front of the book.
strip(floor, gutter, 0xfff4dd, page, false);
for (let i = 1; i < 23; i++) {
  const d = i * 0.043;
  tube(
    floor,
    edge(-d).map(([x, y, z]) => [x, y + 0.017 * cos(x * 0.83 + d * 11), z + 0.017 + 0.023 * sin(i * 3)]),
    i % 4 === 0 ? 0.021 : 0.014,
    [0x8f471f, 0xe9aa47, 0xc4772d, 0xf7d475][i % 4],
    metals,
    4,
  );
}
const chart = material({
  transparent: true,
  depthWrite: false,
  map: tex(1024, 104, (g) => {
    g.font = 'italic 54px Georgia, serif';
    g.fillStyle = '#673319';
    g.textAlign = 'center';
    g.fillText('M A L A Y S I A', 512, 72);
    for (let i = 0; i < 2; i++) {
      g.fillRect(33 + i * 827, 54, 131, 2);
      g.fillRect(33 + i * 827, 62, 131, 1);
    }
  }),
});
for (let s of [-1, 1])
  for (let i = 0; i < 20; i++) {
    let x = s * (3 + i * 0.482),
      z = pageZ(x) - 0.218 - 0.015 * sin(i);
    cube(floor, x, pageY(x) + 0.035, z, 0.38, 0.008, 0.013, 0xa57139, normalMat, 0, 0, 0.08 * s * cos(0.486 * x));
  }
chart.userData.chart = true;
lines.userData.lines = true;
const chartSurface = ab(3.24, 11.03, 30, (x) => [
  [x, pageY(x) + 0.028, 10.938],
  [x, pageY(x) + 0.028, 10.086],
]);
strip(floor, chartSurface, 0xe5b16c, chart);
strip(
  floor,
  edge(0).map(([x, y, z]) => [
    [x, y, z],
    [x, y - 1.01, z],
  ]),
  0xffdb8b,
  lines,
  true,
);
for (let a of [0, -0.081, -0.45, -0.985]) tube(floor, edge(a), a === 0 ? 0.04 : 0.019, gold, metals, 6);
strip(
  floor,
  edge(-1.021).map(([x, y, z]) => [
    [x, y, z + 0.31],
    [x, y, backZ - 0.92],
  ]),
  0x6e2113,
  normalMat,
  false,
);
strip(
  floor,
  edge(-1.018).map(([x, y, z]) => [
    [x, y, z + 0.31],
    [x, y - 0.26, z + 0.31],
  ]),
  0x701a13,
  normalMat,
  true,
);
for (const y of [-1.073, -1.225])
  tube(
    floor,
    edge(y).map(([x, a, z]) => [x, a, z + 0.32]),
    0.027,
    gold,
    metals,
  );
finish(scene);
for (let s of [-1, 1]) {
  let x = s * 20;
  cube(floor, x, pageY(x) - 0.5, -2.2, 0.12, 1.05, 23.85, 0xb98039, metals);
  cube(floor, x, pageY(x) - 1.12, -2.2, 0.38, 0.32, 24.4, 0x761d11);
  let X = (z) => s * min(19.72, 18.42 + 0.04 * (z + 6)),
    Z = front - 0.72;
  const side = ab(backZ, Z, 110, (z) => [
    [bank(z, s), 0, z],
    [X(z), 0, z],
  ]);
  strip(floor, side, 0xffffff, paving, s < 0);
  strip(
    floor,
    side.map(([[x, y, z]]) => [
      [x, -1.29, z],
      [x, 0.008, z],
    ]),
    0x786050,
    stone,
    s < 0,
  );
  strip(
    floor,
    side.map(([a, [x, y, z]]) => [
      [x, 0, z],
      [x, -1, z],
    ]),
    0xac8464,
    stone,
    s < 0,
  );
  const edgeb = ab(backZ, Z, 50, (z) => [bank(z, s), 0.032, z]);
  tube(floor, edgeb, 0.063, cream);
  for (let i = 1; i < edgeb.length; i++) {
    let [x, y, z] = edgeb[i],
      [X0, a, b] = edgeb[i - 1],
      angle = -Math.atan2(z - b, x - X0);
    cube(
      floor,
      (x + X0) / 2 + 0.085 * s,
      0.041,
      (z + b) / 2,
      Math.hypot(x - X0, z - b) - 0.014,
      0.144,
      0.31,
      pick([0xe9d2b3, 0xd1ba95, 0xedd3a8]),
      stone,
      0,
      angle,
    );
  }
  let m = bank(Z, s),
    l = X(Z);
  strip(
    floor,
    ab(m, l, 30, (x) => [
      [x, 0, Z],
      [x, -1.25, Z],
    ]),
    0xb88249,
    normalMat,
    s > 0,
  );
  rod(floor, [m, 0, Z], [l, 0, Z], 0.059, gold, metals);
}
function compass(x, z, r) {
  const g = obj(floor, x, pageY(x) + 0.052, z);
  annulus(g, 0, 0, 0, r, 0.019, brass, metals, TAU, -PI / 2);
  annulus(g, 0, 0, 0, r * 0.85, 0.023, deep, normalMat, TAU, -PI / 2);
  for (let i = 0; i < 16; i++) {
    let a = (TAU * i) / 16;
    const p = obj(g, 0, 0, 0, a);
    p.rotation.order = 'YXZ';
    p.rotation.x = -PI / 2;
    prof(
      p,
      [
        [-0.08, 0],
        [0, r * (i % 2 ? 0.63 : i % 4 ? 0.92 : 1.22)],
        [0.08, 0],
      ],
      0,
      0.012,
      i % 2 ? brass : ink,
    );
  }
}
compass(-11.4, 10.38, 0.53);
const opening = front - 0.704;
strip(
  floor,
  ab(bank(opening, -1), bank(opening, 1), 54, (x) => [
    [x, -0.454, opening],
    [x, pageY(x) - 0.023, opening],
  ]),
  0x115152,
  glaze,
  true,
);
rod(floor, [bank(opening, -1), -0.468, opening], [bank(opening, 1), -0.468, opening], 0.028, gold, metals);
// Open arch, voussoirs and the iron railing follow one curve.
const bridgeZ = -2.72,
  bg = obj(floor, riverX(bridgeZ), 0, bridgeZ, -0.055);
function br(x) {
  return 0.13 + 2.465 * pow(max(0, cos(x * 0.27)), 1.52);
}
const topEdge = ab(-5.81, 5.81, 72, (x) => [x, br(x)]),
  inner = ab(0, PI, 68, (a) => [3.87 * cos(a), -0.55 + 2.641 * sin(a)]);
prof(bg, [[-5.81, -0.56], ...topEdge, [5.81, -0.56], ...inner], -0.84, 1.68, 0xc7a073, stone, 0.023);
for (let i = 0; i < 36; i++) {
  let x = -5.81 + (i * 11.62) / 36,
    X = x + 11.62 / 36;
  cube(
    bg,
    (x + X) * 0.5,
    (br(x) + br(X)) * 0.5 + 0.024,
    0,
    Math.hypot(br(X) - br(x), X - x) - 0.01,
    0.08,
    1.71,
    cream,
    stone,
    0,
    0,
    Math.atan2(br(X) - br(x), X - x),
  );
}
function lamp(g, x, y, z, h = 1.8) {
  post(g, x, y + h * 0.453, z, 0.039, 0.067, h * 0.907, iron, 10, metals);
  for (let [a, r, t, col] of [
    [0.13, 0.145, 0.26, iron],
    [0.32, 0.108, 0.13, iron],
    [0.441, 0.082, 0.076, brass],
    [h - 0.14, 0.085, 0.119, gold],
    [h - 0.025, 0.159, 0.095, iron],
    [h + 0.341, 0.193, 0.056, iron],
  ])
    post(g, x, y + a, z, r, r, t, col, 8, metals);
  post(g, x, y + h + 0.151, z, 0.166, 0.112, 0.3, 0xffe088, 6, lamps);
  post(g, x, y + h + 0.432, z, 0.03, 0.202, 0.162, iron, 6, metals);
  for (let i = 0; i < 6; i++)
    rod(
      g,
      [x + 0.108 * cos((i * PI) / 3), y + h, z + 0.108 * sin((i * PI) / 3)],
      [x + 0.17 * cos((i * PI) / 3), y + h + 0.34, z + 0.17 * sin((i * PI) / 3)],
      0.013,
      ink,
    );
  oval(g, x, y + h + 0.542, z, 0.047, 0.091, 0.047, gold, metals);
  glow(g, x, y + h + 0.147, z, 0.85);
}
for (let s of [-1, 1]) {
  let z = s * 0.835;
  for (let i = 0; i < 26; i++) {
    const arc = (j, l) => [(3.86 + l) * cos((PI * j) / 26), -0.55 + (2.605 + l) * sin((PI * j) / 26)];
    prof(
      bg,
      [arc(i, 0), arc(i, 0.294), arc(i + 0.964, 0.294), arc(i + 0.964, 0)],
      z - 0.054,
      0.113,
      i % 2 ? 0xe7c79b : 0xeed3ae,
    );
  }
  for (let [a, r, t] of [
    [-0.022, 0.064, white],
    [0.15, 0.026, iron],
    [0.69, 0.041, iron],
    [0.745, 0.017, gold],
  ])
    tube(
      bg,
      topEdge.map(([x, y]) => [x, y + a, z]),
      r,
      t,
      metals,
    );
  for (let i = 0; i <= 48; i++) {
    let x = (i - 24) * 0.235,
      y = br(x);
    post(bg, x, y + 0.369, z, 0.02, 0.021, 0.67, iron, 6, metals);
    if (i % 8 === 0) {
      post(bg, x, y + 0.444, z, 0.081, 0.087, 0.89, iron, 8, metals);
      oval(bg, x, y + 0.928, z, 0.092, 0.116, 0.092, gold, metals);
    } else if (i % 2) annulus(bg, x, y + 0.412, z, 0.169, 0.018, iron, metals);
  }
  for (let x of [-4.28, 0, 4.28]) lamp(bg, x, br(x), z, 1.34);
}
finish();
// The return ferry closes the loop at the two front landings.
const riverRoad = [
  [12.85, 8.17],
  [11.23, 8.08],
  [9.61, 7.96],
  [8, 7.78],
  [6.42, 7.56],
  [4.9, 7.16],
  [3.73, 6.06],
  [3.57, 4.49],
  [4.14, 3.01],
  [4.69, 1.52],
  [5.14, 0.032],
  [5.497, -1.48],
  ...[3.37, 0, -3.37].map((x) => [bg.position.x + x * cos(0.055), bridgeZ + x * sin(0.055), br(x) + 0.087]),
  [-6.416, -1.73],
  [-6.96, -0.236],
  [-7.52, 1.285],
  [-7.97, 2.84],
  [-8.46, 4.42],
  [-9.22, 5.91],
  [-10.25, 7.42],
];
const road = voyage ? makeRoute(riverRoad) : riverRoad;
if (road.length !== CityWorld.tiles.length) throw Error('河岸路线与地图不符');
function glyph(t) {
  return t.arcade
    ? { tea: '茶', boat: '舟', drum: '鼓' }[t.arcade]
    : t.type === 'property'
      ? t.name[0]
      : t.type === 'fee'
        ? '税'
        : t.dock
          ? '渡'
          : '信';
}
const roadTint = (t) =>
  t.arcade
    ? '#9f291b'
    : t.type === 'fee'
      ? '#673b28'
      : t.dock
        ? '#195a66'
        : t.type === 'event'
          ? '#325865'
          : '#986127';
const roundG = get('disc', () => new T.CircleGeometry(1, 40));
function paveTiles(district) {
  for (const [i, [x, z, y = 0]] of road.entries()) {
    if (voyage && districtOf(i) !== district) continue;
    const t = CityWorld.tiles[i],
      onBridge = y > 0,
      r = onBridge ? 0.62 : voyage ? 1.03 : 0.746;
    const name = roadTint(t),
      mat = material({
        map: tex(192, 192, (g) => {
          g.fillStyle = t.arcade ? '#ffdb91' : '#ffedcf';
          g.fillRect(0, 0, 192, 192);
          g.translate(96, 96);
          g.fillStyle = name;
          g.strokeStyle = name;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(0, 0, 79, 0, TAU);
          g.stroke();
          g.textAlign = 'center';
          g.font = voyage && t.type === 'property' ? 'bold 55px "Songti SC",serif' : 'bold 74px "Songti SC",serif';
          g.fillText(voyage && t.type === 'property' ? t.name.slice(0, 2) : glyph(t), 0, 11);
          g.font = 'bold 36px Georgia';
          g.fillText(('0' + i).slice(-2), 0, 54);
        }),
      });
    const slot = obj(floor, x, y + 0.037, z);
    if (onBridge) slot.rotation.z = Math.atan((br(x - bg.position.x + 0.04) - br(x - bg.position.x - 0.04)) / 0.08);
    part(slot, roundG, 0xffffff, 0, 0.014, 0, r, r, 1, -PI / 2, 0, 0, mat);
    annulus(slot, 0, 0.021, 0, r, 0.047, gold, metals, TAU, PI / 2);
  }
  finish();
}
paveTiles(3);
