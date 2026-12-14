function palm(x, z, h, k = 1) {
  const g = obj(floor, x, 0, z, rnd() * PI);
  shadow(g, 0, 0, 2.9, 1.3);
  let swing = rnd() * 0.17 + 0.031;
  let X = (t) => h * swing * (sin(t * 2.7) - t * 0.35);
  for (let i = 0; i < 24; i++) {
    let t = i / 24;
    rod(
      g,
      [X(t), t * h, 0],
      [X(t + 1 / 24), (t + 1 / 24) * h, 0],
      k * (0.127 + 0.117 * pow(1 - t, 4)),
      pick([0x8c5b35, 0x603618, 0x9a7248, 0x85654b]),
      normalMat,
      8,
    );
  }
  for (let i = 0; i < 15; i++) {
    let f = obj(g, X(1), h - 0.07, 0, i * 2.4),
      u = i / 14,
      L = (1.92 + 1.54 * u) * (0.83 + rnd() * 0.27) * k,
      peak = (1.56 - 0.9 * u) * k,
      drop = (0.03 + u * u * 2.24) * k;
    const point = (t) => [L * t * (0.69 + 0.31 * u), peak * sin(2.2 * t) - drop * t * t - 0.35 * t, 0];
    tube(f, ab(0, 1, 8, point), 0.018, 0x919638);
    const color = pick(palms);
    for (let s of [-1, 1]) {
      const sections = ab(0.025, 1, 26, (t, j) => {
        let p = point(t),
          w = pow(sin(PI * t), 0.65) * (0.315 + 0.12 * rnd()) * k;
        return [
          p,
          [p[0] + 0.74 * w, p[1] - 0.48 * w - (j % 3 === 2 ? 0.085 : 0), s * w * (j % 3 === 2 ? 0.82 : 1)],
        ];
      });
      strip(f, sections, color, leafMat, s > 0);
    }
  }
  for (let i = 0; i < 8; i++)
    oval(
      g,
      X(1) + 0.24 * cos(i),
      h - 0.13 - rnd() * 0.4,
      0.22 * sin(i),
      0.14,
      0.19,
      0.14,
      pick([0x9fa12a, 0x644912, 0x7f701e]),
    );
}

const petals = (() => {
  let geo = new T.BufferGeometry();
  geo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        0, 0, 0, -0.42, 0.31, 0.133, -0.4, 0.68, 0.107, 0, 1, -0.014, 0.39, 0.66, 0.096, 0.44, 0.29, 0.145, 0,
        0.521, 0.208,
      ],
      3,
    ),
  );
  geo.setIndex([1, 0, 6, 2, 1, 6, 3, 2, 6, 4, 3, 6, 5, 4, 6, 0, 5, 6]);
  geo.computeVertexNormals();
  return geo;
})();
const blossomTones = [0xbc1836, 0xf14458, 0xff9c82, 0xeb5c62, 0xf67492, 0x9e1132];
function bunch(g, x, y, z, r, blossom = false, n = 22) {
  if (!blossom) part(g, leafBall, 0x314518, x, y, z, r * 0.871, r * 0.443, r * 0.827, 0, 0, 0, leafMat);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU,
      w = r * sqrt(rnd()),
      b = (rnd() - 0.29) * r,
      l = r * (0.17 + rnd() * 0.244);
    const px = x + w * cos(a),
      py = y + b * 0.88,
      pz = z + w * sin(a);
    if (i % 3 === 1) rod(g, [x, y - 0.34 * r, z], [px, py, pz], 0.015, 0x59421d, normalMat, 4);
    for (let j = 0; j < 4; j++) {
      const ang = j * PI * 0.5 + i * 2.86;
      part(
        g,
        petals,
        blossom && j < 3 ? pick(blossomTones) : pick(palms),
        px,
        py,
        pz,
        l * 0.72,
        l,
        l,
        0.84 + 0.51 * rnd(),
        ang,
        0.7,
        leafMat,
      );
    }
  }
}
function flower(x, z, k = 1) {
  const g = obj(floor, x, 0, z);
  shadow(g, 0, 0, 0.97 * k, 0.81 * k);
  post(g, 0, 0.243 * k, 0, 0.298 * k, 0.193 * k, 0.491 * k, pick([0x234354, 0xa4482a, 0x185761]), 10);
  post(g, 0, 0.475 * k, 0, 0.313 * k, 0.321 * k, 0.06 * k, cream, 10);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4,
      t = 0.38 + rnd() * 0.66;
    part(
      g,
      leafBall,
      pick(palms),
      0.208 * k * cos(a),
      0.671 * k,
      0.208 * k * sin(a),
      0.12 * k,
      k * t * 0.537,
      0.104 * k,
      0,
      -a,
      -1.1 + rnd() * 0.66,
      leafMat,
    );
  }
  bunch(g, 0, 0.859 * k, 0, 0.37 * k, true, 19);
}
function tree(x, z, h, pink) {
  const g = obj(floor, x, 0, z, rnd() * TAU);
  shadow(g, 0, 0, h * 0.79, h * 0.53);
  post(g, 0, h * 0.29, 0, 0.069, 0.189, h * 0.58, wood);
  for (let i = 0; i < 6; i++) {
    let a = i * 2.4,
      w = h * 0.254 * rnd(),
      xx = w * cos(a),
      zz = w * sin(a),
      y = h * (0.55 + rnd() * 0.37);
    rod(g, [0, h * 0.33, 0], [xx, y, zz], 0.084, wood);
    bunch(g, xx, y, zz, h * 0.204, pink && i % 2 === 0, 38);
  }
}
for (const a of [
  [-14.48, 5.04, 6.55, 0.81],
  [-17.07, 2.7, 8.6],
  [-15.67, -6, 9.33],
  [-8.07, -8.38, 8.66, 0.92],
  [-1.16, -9.06, 6.8, 0.7],
  [1, -12.77, 7.68],
  [7.36, -7.77, 9.51],
  [11, -6.1, 9.8],
  [15.42, -3.65, 9.62, 1.34],
  [16.76, -0.18, 8.6],
  [17.31, 7.74, 7.31],
  [18.4, 2.9, 9.32],
])
  palm(...a);
for (let i = 0; i < 20; i++) tree(-19.1 + i * 1.99, -13.1 - rnd() * 0.54, 6.3 + rnd() * 2.6, i % 3 === 1);
for (let a of [
  [-6.12, -5.39, 3.2, true],
  [-1.39, -7.52, 3.6, true],
  [-12.36, 2.93, 3.17, true],
  [-17.38, 7.6, 4.46],
  [3.83, -6.65, 3.9],
  [16.02, 6.84, 4.14, true],
  [14.45, 5.34, 2.67],
  [6.19, -2.02, 2.67, true],
])
  tree(...a);
for (let a of [
  [-8.41, -0.432],
  [-10.82, 2.95],
  [-12.95, 3.89],
  [-11.58, 2.3],
  [-8.77, -1.59],
  [4.71, -4.09],
  [7.56, -1.855],
  [10.37, 0.647],
  [13.324, 3.18],
  [16.59, 5.24],
  [3.28, 8.52],
  [14.37, 8.84],
  [-14.8, 8.94],
  [-13.74, 9.124],
  [-15.69, 9.08],
])
  flower(...a, 0.75 + rnd() * 0.46);
for (let s of [-1, 1])
  for (let z of [-9.46, -6.18, 0.15, 4.1, 8.568]) {
    const x = bank(z, s) + s * 0.469;
    if (s === 1 && z > 2 && z < 8) continue;
    lamp(floor, x, 0, z, 1.84);
    shadow(floor, x, z, 0.76, 0.53);
  }
// Far shore between the roofs, screened from street level by foliage.
for (let i = 0; i < 6; i++) {
  const x = -8.25 + i * 3.02,
    y = 2.15 + 0.68 * sin(i * 4.21);
  cube(floor, x, y * 0.5, -14.49, 3.02, y, 2.56, pick([0xe3ac70, 0xf1dbba, 0x45928e]));
  for (let j = 0; j < 3; j++) cube(floor, x + (j - 1) * 0.88, y - 0.91, -13.16, 0.48, 1.12, 0.157, green);
  cube(floor, x, y + 0.31, -14.49, 3.08, 0.14, 3.07, red, normalMat, 0.34);
  tree(x + 0.4, -12.86, y + 1.969, i % 4 === 1);
}
for (let j = 0; j < 8; j++) bunch(floor, -3.96 + j * 1.02, 0.521, -12.54, 1.24, false, 49);
for (let j = 0; j < 6; j++) {
  const x = -11.54 - j * 0.62;
  bunch(floor, x, 0.33, 8.68 + 0.16 * sin(j), 0.56, false, 21);
  bunch(floor, x, 0.543, 8.785, 0.32, true, 24);
}
for (let j = 0; j < 13; j++) {
  let x = 13.89 + j * 0.37;
  bunch(floor, x, 0.23, 8.99, 0.49, false, 33);
  bunch(floor, x, 0.483, 8.79, 0.28, true, 26);
}
function mooring(x, z, l) {
  const g = obj(floor, x, 0, z);
  for (let i = 0; i < l; i++) {
    cube(g, 0, -0.112, i * 0.211, 1.37, 0.11, 0.202, pick([0xa56939, 0x8e5832, 0x703e23]));
    if (i % 4 === 0)
      for (let a of [-1, 1]) {
        post(g, a * 0.555, -0.23, i * 0.211, 0.086, 0.099, 0.949, wood);
        for (let h of [0.061, 0.109, 0.23]) post(g, a * 0.555, h, i * 0.211, 0.1, 0.1, 0.034, cream);
      }
  }
}
mooring(1.862, 1.32, 15);
function sampan(x, z, ang) {
  const f = obj(floor, x, waterY + 0.096, z, ang);
  for (let s of [-1, 1]) {
    const pts = ab(-1, 1, 24, (u) => [s * 0.46 * (1 - u * u), 0.19 + 0.24 * u ** 4, 1.55 * u]);
    strip(
      f,
      pts.map(([x, y, z]) => [
        [x, y, z],
        [x * 0.54, -0.19, z * 0.91],
      ]),
      0x6f331b,
      leafMat,
    );
    tube(f, pts, 0.04, brass);
    for (let i = -2; i <= 2; i++) cube(f, 0, 0.132, i * 0.47, 0.38 + (2 - abs(i)) * 0.159, 0.053, 0.19, wood);
  }
  for (let i = -6; i <= 6; i++) {
    const a = i * 0.205;
    rod(
      f,
      [sin(a) * 0.428, 0.127 + cos(a) * 0.634, -0.858],
      [sin(a) * 0.428, 0.127 + cos(a) * 0.634, 0.361],
      0.058,
      pick([0xbd813a, 0xa26829, 0xca9149]),
      normalMat,
      7,
    );
  }
  for (let j of [-0.87, -0.36, 0.357])
    tube(
      f,
      ab(-1.36, 1.36, 14, (a) => [sin(a) * 0.428, 0.15 + cos(a) * 0.667, j]),
      0.032,
      deep,
    );
}
sampan(0.722, 2.88, -0.091);
sampan(0.044, 5.015, -0.82);
sampan(3.24, -6.55, -0.237);
function stall(x, z, r) {
  const g = obj(floor, x, 0, z);
  shadow(g, 0, 0, 2.62, 1.74);
  cube(g, 0, 0.359, 0, 1.59, 0.725, 0.729, 0xa66933);
  for (let i = 0; i < 11; i++) cube(g, (i - 5) * 0.139, 0.365, 0.38, 0.128, 0.71, 0.032, wood);
  cube(g, 0, 0.744, 0, 1.689, 0.087, 0.78, 0xd79652);
  for (let s of [-1, 1]) post(g, s * 0.712, 0.958, 0, 0.034, 0.035, 1.916, wood);
  for (let i = 0; i < 12; i++)
    part(
      g,
      get('wedge', () => new T.CylinderGeometry(0.02, 1, 1, 2, 1, true, 0, PI / 6 + 0.006)),
      i % 2 ? cream : r,
      0,
      2.013,
      0,
      1.171,
      0.491,
      1.171,
      0,
      (i * PI) / 6,
      0,
      leafMat,
    );
  post(g, 0, 2.291, 0, 0.054, 0.094, 0.163, gold, 8, metals);
  for (let j = 0; j < 54; j++)
    part(
      g,
      leafBall,
      pick([0xbc3121, 0xdd751e, 0xec9728, 0xb48818, 0xdb4821]),
      rnd() * 1.3 - 0.65,
      0.86 + rnd() * 0.137,
      rnd() * 0.53 - 0.262,
      0.106,
      0.101,
      0.102,
    );
}
stall(-12.652, 5.81, 0xbd3d1d);
stall(-15.175, 6.844, 0x22534a);
stall(7.456, 0.488, 0x9b2016);
function trishaw(x, z) {
  const g = obj(floor, x, 0, z, -0.953);
  shadow(g, 0, 0, 2.87, 1.2);
  for (let [x, z] of [
    [-0.38, -0.45],
    [-0.38, 0.45],
    [0.8, 0],
  ]) {
    for (let r of [0.311, 0.256])
      annulus(g, x, 0.331, z, r, r > 0.3 ? 0.044 : 0.017, r > 0.3 ? ink : brass, metals);
    for (let i = 0; i < 12; i++)
      rod(g, [x, 0.331, z], [x + 0.282 * cos((i * PI) / 6), 0.331 + 0.282 * sin((i * PI) / 6), z], 0.009, cream);
  }
  cube(g, -0.35, 0.495, 0, 0.88, 0.12, 0.86, 0xca2916);
  cube(g, -0.72, 0.75, 0, 0.128, 0.49, 0.869, 0xcd3820);
  for (let s of [-1, 1]) {
    const k = 0.37 * s;
    tube(
      g,
      [
        [0.746, 0.352, 0],
        [0.516, 0.766, 0],
        [0.033, 0.404, k],
        [-0.749, 0.723, k],
        [-0.742, 1.605, k],
        [-0.061, 1.603, k],
      ],
      0.028,
      gold,
      metals,
    );
    bunch(g, -0.052, 1.591, k, 0.18, true, 10);
  }
  cube(g, -0.469, 1.623, 0, 0.929, 0.085, 1.003, 0xe5b028);
}
finish();
const beca = new T.Group();
scene.add(beca);
trishaw(0, 0);
finish(beca);
const flagTex = tex(512, 256, (g, w, h) => {
  for (let i = 0; i < 14; i++) {
    g.fillStyle = i % 2 ? '#fffdf0' : '#d41d26';
    g.fillRect(0, (i * h) / 14, w, 19);
  }
  g.fillStyle = '#13337b';
  g.fillRect(0, 0, 256, (h * 8) / 14);
  for (let [x, r, col] of [
    [95, 53, '#ffd427'],
    [108, 48, '#13337b'],
  ]) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, 73, r, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#ffd427';
  g.beginPath();
  for (let i = 0; i < 28; i++) {
    let a = (i * PI) / 14,
      r = i % 2 ? 22 : 47;
    g.lineTo(165 + sin(a) * r, 73 - cos(a) * r);
  }
  g.fill();
});
const flagMat = new T.MeshStandardMaterial({ map: flagTex, side: T.DoubleSide, roughness: 0.853 });
const flags = [];
function flag(g, x, z, h, k = 1, y = 0) {
  post(g, x, y + h / 2, z, 0.023, 0.045, h, gold, 9, metals);
  oval(g, x, h + y, z, 0.071, 0.071, 0.071, gold, metals);
  post(g, x, y + 0.169, z, 0.119, 0.163, 0.35, iron);
  let a = new T.PlaneGeometry(1, 1, 16, 5);
  let f = new T.Mesh(a, flagMat);
  f.position.set(x, y + h - 0.125, z);
  f.scale.setScalar(k);
  f.rotation.y = 0.235;
  sceneryRoot.add(f);
  f.receiveShadow = true;
  flags.push(f);
}
flag(floor, -13.134, 2.54, 7.611, 1.15);
flag(floor, -7.304, -3.533, 5.596, 0.804);
flag(floor, 14.32, 5.114, 4.643, 0.857);
function person(x, z, h, f) {
  const g = obj(floor, x, 0, z, rnd() * 6);
  g.scale.setScalar(h);
  const skin = pick([0xc48a55, 0xe5ae7a, 0x95592c]),
    dress = pick([0x265b5c, 0x8f2715, 0x9c4a17, 0xdbc490, 0x1a3341, 0xfbead0, 0xce563a]);
  shadow(g, 0, 0, 0.666, 0.336);
  for (let s of [-1, 1]) {
    rod(g, [s * 0.08, 0.054, s * 0.101], [s * 0.052, 0.478, 0], 0.059, ink);
    rod(g, [s * 0.124, 0.707, 0], [s * 0.159, 0.422, s * 0.078], 0.046, dress);
  }
  post(g, 0, 0.568, 0, 0.13, f ? 0.15 : 0.114, 0.365, dress, 8);
  oval(g, 0, 0.849, 0, 0.113, 0.153, 0.12, skin);
  oval(g, 0, 0.927, -0.021, 0.124, 0.103, 0.132, f ? deep : 0x282229);
  if (f) post(g, 0, 0.369, 0, 0.12, 0.164, 0.372, dress, 7);
  for (let s of [-1, 1]) {
    oval(g, 0.08 * s, 0.052, 0.092 * s + 0.039, 0.071, 0.051, 0.119, ink);
    oval(g, s * 0.153, 0.434, s * 0.076, 0.049, 0.057, 0.04, skin);
    oval(g, s * 0.041, 0.853, 0.116, 0.01, 0.016, 0.009, ink);
  }
  if (f) oval(g, 0, 0.944, -0.109, 0.082, 0.079, 0.082, deep);
  else {
    post(g, 0, 0.916, 0, 0.148, 0.15, 0.029, 0xf3ca8c);
    post(g, 0, 0.983, 0, 0.089, 0.107, 0.098, 0xdeaa65);
  }

  g.scale.setScalar(h);
}
for (let a of [
  [-10.53, 4.28],
  [-11.5, 5.11],
  [-14.4, 7.63],
  [-14.024, 7.24],
  [-8.35, -1.06],
  [-7.75, -1.25],
  [6.863, -0.364],
  [8.69, 0.401],
  [11.8, 2.561],
  [13.164, 4.43],
  [9.08, 3.526],
  [7.26, 3.277],
  [12.968, 5.356],
  [-13.393, 8.3],
  [-7.29, 5.85],
  [-10.02, 8.81],
])
  person(...a, 0.784 + rnd() * 0.28, rnd() > 0.5);
finish();
