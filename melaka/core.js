'use strict';
const T = THREE,
  PI = Math.PI,
  TAU = 2 * PI,
  { sin, cos, abs, max, min, pow, sqrt } = Math,
  v = (...a) => new T.Vector3(...a),
  c = (x) => new T.Color(x),
  V = new T.Vector3(),
  N = new T.Vector3(),
  C = new T.Color();
let seed = 3273;
function rnd() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const pick = (a) => a[Math.floor(rnd() * a.length)],
  mix = (a, b, k) => a + (b - a) * k,
  sat = (x) => min(1, max(0, x)),
  smooth = (x) => sat(x) ** 2 * (3 - 2 * sat(x)),
  $ = (id) => document.getElementById(id);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(32, 1, 0.4, 125),
  renderer = new T.WebGLRenderer({
    canvas: $('stage'),
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false,
  });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
const staticRoot = new T.Group();
scene.add(staticRoot);
function obj(p, x = 0, y = 0, z = 0, ry = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  p.add(g);
  return g;
}
const gold = 0xeeb356,
  white = 0xffebc4,
  cream = 0xf1d3a1,
  red = 0xa6301f,
  ink = 0x241923,
  brass = 0xab6828,
  iron = 0x202531,
  wood = 0x633525,
  deep = 0x392422,
  green = 0x12504f,
  night = { value: 0 },
  timestamp = { value: 0 };
function tex(w, h, paint, srgb = true) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  paint(el.getContext('2d'), w, h);
  const t = new T.CanvasTexture(el);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  return t;
}
function noise(g, w, h, alpha = 20, n = w * h * 0.18) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(92,34,3,' + alpha / 255 + ')' : 'rgba(255,255,240,' + alpha / 255 + ')';
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 1.4);
  }
}
const grain = tex(
  384,
  384,
  (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    for (let j = 44; j > 0; j = Math.floor(j * 0.45))
      for (let i = 0; i < (3 * w * h) / j / j; i++) {
        let t = rnd() * 255;
        g.fillStyle = 'rgba(' + t + ',' + t + ',' + t + ',' + (j > 1 ? 0.11 : 0.31) + ')';
        g.fillRect(rnd() * w, rnd() * h, j, j);
      }
  },
  false,
);
grain.wrapS = grain.wrapT = T.RepeatWrapping;
const env = tex(512, 256, (g, w, h) => {
  let gr = g.createLinearGradient(0, 0, 0, h);
  for (let [k, a] of [
    [0, '#e7f5ff'],
    [0.38, '#ffe6bf'],
    [0.49, '#ffcb87'],
    [0.51, '#432a24'],
    [0.7, '#916041'],
    [1, '#472825'],
  ])
    gr.addColorStop(k, a);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 35; i++) {
    g.fillStyle = pick(['#603924', '#fffcea', '#1d1915']);
    g.fillRect(rnd() * 512, 86 + rnd() * 38, 3 + rnd() * 11, 80);
  }
});
env.mapping = T.EquirectangularReflectionMapping;
scene.environment = env;
scene.environmentIntensity = 0.22;
let groundTint = c(0xf6b677);
const skyLight = new T.HemisphereLight(0xffe4d1, 0xf3d1c8, 0.98),
  key = new T.DirectionalLight(0xffd69d, 4.33),
  rim = new T.DirectionalLight(0xffad56, 2.12);
scene.add(key, rim, skyLight);
key.position.set(18, 18, 3);
rim.position.set(-5, 9, -17);
key.castShadow = true;
Object.assign(key.shadow.camera, { left: -24, right: 24, bottom: -21, top: 21, near: 0.1, far: 67 });
key.shadow.mapSize.set(3072, 3072);
key.shadow.normalBias = 0.018;
key.shadow.bias = -0.00015;
key.shadow.radius = 2.5;
scene.fog = new T.FogExp2(0xffce8b, 0.006);
const material = (opts = {}) =>
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, ...opts });
const normalMat = material(),
  metals = material({ metalness: 0.68, roughness: 0.23 }),
  reflective = material({ metalness: 0.55, roughness: 0.13 }),
  lamps = material({ emissive: 0xffab46, emissiveIntensity: 1.7 }),
  ambientMat = material({ emissive: 0xff8a33, emissiveIntensity: 0.32 });
const stone = material({ roughness: 0.9 });
for (const m of [stone, normalMat, metals]) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.grain = { value: grain };
    sh.vertexShader =
      'varying vec3 pWorld;\n' +
      sh.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\npWorld=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    sh.fragmentShader =
      'uniform sampler2D grain; varying vec3 pWorld;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  vec2 t=pWorld.xy+vec2(.62,.72)*pWorld.z;
  float n=texture2D(grain,t*.33).x-.5;
  diffuseColor.rgb*=1.+n*.47+.16*(texture2D(grain,t*.083).x-.5);`,
      );
  };
}
// Indexed vertex batches share geometry across all coloured parts, including the tile ridges.
const unitBox = new T.BoxGeometry(),
  planeG = new T.PlaneGeometry(),
  unitBall = new T.SphereGeometry(1, 10, 7),
  leafBall = new T.SphereGeometry(1, 6, 4),
  cache = new Map(),
  matrices = new WeakMap();
function get(k, create) {
  if (!cache.has(k)) cache.set(k, create());
  return cache.get(k);
}
function matrix(g) {
  if (!matrices.has(g)) {
    g.updateWorldMatrix(true, false);
    matrices.set(g, g.matrixWorld.clone());
  }
  return matrices.get(g);
}
let batches = new Map(),
  scratch = new T.Object3D(),
  mat4 = new T.Matrix4(),
  norm = new T.Matrix3();
function part(g, geo, t, x, y, z, w = 1, h = 1, d = 1, rx = 0, ry = 0, rz = 0, m = normalMat) {
  if (!batches.has(m)) batches.set(m, { pos: [], rgb: [], n: [], uv: [], ind: [] });
  const b = batches.get(m),
    s = b.pos.length / 3;
  scratch.position.set(x, y, z);
  scratch.rotation.set(rx, ry, rz, 'YXZ');
  scratch.scale.set(w, h, d);
  scratch.updateMatrix();
  mat4.multiplyMatrices(matrix(g), scratch.matrix);
  norm.getNormalMatrix(mat4);
  const { position: p, normal: a, uv: u } = geo.attributes;
  C.set(t);
  const r = C.r,
    l = C.g,
    bl = C.b;
  for (let i = 0; i < p.count; i++) {
    V.fromBufferAttribute(p, i).applyMatrix4(mat4);
    N.fromBufferAttribute(a, i).applyMatrix3(norm).normalize();
    b.pos.push(V.x, V.y, V.z);
    b.n.push(N.x, N.y, N.z);
    let shade = 1 - Math.max(0, -N.y) * 0.35;
    b.rgb.push(r * shade, l * shade, bl * shade);
    if (m.map) b.uv.push(u.getX(i), u.getY(i));
  }
  if (geo.index) {
    let arr = geo.index.array;
    for (let i = 0; i < arr.length; i++) b.ind.push(s + arr[i]);
  } else for (let i = 0; i < p.count; i++) b.ind.push(s + i);
}
const riverBlock = obj(scene);
let sceneryRoot = riverBlock;
function finish(parent = sceneryRoot) {
  for (const [m, b] of batches) {
    const geo = new T.BufferGeometry();
    for (const [key, arr, k] of [
      ['position', b.pos, 3],
      ['color', b.rgb, 3],
      ['normal', b.n, 3],
      ['uv', b.uv, 2],
    ])
      if (arr.length) geo.setAttribute(key, new T.Float32BufferAttribute(arr, k));
    geo.setIndex(b.ind);
    let mesh = new T.Mesh(geo, m);
    mesh.castShadow = !m.transparent && m !== lamps;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
  batches.clear();
}
const cube = (g, x, y, z, w, h, d, t, m, rx = 0, ry = 0, rz = 0) =>
    part(g, unitBox, t, x, y, z, w, h, d, rx, ry, rz, m),
  oval = (g, x, y, z, w, h, d, t, m, rz = 0, ry = 0) => part(g, unitBall, t, x, y, z, w, h, d, 0, ry, rz, m),
  post = (g, x, y, z, a, b, h, t, k = 12, m, ry = 0) =>
    part(
      g,
      get('cy' + [a / b, k], () => new T.CylinderGeometry(a / b, 1, 1, k)),
      t,
      x,
      y,
      z,
      b,
      h,
      b,
      0,
      ry,
      0,
      m,
    );
function rod(g, A, B, r, t, m, k = 6) {
  const p = v(...A),
    q = v(...B),
    len = p.distanceTo(q);
  const rot = new T.Euler().setFromQuaternion(
    new T.Quaternion().setFromUnitVectors(v(0, 1, 0), q.clone().sub(p).normalize()),
    'YXZ',
  );
  p.lerp(q, 0.5);
  if (len > 1e-5)
    part(
      g,
      get('rod' + k, () => new T.CylinderGeometry(1, 1, 1, k, 1, true)),
      t,
      p.x,
      p.y,
      p.z,
      r,
      len,
      r,
      rot.x,
      rot.y,
      rot.z,
      m,
    );
}
function tube(g, pts, r, t, m, k = 6) {
  for (let i = 1; i < pts.length; i++) rod(g, pts[i - 1], pts[i], r, t, m, k);
}
function prof(g, pts, z, d, t, m, bevel = 0) {
  const shape = new T.Shape(pts.map((p) => new T.Vector2(...p)));
  const geo = new T.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: !!bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 12,
  });
  part(g, geo, t, 0, 0, z, 1, 1, 1, 0, 0, 0, m);
}
function annulus(g, x, y, z, r, s, t, m, arc = TAU, rx = 0) {
  part(
    g,
    get('rim' + [Math.round((1000 * s) / r), arc], () => new T.TorusGeometry(1, s / r, 6, arc < 5 ? 20 : 36, arc)),
    t,
    x,
    y,
    z,
    r,
    r,
    r,
    rx,
    0,
    0,
    m,
  );
}
function panel(g, x, y, z, w, h, mat, rx = 0, ry = 0, t = 0xffffff) {
  part(g, planeG, t, x, y, z, w, h, 1, rx, ry, 0, mat);
}
const shade = material({
  transparent: true,
  depthWrite: false,
  map: tex(128, 128, (g) => {
    let gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(38,13,4,.81)');
    gr.addColorStop(0.55, 'rgba(43,21,7,.38)');
    gr.addColorStop(1, 'rgba(30,12,4,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }),
});
function shadow(g, x, z, w, d, y = 0.018) {
  panel(g, x, y, z, w, d, shade, -PI / 2);
}
const flares = [];
function glow(g, x, y, z, k = 1) {
  flares.push([v(x, y, z).applyMatrix4(matrix(g)), k]);
}
const floor = staticRoot,
  front = 10.55;
function ab(a, b, n, fn) {
  return Array.from({ length: n + 1 }, (_, i) => fn(mix(a, b, i / n), i));
}
function riverX(z) {
  return -0.32 * z - 1.22 + 0.4 * sin(z * 0.45);
}
function bank(z, s) {
  return riverX(z) + s * (4.38 + 0.14 * z + 0.45 * cos(0.39 * z));
}
function strip(g, slices, t, mat, flip = false) {
  const a = [],
    u = [],
    ix = [];
  for (let j = 0; j < slices.length; j++) {
    let [l, r] = slices[j];
    a.push(...l, ...r);
    u.push(
      ...(mat?.userData?.lines
        ? [j / (slices.length - 1), 1, j / (slices.length - 1), 0]
        : mat?.userData?.chart
          ? [j / (slices.length - 1), 0, j / (slices.length - 1), 1]
          : [0, 1 - j / (slices.length - 1), 1, 1 - j / (slices.length - 1)]),
    );
    if (j) {
      let i = j * 2;
      ix.push(i - 2, i, i - 1, i - 1, i, i + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(a, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
  geo.setIndex(flip ? ix.reverse() : ix);
  geo.computeVertexNormals();
  part(g, geo, t, 0, 0, 0, 1, 1, 1, 0, 0, 0, mat);
}
