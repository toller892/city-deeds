// Small objects use colour batches. Moving displays are local to the visible district.
const silk = [0x147c88, 0xe59936, 0xb02a38, 0x304096, 0x128761, 0xbc4476, 0x7a4287, 0xd16633];
const blossomTone = [0xf15343, 0xfcbb24, 0xf59892, 0xf9f0e1, 0xb14365];
function bolt(g, x, y, z, color, style) {
  const roll = obj(g, x, y, z);
  cube(roll, 0, 0, 0, 0.515, 1.14, 0.072, color);
  for (const s of [-1, 1]) {
    cube(roll, 0, s * 0.485, 0.048, 0.53, 0.043, 0.024, gold, metals);
    cube(roll, 0, s * 0.405, 0.048, 0.53, 0.016, 0.024, white);
  }
  for (let n = -1; n <= 1; n++) {
    cube(roll, 0, n * 0.271, 0.054, 0.174, 0.174, 0.032, style ? gold : white, normalMat, 0, 0, PI / 4);
    cube(roll, 0, n * 0.271, 0.077, 0.099, 0.099, 0.018, style ? 0x663330 : color, normalMat, 0, 0, PI / 4);
  }
}
function potOfFlowers(g, x, y, z, col, sz = 1) {
  const a = obj(g, x, y, z);
  a.scale.setScalar(sz);
  post(a, 0, 0.188, 0, 0.311, 0.213, 0.379, 0xb6512d, 9);
  post(a, 0, 0.345, 0, 0.332, 0.332, 0.076, 0xe5a461, 9);
  for (let i = 0; i < 8; i++) {
    const q = i * 2.4;
    part(
      a,
      leafBall,
      i % 2 ? 0x42681d : 0x729636,
      0.196 * cos(q),
      0.485,
      0.179 * sin(q),
      0.147,
      0.18 + 0.088 * cos(q),
      0.151,
    );
    part(a, leafBall, col, 0.231 * cos(q), 0.62 + 0.129 * cos(q), 0.185 * sin(q), 0.108, 0.086, 0.091);
  }
}
function produce(g, x, y, z, col) {
  cube(g, x, y + 0.065, z, 0.691, 0.145, 0.481, 0x945125);
  for (let i = 0; i < 10; i++) {
    const p = i % 3;
    part(
      g,
      leafBall,
      i % 3 === 0 ? 0xffb643 : col,
      x + (p - 1) * 0.191,
      y + 0.209 + (i === 9 ? 0.159 : 0),
      z + ((Math.floor(i / 3) % 3) - 1) * 0.155,
      0.114,
      0.113,
      0.103,
    );
  }
}
function shutters(g, k, h, tint) {
  const ht = h - 3.39;
  for (let side of [-1, 1]) {
    const x = side * 1.073;
    for (const q of [-1, 1]) {
      cube(g, x + q * 0.446, 3.39 + ht * 0.43, 0.188, 0.178, ht * 0.86, 0.069, tint);
      for (let i = 0; i < 5; i++)
        cube(g, x + q * 0.446, 3.425 + i * ht * 0.17, 0.229, 0.187, 0.023, 0.025, gold, metals);
    }
    cube(g, x, 3.32, 0.25, 0.96, 0.152, 0.349, wood);
    for (let n = -2; n < 3; n++) {
      oval(g, x + n * 0.173, 3.429, 0.356, 0.132, 0.106, 0.079, 0x54802d);
      oval(g, x + n * 0.173, 3.509, 0.382, 0.068, 0.057, 0.043, blossomTone[(k + n + 5) % 5]);
    }
  }
}
function districtWares(d, k, x, z, ang, h, sx, shape) {
  const g = obj(floor, x, 0, z, ang);
  g.scale.x = sx;
  const accent = silk[(d + k) % silk.length];
  if (d === 0 || d === 4) {
    const a = k % 2 ? -0.93 : 0.93;
    cube(g, a, 0.561, 0.344, 1.23, 0.805, 0.667, d ? 0x3b443e : 0x823b24);
    cube(g, a, 0.956, 0.344, 1.345, 0.087, 0.721, cream);
    if (d === 0) {
      post(g, a - 0.22, 1.24, 0.367, 0.159, 0.167, 0.497, 0xdca059, 10, metals);
      post(g, a - 0.22, 1.529, 0.367, 0.051, 0.192, 0.102, brass, 10, metals);
      for (let b = 0; b < 3; b++) {
        post(g, a + 0.082 + b * 0.151, 1.104, 0.544, 0.077, 0.063, 0.19, white);
        post(g, a + 0.082 + b * 0.151, 1.205, 0.544, 0.066, 0.066, 0.016, deep);
      }
      if (k % 2 === 0)
        for (let i = -4; i <= 4; i++) {
          cube(g, a + i * 0.176, 1.9, 0.508, 0.176, 0.046, 0.904, i % 2 ? cream : green, normalMat, 0.237);
          cube(g, a + i * 0.176, 1.72, 0.947, 0.173, 0.145, 0.06, i % 2 ? cream : green);
        }
    } else {
      for (let j = -1; j <= 1; j++) {
        post(g, a + j * 0.35, 1.16, 0.366, 0.143, 0.122, 0.36, 0xb1bfc9, 12, metals);
        oval(g, a + j * 0.35, 1.39, 0.366, 0.123, 0.061, 0.127, white, metals);
        annulus(g, a + j * 0.35 + 0.149, 1.21, 0.366, 0.086, 0.025, 0xcbd0ce, metals);
      }
      cube(g, 0, h + 0.445, 0.28, 1.09, 0.21, 0.108, brass, metals);
      for (const j of [-1, 1]) cube(g, j * 0.635, h + 0.43, 0.263, 0.127, 0.494, 0.122, cream);
    }
    potOfFlowers(g, -a * 1.43, 0, 0.73, blossomTone[k % 5], 1.07);
    return;
  }
  if (d === 1 || d === 2) {
    for (let j = -2; j <= 2; j++) {
      const c = silk[(k * 3 + j + 10) % 8];
      bolt(g, j * 0.582, 1.591, 0.088, c, d === 2);
      oval(g, j * 0.582, 1.144, 0.479, 0.268, 0.126, 0.131, c);
      cube(g, j * 0.582, 1.148, 0.603, 0.061, 0.118, 0.037, gold, metals);
    }
    if (d === 1) {
      if (shape === 'gable') shutters(g, k, h, accent);
      for (const side of [-1, 1]) {
        const pennant = obj(g, 1.704 * side, 3.66, 0.343);
        pennant.rotation.z = side * 0.105;
        bolt(pennant, 0, 0, 0, silk[(k + 3) % 8], false);
      }
    } else {
      if (shape !== 'gable') return;
      // A fluted Art Deco crown, and a different skyline above each boutique.
      const tier = [1, 3, 2, 1, 2, 3][k];
      for (let i = -tier; i <= tier; i++) {
        const ht = 0.345 * (tier + 1 - Math.abs(i));
        cube(g, i * 0.49, h + 1.032 + ht * 0.5, 0.259, 0.451, ht, 0.329, 0x19415e, highGlass);
        cube(g, i * 0.49, h + 1.04 + ht, 0.334, 0.456, 0.073, 0.369, 0xffbd47, lamps);
      }
      for (const side of [-1, 1])
        cube(g, side * 1.701, h * 0.52, 0.211, 0.073, h, 0.102, k % 2 ? 0x54eafa : 0xffce65, lamps);
      for (let i = 0; i < 3; i++) cube(g, 0, 2.82 + i * 0.113, 0.241, 3.49, 0.036, 0.132, 0x99eaff, lamps);
      for (const s of [-1, 1]) potOfFlowers(g, 1.427 * s, 0, 0.82, white, 0.854);
    }
  } else if (d === 5) {
    if (shape === 'gable')
      for (const s of [-1, 1]) {
        rod(g, [0, h + 0.05, 0.259], [1.349 * s, h + 0.527, 0.259], 0.077, wood);
        rod(g, [s * 1.629, 3.27, 0.224], [s * 1.629, h, 0.224], 0.063, wood);
      }
    if (shape === 'gable') shutters(g, k, h, green);
    for (let j = 0; j < 3; j++) produce(g, (j - 1) * 0.886, 1, 0.148, [0xdf2423, 0xdbaa5a, 0x74a54b][(k + j) % 3]);
  } else if (d === 6) {
    // Rattan rims, fishing floats and patterned baskets.
    for (let j = -2; j <= 2; j++) {
      const a = j * 0.574,
        ht = 0.37 + 0.23 * cos(j * 2 + k);
      post(g, a, 1 + ht / 2, 0.247, 0.279, 0.192, ht, 0xe0a55c, 10);
      for (let n = 0; n < 3; n++)
        post(
          g,
          a,
          1.01 + (ht * (n + 1)) / 3,
          0.247,
          0.232 + n * 0.028,
          0.232 + n * 0.028,
          0.041,
          n === 1 ? accent : wood,
          10,
        );
    }
    for (const side of [-1, 1]) {
      annulus(g, side * 1.43, 3.795, 0.22, 0.265, 0.071, side > 0 ? red : cream, normalMat);
      for (const b of [-1, 1])
        rod(g, [side * 1.43, 3.98, 0.278], [side * 1.43 + b * 0.144, 4.35, 0.27], 0.015, cream);
    }
  } else {
    for (let j = -1; j <= 1; j++) {
      if ((j + k + 2) % 3 === 0) produce(g, j * 0.923, 1, 0.119, 0xf65124);
      else {
        post(g, j * 0.923, 1.093, 0.137, 0.363, 0.299, 0.181, iron, 12);
        for (let l = -2; l <= 2; l++) {
          const x = j * 0.923 + l * 0.122;
          rod(g, [x, 1.216, -0.071], [x + 0.046, 1.21, 0.773], 0.019, cream);
          for (let b = 0; b < 3; b++)
            oval(g, x + 0.013 * b, 1.24, 0.009 + b * 0.132, 0.071, 0.079, 0.083, 0xd4732a);
        }
      }
    }
    for (let j = -3; j <= 3; j++) cube(g, j * 0.465, 2.02, 0.512, 0.442, 0.284, 0.06, j % 2 ? accent : 0xc34721);
    for (let j = -2; j <= 2; j++) cube(g, j * 0.604, 1.99, 0.561, 0.072, 0.092, 0.026, gold, lamps, 0, 0, PI / 4);
  }
}

function streetLife(d) {
  const coastalMarket = coastal.includes(d);
  // Brass chevrons join the landing discs. Keep all figures and stalls behind them.
  const route = road.slice(d * stopsPerDistrict, (d + 1) * stopsPerDistrict);
  for (let j = 0; j < route.length - 1; j++) {
    const [x, z] = route[j],
      [xx, zz] = route[j + 1];
    const a = obj(floor, (x + xx) / 2, 0.044, (z + zz) / 2, -Math.atan2(zz - z, xx - x));
    for (const side of [-1, 1]) rod(a, [-0.12, 0.015, 0.16 * side], [0.105, 0.015, 0], 0.037, brass, metals);
  }
  if (!coastalMarket) {
    const tint = d === 2 ? 0x3e6872 : d === 7 ? 0x872921 : d === 5 ? 0x637d36 : 0xab7141;
    for (const z of [3.665, 7.038]) {
      cube(floor, 0, 0.013, z, 35.21, 0.016, 0.092, tint);
      for (let n = -21; n <= 21; n++)
        cube(floor, n * 0.821, 0.025, z, 0.119, 0.019, 0.119, gold, metals, 0, PI / 4);
    }
    for (const s of [-1, 1]) {
      for (let n = 0; n < 4; n++) {
        const x = s * (5.255 + n * 3.164);
        cube(floor, x, 0.178, 8.57, 2.916, 0.298, 0.86, d === 2 ? 0x526674 : 0xca9459);
        for (let i = -4; i <= 4; i++) {
          const xx = x + i * 0.318;
          oval(floor, xx, 0.458, 8.57, 0.31, 0.217, 0.356, 0x425c1e);
          oval(floor, xx, 0.643, 8.53, 0.158, 0.134, 0.156, blossomTone[(n + i + 5) % 5]);
        }
      }
    }
  } else {
    for (let j = -8; j < 8; j++) {
      if (j === -1 || j === 0) continue;
      const x = j * 2.125;
      tube(
        floor,
        ab(0, 1, 8, (u) => [x + u * 2.125, 0.483 - 0.204 * sin(u * PI), 7.51]),
        0.037,
        0xeed19a,
      );
      post(floor, x, 0.198, 7.51, 0.074, 0.097, 0.833, wood, 8);
      post(floor, x, 0.53, 7.51, 0.105, 0.105, 0.117, cream, 8);
    }
  }
  if (d === 0) penangStreet();
  if (d === 1) langkawiPier();
  if (d === 2) plazaFountains();
  if (d === 4) ipohRail();
  if (d === 5) plantation();
  if (d === 6) sabahFestival();
  if (d === 7) kelantanFair();
}

// Accents in the public squares and on the waterfront. Leave the ten brass discs clear.
function kopitiam(x, z, colour, parasol = true) {
  const g = obj(floor, x, 0, z);
  shadow(g, 0, 0, 2.316, 1.964);
  post(g, 0, 0.408, 0, 0.077, 0.11, 0.749, wood);
  post(g, 0, 0.793, 0, 0.605, 0.609, 0.089, cream, 16);
  for (let i = 0; i < 3; i++) {
    const a = (TAU * i) / 3 + 0.34;
    post(g, 0.812 * cos(a), 0.251, 0.812 * sin(a), 0.213, 0.176, 0.451, colour, 9);
    post(g, 0.812 * cos(a), 0.494, 0.812 * sin(a), 0.249, 0.249, 0.053, wood);
    post(g, 0.353 * cos(a), 0.931, 0.353 * sin(a), 0.084, 0.065, 0.18, white);
    post(g, 0.353 * cos(a), 1.023, 0.353 * sin(a), 0.072, 0.072, 0.011, wood);
  }
  if (!parasol) return;
  post(g, 0, 1.63, 0, 0.04, 0.04, 1.667, brass);
  for (let j = 0; j < 12; j++) {
    const a = (j * TAU) / 12;
    const shade = j % 2 ? colour : white;
    part(
      g,
      get('shadeA', () => new T.CylinderGeometry(0.025, 1, 1, 3, 1, true, 0, PI / 6 + 0.004)),
      shade,
      0,
      2.26,
      0,
      1.236,
      0.623,
      1.236,
      0,
      a,
      0,
      leafMat,
    );
    oval(
      g,
      1.148 * sin(a + PI / 12),
      1.94,
      1.148 * cos(a + PI / 12),
      0.31,
      0.127,
      0.099,
      shade,
      normalMat,
      0,
      a + PI / 12,
    );
  }
  post(g, 0, 2.591, 0, 0.033, 0.131, 0.243, gold, 9, metals);
}
function pennants(g, A, B, dip, flags = 16, lanterns = false) {
  const path = (u) => A.map((a, i) => mix(a, B[i], u) - (i === 1 ? dip * sin(u * PI) : 0));
  tube(g, ab(0, 1, 32, path), 0.022, iron);
  for (let j = 0; j < flags; j++) {
    const [x, y, z] = path((j + 0.5) / flags);
    if (lanterns) lantern(g, x, y - 0.427, z, j % 3 === 0 ? 1.158 : 0.855);
    else
      prof(
        g,
        [
          [x - 0.258, y],
          [x + 0.258, y],
          [x - 0.052, y - 0.467],
        ],
        z,
        0.039,
        silk[(j + 2) % 8],
        ambientMat,
      );
  }
}
function penangStreet() {
  // A lantern-lit forecourt with marble tables and a copper incense urn.
  for (const side of [-1, 1]) {
    const x = side * 3.24;
    kopitiam(x, 0.038, side === 1 ? green : red);
    person(x - side * 0.776, 0.686, 1.113, side > 0);
    potOfFlowers(floor, side * 1.915, 0.004, -0.158, 0xfc3931, 1.392);
    const pole = side * 16.608;
    for (const z of [0.84, -0.093]) post(floor, pole, 4.473, z, 0.042, 0.071, 8.981, 0x9f3022);
    pennants(floor, [pole, 8.78, 0.834], [side * 3.338, 7.932, -3.259], 1.591, 12, true);
    for (let j = 0; j < 3; j++) lantern(floor, pole, 6.44 - j * 0.819, 0.973, 1.225);
    for (let j = 0; j < 3; j++) {
      const x = side * (14.43 + j * 0.846);
      potOfFlowers(floor, x, 0.012, 7.61, blossomTone[(j + 2) % 5], 1.26 + j * 0.35);
    }
  }
  post(floor, 0, 0.123, -0.721, 1.02, 1.125, 0.237, 0x82726b, 12);
  post(floor, 0, 0.661, -0.721, 0.711, 0.391, 0.846, 0x80532d, 16, metals);
  post(floor, 0, 1.058, -0.721, 0.748, 0.774, 0.153, gold, 18, metals);
  for (const s of [-1, 1]) annulus(floor, s * 0.756, 0.989, -0.721, 0.236, 0.054, brass, metals);
  for (let j = -4; j < 5; j++)
    rod(floor, [j * 0.067, 1.09, -0.703], [j * 0.089, 1.72 + 0.19 * cos(j * 2), -0.688], 0.02, red);
  for (const s of [-1, 1]) {
    const x = s * 1.746;
    lamp(floor, x, 0, 8.012, 2.489);
    person(x * 0.788, 7.926, 1.152, s > 0);
  }
  trishaw(0.044, 8.103);
  for (let i = 0; i < 3; i++) person(-3.42 - i * 0.322, 7.937 + 0.24 * sin(i), 1.063, i === 1);
  // Villa and octagonal temple turret behind the western terraces.
  const g = obj(floor, -11.06, 0, -8.371);
  for (let i = 0; i < 4; i++) {
    const r = 2.2 - i * 0.277,
      y = 4.174 + i * 1.804;
    post(g, 0, y, 0, r * 0.674, r * 0.756, 1.505, cream, 8);
    for (let j = 0; j < 8; j++) {
      const a = obj(g, 0, y, 0, (TAU * j) / 8 + PI / 8);
      cube(a, 0, 0.013, r * 0.675, 0.344, 0.976, 0.093, 0xc34428);
      cube(a, 0, 0.085, r * 0.744, 0.165, 0.671, 0.092, green);
    }
    post(g, 0, y + 0.93, 0, r * 0.526, r, 0.692, i % 2 ? 0x1a524a : 0xb43924, 8);
    post(g, 0, y + 0.656, 0, r * 1.012, r * 1.01, 0.091, gold, 8, metals);
  }
  post(g, 0, 11.483, 0, 0.054, 0.895, 1.293, green, 8);
  post(g, 0, 12.399, 0, 0.018, 0.103, 0.846, gold, 10, metals);
}
function langkawiPier() {
  const cable = (x) => 10.493 + 0.0034 * x * x + 0.028 * x;
  for (const x of [-16.213, 16.213]) {
    for (const s of [-1, 1]) rod(floor, [x + s * 1.25, 0, -8.6], [x + s * 0.286, cable(x), -8.6], 0.127, iron);
    cube(floor, x, cable(x), -8.6, 1.741, 0.28, 2.365, iron);
  }
  for (const z of [-8, -9.209]) {
    tube(
      floor,
      ab(-16.4, 16.4, 48, (x) => [x, cable(x), z]),
      0.043,
      iron,
    );
  }
  for (let n = 0; n < 5; n++)
    prop(
      1,
      (g) => {
        rod(g, [0, 0, 0], [0, -0.667, 0], 0.043, iron);
        cube(g, 0, -0.794, 0, 1.744, 0.233, 1.235, 0xe6ce97);
        cube(g, 0, -1.287, 0, 1.635, 0.767, 1.193, 0x1b4555, highGlass);
        for (let j = -1; j <= 1; j++) cube(g, j * 0.631, -1.322, 0.619, 0.073, 0.856, 0.072, white);
        cube(g, 0, -1.838, 0, 1.738, 0.389, 1.286, [red, green, 0xd88627, 0x104e71, red][n]);
        cube(g, 0, -2.046, 0, 1.193, 0.118, 0.999, iron);
      },
      (g, t) => {
        const phase = t * 0.094 + (n * TAU) / 5;
        const x = 15.62 * cos(phase);
        g.position.set(x, cable(x), -8.604 + 0.603 * sin(phase));
        g.rotation.z = 0.051 * sin(phase * 7);
      },
    );
  // Dyeing yard with a little timber jetty, wax cloth and indigo vats.
  mooring(0.33, -0.337, 9);
  for (const s of [-1, 1]) {
    sampan(s * 2.161, -0.532, s * 1.15);
    post(floor, 2.362 * s, 1.98, 1.254, 0.056, 0.086, 3.932, wood);
    post(floor, 3.834 * s, 1.622, 1.253, 0.06, 0.094, 3.272, wood);
    rod(floor, [s * 2.362, 3.596, 1.253], [s * 3.834, 3.325, 1.253], 0.037, wood);
    for (let n = 0; n < 4; n++) {
      const x = s * (2.397 + n * 0.47),
        ht = 3.567 - 0.211 * sin(n * 0.414);
      bolt(floor, x, ht - 0.613, 1.258, silk[(n + (s > 0 ? 4 : 0)) % 8], false);
      jar(floor, x, 0, 1.766, 0.467 + 0.379 * rnd(), pick(pots));
    }
    for (let j = 0; j < 3; j++) {
      const x = s * (14.894 + j * 0.732);
      post(floor, x, 0.518, 6.29, 0.352, 0.265, 1.047, wood, 12);
      post(floor, x, 1.031, 6.29, 0.364, 0.369, 0.117, brass, 12, metals);
      post(floor, x, 1.096, 6.29, 0.29, 0.29, 0.03, silk[j + 3], 12);
    }
  }
}

function plazaFountains() {
  const g = obj(floor, 0, 0, -0.075);
  post(g, 0, 0.121, 0, 2.416, 2.417, 0.237, 0xcad9d1, 32);
  post(g, 0, 0.293, 0, 2.187, 2.241, 0.144, 0x175e7b, 32, highGlass);
  for (let j = 0; j < 3; j++)
    annulus(
      g,
      0,
      0.28 + 0.048 * j,
      0,
      2.24 + 0.087 * j,
      0.063,
      j === 1 ? gold : 0x71dfff,
      j === 1 ? metals : turquoiseGlow,
      TAU,
      PI / 2,
    );
  post(g, 0, 0.724, 0, 0.217, 0.304, 0.945, 0xeec284, 12, metals);
  post(g, 0, 1.187, 0, 0.895, 0.249, 0.393, 0x967346, 16, metals);
  for (let n = 0; n < 2; n++)
    prop(
      2,
      (o) => {
        for (let j = 0; j < 8; j++) {
          const part = obj(o, 0, 0, 0, ((j + 0.5 * n) * PI) / 4);
          tube(
            part,
            ab(0, 1, 13, (u) => [0, 4 * u * (1 - u) * (n ? 2.623 : 1.813), 0.138 + 1.918 * u]),
            0.033,
            n ? 0x5299cc : 0x8afcff,
            n ? highGlass : turquoiseGlow,
          );
          for (let i = 0; i < 8; i++)
            oval(part, 0, 0.104 * rnd(), 1.94 + 0.13 * rnd(), 0.057, 0.077, 0.057, 0xdffaff, turquoiseGlow);
        }
      },
      (o, t) => {
        o.position.set(0, 0.375, -0.074);
        o.scale.y = 0.812 + 0.229 * sin(t * 1.873 + n * 2.282);
        o.rotation.y = t * 0.126;
      },
    );
  for (let n = 0; n < 6; n++)
    prop(
      2,
      (o) => {
        post(o, 0, 1.391, 0, 0.019, 0.066, 2.78, 0xd5faff, 10, turquoiseGlow);
        for (let i = 0; i < 8; i++) oval(o, 0, i * 0.084 + 2.804, 0, 0.054, 0.059, 0.054, 0xffffff, turquoiseGlow);
      },
      (o, t) => {
        const a = (n * PI) / 3;
        o.position.set(0.46 * cos(a), 1.356, 0.46 * sin(a));
        o.scale.y = 0.732 + 0.271 * sin(2 * t + a);
      },
    );
  // Communications tower and a tiered roof park.
  const tower = obj(floor, -12.78, 0, -10.39);
  post(tower, 0, 6.098, 0, 0.474, 0.864, 12.21, 0xe0e4d5, 16);
  post(tower, 0, 12.012, 0, 1.493, 0.456, 1.118, white, 20);
  post(tower, 0, 12.745, 0, 1.389, 1.546, 0.653, 0x335669, 24, highGlass);
  for (let i = 0; i < 4; i++)
    post(
      tower,
      0,
      12.331 + i * 0.259,
      0,
      1.571 - i * 0.055,
      1.576 - i * 0.055,
      0.058,
      white,
      24,
      i % 2 ? lamps : turquoiseGlow,
    );
  post(tower, 0, 13.61, 0, 0.382, 1.285, 0.83, cream, 18);
  post(tower, 0, 15.118, 0, 0.039, 0.158, 2.335, 0xeeb86c, 12, metals);
  oval(tower, 0, 16.3, 0, 0.116, 0.113, 0.121, red, lamps);
  for (const side of [-1, 1]) {
    for (let n = 0; n < 5; n++) {
      const x = side * (3.394 + n * 2.721);
      const z = 2.69 + 0.317 * cos(n * 2);
      post(floor, x, 0.267, z, 0.489, 0.358, 0.52, 0xded5b8, 10);
      bunch(floor, x, 0.814, z, 0.49, n % 2 === 1, 13);
      if (n % 2 === 1) lamp(floor, x, 0, z, 2.867);
      else {
        cube(floor, x + side * 0.998, 0.428, z, 1.29, 0.134, 0.567, wood);
        for (const j of [-1, 1]) cube(floor, x + side * 0.998 + j * 0.472, 0.203, z, 0.108, 0.436, 0.53, iron);
      }
    }
    for (let j = 0; j < 3; j++) person(side * (2.281 + j * 0.452), 1.152 + j * 0.648, 1.198, j !== 0);
  }
  for (let n = -2; n <= 2; n++) {
    cube(floor, n * 1.392, 0.245, 8.636, 1.295, 0.413, 0.955, n % 2 ? 0x38515b : 0x253d56);
    cube(floor, n * 1.392, 0.452, 8.636, 1.298, 0.064, 0.996, 0x78eeff, turquoiseGlow);
  }
}
function ipohRail() {
  // Cross-braced shaft head, winding wheels, roofed platform, parcels.
  const x = -11.042,
    z = -7.486;
  for (const i of [-1, 1]) {
    for (let j of [-1, 1])
      rod(floor, [x + 2.417 * i, 0, z + j * 1.262], [x + 1.003 * i, 11.22, z + j * 0.706], 0.136, 0x663724);
    for (let j = 0; j < 6; j++) {
      const y = 1.859 * j,
        l = 2.415 - j * 0.237;
      rod(floor, [x + i * l, y, z + 1.016], [x - i * (l - 0.237), y + 1.861, z + 1.016], 0.084, brass);
      cube(floor, x, y, z, 2 * l + 0.125, 0.147, 2.079, iron);
    }
  }
  cube(floor, x, 10.512, z, 3.93, 0.228, 2.33, 0x534437);
  for (const s of [-1, 1]) {
    const u = x + s * 0.948;
    prop(
      4,
      (g) => {
        for (const r of [0.923, 0.801]) annulus(g, 0, 0, 0, r, 0.073, red, metals);
        for (let j = 0; j < 10; j++)
          rod(g, [0, 0, 0], [0.871 * cos((TAU * j) / 10), 0.871 * sin((TAU * j) / 10), 0], 0.048, iron);
        oval(g, 0, 0, 0.05, 0.163, 0.163, 0.136, gold, metals);
      },
      (g, t) => {
        g.position.set(u, 11.436, z + 0.861);
        g.rotation.z = -t * 0.692;
      },
    );
    rod(floor, [u, 12.287, z + 0.867], [u - 7, 6.009, z + 0.851], 0.047, iron);
  }
  for (let s of [-1, 1]) {
    for (let j = 0; j < 2; j++) {
      const x = s * (1.595 + 1.976 * j);
      post(floor, x, 1.248, -0.839, 0.056, 0.081, 2.546, iron);
      for (let a of [-1, 1]) rod(floor, [x, 1.827, -0.839], [x + a * 0.693, 2.493, -0.839], 0.061, iron);
      cube(floor, x, 2.58, -1.132, 2.244, 0.156, 2.281, 0x1b554b, normalMat, 0.095);
      cube(floor, x, 2.39, 0.048, 2.248, 0.132, 0.161, cream);
    }
    sign(floor, s * 2.614, 2.169, 0.073, 1.084, 0.317, s > 0 ? 'IPOH' : '怡 保', green);
    lamp(floor, s * 3.981, 0, 0.589, 2.036);
    for (let j = 0; j < 4; j++) {
      const a = obj(floor, s * (1.763 + j * 0.551), 0, 0.498, -0.12);
      const ht = j === 1 ? 0.987 : 0.564;
      cube(a, 0, ht * 0.5, 0, 0.512, ht, 0.691, 0xb17b48);
      for (let q of [-1, 1]) cube(a, q * 0.176, ht * 0.5, 0.002, 0.037, ht + 0.018, 0.72, iron);
      rod(a, [-0.191, 0.058, 0.361], [0.189, ht - 0.043, 0.361], 0.042, 0xe0b570);
    }
    for (let n = 0; n < 4; n++) person(s * (0.414 + 0.391 * n), 0.071 + 0.609 * sin(n), 1.174, n % 2 === 0);
  }
  for (let i = -30; i <= 30; i++) cube(floor, i * 0.602, 0.035, 2.612, 0.18, 0.058, 1.387, 0x663e26);
  trishaw(0.862, 8.104);
  for (let k = -3; k <= 1; k++) potOfFlowers(floor, k * 0.689 - 0.628, 0.009, 8.401, blossomTone[k + 3], 1.057);
}

function plantation() {
  // Observatory windows, climbers and a terraced stair through the highland tea rows.
  for (const side of [-1, 1]) {
    const g = obj(floor, -1.79 + side * 2, 0, -8.22);
    for (const n of [-1, 1]) {
      windowBox(g, n * 0.864, 8.127, 1.582, 0.292, 0.927, green, true);
      cube(g, n * 0.892, 7.987, 1.902, 1.003, 0.181, 0.271, 0x803e26);
      for (let i = 0; i < 6; i++)
        oval(g, n * 0.892 + (i - 2.5) * 0.169, 8.109, 1.941, 0.107, 0.124, 0.107, blossomTone[i % 4]);
    }
    cube(g, 0, 9.163, 1.614, 0.139, 2.41, 0.159, wood);
    annulus(g, 0, 9.767, 1.621, 0.24, 0.073, wood);
    oval(g, 0, 9.767, 1.616, 0.215, 0.215, 0.064, 0xfdd281, ambientMat);
    for (let j = 0; j < 6; j++) {
      const x = side * (10.841 + j * 0.991);
      potOfFlowers(floor, x, 0, 3.222 + 0.158 * cos(j), blossomTone[(j + 3) % 5], 0.862);
    }
  }
  for (let j = 0; j < 16; j++) {
    const ht = 0.298 * j + 0.116,
      z = 0.677 - j * 0.427;
    cube(floor, -1.279, ht / 2, z, 1.898, ht, 0.437, 0xb98659);
    cube(floor, -1.279, ht, z + 0.156, 1.912, 0.061, 0.12, cream);
    for (const s of [-1, 1]) {
      const x = -1.279 + s * 1.166;
      post(floor, x, ht + 0.253, z, 0.055, 0.081, 0.785, cream);
      rod(floor, [x, ht + 0.596, z], [x, ht + 0.894, z - 0.427], 0.047, wood);
      potOfFlowers(floor, x + s * 0.329, ht - 0.144, z, blossomTone[(j + 4) % 5], 0.876);
    }
  }
  for (let n = 0; n < 2; n++) kopitiam(14.302 + 2.41 * n, 0.626, n ? green : 0xbd3820);
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.676;
    potOfFlowers(floor, x, 0.006, 8.277, blossomTone[Math.floor((i + 5) / 3)], 1.23 + 0.278 * cos(0.669 * i));
    potOfFlowers(floor, x, 0.006, 8.913, blossomTone[(i + 6) % 4], 0.92);
  }
  for (let n = 0; n < 3; n++) {
    const a = obj(floor, 12.85, 1.746 + n * 1.631, -2.078);
    shadeArc(a, 0, 0, 1.208 - n * 0.106, 0.227, 0.55, 0x183d39, wood);
  }
  const a = obj(floor, 14.816, 0, 3.422, -0.287);
  cube(a, 0, 0.554, 0, 1.981, 0.638, 0.826, 0x994128);
  for (let i = -1; i < 2; i++) produce(a, i * 0.621, 0.889, 0, 0xed3922);
  for (const s of [-1, 1]) {
    annulus(a, s * 0.671, 0.42, 0.456, 0.386, 0.061, wood);
    for (let i = 0; i < 8; i++)
      rod(
        a,
        [s * 0.671, 0.42, 0.456],
        [s * 0.671 + 0.382 * cos((i * PI) / 4), 0.42 + 0.382 * sin((i * PI) / 4), 0.456],
        0.021,
        cream,
      );
  }
}
function sabahFestival() {
  // Ceremonial sailing boat with coloured bands, a carved bow and hanging pennants.
  for (const s of [-1, 1]) {
    const x = 3.844 * s;
    post(floor, x, 3.44, 0.459, 0.052, 0.109, 7.528, wood);
    pennants(floor, [x, 7.164, 0.459], [s * 14.358, 7.715, 0.261], 1.226, 16);
    for (let j = 0; j < 5; j++) {
      const a = s * (14.876 + 0.459 * j);
      post(floor, a, 0.35, 5.765, 0.244, 0.212, 0.691, 0xc68143, 10);
      for (let m = 0; m < 4; m++)
        post(floor, a, 0.211 * m + 0.049, 5.765, 0.227 + m * 0.012, 0.227 + m * 0.012, 0.051, 0x662b1b);
    }
    for (let j = 0; j < 4; j++) {
      const x = s * (5.991 + j * 2.417);
      post(floor, x, 1.686, -5.32, 0.084, 0.123, 3.914, wood, 8);
      for (let l = 1; l <= 3; l++) cube(floor, x, 0.958 + l * 0.649, -5.318, 2.216, 0.052, 0.091, cream);
    }
  }
  prop(
    6,
    (g) => {
      const outline = [
        [-3.092, 1.42],
        [-2.129, 0.692],
        [1.876, 0.652],
        [3.142, 1.132],
        [2.031, 0.068],
        [-2.076, 0.014],
      ];
      prof(g, outline, -0.444, 0.904, 0xab3124);
      for (const s of [-1, 1]) {
        tube(
          g,
          [
            [-3.097, 1.417, s * 0.486],
            [-2.096, 0.684, s * 0.486],
            [1.886, 0.695, s * 0.486],
            [3.102, 1.132, s * 0.486],
          ],
          0.091,
          gold,
          metals,
        );
        rod(g, [0, 7.898, 0], [s * 2.426, 0.93, 0], 0.022, cream);
      }
      for (let j = -6; j <= 6; j++)
        cube(g, j * 0.314, 0.398, 0.522, 0.192, 0.19, 0.046, j % 2 ? white : gold, normalMat, 0, 0, PI / 4);
      post(g, 0, 4.487, 0, 0.054, 0.11, 8.092, wood);
      const top = 7.937;
      for (const s of [-1, 1]) {
        const corner = s < 0 ? -2.643 : 2.067;
        for (let n = 0; n < 11; n++) {
          const a = n / 11,
            b = (n + 1) / 11;
          const at = (u) => [corner * u, top - 5.931 * u];
          prof(
            g,
            [[s * 0.14, top - 6.736 * a], at(a), at(b), [s * 0.14, top - 6.736 * b]],
            0.021,
            0.045,
            [0xc62f26, 0xf8ae27, white, 0x16806a, 0x234b72][(n + (s < 0 ? 0 : 2)) % 5],
            normalMat,
          );
        }
        rod(g, [0, 1.192, 0.14], [corner, 2.011, 0.112], 0.068, brass);
      }
      prof(
        g,
        [
          [0, 8.436],
          [1.706, 8.169],
          [0, 7.923],
        ],
        0,
        0.045,
        red,
      );
      oval(g, 0, 8.532, 0, 0.134, 0.158, 0.145, gold, metals);
    },
    (g, t) => {
      g.position.set(0.224 * sin(t * 0.582), waterY + 0.127 + 0.061 * sin(t * 1.746), -1.36);
      g.rotation.z = 0.038 * sin(t * 1.305);
      g.rotation.y = 0.093 * sin(0.463 * t);
    },
  );
  for (let s of [-1, 1]) {
    const g = obj(floor, s * 2.08, 0, 2.158, 0.127 * s);
    cube(g, 0, 0.453, 0, 2.095, 0.707, 0.716, wood);
    for (let j = -3; j <= 3; j++) {
      oval(g, j * 0.282, 0.903, 0.1, 0.117, 0.089, 0.319, j % 2 ? 0x8bafba : 0xe5a57b, metals);
      oval(g, j * 0.282 + 0.044, 0.942, 0.348, 0.027, 0.024, 0.029, ink);
    }
    person(s * 1.628, 1.547, 1.163, s > 0);
  }
}
function kelantanFair() {
  // Slow wheel with level hanging cars. Each car pivots independently from the rim.
  const x = 10.17,
    y = 8.063,
    z = -8.254,
    r = 4.163;
  for (const s of [-1, 1]) {
    rod(floor, [x + s * 3.134, 0.2, z + 0.638], [x, y, z + 0.638], 0.182, cream);
    rod(floor, [x + s * 2.85, 0.2, z - 0.638], [x, y, z - 0.638], 0.179, red);
  }
  prop(
    7,
    (g) => {
      for (const a of [r, r - 0.341, 1.134]) annulus(g, 0, 0, 0, a, 0.073, 0xffde76, lamps);
      for (let i = 0; i < 24; i++) {
        const theta = (i * TAU) / 24;
        const xx = r * cos(theta),
          yy = r * sin(theta);
        rod(g, [0, 0, 0], [xx, yy, 0], 0.036, i % 2 ? 0xa5572f : 0xffbd57, i % 2 ? metals : lamps);
        oval(g, xx, yy, 0.078, 0.085, 0.091, 0.063, gold, lamps);
        rod(g, [xx, yy, 0], [(r - 0.38) * cos(theta + 0.255), (r - 0.38) * sin(theta + 0.255), 0], 0.038, white);
      }
      oval(g, 0, 0, 0.319, 0.731, 0.731, 0.241, 0x9c2b11);
      annulus(g, 0, 0, 0.56, 0.44, 0.093, gold, lamps);
    },
    (g, t) => {
      g.position.set(x, y, z);
      g.rotation.z = 0.113 * t;
    },
  );
  for (let i = 0; i < 12; i++)
    prop(
      7,
      (g) => {
        cube(g, 0, -0.714, 0, 1.048, 0.439, 0.864, silk[i % 8]);
        cube(g, 0, -0.33, 0, 0.978, 0.403, 0.749, 0xffc56f, ambientMat);
        cube(g, 0, -0.093, 0, 1.058, 0.118, 0.839, cream);
        for (let j = -1; j < 2; j++) cube(g, j * 0.409, -0.357, 0.402, 0.04, 0.442, 0.061, wood);
      },
      (g, t) => {
        const a = (i * TAU) / 12 + 0.113 * t;
        g.position.set(x + r * cos(a), y + r * sin(a), z + 0.218);
        g.rotation.z = 0.057 * sin(t * 1.473 + i);
      },
    );
  for (let i = -1; i <= 1; i++) {
    stall(i * 2.083, -0.479 + 0.117 * sin(i), [green, red, 0xd58622][i + 1]);
    person(i * 2.078 + 0.543, 0.347, 1.201, i === 0);
  }
  for (const s of [-1, 1]) {
    stall(16.976 * s, 3.548, s === 1 ? green : red);
    for (let j = 0; j < 5; j++) {
      const x = s * (2.064 + 2.903 * j);
      lamp(floor, x, 0, 2.181, 1.583);
      if (j % 2 === 0) person(x + 0.369, 1.758, 1.191, true);
      else potOfFlowers(floor, x + 0.401, 0, 2.162, 0xffad51);
    }
    kopitiam(s * 2.514, 8.071, red, false);
    for (let i = 0; i < 3; i++) person(s * (1.17 + i * 0.565), 8.594 + 0.281 * cos(2 * i), 1.149, i !== 1);
  }
  for (let j = -3; j <= 3; j++) {
    lantern(floor, j * 0.803, 4.025 - 0.272 * cos(j * 0.971), 0.513, 1.12);
  }
  tube(
    floor,
    ab(-3.116, 3.116, 20, (x) => [x, 4.658 - 0.28 * cos(x * 1.137), 0.513]),
    0.027,
    wood,
  );
}
