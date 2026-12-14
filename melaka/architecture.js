// Plot by plot roof lines. Every shop uses the same ground datum, counter height,
// sign band and reserved space for the owner plaque. Above it the buildings diverge.
const frontages = [
  ['terrace', 'deco', 'terrace', 'tower', 'arcade', 'round'],
  ['gable', 'sailLoft', 'round', 'balai', 'sailLoft', 'gable', 'deco'],
  ['rotunda', 'towerGlass', 'gable', 'steps', 'rotunda', 'towerGlass'],
  [],
  ['mill', 'kiln', 'mint', 'shed', 'arcade', 'mill', 'depot'],
  ['chalet', 'conservatory', 'gable', 'lodge', 'chalet', 'lodge', 'conservatory'],
  ['gable', 'longhouse', 'basket', 'balai', 'longhouse', 'shed'],
  ['balai', 'gable', 'bazaar', 'pavilion', 'bazaar', 'longhouse', 'gable', 'pavilion'],
];
const elevations = [
  [5.14, 6.86, 5.96, 7.21, 5.73, 4.76],
  [4.63, 4.16, 5.6, 4.12, 4.95, 4.16, 6.32],
  [6.16, 8.57, 5.25, 6.09, 5.35, 8.26],
  [],
  [4.46, 5.48, 5.32, 4.72, 5.73, 5.51, 4.51],
  [4.3, 4.76, 4.28, 5.17, 4.02, 4.64, 4.49],
  [4.57, 4.09, 4.23, 4.1, 4.73, 4.78],
  [4.38, 4.6, 4.27, 4.55, 4.19, 4.13, 4.97, 4.18],
];
const turquoiseGlow = material({ emissive: 0x25c5eb, emissiveIntensity: 1.21 });
function shadeHood(g, y, tint, z = 0.18) {
  for (let i = -6; i <= 6; i++) {
    const a = i % 2 ? cream : tint;
    cube(g, i * 0.26, y, z + 0.286, 0.267, 0.069, 0.872, a, normalMat, 0.308);
    oval(g, i * 0.26, y - 0.122, z + 0.707, 0.138, 0.129, 0.048, a);
  }
}
function pavilionRoof(g, y, r, h, col, edge = gold) {
  // A flared, four-faced roof, not a cone. Each hip runs to its own gilded finial.
  const a = obj(g, 0, y, -1.62, PI / 4);
  for (let i = 0; i < 5; i++) {
    const w = (u) => r * 1.385 * (1 - 0.829 * u);
    const H = (u) => h * (u * 0.49 + 0.51 * u * u);
    const lo = i / 5,
      hi = (i + 1) / 5;
    post(a, 0, (H(hi) + H(lo)) / 2, 0, w(hi), w(lo), H(hi) - H(lo) + 0.019, col, 4, normalMat, 0);
    post(a, 0, H(lo), 0, w(lo) * 1.018, w(lo) * 1.02, 0.073, i === 0 ? edge : col, 4, metals);
  }
  for (const s of [-1, 1])
    for (const j of [-1, 1])
      tube(
        g,
        ab(0, 1, 12, (u) => [
          s * r * (1 - 0.829 * u),
          y + h * (u * 0.49 + 0.51 * u * u) + 0.04,
          -1.62 + j * r * (1 - 0.829 * u),
        ]),
        0.045,
        edge,
        metals,
      );
  post(g, 0, y + h + 0.231, -1.62, 0.043, 0.274, 0.55, edge, 9, metals);
  oval(g, 0, y + h + 0.548, -1.62, 0.094, 0.121, 0.094, gold, metals);
}
function curvedBay(g, y, h, col, glass = false, porthole = false) {
  // Projecting bow windows with curved mouldings and balcony rails.
  const g2 = obj(g, 0, y, -1.14);
  g2.scale.z = 0.81;
  const rows = h > 2.41 ? 2 : 1;
  for (let i = 0; i <= rows; i++) {
    const bottom = (i * h) / rows;
    post(g2, 0, bottom, 0, 1.837, 1.83, 0.161, col, 32);
    post(g2, 0, bottom + 0.072, 0, 1.855, 1.856, 0.05, gold, 32, metals);
    if (i === rows) continue;
    const ht = h / rows;
    post(g2, 0, bottom + ht / 2, 0, 1.689, 1.689, ht, glass ? 0x204966 : 0x45675e, 32, highGlass);
    for (let n = -5; n <= 5; n++) {
      const a = obj(g2, 0, bottom, 0, n * 0.29);
      cube(a, 0, ht / 2, 1.704, 0.065, ht, 0.11, col, glass ? metals : normalMat);
      if (n % 2 && porthole) annulus(a, 0.23, ht * 0.55, 1.698, 0.145, 0.026, cream, metals);
      if (!glass && n < 5) cube(a, 0.228, ht * 0.6, 1.682, 0.316, ht * 0.54, 0.045, 0xffdc91, ambientMat, 0, 0.142);
    }
    if (!glass) post(g2, 0, bottom + 0.245, 0, 1.765, 1.765, 0.375, col, 32);
  }
}
function storefrontBase(g, d, k, tint, label) {
  const marine = d === 1 || d === 6,
    nightStall = d === 7;
  const frame = d === 2 ? 0xcba565 : nightStall ? 0xa8331b : marine ? 0x784124 : 0x583320;
  if (marine)
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        post(g, s * 1.59, -0.41, -1.04 * i, 0.121, 0.136, 1.95, wood);
        rod(g, [s * 1.62, -0.89, -1.04 * i], [s * 0.87, 0.036, -1.04 * i], 0.049, wood);
      }
  cube(g, 0, 0.08, -1.435, 3.89, 0.232, 4.29, frame);
  cube(g, 0, 1.352, -2.01, 3.777, 2.56, 2.89, tint);
  for (let i = -1; i < 2; i++) {
    cube(
      g,
      i * 1.046,
      1.21,
      -0.508,
      0.935,
      1.98,
      0.132,
      i === 0 ? 0x291d1b : d === 2 ? 0x229bc8 : 0xffb247,
      d === 2 ? highGlass : ambientMat,
    );
    for (let m = -1; m <= 1; m++) cube(g, i * 1.046 + m * 0.262, 1.273, -0.416, 0.037, 2.016, 0.059, frame);
    cube(g, i * 1.046, 1.885, -0.412, 1.034, 0.064, 0.084, frame);
  }
  for (const s of [-1, 1]) {
    pillar(g, s * 1.707, 0.017, 0.342, 2.42, 0.139, frame);
    if (nightStall || d === 6 || d === 0) lantern(g, s * 1.501, 1.901, 0.62, 0.78);
  }
  if (d !== 0 && d !== 4) {
    cube(g, 0, 0.531, 0.002, 3.133, 0.798, 0.892, frame);
    cube(g, 0, 0.923, 0.034, 3.236, 0.138, 1.041, cream);
    for (let n = -6; n <= 6; n++) cube(g, n * 0.234, 0.51, 0.465, 0.027, 0.704, 0.031, gold, metals);
  }
  cube(g, 0, 2.565, -1.52, 3.92, 0.536, 3.97, tint);
  cube(g, 0, 2.208, -1.501, 3.94, 0.103, 4.03, frame);
  cube(g, 0, 2.776, -1.515, 3.953, 0.116, 4.043, cream);
  sign(
    g,
    0,
    2.484,
    0.592,
    2.96,
    0.521,
    label,
    [green, 0x184b5a, 0x112941, red, 0x582d20, 0x563222, 0x1b5050, 0x921d24][d],
  );
  shadow(g, 0, 0.02, 5.23, 2.66);
}
function oldTown(g, shape, h, k, col) {
  const turret = shape === 'tower',
    round = shape === 'round';
  cube(g, 0, (h + 2.79) / 2, -1.941, 3.797, h - 2.79, 3.102, col);
  if (round) {
    curvedBay(g, 2.89, h - 2.89, cream, false, true);
    for (let j = 0; j < 3; j++)
      post(
        g,
        0,
        h + 0.127 + j * 0.164,
        -1.14,
        1.73 - j * 0.118,
        1.736 - j * 0.118,
        0.13,
        j === 1 ? green : white,
        32,
      );
    shadeHood(g, 1.954, k % 2 ? red : green);
    for (let i = -1; i < 2; i++) potOfFlowers(g, i * 0.827, h + 0.546, -0.705, blossomTone[i + 2], 0.741);
  } else if (turret) {
    cube(g, 0, h * 0.5 + 1.432, -0.286, 3.517, h - 2.864, 0.669, col);
    for (const y of [3.25, 5.15]) {
      for (const x of [-1.109, 0, 1.109]) windowBox(g, x, y, 0.137, 0.354, 1.27, 0x215754, 1);
      cube(g, 0, y + 1.69, 0.076, 3.89, 0.159, 0.54, white);
    }
    for (let i of [-1, 1]) cube(g, i * 1.751, h / 2 + 1.445, 0.15, 0.235, h - 2.89, 0.24, cream);
    pavilionRoof(g, h, 1.942, 1.981, 0x1c6559);
    for (let i of [-1, 1]) lantern(g, i * 1.413, h - 0.62, 0.486, 0.93);
  } else {
    cube(g, 0, (h + 2.82) / 2, -0.219, 3.81, h - 2.82, 0.441, col);
    for (let x = -1; x < 2; x++) {
      const corner = x * 1.063;
      cube(g, corner, h * 0.5 + 1.478, 0.067, 0.754, h - 3.666, 0.101, 0x295362, highGlass);
      for (let j = -1; j < 2; j++)
        cube(g, corner + j * 0.224, h * 0.5 + 1.494, 0.133, 0.062, h - 3.779, 0.071, cream);
      cube(g, corner, h * 0.5 + 1.44, 0.201, 0.896, 0.16, 0.371, cream);
    }
    for (let n = -2; n <= 2; n++) {
      const y = h + 0.281 - Math.abs(n) * 0.289;
      cube(g, n * 0.705, y, 0.135, 0.757, 1.093, 0.344, col);
      cube(g, n * 0.705, y + 0.538, 0.165, 0.784, 0.087, 0.429, cream);
      cube(g, n * 0.705, y + 0.138, 0.335, 0.063, 0.642, 0.064, gold, metals);
    }
    for (const s of [-1, 1])
      for (let j = 0; j < 3; j++) cube(g, s * 1.774, h - 0.976 + j * 0.203, 0.248, 0.643, 0.09, 0.101, cream);
    shadeHood(g, 1.986, 0x9d3626);
  }
}

function metropolis(g, shape, h, k) {
  const glass = shape === 'towerGlass',
    round = shape === 'rotunda';
  const trim = k % 2 ? 0xe1bd75 : 0xc6eff3;
  const ice = k % 2 ? lamps : turquoiseGlow;
  if (round) {
    cube(g, 0, h * 0.5 + 1.41, -2.21, 3.751, h - 2.825, 2.61, 0x2b5961, highGlass);
    curvedBay(g, 2.83, h - 2.83, trim, true);
    oval(g, 0, h + 0.05, -1.198, 1.521, 0.963, 1.366, 0x37899f, highGlass);
    for (let j = 0; j < 6; j++) {
      const a = obj(g, 0, h + 0.073, -1.234, (j * PI) / 6);
      tube(
        a,
        ab(0, PI, 16, (u) => [1.533 * cos(u), 0.951 * sin(u), 0]),
        0.032,
        gold,
        metals,
      );
    }
    for (let j = 0; j < 4; j++)
      post(g, 0, h + 0.075 + j * 0.225, -1.191, 1.63 - 0.132 * j, 1.63 - 0.132 * j, 0.063, trim, 24, ice);
    post(g, 0, h + 1.171, -1.25, 0.011, 0.06, 0.68, gold, 8);
  } else {
    const n = glass ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const ht = (h - 2.771) / n;
      const w = glass ? 3.76 : 3.76 - i * 0.539;
      const x = glass ? 0 : (k % 2 ? -1 : 1) * i * 0.215,
        y = 2.777 + ht * i;
      cube(g, x, y + ht * 0.5, -1.744, w, ht, 3.45, glass ? (k % 2 ? 0x2b4a62 : 0x176787) : 0x295367, highGlass);
      for (let q = -3; q <= 3; q++) {
        cube(
          g,
          x + (q * w) / 7,
          y + ht * 0.526,
          0.01,
          w * 0.098,
          ht * 0.74,
          0.089,
          (q + k + i) % 3 ? 0x81cced : 0xffcb77,
          (q + k + i) % 3 ? highGlass : ambientMat,
        );
      }
      cube(g, x, y + ht, -1.742, w + 0.106, 0.1, 3.879, trim, metals);
      cube(g, x, y + ht, 0.222, w + 0.043, 0.049, 0.063, trim, ice);
    }
    if (glass)
      for (let s of [-1, 1]) {
        const x = 1.639 * s,
          ht = h - 2.687 + (k === 1 && s === 1 ? 1.52 : 0.36);
        for (const j of [-1, 1])
          cube(g, x + j * 0.139, 2.709 + ht / 2, 0.187, 0.106, ht, 0.297, trim, j < 0 ? ice : metals);
      }
    cube(g, 0, h + 0.376, -1.604, 1.655, 0.749, 1.734, 0x34546a);
    cube(g, 0, h + 0.765, -1.604, 1.71, 0.068, 1.777, trim, ice);
  }
}
function tinWorks(g, shape, h, k) {
  const workshop = shape === 'mill' || shape === 'kiln';
  const painted = workshop ? 0x9e4c31 : shape === 'mint' ? cream : 0xe2bb82;
  cube(g, 0, (h + 2.8) / 2, -1.71, 3.82, h - 2.8, 3.583, painted);
  for (let j = 0; j < 9 && workshop; j++)
    for (let n = 0; n < 6; n++) {
      const x = -1.746 + n * 0.612 + (j % 2) * 0.22;
      if (rnd() < 0.68)
        cube(g, x, 2.953 + 0.163 * j, 0.101, 0.567, 0.125, 0.044, pick([0xb25133, 0xc17046, 0x823a26]));
    }
  if (shape === 'mint') {
    for (let j = -1; j <= 1; j++) {
      shadeArc(g, j * 1.114, 3.255, 0.19, 0.38, 1.329, green, white);
      pillar(g, j * 1.122 - 0.512, 2.9, 0.35, 2.26, 0.09, cream);
    }
    post(g, 0, h + 0.22, -1.361, 1.447, 1.56, 0.55, white, 24);
    oval(g, 0, h + 0.47, -1.361, 1.448, 1.234, 1.448, 0x236762, metals);
    for (let i = 0; i < 14; i++) {
      const a = (i * TAU) / 14;
      tube(
        g,
        ab(0, PI * 0.5, 9, (u) => [
          cos(a) * 1.454 * cos(u),
          h + 0.461 + 1.274 * sin(u),
          -1.361 + sin(a) * 1.454 * cos(u),
        ]),
        0.031,
        gold,
        metals,
      );
    }
    post(g, 0, h + 1.946, -1.361, 0.024, 0.138, 0.649, gold, 8, metals);
    return;
  }
  for (const x of [-1.161, 0, 1.161]) {
    cube(g, x, h / 2 + 1.48, 0.161, 0.894, h - 3.492, 0.106, 0x334846, highGlass);
    for (let t = -1; t <= 1; t++) cube(g, x + t * 0.265, h / 2 + 1.48, 0.239, 0.044, h - 3.53, 0.063, brass);
    cube(g, x, h / 2 + 1.549, 0.273, 0.923, 0.053, 0.081, cream);
  }
  for (let s of [-1, 1])
    cube(g, s * 1.765, h / 2 + 1.425, 0.116, 0.201, h - 2.78, 0.324, workshop ? 0x672f23 : 0x225353);
  if (workshop) {
    for (let j = -1; j <= 1; j++) {
      const q = obj(g, j * 1.263, h, -1.641);
      prof(
        q,
        [
          [-0.639, 0],
          [0.609, 0],
          [0.609, 1.113],
        ],
        -1.98,
        3.845,
        0xad5534,
      );
      cube(q, 0, 0.613, 0, 1.826, 0.147, 4.181, 0x354749, metals, 0, 0, 0.713);
      cube(q, 0.599, 0.51, 0.047, 0.072, 0.77, 3.74, 0x71ac93, highGlass);
    }
    if (shape === 'kiln' || k === 5) {
      const q = obj(g, k === 5 ? 0.68 : -0.727, h, -2.699);
      const ht = k === 5 ? 2.17 : 3.586;
      post(q, 0, ht * 0.5, 0, 0.31, 0.546, ht, 0x97432e);
      for (const u of [0.46, 0.79, 0.92, 1])
        post(q, 0, u * ht, 0, 0.54 - u * 0.165, 0.54 - u * 0.165, 0.123, 0x4c3931);
      post(q, 0, ht + 0.065, 0, 0.289, 0.289, 0.061, ink);
    }
  } else {
    // A barrel-vaulted rail shed with ironwork and an arched transom.
    prof(
      g,
      [[-1.883, h - 0.033], [1.883, h - 0.033], ...ab(0, PI, 22, (u) => [1.887 * cos(u), h + 1.59 * sin(u)])],
      -3.428,
      3.72,
      0x21484b,
    );
    for (let i = 0; i < 19; i++) {
      const u = (PI * (i + 0.5)) / 19;
      cube(
        g,
        1.919 * cos(u),
        h + 1.629 * sin(u),
        -1.518,
        0.355,
        0.131,
        4.036,
        0x476867,
        metals,
        0,
        0,
        Math.atan2(1.63 * cos(u), -1.924 * sin(u)),
      );
      rod(g, [0, h, 0.335], [1.824 * cos(u), h + 1.554 * sin(u), 0.335], 0.025, cream);
    }
  }
  cube(g, 0, h + 0.026, 0.304, 3.938, 0.132, 0.235, white);
}

function highlandHouse(g, shape, h, k) {
  const lodge = shape === 'lodge';
  const frame = 0x582921;
  const slope = lodge ? 2.36 : 1.64;
  const colour = cream;
  const mat = normalMat;
  cube(g, 0, h / 2 + 1.39, -1.71, 3.862, h - 2.78, 3.56, colour, mat);
  prof(
    g,
    [
      [-1.94, h],
      [0, h + slope],
      [1.94, h],
    ],
    -3.472,
    3.566,
    colour,
    mat,
  );
  for (const side of [-1, 1]) {
    const angle = -side * Math.atan2(slope, 1.94);
    const width = Math.hypot(1.94, slope);

    cube(
      g,
      side * 0.992,
      h + slope / 2,
      -1.608,
      width + 0.338,
      0.164,
      4.289,
      k % 2 ? 0x88422b : 0xaa3f2b,
      mat,
      0,
      0,
      angle,
    );
    for (let n = 0; n <= 10; n++) {
      const z = 0.58 - 0.419 * n;
      rod(
        g,
        [0, h + slope + 0.116, z],
        [side * 2.114, h - 0.059, z],
        n === 0 ? 0.099 : 0.043,
        n === 0 ? frame : 0x682e22,
      );
    }
    cube(g, side * 1.802, (h + 2.819) / 2, 0.169, 0.119, h - 2.819, 0.155, frame);
    for (let i = 0; i < 4; i++) {
      const x = i * 0.435 * side,
        top = h + slope * (1 - abs(x) / 1.95);
      cube(g, x, (top + h) / 2, 0.153, 0.089, top - h, 0.158, frame);
    }
    rod(g, [side * 1.59, h + 0.251, 0.19], [0, h + slope * 0.45, 0.19], 0.063, frame);
  }
  cube(g, 0, h, 0.19, 3.92, 0.142, 0.138, frame);
  const offset = k === 3 ? 1.16 : -1.209;
  cube(g, offset, h + 1.118, -2.213, 0.62, 2.486, 0.644, 0x8e4631);
  cube(g, offset, h + 2.259, -2.213, 0.791, 0.175, 0.754, cream);
  for (let i = -1; i <= 1; i++) windowBox(g, i * 1.095, 3.367, 0.119, 0.309, h - 3.596, green, true);
  if (lodge) {
    cube(g, 0, 3.319, 0.428, 3.616, 0.111, 0.861, frame);
    for (let j = -8; j <= 8; j++) cube(g, j * 0.201, 3.624, 0.811, 0.074, 0.521, 0.068, frame);
    cube(g, 0, 3.917, 0.809, 3.59, 0.086, 0.089, frame);
  } else shadeHood(g, 1.971, 0xa33023);
}
function maritimeHouse(g, shape, h, k, d) {
  const tint = [0x80471e, 0x974d23, 0x195e61, 0xb66332, 0x306959, 0x9d4029, 0x225b49, 0x8a2431][k];
  const woven = d === 6,
    fair = d === 7;
  const thatch = 0xaf7430;
  const col = woven ? thatch : fair ? (k % 2 ? 0xb62e1b : 0x15716d) : 0x17818a;
  cube(g, 0, h * 0.5 + 1.368, -1.842, 3.762, h - 2.732, 3.507, tint);
  for (let i = -9; i <= 9; i++) cube(g, i * 0.19, h * 0.5 + 1.382, -0.041, 0.047, h - 2.764, 0.114, 0x64361c);
  for (let j = -1; j <= 1; j++) {
    cube(g, j * 1.19, (h + 3.156) / 2, 0.077, 0.878, h - 3.266, 0.081, cream, ambientMat);
    for (let a = -2; a <= 2; a++)
      cube(g, j * 1.19 + a * 0.174, (h + 3.156) / 2, 0.136, 0.039, h - 3.211, 0.064, wood);
  }
  for (let s of [-1, 1]) cube(g, s * 1.811, (h + 2.79) / 2, 0.057, 0.134, h - 2.79, 0.145, wood);
  if (shape === 'pavilion' || shape === 'balai') {
    pavilionRoof(g, h, 2.007, 1.076, col);
    cube(g, 0, h + 0.981, -1.607, 2.088, 0.824, 2.086, wood);
    for (let i = -3; i <= 3; i++) cube(g, i * 0.27, h + 1.118, -0.54, 0.189, 0.412, 0.059, 0xffcf58, ambientMat);
    pavilionRoof(g, h + 1.403, 1.482, 1.179, col);
    for (const s of [-1, 1])
      for (const r of [-1, 1])
        tube(
          g,
          ab(0, 1, 12, (u) => [
            s * (1.298 + 0.699 * u),
            h + 0.253 + 0.612 * u ** 4,
            -1.62 + r * (1.29 + 0.717 * u),
          ]),
          0.076,
          gold,
          metals,
        );
  } else if (shape === 'basket' || shape === 'bazaar') {
    const tone = fair ? 0x9d2931 : 0xbf873b;
    for (let j = 0; j < 16; j++) {
      const angle = (j * PI) / 8;
      const a = obj(g, 0, h, -1.322, angle);
      const cloth = j % 2 ? (fair ? 0xffcc70 : 0xdfac6b) : tone;
      const b = obj(a);
      b.rotation.y = PI / 16;
      for (let i = 0; i < 5; i++) {
        const u = i / 5,
          v = (i + 1) / 5;
        const height = (u) => 1.783 * (1 - u) ** 2;
        const r = (u) => 0.109 + 1.848 * u;
        cube(
          b,
          0,
          (height(u) + height(v)) / 2,
          (r(u) + r(v)) / 2,
          0.405 * r(v),
          0.103,
          Math.hypot(height(v) - height(u), r(u) - r(v)) + 0.047,
          cloth,
          normalMat,
          Math.atan2(height(u) - height(v), r(v) - r(u)),
        );
      }
      oval(b, 0, -0.074, 1.834, 0.381, 0.184, 0.159, cloth);
    }
    post(g, 0, h + 1.863, -1.322, 0.036, 0.172, 0.816, gold, 10, metals);
  } else {
    // Ridge runs along the shopfront. Split timber, woven reed and folded metal.
    const folded = shape === 'shed',
      loft = shape === 'sailLoft';
    const ht = folded ? 1.06 : loft ? 1.687 : 1.452;
    for (const s of [-1, 1]) {
      const z = -1.56 + s * 1.029;
      cube(
        g,
        0,
        h + 0.5 * ht,
        z,
        4.027,
        0.169,
        Math.hypot(ht, 2.11),
        folded ? 0x4d7d79 : col,
        normalMat,
        s * Math.atan2(ht, 2.055),
      );
      for (let i = -17; i <= 17; i++)
        rod(
          g,
          [i * 0.117, h + ht + 0.076, -1.56],
          [i * 0.117, h + 0.064 - 0.082 * rnd(), -1.56 + s * 2.19],
          woven && !folded ? 0.063 : 0.032,
          woven && !folded ? pick([0xb57a2d, 0xe4ab65, 0x7c4f22]) : gold,
        );
      if (!folded)
        for (const q of [-1, 1])
          rod(
            g,
            [s * 1.97, h + ht - 0.52, -1.56 + q * 0.521],
            [s * 1.97, h + ht + 0.545, -1.56 - q * 0.464],
            0.065,
            cream,
          );
    }
    if (loft || woven)
      for (let j = -7; j <= 7; j++) {
        const w = j * 0.251;
        prof(
          g,
          [
            [w - 0.12, h],
            [w + 0.12, h],
            [w, h - 0.268],
          ],
          0.528,
          0.044,
          woven ? 0xe6ba75 : cream,
        );
      }
  }
  if (fair) for (let n = -2; n <= 2; n++) lantern(g, n * 0.737, h - 0.403, 0.666, 0.72);
}
function buildFront(d, k, pair, info) {
  const { x, z, ang, scaleX, h, property } = info,
    shape = frontages[d][k];
  if (shape === 'terrace' || shape === 'arcade') {
    shop(floor, x, z, ang, k, 3.892, false, false, pair.facade, d === 4 ? 0xffe6ae : cladding[k % 6], scaleX);
  } else if (shape === 'gable') veranda(d, k, x, z, ang, property.name, scaleX, h);
  else {
    const g = obj(floor, x, 0, z, ang);
    g.scale.x = scaleX;
    const tint =
      d === 0
        ? [0, 0x5ab9b4, 0, 0x246182, 0, 0xffcd81][k]
        : d === 1
          ? 0xe9cb8f
          : d === 2
            ? 0x214758
            : d === 4
              ? 0x9e4c31
              : d === 5
                ? cream
                : wood;
    storefrontBase(g, d, k, tint, property.name);
    if (['round', 'tower', 'deco'].includes(shape)) oldTown(g, shape, h, k, tint);
    else if (d === 2) metropolis(g, shape, h, k);
    else if (d === 4) tinWorks(g, shape, h, k);
    else if (shape === 'conservatory') orangery(g, h, k);
    else if (d === 5) highlandHouse(g, shape, h, k);
    else maritimeHouse(g, shape, h, k, d);
  }
  districtWares(d, k, x, z, ang, h, scaleX, shape);
}

// Glasshouse with a vaulted iron frame and planters inside, distinct from the steep half-timbered inns.
function orangery(g, h, k) {
  cube(g, 0, (h + 2.79) / 2, -1.673, 3.77, h - 2.791, 3.696, 0x5bb899, highGlass);
  const frame = k === 1 ? cream : 0x18635e;
  for (let n = -4; n <= 4; n++) {
    const x = n * 0.431;
    cube(g, x, (h + 2.75) / 2, 0.241, 0.058, h - 2.75, 0.122, frame);
    potOfFlowers(g, x, 3.251, 0.406, blossomTone[(n + 4) % 5], 0.682);
  }
  for (let a of [h, 3.312, h - 0.21]) cube(g, 0, a, 0.248, 3.881, 0.075, 0.134, frame);
  const arch = (u) => [1.935 * cos(u), h + 1.389 * sin(u)];
  const shape = ab(0, PI, 24, arch);
  prof(g, shape, -3.542, 3.811, 0x3f918d, highGlass);
  for (let n = 0; n < 9; n++) {
    const z = 0.337 - 0.468 * n;
    tube(
      g,
      shape.map(([x, y]) => [x, y + 0.056, z]),
      0.043,
      frame,
    );
    const [x, y] = arch((PI * (n + 1)) / 10);
    rod(g, [0, h, 0.322], [x, y, 0.322], 0.028, frame);
    rod(g, [x, y + 0.061, -3.483], [x, y + 0.061, 0.337], 0.042, cream);
  }
  annulus(g, 0, h + 0.036, 0.35, 0.463, 0.065, brass, metals, PI);
  if (k !== 1) shadeHood(g, 1.946, green);
}
// Preserve the original silhouette after expansion. The second upgrade is a
// working rooftop feature, with its own trade colour and twin gold stars.
function roofTrade(unit, idx, h) {
  const d = districtOf(idx),
    k = addresses.get(idx).position;
  const col = [red, 0x16695c, 0x245d7e, 0x965129, 0x64372b, 0x79332b, 0x038578, 0xa53029][d];
  const y = h + (d === 5 ? 2.12 : d === 2 ? 1.353 : 1.613);
  if (d === 2) {
    post(unit, 0, y - 0.23, -1.33, 0.689, 0.898, 1.532, 0x316182, 16, highGlass);
    for (let n = 0; n < 4; n++)
      post(unit, 0, y - 0.572 + n * 0.339, -1.33, 0.863, 0.869, 0.093, white, 16, turquoiseGlow);
    post(unit, 0, y + 1.193, -1.33, 0.027, 0.157, 1.547, cream, 8, metals);
    oval(unit, 0, y + 2.019, -1.33, 0.125, 0.117, 0.124, gold, lamps);
  } else if (d === 4) {
    const a = obj(unit, k % 2 ? -0.659 : 0.64, y - 0.675, -1.026);
    for (const s of [-1, 1]) post(a, s * 0.488, 0, 0, 0.082, 0.084, 1.992, iron);
    post(a, 0, 0.692, 0, 0.862, 0.816, 1.456, wood, 14);
    for (let n = 0; n < 3; n++) post(a, 0, 0.176 + n * 0.539, 0, 0.879, 0.861, 0.106, brass, 14, metals);
    post(a, 0, 1.736, 0, 0.06, 1.002, 0.627, 0x356b65, 14);
  } else if (d === 0 || d === 5) {
    const a = obj(unit, 0, y, -1.327);
    cube(a, 0, -0.43, 0, 1.432, 2.34, 1.446, cream);
    annulus(a, 0, 0.007, 0.742, 0.419, 0.076, col, metals);
    for (const [x, b] of [
      [0.201, 0.059],
      [0, 0.347],
    ])
      rod(a, [0, 0, 0.784], [x, b, 0.784], 0.042, wood);
    const cap = obj(a, 0, 0, 1.62);
    pavilionRoof(cap, 0.647, 1.064, 1.143, col);
  } else {
    for (const s of [-1, 1]) {
      post(unit, s * 1.453, h + 1.088, -0.53, 0.042, 0.053, 2.192, brass, 9, metals);
      for (let j = 0; j < 3; j++) lantern(unit, s * 1.451, h + 0.52 + j * 0.544, -0.53, 0.678);
      oval(unit, s * 1.453, h + 2.219, -0.53, 0.116, 0.126, 0.118, gold, metals);
    }
    const cap = obj(unit, 0, y - 0.292, 0.314);
    pavilionRoof(cap, 0, 1.284, 1.168, col);
  }
}
