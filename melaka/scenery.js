// One scene, eight independently batched sets. Shops and route addresses never move
// between batches. Changing pages changes only which meshes the camera can see.
const blocks = places.map((p, i) => (i === 3 ? riverBlock : obj(scene)));
const sceneryBuilt = new Set([3]),
  motionByDistrict = places.map(() => []);
const highGlass = material({ metalness: 0.48, roughness: 0.25, emissive: 0x23658c, emissiveIntensity: 0.33 });
const sapphire = 0x154464;
const cladding = [0xd87d54, 0xe7b34a, 0x398c8a, 0x5a86a8, 0xe5a6a9, 0x9e3828];
const coastal = [1, 6];
for (const [i, { district: d, facade, position: k }] of addresses) {
  if (d === 3) continue;
  const row = styleSlots[d],
    x = row[k];
  const narrow = row.filter((v) => v * x > 0).length === 4;
  const scaleX = narrow ? (d === 7 ? 0.84 : d === 5 ? 0.825 : 0.8) : 0.98;
  const z =
    [-1.35, 0.1, -1.7, 0, -1.6, -0.44, 0.9, -0.52][d] +
    [0.008, 0.006, 0.011, 0, 0.008, 0.009, 0.005, 0.009][d] * x * x +
    (d === 5 ? 0.41 * Math.cos(k * 2) : d === 2 ? 0.29 * Math.cos(k * 3) : 0);
  const ang = -x * (d === 2 ? 0.021 : d === 6 ? 0.011 : 0.016);
  const h = elevations[d][k];
  shopfronts.set(facade, {
    x,
    z,
    ang,
    scaleX,
    w: 3.88,
    h,
    property: CityWorld.tiles[i],
  });
}
const canalGeometry = sea.geometry;
const bay = new T.PlaneGeometry(39, 23, 1, 1).rotateX(-PI / 2).translate(0, waterY, -1.72);
const placeFor = (i) => places[districtOf(i)];
function animateIn(d, fn) {
  motionByDistrict[d].push(fn);
}
function prop(d, assembly, move) {
  finish();
  const root = obj(sceneryRoot),
    origin = new T.Group();
  assembly(origin);
  finish(root);
  root.traverse((o) => (o.castShadow = false));
  animateIn(d, (t) => move(root, t));
  return root;
}
function hill(x, z, w, h, color, rock = false) {
  const g = obj(floor, x, 0, z);
  for (let j = 0; j < 13; j++) {
    const a = j * 2.4,
      r = sqrt(j / 13);
    const px = sin(a) * w * r * 0.62,
      pz = cos(a) * w * r * 0.44,
      hh = h * (1 - r * 0.33) * (0.74 + 0.33 * rnd());
    if (rock) post(g, px, hh * 0.39, pz, w * 0.17, w * 0.32, hh, pick([0x92866e, 0x6a6959, 0x867d6c]), 9, stone);
    oval(
      g,
      px,
      rock ? hh * 0.84 : hh * 0.03,
      pz,
      w * 0.34,
      hh * (rock ? 0.109 : 0.96),
      w * 0.35,
      pick([color, 0x355530, 0x5b732c, 0x334426]),
    );
  }
}
function clockDome(g, x, y, z, rad, tint) {
  post(g, x, y + rad * 0.28, z, rad * 0.96, rad, 0.62 * rad, cream, 20);
  for (let j = 0; j < 14; j++) {
    const a = (j / 14) * TAU;
    post(
      g,
      x + cos(a) * rad * 0.947,
      y + rad * 0.32,
      z + sin(a) * rad * 0.947,
      0.043,
      0.063,
      0.62 * rad,
      brass,
      6,
      metals,
    );
  }
  oval(g, x, y + 0.54 * rad, z, rad, 1.09 * rad, rad, tint, metals);
  for (let j = 0; j < 14; j++) {
    const a = (j / 14) * TAU;
    tube(
      g,
      ab(0, PI / 2, 9, (u) => [
        x + cos(a) * cos(u) * rad * 1.01,
        y + rad * (0.54 + 1.1 * sin(u)),
        z + sin(a) * cos(u) * rad * 1.01,
      ]),
      0.025,
      brass,
      metals,
    );
  }
  post(g, x, y + rad * 1.85, z, 0.022, 0.105, 0.81 * rad, gold, 8, metals);
  oval(g, x, y + rad * 2.18, z, 0.09, 0.14, 0.09, gold, metals);
}
function colonnade(x, z, ipoh) {
  const g = obj(floor, x, 0, z);
  const roofTint = ipoh ? 0xaaaa92 : 0x37725d;
  for (let side of [-1, 1]) {
    const a = obj(g, side * 5.38, 0, -1.8, -0.18 * side);
    cube(a, 0, 2.96, -1.86, 7.64, 6, 3.43, ipoh ? white : cream);
    for (let j = -2; j <= 2; j++) {
      const u = j * 1.46;
      for (let y of [0.26, 3.05]) {
        shadeArc(a, u, y, 0, 0.48, 1.62, 0x343a35);
        pillar(a, u - 0.69, y, 0.24, 2.63, 0.136, white);
        cube(a, u, y + 0.97, 0.13, 0.04, 1.88, 0.074, brass);
        cube(a, u, y + 1.53, 0.13, 0.94, 0.049, 0.074, gold);
      }
    }
    for (let y of [0.26, 2.87, 5.89, 6.2]) cube(a, 0, y, -1.57, 7.7, 0.176, 4.1, white);
    clockDome(a, side * 2.68, 6.21, -1.32, 0.96, roofTint);
  }
  cube(g, 0, 3.5, -1.86, 4.81, 7, 3.9, cream);
  for (let j of [-1, 0, 1]) {
    shadeArc(g, j * 1.44, 0.07, 0.18, 0.546, 2.39, 0x3e3029);
    shadeArc(g, j * 1.44, 3.8, 0.18, 0.47, 1.76, 0x18413f);
  }
  for (let j of [-2.18, -0.72, 0.72, 2.18]) pillar(g, j, 0.1, 0.43, 6.65, 0.18, white);
  for (let y of [3.36, 6.67, 6.99]) cube(g, 0, y, -1.12, 5.12, 0.179, 4.13, white);
  prof(
    g,
    [
      [-2.42, 7],
      [0, 8.34],
      [2.42, 7],
    ],
    0.377,
    0.28,
    white,
  );
  panel(g, 0, 7.46, 0.982, 0.72, 0.72, dial);
  clockDome(g, 0, 7.01, -1.71, 1.88, roofTint);
  sign(g, 0, 3.33, 1.053, 4.14, 0.52, ipoh ? 'STESEN  IPOH' : 'GEORGE  TOWN', green);
}
function twinTowers() {
  for (let n = 0; n < 29; n++) {
    const x = -19 + n * 1.37,
      h = 4 + rnd() * 6.1;
    const a = obj(floor, x, 0, -13 + rnd() * 2);
    cube(a, 0, h * 0.5, -1, 1.62, h, 2.9, pick([0x143f58, 0x345575, 0x315263]), highGlass);
    for (let k = 1; k < h - 0.4; k += 0.58)
      for (let j = -2; j <= 2; j++)
        if (rnd() > 0.4)
          cube(a, j * 0.28, k, 0.49, 0.17, 0.21, 0.05, rnd() > 0.36 ? 0xf4bc6a : 0x98d6ee, ambientMat);
  }
  for (const s of [-1, 1]) {
    const g = obj(floor, s * 2.55, 0, -7.66);
    g.scale.y = 0.814;
    for (const [y, r, n] of [
      [0.06, 1.93, 15],
      [6.06, 1.67, 8],
      [9.26, 1.39, 6],
      [11.66, 1.08, 4],
      [13.26, 0.78, 3],
    ]) {
      for (let j = 0; j < 2; j++) {
        const a = obj(g, 0, 0, 0, (j * PI) / 4);
        cube(a, 0, y + n * 0.2, 0, r * 1.58, n * 0.4, r * 1.58, 0xc3e1eb, highGlass);
        for (let k = 0; k <= n; k++) cube(a, 0, y + k * 0.4, 0, r * 1.66, 0.081, r * 1.66, 0xd3e1e3, metals);
        for (let side of [-1, 1])
          for (let z of [-1, 1])
            post(a, r * 0.81 * side, y + n * 0.2, r * 0.81 * z, 0.046, 0.07, n * 0.4, white, 8, metals);
      }
    }
    post(g, 0, 14.88, 0, 0.248, 0.793, 0.94, 0xc0d7d9, 16, metals);
    for (let i = 0; i < 5; i++)
      post(g, 0, 14.49 + i * 0.21, 0, 0.78 - i * 0.114, 0.81 - i * 0.114, 0.09, cream, 12, metals);
    post(g, 0, 16.09, 0, 0.023, 0.161, 1.86, white, 9, metals);
    oval(g, 0, 17.06, 0, 0.084, 0.108, 0.084, red, lamps);
    rod(floor, [s * 1.11, 4.29, -7.66], [0, 6.511, -7.66], 0.087, white, metals);
  }
  for (let y of [6.61, 7.33]) cube(floor, 0, y, -7.66, 4.9, 0.16, 0.97, white, metals);
  cube(floor, 0, 6.99, -7.66, 4.61, 0.59, 0.7, 0x81d6ef, highGlass);
  for (let i = -6; i <= 6; i++) cube(floor, i * 0.357, 6.97, -7.26, 0.06, 0.81, 0.06, white);
  for (let i = -3; i <= 3; i++) pillar(floor, i * 5, 0, -4, 3.31, 0.33, cream);
  cube(floor, 0, 3.3, -4, 36, 0.5, 1.5, 0x9bbab5);
  for (let i = -8; i < 9; i++) cube(floor, i * 2, 3.4, -3.19, 1.5, 0.065, 0.05, 0x71e9fd, lamps);
}
function transport(d) {
  prop(
    d,
    (g) => {
      const elevated = d === 2;
      const n = elevated ? 3 : d === 4 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const h = elevated ? 1.18 : 1.46,
          x = (j - (n - 1) * 0.5) * 3.89;
        cube(g, x, 0.27 + h / 2, 0, 3.78, h, 1.11, elevated ? 0xe0ecdf : d === 4 ? 0x1f453d : red);
        cube(g, x, h + 0.33, 0, 3.87, 0.136, 1.27, cream);
        cube(g, x, 0.53, 0, 3.79, 0.18, 1.14, elevated ? 0xc63231 : gold);
        for (let i = -3; i <= 3; i++) {
          cube(g, x + i * 0.498, 1.009, 0.558, 0.403, 0.592, 0.036, 0x233d46, highGlass);
          cube(g, x + i * 0.498, 1.3, 0.58, 0.411, 0.04, 0.04, 0xffd476, lamps);
        }
        for (let k of [-1, 1])
          for (let m of [-1, 1]) {
            oval(g, x + k * 1.29, 0.229, m * 0.496, 0.269, 0.265, 0.09, iron);
            oval(g, x + k * 1.29, 0.229, m * 0.592, 0.091, 0.089, 0.039, gold, metals);
          }
        for (let m = -3; m <= 3; m++) cube(g, x + m * 0.493, 0.727, 0.596, 0.427, 0.036, 0.042, brass);
        cube(g, x, 0.322, 0.578, 3.844, 0.062, 0.094, iron);
        for (let s of [-1, 1]) {
          cube(g, x + s * 1.867, 0.431, 0, 0.092, 0.147, 1.239, brass);
          cube(g, x + s * 1.759, 0.997, 0.578, 0.092, 1.388, 0.073, gold, metals);
          oval(g, x + s * 1.933, 0.804, 0.337, 0.063, 0.089, 0.094, cream, lamps);
        }
        if (d === 0) {
          cube(g, x, 1.906, 0, 2.754, 0.26, 0.852, 0x94291e);
          cube(g, x, 2.107, 0, 2.981, 0.102, 0.924, 0x725333);
          for (let s of [-1, 1]) rod(g, [x, 2.12, 0], [x + s * 0.55, 2.759, 0], 0.03, iron);
          cube(g, x, 2.81, 0, 1.579, 0.05, 0.127, wood);
          sign(g, x, 1.657, 0.677, 1.51, 0.24, 'P E N A N G', green);
        }
        for (const s of [-1, 1]) cube(g, x + s * 1.895, 1, 0, 0.066, 0.52, 0.918, 0x223c42, highGlass);
      }
    },
    (o, t) =>
      o.position.set(
        (d === 2 ? 12.2 : d === 4 ? 13.82 : 14.32) * sin(t * (d === 2 ? 0.21 : 0.148)),
        d === 2 ? 3.56 : 0.02,
        d === 2 ? -4 : d === 4 ? 2.62 : 2.36,
      ),
  );
}
function ridges(d) {
  for (let n = 0; n < 8; n++)
    hill(
      -15.3 + n * 4.39,
      -10.48 - rnd() * 1.6,
      4.84,
      (4.63 + rnd() * 5.95) * (n === 0 || n === 7 ? 0.67 : 1),
      0x516a38,
      d === 4 || d === 1,
    );
}

function eagleBay() {
  const g = obj(floor, 0, 0, -2.66, -0.208);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39;
    oval(
      g,
      1.78 * cos(a),
      0.42 + rnd() * 1.42,
      sin(a) * 1.34,
      0.86,
      1.05,
      1.21,
      pick([0x96552b, 0xbf7943, 0xb68754]),
      stone,
    );
  }
  oval(g, 0, 1.6, 0, 1.6, 1.18, 1.03, 0x873c26);
  sign(g, 0, 0.83, 2.32, 4.56, 0.65, 'L A N G K A W I', 0x155148);
  oval(g, 0, 4.48, 0, 1.06, 1.825, 1.19, 0xa14517);
  oval(g, 0, 5.083, 0.693, 0.999, 1.44, 0.841, white);
  oval(g, 0.047, 6.396, 0.96, 0.796, 0.766, 0.842, white);
  for (let s of [-1, 1]) {
    oval(g, s * 0.38, 6.508, 1.617, 0.115, 0.122, 0.091, ink);
    oval(g, s * 0.38, 6.545, 1.692, 0.038, 0.041, 0.028, gold);
    oval(g, s * 0.526, 2.73, 0.552, 0.204, 0.777, 0.25, brass);
    for (let j = -1; j <= 1; j++) rod(g, [s * 0.526, 2.3, 0.552], [s * 0.62 + j * 0.21, 2.07, 1.2], 0.09, gold);
    prof(
      g,
      [
        [s * 0.51, 5.46],
        [s * 2.45, 6.59],
        [s * 4.55, 7.28],
        [s * 6.38, 8.61],
        [s * 4.69, 6.04],
        [s * 2.394, 4.63],
        [s * 0.54, 4.19],
      ],
      -0.54,
      0.87,
      0x9e421c,
      normalMat,
      0.083,
    );
    for (let j = 0; j < 15; j++) {
      const u = j / 14;
      oval(
        g,
        s * (1.2 + u * 4.32),
        4.86 + u * 2.43,
        0.26 - 0.23 * u,
        0.31,
        0.902 + u * 0.83,
        0.19,
        pick([0x77301b, 0xb45021, 0x57271d]),
        normalMat,
        -s * (0.397 + u * 0.24),
      );
      oval(g, s * (0.86 + u * 3.9), 5.12 + u * 2.02, 0.51, 0.276, 0.685, 0.151, 0xcb682b, normalMat, -s * 0.58);
    }
  }
  oval(g, 0.03, 6.198, 1.801, 0.26, 0.213, 0.467, 0xfdb437);
  oval(g, 0.03, 6.091, 2.144, 0.119, 0.218, 0.136, brass);
}
function sail(g, k) {
  oval(g, 0, 0.08, 0, 1.65, 0.36, 0.59, 0x602418);
  cube(g, 0, 0.27, 0, 2.73, 0.14, 0.84, cream);
  post(g, 0, 1.91, 0, 0.038, 0.052, 3.65, wood);
  prof(
    g,
    [
      [-1.32, 0.68],
      [-0.08, 3.57],
      [-0.08, 0.68],
    ],
    0.08,
    0.035,
    cream,
  );
  prof(
    g,
    [
      [0.1, 3.214],
      [1.419, 0.64],
      [0.1, 0.64],
    ],
    0.06,
    0.04,
    k % 2 ? 0xe8833a : 0x007b88,
  );
  prof(
    g,
    [
      [0, 3.55],
      [0.87, 3.79],
      [0, 3.95],
    ],
    0.03,
    0.025,
    red,
  );
}
function basin(d) {
  if (d === 1) eagleBay();
  if (d === 6) {
    for (let i = -5; i <= 5; i++) {
      const g = obj(floor, i * 3.56, 0, -8.5 + rnd() * 2.2, 0.09 * i);
      const r = pick([0xba4431, 0x35657e, 0x2b6a54, 0xea9d4d]);
      for (let j of [-1.39, 0, 1.39]) post(g, j, 0.31, 1.2, 0.072, 0.092, 1.86, wood);
      cube(g, 0, 1.82, 0, 3.32, 1.83, 2.86, 0x87532b);
      prof(
        g,
        [
          [-1.68, 2.65],
          [0, 3.95],
          [1.68, 2.65],
        ],
        -1.47,
        2.98,
        0xb7713c,
      );
      for (let s of [-1, 1]) {
        cube(g, s * 0.944, 3.31, 0, 2.39, 0.141, 3.81, r, normalMat, 0, 0, -s * 0.66);
        cube(g, s * 0.736, 1.896, 1.461, 0.537, 0.86, 0.09, 0xffc757, ambientMat);
      }
    }
    for (let s of [-1, 1]) for (let j = 0; j < 4; j++) mooring(s * (4.04 + j * 3.64), -0.09, 7);
  }
  for (let i = 0; i < 3; i++)
    prop(
      d,
      (g) => sail(g, i),
      (g, t) => {
        g.scale.setScalar([0.68, 1, 0.52][i]);
        const x = 14 * sin(0.106 * t + 2 * i);
        g.position.set(x, waterY + 0.06 * sin(t * 2 + i), i === 0 ? 8.819 : -5.4 - i * 0.658);
        g.rotation.z = 0.051 * sin(t + i);
      },
    );
  for (let i = -6; i <= 6; i++) post(floor, i * 2.49, 0.12, 7.77, 0.084, 0.102, 1.34, wood, 9);
}
function teaGarden() {
  for (let row = 0; row < 16; row++) {
    const pts = ab(-17.28, 16.88, 58, (x) => [
      x,
      1.58 + row * 0.297 + 1.18 * sin(x * 0.396 + row * 0.17) + 0.392 * cos(x * 0.76),
      -2.01 - row * 0.679,
    ]);
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y, z] = pts[i];
      oval(floor, x, y, z, 0.93, 0.537, 0.525, pick([0x618626, 0x426721, 0x85a631, 0x36822b, 0x507917]));
      cube(floor, x, y * 0.5 - 0.16, z, 1.48, y + 0.4, 0.85, 0x456426);
    }
  }
  const g = obj(floor, -1.79, 0, -8.22);
  for (const s of [-1, 1]) {
    const a = obj(g, 2 * s, 0, 0, 0);
    cube(a, 0, 5.264, 0, 3.86, 5.39, 2.91, cream);
    prof(
      a,
      [
        [-1.93, 7.91],
        [0, 10.39],
        [1.93, 7.91],
      ],
      -1.5,
      3.02,
      white,
    );
    for (let q of [-1, 1]) {
      cube(a, 1.04 * q, 9.044, 0, 3.631, 0.21, 3.84, 0x71372a, normalMat, 0, 0, -q * 0.92);
      rod(a, [0, 6.28, 1.548], [q * 1.72, 7.71, 1.548], 0.089, wood);
      shadeArc(a, q * 1.035, 6.934, 1.54, 0.419, 0.618, 0x243a35, wood);
    }
    for (let j of [-1.83, 0, 1.83]) cube(a, j, 6.86, 1.62, 0.111, 2.354, 0.105, deep);
    for (let j of [6.16, 7.965]) cube(a, 0, j, 1.61, 3.778, 0.112, 0.133, wood);
  }
  prop(
    5,
    (o) => {
      for (let j = 0; j < 4; j++) {
        const a = obj(o);
        a.rotation.z = (j * PI) / 2;
        cube(a, 0, 1, 0.03, 0.31, 1.85, 0.087, cream);
        cube(a, -0.14, 0.951, 0.09, 0.055, 2.17, 0.09, wood);
      }
      oval(o, 0, 0, 0.16, 0.211, 0.211, 0.17, brass, metals);
    },
    (o, t) => {
      o.position.set(12.93, 7.82, 0.12);
      o.rotation.z = 0.65 * t;
    },
  );
  post(floor, 12.93, 3.86, -2.07, 0.684, 1.546, 8, 0xdfd4b5, 14);
  post(floor, 12.93, 8.34, -2.07, 0.034, 1.216, 1.95, 0x883320, 14);
}
function nightFair() {
  kampung(0, -5.37);
  for (let n = -1; n <= 1; n++) {
    const z = n * 3.49 - 1.59,
      y = 7.89 + 0.59 * n;
    const span = (x) => y + 1.605 * (x / 16) ** 2 + 0.34 * sin(x * 0.533 + n);
    tube(
      floor,
      ab(-16, 16, 63, (x) => [x, span(x), z]),
      0.026,
      iron,
    );
    for (let j = -9; j <= 9; j++) {
      const x = 1.73 * j + 0.42 * n;
      lantern(floor, x, span(x) - 0.391, z, 0.874);
    }
  }
  for (let j = 0; j < 3; j++) {
    prop(
      7,
      (g) => {
        const tint = [0xe34d27, 0x15858c, 0x88285d][j];
        prof(
          g,
          [
            [-1.718, 0.47],
            [-0.768, 0.883],
            [0, 1.954],
            [0.768, 0.883],
            [1.718, 0.47],
            [0.51, 0.13],
            [0, -0.76],
            [-0.51, 0.13],
          ],
          0,
          0.08,
          tint,
          ambientMat,
        );
        annulus(g, 0, -0.17, 0.073, 1.053, 0.112, gold, metals, PI, PI);
        for (let i = 0; i < 9; i++)
          oval(g, 0.55 * cos(i * 0.698), 0.529 + 0.323 * sin(i * 0.698), 0.117, 0.152, 0.152, 0.061, cream);
        for (let side of [-1, 1]) rod(g, [0, 1.903, 0.109], [1.612 * side, 0.47, 0.109], 0.037, gold);
        tube(
          g,
          ab(-2.28, 0, 16, (x) => [0.22 * sin(6 * x), x - 0.52, 0]),
          0.041,
          red,
        );
      },
      (o, t) => {
        o.position.set(-10 + j * 9.82 + sin(t * 0.65 + j), 10.2 + 0.72 * sin(t * 0.85 + j), -7.81);
        o.rotation.z = 0.31 * cos(t * 0.61 + j);
      },
    );
  }
}

// Low shop roofs face the spectator; individual signs and balconies stay in view.
function veranda(d, k, x, z, ang, label, scaleX, h) {
  const g = obj(floor, x, 0, z, ang),
    modern = d === 2,
    teahouse = d === 5,
    market = d === 7;
  const timber = market ? 0x72281e : d === 6 ? 0x743513 : 0x542b21;
  g.scale.x = scaleX;
  const tint = modern
    ? k % 2
      ? 0x276384
      : 0x383f49
    : teahouse
      ? 0xf1d7a1
      : market
        ? 0xcc702b
        : cladding[(k + d) % 6];
  const topPaint = market ? 0x154e46 : teahouse ? 0x863527 : pick([0xb13c21, 0x237176, 0xb7662c, 0x593545]);
  if (coastal.includes(d))
    for (const side of [-1, 1])
      for (let j = 0; j < 4; j++) post(g, side * 1.65, 0.147, -j * 1.17, 0.115, 0.111, 1.76, timber);
  cube(g, 0, 1.28, -2.16, 3.86, 2.46, 3.11, timber);
  cube(g, 0, h / 2 + 1.289, -1.81, 3.82, h - 2.46, 3.68, tint);
  const edge = modern ? 0xf3be6e : teahouse ? timber : 0xf7bf6f;
  for (let j = -1; j <= 1; j++) {
    const u = 1.06 * j;
    cube(g, u, 1.176, -0.57, 0.95, 1.93, 0.097, j === 0 ? 0x302722 : 0xf6ae45, j === 0 ? normalMat : ambientMat);
    for (let i = 0; i < 4; i++) cube(g, u - 0.352 + i * 0.236, 1.2, -0.49, 0.043, 1.96, 0.051, wood);
    cube(
      g,
      u,
      3.44 + (h - 3.44) * 0.435,
      0.088,
      0.81,
      (h - 3.44) * 0.771,
      0.16,
      modern ? 0x4694ab : 0x77371b,
      modern ? highGlass : normalMat,
    );
    for (let l of [-1, 1])
      cube(
        g,
        u + 0.263 * l,
        3.43 + (h - 3.44) * 0.435,
        0.17,
        0.279,
        (h - 3.44) * 0.64,
        0.03,
        modern ? 0x7aada9 : 0xffba6a,
        ambientMat,
      );
  }
  for (let s of [-1, 1]) {
    pillar(g, s * 1.756, 0, 0.39, 2.58, 0.129, modern ? cream : timber);
    cube(g, s * 1.792, h * 0.5, 0.098, 0.115, h, 0.142, edge, metals);
    if (!modern) lantern(g, s * 1.368, 1.926, 0.46, 0.802);
    for (let j = 0; j < 6; j++) {
      cube(g, s * 1.81, h - 0.46, -0.3 - j * 0.61, 0.175, 0.77, 0.169, timber);
    }
  }
  for (let y of [2.23, 2.681, h]) cube(g, 0, y, -1.691, 3.948, 0.113, 4.25, edge, metals);
  if (modern) {
    for (let i = 0; i < 5; i++) cube(g, 0, h + 0.27 * i, -1.59, 3.92, 0.09, 4.31, i % 2 ? gold : 0x272932, metals);
    for (let i = -2; i <= 2; i++) cube(g, i * 0.74, 4.51, 0.19, 0.039, 2.364, 0.055, gold, metals);
  } else {
    const ht = teahouse ? 2.071 : 1.33;
    prof(
      g,
      [
        [-1.89, h],
        [0, h + ht],
        [1.89, h],
      ],
      -3.536,
      3.656,
      tint,
    );
    for (const s of [-1, 1]) {
      const up = market ? 0.88 : 0;
      const line = ab(0, 1, 14, (u) => [s * 2.07 * u, h + ht * (1 - u) + up * u ** 6, 0.521]);
      for (let j = 0; j < 14; j++) {
        const [a, b] = line[j],
          [aa, bb] = line[j + 1];
        cube(
          g,
          (a + aa) / 2,
          (b + bb) / 2,
          -1.645,
          Math.hypot(aa - a, bb - b) + 0.032,
          0.163,
          4.21,
          topPaint,
          normalMat,
          0,
          0,
          Math.atan2(bb - b, aa - a),
        );
      }
      tube(g, line, 0.066, gold, metals);
      for (let i = 0; i < 13; i++)
        rod(
          g,
          [(s * 2.031 * i) / 13, h, 0.192],
          [(s * 2.031 * i) / 13, h + ht * (1 - i / 13), 0.192],
          0.026,
          timber,
        );
    }
    annulus(g, 0, h + 0.51, 0.24, 0.282, 0.055, edge, metals);
    if (market) post(g, 0, h + ht + 0.05, 0.284, 0.019, 0.11, 0.93, gold, 8, metals);
  }
  cube(g, 0, 0.523, 0.029, 3.194, 0.796, 0.815, timber);
  cube(g, 0, 0.935, 0.022, 3.318, 0.107, 1, edge);

  sign(g, 0, 2.455, 0.472, 2.87, 0.51, label, modern ? 0x1c3046 : k % 2 ? 0x6e251b : 0x174737);
  shadow(g, 0, 0.1, 5.29, 2.36);
}
function buildDistrict(d) {
  if (sceneryBuilt.has(d)) return;
  const held = sceneryRoot,
    oldSeed = seed;
  seed = 124676 + 17 * d;
  sceneryRoot = blocks[d];
  const seaSide = coastal.includes(d);
  if (seaSide) {
    cube(floor, 0, -0.32, 4.21, 36.3, 0.546, 6.72, wood);
    for (let i = 0; i <= 180; i++)
      cube(
        floor,
        (i - 90) * 0.199,
        -0.059,
        4.21,
        0.188,
        0.116,
        6.83,
        pick(d === 6 ? [0xa46936, 0xac7138, 0x995931] : [0xeabe88, 0xf7d496, 0xf5c784]),
      );
    for (let x = -18; x < 19; x += 1.33) post(floor, x, -0.47, 7.48, 0.121, 0.163, 1.04, wood, 8);
  } else {
    cube(floor, 0, -0.47, -2.18, 37.88, 0.84, 23.26, d === 5 ? 0x657632 : 0x99603b);
    panel(floor, 0, 0, -2.18, 37.88, 23.25, paving, -PI / 2, 0, d === 2 ? 0x7b8e9c : d === 7 ? 0xab6852 : 0xffefda);
    cube(floor, 0, -0.17, 9.47, 37.86, 0.088, 0.114, gold, metals);
    for (let s of [-1, 1])
      for (let j = 0; j < 10; j++)
        cube(floor, s * (4.59 + j * 1.33), 0.082, 8.482, 1.392, 0.159, 1.516, pick([0x526e2e, 0x70832b]));
  }
  if (d !== 2 && d !== 0) ridges(d);
  if (d === 0 || d === 4) {
    if (d === 0) guildhall();
    else colonnade(0, -5.76, true);
    for (let j of [-1, 1])
      for (let k = 0; k < 2; k++) shop(floor, j * (11.58 + k * 4.13), -6.18, -j * 0.26, k, 4.2, false, true);
    for (let s of [-1, 1])
      cube(floor, 0, 0.044, (d === 4 ? 2.62 : 2.36) + s * 0.428, 36, 0.046, 0.066, iron, metals);
  }
  if (d === 2) {
    twinTowers();
    highrise(d);
  }
  if (d === 5) teaGarden();
  if (d === 7) nightFair();
  if (d === 4)
    for (let j = -3; j < 4; j++) {
      tree(j * 4.9, -9.119, 5.96, true);
      tree(j * 4.6, -10.3, 7.1, false);
    }
  if (seaSide) {
    basin(d);
    seaFlora(d);
  }
  for (const pair of addresses.values()) {
    if (pair.district !== d) continue;
    buildFront(d, pair.position, pair, shopfronts.get(pair.facade));
  }
  for (let side of [-1, 1]) {
    if (d !== 2 && d !== 5)
      for (let j = 0; j < 4; j++) palm(side * (9 + j * 2.76), -5.52 + j * 0.323, 7.1 + 2.15 * rnd(), 0.81);
    if (!seaSide) {
      for (let j = 0; j < 7; j++) tree(side * (6 + j * 1.938), -10.21 + rnd(), 5.12 + rnd() * 1.76, j % 3 === 2);
      for (let j = 0; j < 14; j++) bunch(floor, side * (4.51 + j * 0.889), 0.285, 8.42, 0.503, j % 3 === 0, 16);
    }
    for (const x of [4.71, 10.125, 14.92]) {
      const z = seaSide ? 7.085 : 7.88;
      flower(side * x, z, 0.75);
    }
    flag(floor, side * 16.239, seaSide ? 3.26 : 3.68, 4.54, 0.982);
    lamp(floor, side * 7.2, 0, seaSide ? 7.21 : 7.81, 2.12);
    if (!seaSide) lamp(floor, side * 14.51, 0, 7.46, 2.28);
  }
  if (!seaSide && d !== 2 && d !== 5) for (let j = 0; j < 3; j++) palm(14.717 + j * 1.56, -2.291, 6.4 + rnd() * 2);

  if (d === 2) {
    for (let i of [-2, 2]) post(floor, i * 1.69, 0.183, -1.26, 0.766, 0.836, 0.393, cream, 18);
    for (let i of [-2, 2]) tree(i * 1.69, -1.26, 2.51, i % 2 === 0);
  }
  for (let i = 0; i < 13; i++) {
    const x = -14.57 + i * 2.37 + 0.58 * rnd();
    person(x, seaSide ? 3.031 : i % 2 ? 1.41 : 3.28, 0.949 + 0.125 * rnd(), i % 3 === 0);
  }
  if (d === 5 || d === 7) for (let i = 0; i < 9; i++) flower(-11 + i * 2.67, 1.702, 0.54 + 0.438 * rnd());
  streetLife(d);
  paveTiles(d);
  if ([0, 2, 4].includes(d)) transport(d);
  finish();
  sceneryBuilt.add(d);
  sceneryRoot = held;
  seed = oldSeed;
}

// The guild hall has two curved terracotta roofs, gilded ridge ends, an open
// stair, handrails and hanging lanterns. Its silhouette differs from Ipoh Station.
function guildhall() {
  const g = obj(floor, 0, 0, -4.62);
  for (let j = 0; j < 6; j++) cube(g, 0, 0.105 + j * 0.19, 2.54 - j * 0.427, 6.35 - j * 0.235, 0.216, 0.536, cream);
  for (const side of [-1, 1]) {
    rod(g, [side * 3.05, 0.93, 2.79], [side * 2.56, 1.927, 0.32], 0.084, white);
    for (let i = 0; i < 6; i++) pillar(g, side * (3.05 - i * 0.098), i * 0.19, 2.79 - i * 0.478, 0.83, 0.07, white);
  }
  cube(g, 0, 2.91, -1.53, 8.211, 3.799, 3.362, 0x9d281c);
  cube(g, 0, 5.8, -1.768, 6.25, 2.93, 3.21, 0x73231a);
  for (let level = 0; level <= 1; level++) {
    const y = level ? 5.18 : 1.13,
      span = level ? 3.51 : 4.52;
    for (let j = -3; j <= 3; j++) {
      const x = j * (level ? 0.799 : 1.07);
      cube(
        g,
        x,
        y + (level ? 0.728 : 1.265),
        0.184,
        level ? 0.611 : 0.888,
        level ? 1.302 : 2.402,
        0.21,
        j === 0 ? ink : 0xe48d35,
        j === 0 ? normalMat : ambientMat,
      );
      for (let k = -2; k <= 2; k++)
        cube(g, x + 0.136 * k, y + (level ? 0.728 : 1.265), 0.337, 0.029, level ? 1.406 : 2.523, 0.056, deep);
    }
    for (let j = -3; j <= 3; j++) {
      const x = j * (level ? 0.951 : 1.249);
      post(g, x, y + (level ? 0.82 : 1.453), 0.728, 0.125, 0.164, level ? 1.64 : 2.906, red);
      for (let h of [0.17, 0.286, level ? 1.55 : 2.65])
        post(g, x, y + h, 0.728, 0.178, 0.178, 0.079, gold, 9, metals);
      if (j !== 0 && !level) lantern(g, x + 0.31, 3.212, 1.36, 0.879);
    }
    const roofY = level ? 6.818 : 4.01;
    cube(g, 0, roofY - 0.105, -1.33, 2 * span, 0.237, 4.76, 0x1c684b);
    for (let r = 0; r < 2; r++) {
      for (let n = -30; n <= 30; n++) {
        const u = n / 30,
          up = abs(u) ** 5;
        const curve = ab(0, 1, 7, (k) => [
          u * span * (1 - k * 0.351),
          roofY + 1.782 * pow(k, 1.66) + up * (0.71 - 0.378 * k),
          r ? -4.26 + k * 2.89 : 1.52 - 2.89 * k,
        ]);
        tube(g, curve, span / 53, pick([0xbf4025, 0xa82e17, 0xdb6421, 0x96351c]), normalMat, 6);
      }
    }
    tube(
      g,
      ab(-1, 1, 48, (u) => [u * span, roofY + 0.71 * abs(u) ** 5, 1.6]),
      0.087,
      gold,
      metals,
    );
    tube(
      g,
      ab(-1, 1, 36, (u) => [u * span * 0.708, roofY + 1.795 + 0.52 * abs(u) ** 6, -1.37]),
      0.119,
      0x21644c,
    );
    for (const s of [-1, 1]) {
      const X = s * 0.711 * span;
      tube(
        g,
        ab(0, 1, 10, (t) => [X + s * t * 0.534, roofY + 2.31 + t * t * 0.793, -1.28]),
        0.092,
        gold,
        metals,
      );
      for (let j = 0; j < 4; j++)
        oval(g, X - s * j * 0.131, roofY + 2.511 - j * 0.095, -1.37, 0.12, 0.215, 0.119, gold, metals);
    }
  }
  sign(g, 0, 3.689, 1.308, 2.511, 0.62, '槟 城 会 馆', 0x143d36);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 6; j++) lantern(g, s * (4.18 + 0.847 * j), 4.42 + sin(j * 0.721) * 0.32, 2.47, 0.646);
    cube(g, 4.106 * s, 0.607, 2.421, 0.954, 1.21, 0.967, stoneTint);
    oval(g, 4.106 * s, 1.639, 2.421, 0.501, 0.699, 0.555, stoneTint);
    oval(g, 4.106 * s, 2.28, 2.682, 0.457, 0.483, 0.526, stoneTint);
  }
}
const stoneTint = 0x958773;
function seaFlora(d) {
  for (let j = 0; j < 19; j++) {
    const x = j * 1.852 - 16.67;
    const z = -10.72 + 0.78 * cos(j * 0.72);
    const h = 3.15 + 1.6 * cos(j * 0.5) + rnd() * 1.41;
    tree(x, z, h, j % 8 === 0);
    if (j % 4 === 0) palm(x, -11.6, h + 3, 0.779);
  }
  if (d === 6) {
    for (let j = -4; j <= 4; j++) {
      const x = j * 3.56;
      for (let side of [-1, 1]) {
        post(floor, x + side * 1.32, 0.629, -5.16, 0.076, 0.103, 2.497, wood);
        rod(floor, [x + side * 1.28, -0.319, -5.23], [x, 1.054, -5.19], 0.055, wood);
      }
      for (let m = -4; m <= 4; m++) post(floor, x + 0.367 * m, 1.262, -5.17, 0.021, 0.024, 0.546, brass);
      cube(floor, x, 1.014, -5.69, 3.61, 0.185, 1.65, 0x824a29);
      cube(floor, x, 1.526, -5.17, 3.61, 0.059, 0.094, wood);
    }
    for (let side of [-1, 1]) {
      sampan(side * 2.6, -1.347, side * 0.83);
      mooring(side * 3.82, -4.892, 30);
    }
  }
}
function highrise(d) {
  for (let s of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const x = s * (7 + j * 3.641),
        z = -6.3 + rnd() * 2.299;
      const h = j % 2 === 0 ? 8.722 : 6.672;
      const g = obj(floor, x, 0, z);
      cube(g, 0, h / 2, 0, 2.8, h, 3.19, 0x375369, highGlass);
      for (let k = 2; k < h; k += 0.43)
        cube(g, 0, k, 1.622, 2.66, 0.061, 0.086, k % 1 > 0.77 ? gold : 0x8daabd, k % 1 > 0.77 ? lamps : metals);
      for (let m = -2; m <= 2; m++) cube(g, m * 0.538, h / 2, 1.689, 0.035, h, 0.12, white, metals);
      cube(g, 0, h + 0.1, 0, 3.115, 0.191, 3.706, 0xced8d9, metals);
    }
    for (let j = 0; j < 3; j++) palm(s * (13.21 + 2.021 * j), 0.58, 6.285, 0.619);
  }
}
