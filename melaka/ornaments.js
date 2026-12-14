const palms = [0x214723, 0x3e651d, 0x5f8422, 0x708728, 0x244a22, 0x23401f, 0x73832a];
const leafMat = material({ side: T.DoubleSide, roughness: 0.59 });
// Fine shopfront joinery, porcelain vessels and shelves in the five-foot ways.
const glaze = material({ metalness: 0.13, roughness: 0.21 });
const pots = [0x225761, 0x93311d, 0x1f3449, 0xe8b463, 0xf6c87f, 0xffebcc];
function jar(g, x, y, z, h, t) {
  post(g, x, y + h * 0.5, z, h * 0.305, h * 0.24, h * 0.73, t, 9, glaze);
  post(g, x, y + h * 0.86, z, h * 0.16, h * 0.296, h * 0.198, t, 9, glaze);
  post(g, x, y + h * 0.982, z, h * 0.176, h * 0.176, h * 0.075, gold, 9, metals);
  post(g, x, y + h * 0.087, z, h * 0.238, h * 0.222, h * 0.175, t, 9, glaze);
  post(g, x, y + h * 0.546, z, h * 0.285, h * 0.285, h * 0.1, white, 9);
}
function shopInlay(g, w, k, dutch, shut, h) {
  const dark = dutch ? 0x551d15 : [0x24544d, 0x72371a, 0x163d5d, 0x6a231b, 0x23493a][k % 5];
  for (let s of [-1, 1]) {
    let wx = w * 0.25 * s;
    if (s === (k % 2 === 0 ? -1 : 1)) {
      for (let a of [-1, 1]) {
        const upright = obj(g, wx + a * w * 0.092, 0.197, -0.862, a * 0.118);
        cube(upright, 0, 0.928, 0, 0.69, 1.874, 0.066, dark);
        for (let i of [-1, 1]) cube(upright, i * 0.272, 0.894, 0.044, 0.033, 1.71, 0.037, brass, metals);
        for (let l of [0.152, 0.716, 1.682]) cube(upright, 0, l, 0.043, 0.587, 0.041, 0.053, brass, metals);
        cube(upright, 0, 1.196, 0.045, 0.465, 0.828, 0.025, 0x73321b, ambientMat);
        for (let j of [-1, 0, 1]) {
          cube(upright, 0.133 * j, 1.198, 0.077, 0.031, 0.913, 0.023, deep);
          cube(upright, 0, 1.21 + j * 0.273, 0.077, 0.51, 0.03, 0.025, wood);
        }
        oval(upright, -a * 0.199, 0.602, 0.096, 0.041, 0.048, 0.04, gold, metals);
      }
    } else {
      cube(g, wx, 0.554, -0.637, 1.564, 0.684, 0.616, dark);
      for (let i of [-1, 0, 1]) {
        cube(g, wx + 0.491 * i, 0.538, -0.303, 0.407, 0.477, 0.048, wood);
        cube(g, wx + 0.491 * i, 0.538, -0.265, 0.348, 0.408, 0.034, dark);
        oval(g, wx + 0.491 * i, 0.676, -0.235, 0.032, 0.029, 0.031, gold, metals);
      }
      for (let j = 0; j < 3; j++) {
        let y = 0.885 + 0.397 * j;
        cube(g, wx, y, -0.639, 1.615, 0.041, j ? 0.364 : 0.775, brass, metals);
        for (let i = 0; i < 6; i++)
          jar(g, wx + (i - 2.5) * 0.245, y + 0.029, -0.649, 0.198 + 0.137 * rnd(), pick(pots));
      }
    }
    // Gold florettes and tiled door jambs
    for (let i of [-1, 1]) {
      let x = wx + s * 0.662;
      cube(g, x, 0.938, -0.77, 0.052, 1.573, 0.055, brass, metals);
    }
  }
  for (let s of [-1, 1]) {
    const x = s * (w / 2 - 0.112);
    for (let y of [2.06, 2.312, h - 0.43]) {
      cube(g, x, y, 0.193, 0.13, 0.13, 0.041, brass, metals, 0, 0, 0.785);
    }
    for (let b = 0; b < 4; b++)
      cube(g, x + (b - 1.5) * 0.044, h * 0.5 + 1.24, 0.143, 0.023, h - 3.585, 0.071, cream);
  }
  const rows = dutch ? 2 : 3;
  for (let j = 0; j < rows; j++) {
    let x = ((j - (rows - 1) * 0.5) * w) / (rows + 0.54),
      r = (w / (rows + 0.55)) * 0.357;
    const n = h - 3.24;
    for (let s of [-1, 1]) {
      cube(g, x + s * (r + 0.099), 3.331 + n * 0.32, 0.136, 0.051, n * 0.73, 0.086, cream);
      cube(g, x + s * r * 0.744, 3.331 + n * 0.32, 0.232, 0.033, n * 0.62, 0.024, dark);
      for (let y of [3.49, h - 0.967]) cube(g, x + s * (r + 0.102), y, 0.149, 0.105, 0.084, 0.113, white);
    }
    cube(g, x, 3.289, 0.221, 2 * r + 0.36, 0.06, 0.311, white);
    if ((j + k) % 3 === 1) {
      let p = obj(g, x, 3.36, 0.296);
      let a = r * 1.997;
      cube(p, 0, 0.041, 0, a, 0.115, 0.26, dark);
      for (let j = 0; j < 11; j++) {
        const X = a * (j / 10 - 0.5);
        part(p, leafBall, pick(palms), X, 0.124, 0, 0.063, 0.127, 0.079, 0, 0, rnd() * 2, leafMat);
        for (let b = 0; b < 2; b++)
          part(
            p,
            leafBall,
            pick([0xc23a27, 0xfa8774, 0xf4bb6b]),
            X + 0.08 * rnd(),
            0.14 + 0.102 * rnd(),
            0.063,
            0.041,
            0.044,
            0.047,
            0,
            0,
            0,
            leafMat,
          );
      }
    }
  }
  if (!dutch) {
    for (let i = -1; i <= 1; i += 2) {
      let p = obj(g, i * 1.043, 0.27, -0.032);
      if ((k + i) % 2 === 0) {
        jar(p, 0, 0, 0, 0.53, 0x226572);
        jar(p, 0.311, 0, 0.07, 0.339, 0xbc6c31);
      } else {
        cube(p, 0, 0.312, 0, 0.48, 0.619, 0.3, wood);
        cube(p, 0, 0.365, 0.166, 0.396, 0.454, 0.036, deep);
        for (let j = 0; j < 5; j++)
          cube(p, 0, 0.512 - j * 0.074, 0.193, 0.198 + rnd() * 0.088, 0.013, 0.014, cream);
      }
    }
  }
}
function towerInlay(g) {
  for (let a = 0; a < 4; a++) {
    const f = obj(g, 0, 0, 0, (a * PI) / 2);
    for (let s of [-1, 1]) {
      let p = obj(f, 0.236 * s, 0.538, 1.056);
      cube(p, 0, 0.782, 0, 0.447, 1.551, 0.041, 0x482517);
      for (let j of [0, 1]) {
        cube(p, 0, 0.419 + j * 0.719, 0.031, 0.329, 0.617, 0.062, brass);
        cube(p, 0, 0.419 + j * 0.719, 0.068, 0.282, 0.56, 0.042, 0x572218);
      }
      oval(p, -s * 0.137, 0.805, 0.089, 0.054, 0.053, 0.047, gold, metals);
    }
    for (let i = 0; i < 9; i++) {
      let u = (i * PI) / 8;
      rod(f, [0, 2.092, 1.086], [cos(u) * 0.47, 2.089 + sin(u) * 0.47, 1.089], 0.022, gold, metals);
    }
    for (let i of [-1, 1]) {
      for (let y of [1.232, 1.847, 2.297, 2.902]) cube(f, i * 0.866, y, 0.969, 0.132, 0.154, 0.091, cream);
      for (let y of [5.02, 6.469]) cube(f, i * 0.622, y, 0.996, 0.166, 0.166, 0.076, brass, metals, 0, 0, PI / 4);
    }
  }
}
