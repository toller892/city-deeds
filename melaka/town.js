const shopfronts = new Map();
const tileMat = material({
  map: tex(768, 96, (g, w, h) => {
    g.fillStyle = '#164363';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      g.save();
      g.translate(i * 96 + 48, 48);
      g.strokeStyle = '#eebf6c';
      g.lineWidth = 3;
      g.strokeRect(-47, -47, 94, 94);
      g.rotate(PI / 4);
      g.fillStyle = '#fff4d7';
      g.fillRect(-32, -32, 64, 64);
      for (let j = 0; j < 8; j++) {
        g.rotate(PI / 4);
        g.fillStyle = j % 2 ? '#178283' : '#ce542e';
        g.beginPath();
        g.ellipse(0, 18, 6, 13, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#eec462';
        g.fillRect(-3, 37, 6, 6);
      }
      g.restore();
    }
  }),
});
function sign(g, x, y, z, w, h, s, col = green) {
  let m = get('name' + s, () =>
    material({
      map: tex(512, 112, (a, W, H) => {
        a.fillStyle = '#' + col.toString(16).padStart(6, '0');
        a.fillRect(0, 0, W, H);
        a.strokeStyle = '#f4c172';
        a.lineWidth = 4;
        a.strokeRect(5, 5, W - 10, H - 10);
        a.font = 'bold 68px "Songti SC",serif';
        a.fillStyle = '#ffdd94';
        a.textAlign = 'center';
        a.textBaseline = 'middle';
        a.fillText(s, W / 2, H / 2 + 3, W - 40);
      }),
    }),
  );
  cube(g, x, y, z, w + 0.07, h + 0.055, 0.1, brass, metals);
  panel(g, x, y, z + 0.053, w, h, m);
}
function pillar(g, x, y, z, h, r, col = white) {
  post(g, x, y + h * 0.5, z, r * 0.74, r, h, col, 10);
  for (const [q, w, a] of [
    [0.07, 1.44, 0.14],
    [0.19, 1.22, 0.13],
    [0.31, 1.1, 0.05],
    [h - 0.24, 1.16, 0.074],
    [h - 0.145, 1.3, 0.12],
    [h - 0.056, 1.5, 0.107],
  ])
    cube(g, x, y + q, z, r * w * 1.84, a, r * w * 1.84, col);
  for (const j of [0.38, h - 0.3]) post(g, x, y + j, z, r * 1.08, r * 1.1, 0.055, gold, 12, metals);
}
function shadeArc(g, x, y, z, r, h, col, trim = cream) {
  cube(g, x, y + h / 2, z, 2 * r, h, 0.12, col);
  part(
    g,
    get('disc', () => new T.CircleGeometry(1, 32)),
    col,
    x,
    y + h,
    z + 0.061,
    r,
    r,
    1,
  );
  annulus(g, x, y + h, z + 0.094, r, 0.048, trim, normalMat, PI);
  for (let a of [-1, 1]) cube(g, x + a * r, y + h * 0.5, z + 0.082, 0.1, h, 0.13, trim);
}
function gateway(g, x, y, z, r, h, w, t) {
  const pts = [
    [x - w, y + h + r + 0.21],
    [x - w, y + h],
    ...ab(PI, 0, 18, (a) => [x + r * cos(a), y + h + r * sin(a)]),
    [x + w, y + h],
    [x + w, y + h + r + 0.21],
  ];
  prof(g, pts, z - 0.17, 0.23, t);
  annulus(g, x, y + h, z + 0.083, r, 0.078, white, normalMat, PI);
  annulus(g, x, y + h, z + 0.11, r + 0.1, 0.022, gold, metals, PI);
  cube(g, x, y + h + r + 0.019, z + 0.11, 0.16, 0.255, 0.135, white);
}
function lantern(g, x, y, z, k = 1) {
  rod(g, [x, y + 0.32 * k, z], [x, y + 0.65 * k, z], 0.015 * k, ink);
  oval(g, x, y, z, 0.27 * k, 0.307 * k, 0.27 * k, 0xed3514, ambientMat);
  for (let i = -1; i <= 1; i += 2)
    post(g, x, y + i * 0.275 * k, z, 0.14 * k, 0.14 * k, 0.078 * k, gold, 10, metals);
  post(g, x, y - 0.422 * k, z, 0.024 * k, 0.056 * k, 0.24 * k, 0xf98628, 6, ambientMat);
  for (let i = -2; i < 3; i++)
    annulus(
      g,
      x,
      y + i * 0.09 * k,
      z,
      k * sqrt(0.27 ** 2 - (i * 0.077) ** 2),
      0.009,
      0xb63216,
      normalMat,
      TAU,
      PI / 2,
    );
  glow(g, x, y, z, 0.7 * k);
}
function windowBox(g, x, y, z, r, h, shut, style) {
  shadeArc(g, x, y, z, r, h, ink);
  part(
    g,
    get('halfRound', () => new T.CircleGeometry(1, 18, 0, PI)),
    style ? 0xcc773e : 0x326069,
    x,
    y + h,
    z + 0.067,
    r * 0.89,
    r * 0.89,
    1,
    0,
    0,
    0,
    style ? ambientMat : reflective,
  );
  for (let j = 1; j <= 5; j++) {
    let a = (PI * j) / 6;
    rod(g, [x, y + h, z + 0.09], [x + cos(a) * r, y + h + sin(a) * r, z + 0.09], 0.014, white);
  }
  for (let s of [-1, 1]) {
    let X = x + s * r * 0.468,
      Z = z + 0.107;
    cube(g, X, y + h * 0.5, Z, r * 0.87, h - 0.055, 0.075, shut);
    for (let j = 0; j < 10; j++)
      cube(g, X, y + 0.12 + (j * (h - 0.22)) / 9, Z + 0.047, r * 0.69, 0.056, 0.048, shut, normalMat, -0.37);
    cube(g, X, y + 0.21, Z + 0.04, r * 0.74, 0.242, 0.048, shut);
    cube(g, X - s * 0.1, y + 0.42, Z + 0.09, 0.044, 0.075, 0.05, gold, metals);
  }
  for (let yy of [y - 0.036, y + h]) cube(g, x, yy, z + 0.116, r * 2 + 0.22, 0.109, 0.228, white);
  for (let i = 0; i < 4; i++)
    cube(g, x - r + 0.12 + (i * (2 * r - 0.24)) / 3, y - 0.159, z + 0.108, 0.055, 0.14, 0.127, cream);
  cube(g, x, y - 0.251, z + 0.11, r * 2 + 0.1, 0.05, 0.17, white);
}
function roof(g, w, z, y, d, high, pal) {
  const angle = Math.atan2(high, d),
    len = Math.hypot(d, high),
    t = pal[1];
  for (let s of [1, -1]) {
    let roof = obj(g, 0, y, z, s < 0 ? PI : 0);
    cube(roof, 0, high * 0.5, d * 0.5, w, 0.17, len, pal[0], normalMat, angle);
    const stripes = Math.round(w / 0.145);
    for (let i = 0; i <= stripes; i++) {
      let x = w * (i / stripes - 0.5);
      rod(roof, [x, high + 0.086, 0.01], [x, 0.09, d + 0.028], 0.063, pick(pal), normalMat, 7);
    }
    for (let i = 0; i <= 12; i++)
      cube(roof, 0, high * (i / 12) + 0.121, d * (1 - i / 12), w, 0.026, 0.049, pick(pal), normalMat, angle);
    cube(roof, 0, -0.03, d, w, 0.17, 0.148, pal[0]);
    cube(roof, 0, -0.126, d, w, 0.06, 0.12, gold, metals);
  }
  rod(g, [-w * 0.51, y + high + 0.164, z], [w * 0.51, y + high + 0.164, z], 0.124, t, normalMat, 10);
  for (let s of [-1, 1]) {
    const bay = obj(g, s * (w * 0.5 - 0.13), y, z, (s * PI) / 2);
    prof(
      bay,
      [
        [-d, 0],
        [d, 0],
        [0, high],
      ],
      -0.084,
      0.132,
      cream,
    );
    tube(
      bay,
      [
        [-d - 0.02, 0.18, 0],
        [0, high + 0.16, 0],
        [d + 0.02, 0.18, 0],
      ],
      0.096,
      white,
    );
  }
}
const tiles = [0x7b301d, 0xb14d29, 0x983618, 0xd06a34, 0x993d26],
  blueTiles = [0x213540, 0x345451, 0x486968, 0x293d48];
const colours = [0x63b8a6, 0xf6bf68, 0x245b97, 0xe96952, 0x438971, 0xf5d5a6];
function shop(parent, x, z, ang, k, w = 3.85, dutch = false, back = false, slot = null, tint = null, scaleX = 1) {
  const g = obj(parent, x, 0, z, ang),
    t = tint ?? (dutch ? pick([0xb43320, 0xa83721, 0xcd4429]) : colours[k % 6]),
    wooden = pick([0x672b20, 0x245955, 0x21554d, 0x673921]),
    h = (back ? 4.19 : 5.08) + [0.06, 0.51, 0.88, 0.34, 0.65, 0.03][k % 6],
    span = w / 2;
  g.scale.x = scaleX;
  const base = 2.51,
    cap = base + 0.79;
  cube(g, 0, h / 2, -2.6, w - 0.01, h, 3.06, t);
  cube(g, 0, (h + base) / 2, -0.56, w - 0.01, h - base, 1.17, t);
  cube(g, 0, 0.13, -0.55, w, 0.26, 1.39, 0x876648);
  for (let sid of [-1, 1]) {
    cube(g, sid * (span - 0.09), 1.34, -0.56, 0.15, 2.5, 1.21, t);
    for (let dz of [-1.44, -2.67, -3.65]) {
      let win = obj(g, sid * span, 0, dz, (sid * PI) / 2);
      if (!back) {
        windowBox(win, 0, h - 1.91, 0, 0.29, 1.19, wooden, false);
        cube(win, 0, 1.18, 0, 0.56, 1.65, 0.13, wooden);
      }
    }
    cube(g, sid * (span - 0.135), 0.5, 0.1, 0.24, 0.84, 0.27, cream);
    cube(g, sid * (span - 0.118), (h + base) / 2, 0.056, 0.208, h - base, 0.148, white);
  }
  for (let i of [-1, 1]) {
    const wx = i * w * 0.25;
    gateway(g, wx, 0, 0.056, w * 0.207, 1.5, w * 0.25, t);
    cube(g, wx, 1.12, -1.01, w * 0.39, 2.12, 0.13, 0x44251d);
    for (let j = 0; j < 5; j++) {
      const x = wx + w * (j - 2) * 0.071;
      cube(g, x, 1.42, -0.93, w * 0.063, 1.28, 0.059, (k + j) % 3 ? 0xd38746 : 0xffba60, ambientMat);
      for (let b = 0; b < 3; b++) cube(g, x, 1.2 + b * 0.31, -0.89, w * 0.066, 0.04, 0.045, wood);
    }
    cube(g, wx, 2.115, -0.99, w * 0.42, 0.073, 0.22, gold, metals);
    glow(g, wx, 1.45, -0.55, 0.82);
  }
  for (let i of [-1, 0, 1]) pillar(g, i * (span - 0.111), 0.16, 0.054, 1.4, 0.146);
  for (let [y, a, b, tint] of [
    [0.15, 0.29, 0.13, 0x6e5240],
    [2.54, 0.22, 0.24, white],
    [2.69, 0.06, 0.3, cream],
    [2.76, 0.08, 0.19, white],
    [h - 0.16, 0.1, 0.22, white],
    [h - 0.025, 0.13, 0.32, cream],
    [h + 0.117, 0.16, 0.44, white],
  ])
    cube(g, 0, y, 0.068, w + 0.04, a, b, tint);
  if (!dutch) panel(g, 0, 2.966, 0.056, w - 0.4, 0.326, tileMat);
  const rows = dutch ? 2 : 3;
  for (let j = 0; j < rows; j++) {
    const xx = ((j - (rows - 1) * 0.5) * w) / (rows + 0.54);
    windowBox(g, xx, cap + 0.047, 0.04, (w / (rows + 0.55)) * 0.357, h - cap - 0.73, wooden, (k + j) % 2);
  }
  if (!back) for (let j = 0; j < 11; j++) cube(g, (j - 5) * w * 0.084, h - 0.24, 0.14, 0.088, 0.138, 0.18, white);
  roof(g, w + 0.06, -2.02, h + 0.25, 2.28, dutch ? 1.47 : 1.15, k === 2 && !dutch ? blueTiles : tiles);
  if (dutch || k % 2 === 0) {
    const bw = span * (dutch ? 0.84 : 0.67);
    let hi = k % 3 === 0 ? 1.04 : 1.37;
    let edge = ab(-1, 1, 28, (u) => [
      bw * u,
      h + 0.26 + hi * (0.4 * (1 - abs(u)) + 0.55 * (1 + cos(PI * u)) * 0.5 + 0.13 * cos(3 * PI * u)),
    ]);
    prof(g, [[-bw, h + 0.18], [bw, h + 0.18], ...edge.slice().reverse()], -0.23, 0.36, t);
    tube(
      g,
      edge.map(([x, y]) => [x, y, 0.17]),
      0.071,
      white,
    );
    annulus(g, 0, h + 0.655, 0.163, 0.195, 0.04, cream);
    oval(g, 0, h + 0.655, 0.156, 0.165, 0.165, 0.04, dutch ? ink : gold, metals);
    for (let a of [-1, 1]) post(g, a * bw, h + 0.48, 0.085, 0.036, 0.092, 0.37, white);
  }
  if (!back) {
    const facade = slot ?? (dutch ? 'west' : 'east') + k;
    const property = CityWorld.tiles.find((t) => t.facade === facade);
    if (property) shopfronts.set(facade, { g, w, h, x, z, ang, property, scaleX });
    sign(
      g,
      0,
      2.447,
      0.314,
      voyage ? 2.76 : 1.83,
      voyage ? 0.47 : 0.385,
      property?.name ||
        (dutch
          ? ['红屋会馆', '香料局', '南洋驿站', '古城茶馆'][k]
          : ['海峡行', '金香铺', '蓝花坊', '南洋栈', '榕城号'][k]),
      dutch ? 0x5a2525 : k % 2 ? 0x7b2619 : green,
    );
    if (!dutch || k % 2) for (let s of [-1, 1]) lantern(g, s * (span - 0.315), 1.932, 0.437, 0.82);
    shadow(g, 0, 0.31, w * 1.5, 1.7);
  }
  if (!back) shopInlay(g, w, k, dutch, wooden, h);
  return g;
}
function spire(g, y, r, h) {
  const ps = [
    [0, 1],
    [0.02, 1.11],
    [0.12, 0.81],
    [0.24, 0.61],
    [0.48, 0.405],
    [0.71, 0.32],
    [0.87, 0.18],
    [1, 0.027],
  ];
  for (let i = 1; i < ps.length; i++) {
    let [a, b] = ps[i - 1],
      [d, e] = ps[i];
    post(g, 0, y + ((a + d) * h) / 2, 0, r * e, r * b, (d - a) * h, 0x25393a, 8, reflective, PI / 8);
  }
  for (let j = 0; j < 8; j++) {
    let a = (TAU * (j + 0.5)) / 8;
    tube(
      g,
      ps.map(([dy, x]) => [cos(a) * r * x, y + dy * h, sin(a) * r * x]),
      0.027,
      gold,
      metals,
    );
  }
  for (const [hh, rr] of [
    [0.03, 1.107],
    [0.74, 0.337],
    [1, 0.123],
  ])
    post(g, 0, y + h * hh, 0, r * rr, r * rr, 0.071, gold, 8, metals, PI / 8);
  oval(g, 0, y + h + 0.146, 0, 0.123, 0.155, 0.123, gold, metals);
  post(g, 0, y + h + 0.428, 0, 0.012, 0.049, 0.51, gold, 8, metals);
}
const dial = material({
  map: tex(512, 512, (g, w, h) => {
    g.translate(256, 256);
    g.fillStyle = '#fff3c9';
    g.fillRect(-256, -256, 512, 512);
    g.strokeStyle = '#392316';
    g.fillStyle = '#38231b';
    for (let i = 0; i < 60; i++) {
      g.rotate(PI / 30);
      g.fillRect(-2, -241, 4, i % 5 ? 9 : 19);
    }
    g.font = '600 49px Georgia,serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) g.fillText(i + '', Math.sin((i * PI) / 6) * 184, -Math.cos((i * PI) / 6) * 184);
    for (const a of [-1.05, 1.05]) {
      g.save();
      g.rotate(a);
      g.beginPath();
      g.moveTo(0, a < 0 ? -115 : -163);
      g.lineTo(13, -54);
      g.lineTo(0, 32);
      g.lineTo(-13, -54);
      g.fill();
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, 14, 0, TAU);
    g.fill();
  }),
  emissive: 0x553511,
  emissiveIntensity: 0.6,
});
function tower(x, z) {
  const g = obj(floor, x, 0.008, z, 0.25);
  shadow(g, 0, 0, 5, 5);
  cube(g, 0, 3.46, 0, 1.88, 6.92, 1.88, white);
  for (const [y, w, h, t] of [
    [0.142, 2.68, 0.288, 0x947052],
    [0.339, 2.48, 0.149, cream],
    [0.57, 2.25, 0.3, white],
    [0.874, 2.18, 0.08, gold],
    [3.08, 2.11, 0.17, cream],
    [3.23, 2.16, 0.113, white],
    [3.34, 2, 0.054, gold],
    [4.47, 2.1, 0.14, white],
    [4.62, 2.24, 0.126, gold],
    [4.76, 2.33, 0.164, white],
    [6.7, 2.06, 0.107, cream],
    [6.835, 2.22, 0.164, white],
    [6.96, 2.31, 0.096, gold],
    [7.08, 2.27, 0.12, white],
    [7.25, 1.74, 0.26, brass],
  ])
    cube(g, 0, y, 0, w, h, w, t, t === gold ? metals : normalMat);
  for (let i = 0; i < 4; i++) {
    const f = obj(g, 0, 0, 0, (i * PI) / 2);
    shadeArc(f, 0, 0.396, 0.973, 0.52, 1.692, deep, cream);
    annulus(f, 0, 2.088, 1.092, 0.657, 0.049, gold, metals, PI);
    for (let s of [-1, 1]) {
      pillar(f, s * 0.741, 0.679, 1.04, 2.38, 0.114);
      pillar(f, s * 0.815, 4.821, 0.966, 1.871, 0.09);
      shadeArc(f, s * 0.237, 3.446, 0.971, 0.16, 0.574, 0x412c24, gold);
      for (let j = 0; j < 6; j++) cube(f, s * 0.237, 3.5 + 0.09 * j, 1.056, 0.28, 0.028, 0.029, brass);
      for (let y of [3.62, 4.16, 1.51, 2.61, 5.07, 6.41])
        oval(f, s * (y < 4.5 ? 0.67 : 0.59), y, 1.04, 0.074, 0.082, 0.047, gold, metals);
    }
    annulus(f, 0, 5.742, 0.964, 0.719, 0.067, brass, metals);
    annulus(f, 0, 5.742, 0.997, 0.671, 0.046, gold, metals);
    part(
      f,
      get('circle', () => new T.CircleGeometry(1, 48)),
      0xffffff,
      0,
      5.742,
      1.008,
      0.65,
      0.65,
      1,
      0,
      0,
      0,
      dial,
    );
    for (let j = -4; j <= 4; j++) cube(f, 0.211 * j, 6.626, 1.039, 0.082, 0.138, 0.152, brass, metals);
  }
  post(g, 0, 7.882, 0, 0.624, 0.63, 1.12, 0x824515, 8, ambientMat, PI / 8);
  for (let i = 0; i < 8; i++) {
    let a = (TAU * (i + 0.5)) / 8;
    post(g, 0.79 * cos(a), 7.88, 0.79 * sin(a), 0.055, 0.077, 1.135, gold, 8, metals);
    post(g, 0.68 * cos(a), 7.842, 0.68 * sin(a), 0.031, 0.031, 0.86, 0xffd46c, 6, lamps);
  }
  for (const h of [7.43, 8.286, 8.48]) post(g, 0, h, 0, 0.9, 0.89, 0.075, gold, 8, metals, PI / 8);
  towerInlay(g);
  spire(g, 8.48, 1.02, 1.46);
  glow(g, 0, 7.92, 0.57, 1.8);
}
function kampung(x, z) {
  const g = obj(floor, x, 0, z, 0.413);
  cube(g, 0, 2.36, -1.48, 5.6, 3.86, 3.66, 0x61301b);
  for (let i = -3; i <= 3; i++) {
    let X = i * 0.93;
    pillar(g, X, 0, 1.27, 4.63, 0.113, wood);
    cube(g, X, 2.96, 0.36, 0.69, 1.55, 0.18, deep);
    cube(g, X, 3.07, 0.48, 0.5, 1.236, 0.12, 0x965135, ambientMat);
    for (let j = 0; j < 4; j++) cube(g, X + 0.13 * j - 0.2, 3.1, 0.568, 0.038, 1.21, 0.037, wood);
  }
  for (let y of [1.56, 1.73, 2.34, 4.27]) cube(g, 0, y, 1.34, 6, 0.114, 0.206, brass);
  for (let i = -23; i < 24; i++) cube(g, i * 0.119, 2.01, 1.34, 0.049, 0.66, 0.045, wood);
  for (let s of [-1, 1]) {
    let f = obj(g, 0, 0, -1, s < 0 ? PI : 0);
    const edge = (u) => 4.55 + 2.65 * pow(1 - u, 2);
    const limit = (u) => 3.05 + u * 0.33;
    for (let i = 0; i <= 36; i++) {
      let u = i / 18 - 1;
      tube(
        f,
        ab(0, 1, 8, (t) => [u * limit(t), edge(t) + 0.56 * pow(abs(u), 6), 3 * t]),
        0.119,
        pick([0x542a17, 0x68351b, 0x893e1f]),
        normalMat,
        7,
      );
    }
    for (let i of [0, 1])
      tube(
        f,
        ab(-1, 1, 24, (u) => [u * limit(i), edge(i) + 0.56 * pow(abs(u), 6), 3 * i + 0.06]),
        0.089,
        gold,
        metals,
      );
    for (let i of [-1, 1]) {
      tube(
        f,
        ab(0, 1, 10, (t) => [i * limit(t), edge(t) + 0.68, 3 * t]),
        0.09,
        brass,
        metals,
      );
      post(f, i * 3.054, 7.97, 0, 0.012, 0.097, 0.77, gold, 6, metals);
    }
  }
}
tower(-9.64, 1.57);
for (let j = 0; j < 4; j++) shop(floor, -7.74 - 3.11 * j, -3.63 + j * 2.94, 0.757, j, 4.28, true);
for (let j = 0; j < 5; j++) shop(floor, 5.09 + 3.06 * j, -5.18 + j * 2.36, -0.657, j, 3.875);
kampung(-4.55, -9.08);
for (let i = 0; i < 4; i++) shop(floor, 5.5 + 3.39 * i, -10.86 + i * 0.37, -0.112, i + 3, 3.42, false, true);
for (let i = 0; i < 3; i++) shop(floor, -14 + 4.04 * i, -11.65, 0.06, i, 4.05, true, true);
finish();
