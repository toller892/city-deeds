(() => {
  'use strict';

  // 立体港景 · WebGL. The same octagonal harbour town as harbour.js (8 districts × 8 tiles
  // round the bay, same layout frames, so the minimap and every index line up), but built
  // as a real three-dimensional scene with three.js: buildings, piers, boats and pieces share
  // one world with one sun, lamps, shadows, fog and a reflective bay.
  //
  // mount() returns the exact interface view.js / show.js / observer.js already drive
  // (update, select, stage, onStage, anchors, setSafeMode, camera tools, settle …), so the
  // engine, the director and the shows stay untouched. The canvas 2D harbour stays available
  // as the compatibility view: `?render=2d`, no WebGL, or a failed start all fall back to it.
  //
  // World axes: the board plane uses harbour.js's (x, y); in three.js that is (X, Z) with Y up.
  // A building asset (CityThreeBuildings.build) is a Group with X along the street, Y up and
  // +Z towards the street/bay; x ±4.5, z +1 (front) … −6 (back), y 0 … 9.
  const legacy = globalThis.CityHarbour;
  const THREE = globalThis.THREE;
  const world = globalThis.CityWorld;
  const Sprites = globalThis.CitySprites;
  if (!legacy || !world) return;

  const TAU = Math.PI * 2;
  const SIDES = 8;
  const TW = 10;
  const DEPTH = 8;
  const LANE = 6.5;
  const WALK = 4.38;
  const SEA = -1.6;
  const HOME = { yaw: -0.18, pitch: 0.76, zoom: 1, tx: 0, ty: 0, tz: 0 };
  const CUT = Math.cos(Math.PI / SIDES);
  const STRIKE = 0.44;
  const BUY_LAMPS = [0.47, 0.51, 0.56];
  const districtColor = ['#2f9a96', '#3a5fa8', '#d0533f', '#8a5a32', '#4f8a4a', '#c08a1e', '#8e3b6b', '#5f7480'];
  const STYLE_BY_DISTRICT = ['shophouse', 'batik', 'songket', 'nyonya', 'tin', 'pepper', 'kampung', 'night'];

  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const span01 = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const easeOut = t => 1 - (1 - t) ** 3;
  function hash(...values) {
    let h = 2166136261;
    for (const value of values) h = Math.imul(h ^ (value | 0), 16777619);
    h ^= h >>> 13;
    return (Math.imul(h, 2246822519) >>> 0) / 4294967296;
  }
  const buildLayout = legacy.layout;
  const at = (f, u, v, z = 0) => [f.cx + f.tx * u + f.ix * v, f.cy + f.ty * u + f.iy * v, z];
  const vertex = (side, edge, apothem) => {
    const a = side * TAU / SIDES + edge * Math.PI / SIDES;
    const r = apothem / CUT;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  const inwardYaw = f => Math.atan2(f.ix, f.iy);

  // ---- capability ---------------------------------------------------------------------
  function webglAvailable() {
    try {
      const probe = document.createElement('canvas');
      return Boolean(probe.getContext('webgl2') || probe.getContext('webgl'));
    } catch { return false; }
  }
  // SwiftShader / llvmpipe draw on the CPU: start them on the light profile.
  let glProbe = null;
  function probeGL() {
    if (glProbe) return glProbe;
    glProbe = { renderer: 'none', software: false };
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        glProbe.renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        glProbe.software = /swiftshader|llvmpipe|software|basic render/i.test(glProbe.renderer);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch { /* no GL */ }
    return glProbe;
  }
  function startQuality() {
    const choice = new URLSearchParams(location.search).get('quality');
    if (choice === 'high') return 2;
    if (choice === 'medium') return 1;
    if (choice === 'low') return 0;
    return probeGL().software ? 0 : 2;
  }
  function wanted() {
    const params = new URLSearchParams(location.search);
    const choice = (params.get('render') || '').toLowerCase();
    if (choice === '2d' || choice === 'canvas' || choice === 'classic') return false;
    return Boolean(THREE) && webglAvailable() && probeGL().renderer !== 'none';
  }

  // ---- procedural textures (generated once, no image files) ------------------------
  const texCache = new Map();
  function canvasTexture(key, w, h, paint, repeat) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
    texCache.set(key, tex);
    return tex;
  }
  const noise = (g, w, h, n, a, light) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = (light ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (Math.random() * a).toFixed(3) + ')';
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
  };
  const TEX = {
    paving: () => canvasTexture('paving', 512, 512, (g, w, h) => {
      g.fillStyle = '#a1907c'; g.fillRect(0,0,w,h);
      for (let y=0;y<8;y++) for (let x=-1;x<6;x++) {
        const left=(x+y%2*.5)*w/6, top=y*64;
        const tone=166 + Math.floor(hash((x+6)%6,y,721)*17);
        g.fillStyle='rgb('+(tone+22)+','+(tone+9)+','+(tone-10)+')';
        g.fillRect(left+1,top+1,w/6-2,62);
        g.fillStyle='#ffffff4d';g.fillRect(left+1,top+1,w/6-2,2);
        g.fillStyle='#69523b38';g.fillRect(left+1,top+61,w/6-2,2);
      }
      noise(g,w,h,18000,.065);
      noise(g,w,h,12000,.1,true);
    }, true),
    tiles: () => canvasTexture('tiles', 128, 128, (g, w, h) => {
      g.fillStyle = '#5d6f74'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < 8; x++) {
        const grad = g.createLinearGradient(x * 16, 0, x * 16 + 16, 0);
        grad.addColorStop(0, '#465659'); grad.addColorStop(0.5, '#7d9296'); grad.addColorStop(1, '#3d4b4e');
        g.fillStyle = grad; g.fillRect(x * 16, 0, 16, h);
      }
      for (let y = 0; y < 8; y++) { g.fillStyle = 'rgba(20,28,30,0.55)'; g.fillRect(0, y * 16, w, 2); }
      noise(g, w, h, 400, 0.15);
    }, true),
    redTiles: () => canvasTexture('redtiles', 128, 128, (g, w, h) => {
      g.fillStyle = '#a24a36'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < 8; x++) {
        const grad = g.createLinearGradient(x * 16, 0, x * 16 + 16, 0);
        grad.addColorStop(0, '#7e3426'); grad.addColorStop(0.5, '#c46a4c'); grad.addColorStop(1, '#712c20');
        g.fillStyle = grad; g.fillRect(x * 16, 0, 16, h);
      }
      for (let y = 0; y < 8; y++) { g.fillStyle = 'rgba(40,10,5,0.5)'; g.fillRect(0, y * 16, w, 2); }
      noise(g, w, h, 400, 0.15);
    }, true),
    plaster: () => canvasTexture('plaster', 128, 128, (g, w, h) => {
      g.fillStyle = '#f1e6cf'; g.fillRect(0, 0, w, h);
      noise(g, w, h, 900, 0.07);
      g.fillStyle = 'rgba(120,100,70,0.12)'; g.fillRect(0, h - 18, w, 18);
    }, true),
    planks: () => canvasTexture('planks', 128, 128, (g, w, h) => {
      g.fillStyle = '#7a5232'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < 8; x++) { g.fillStyle = `rgba(${40 + Math.random() * 40},${20 + Math.random() * 20},10,0.35)`; g.fillRect(x * 16, 0, 2, h); }
      noise(g, w, h, 900, 0.12);
    }, true),
    attap: () => canvasTexture('attap', 128, 128, (g, w, h) => {
      g.fillStyle = '#8a6a3c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i++) { g.strokeStyle = `rgba(${60 + Math.random() * 80},${40 + Math.random() * 50},20,0.5)`; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y + 10); g.stroke(); }
    }, true),
    zinc: () => canvasTexture('zinc', 128, 128, (g, w, h) => {
      for (let x = 0; x < 16; x++) { g.fillStyle = x % 2 ? '#8b9597' : '#6f797b'; g.fillRect(x * 8, 0, 8, h); }
      for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(140,70,30,' + Math.random() * 0.3 + ')'; g.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 12, 2 + Math.random() * 8); }
    }, true),
    batik: () => canvasTexture('batik', 128, 128, (g, w, h) => {
      g.fillStyle = '#2f4f8f'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e8d7a8'; g.lineWidth = 2;
      for (let i = 0; i < 18; i++) { g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 10, 0, TAU); g.stroke(); }
      g.fillStyle = '#b4542e'; for (let i = 0; i < 30; i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }, true),
    songket: () => canvasTexture('songket', 128, 128, (g, w, h) => {
      g.fillStyle = '#8c1f2c'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e8b84a'; g.lineWidth = 2;
      for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.closePath(); g.stroke(); }
    }, true),
    stripes: (a, b) => canvasTexture('stripes' + a + b, 64, 64, (g, w, h) => {
      for (let x = 0; x < 8; x++) { g.fillStyle = x % 2 ? a : b; g.fillRect(x * 8, 0, 8, h); }
      noise(g, w, h, 200, 0.08);
    }, true),
    waterNormal: () => {
      if (texCache.has('waterN')) return texCache.get('waterN');
      // Long, low wind ripples: crests mostly across one wind direction, small cross-chop, and
      // gentle amplitudes so the bay reads as a calm sheet with fine streaks, not a honeycomb.
      const size = 256, c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const img = g.createImageData(size, size);
      const waves = [
        [7, 4, .4, 1.0], [11, -5, 2.1, .75], [13, 8, 3.4, .52], [21, -7, .4, .35],
        [29, 13, 2.8, .21], [4, 5, 1.1, .63], [6, -9, .2, .55], [2, 3, 3., .58],
      ].map(([kx, ky, p, a]) => ({ kx, ky, p, a }));
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let dx = 0, dy = 0;
        for (const w of waves) {
          const ph = (w.kx * x + w.ky * y) / size * TAU + w.p;
          const slope = Math.cos(ph) * w.a * 0.046;
          dx += slope * w.kx * 0.35; dy += slope * w.ky * 0.35;
        }
        const i = (y * size + x) * 4;
        img.data[i] = clamp(128 + dx * 127, 0, 255); img.data[i + 1] = clamp(128 + dy * 127, 0, 255); img.data[i + 2] = 255; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      texCache.set('waterN', tex);
      return tex;
    },
  };

  // ---- shared materials -----------------------------------------------------------------
  const matCache = new Map();
  function mat(key, make) {
    if (!matCache.has(key)) matCache.set(key, make());
    return matCache.get(key);
  }
  const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  function repeatTex(base, rx, ry) {
    const tex = base.clone();
    tex.needsUpdate = true;
    tex.repeat.set(rx, ry);
    return tex;
  }
  const M = {
    plaster: () => mat('plaster', () => std('#f3e9d2', 0.92, 0, { map: TEX.plaster() })),
    plasterPink: () => mat('plasterPink', () => std('#f0c7b4', 0.9, 0, { map: TEX.plaster() })),
    plasterMint: () => mat('plasterMint', () => std('#bfe0cf', 0.9, 0, { map: TEX.plaster() })),
    plasterOchre: () => mat('plasterOchre', () => std('#f1d48e', 0.9, 0, { map: TEX.plaster() })),
    plasterBlue: () => mat('plasterBlue', () => std('#b9d0e6', 0.9, 0, { map: TEX.plaster() })),
    trim: () => mat('trim', () => std('#fbf3df', 0.7)),
    tileRoof: () => mat('tileRoof', () => std('#ffffff', 0.55, 0.05, { map: repeatTex(TEX.tiles(), 2, 1) })),
    redRoof: () => mat('redRoof', () => std('#ffffff', 0.62, 0.02, { map: repeatTex(TEX.redTiles(), 2, 1) })),
    attap: () => mat('attap', () => std('#ffffff', 0.95, 0, { map: repeatTex(TEX.attap(), 2, 2) })),
    zinc: () => mat('zinc', () => std('#ffffff', 0.42, 0.55, { map: repeatTex(TEX.zinc(), 2, 1) })),
    wood: () => mat('wood', () => std('#ffffff', 0.78, 0, { map: TEX.planks() })),
    woodDark: () => mat('woodDark', () => std('#4a311f', 0.8)),
    shutter: () => mat('shutter', () => std('#3f7564', 0.6)),
    shutterBlue: () => mat('shutterBlue', () => std('#33607e', 0.6)),
    glass: () => mat('glass', () => std('#2b3a4a', 0.15, 0.3)),
    windowLit: () => mat('windowLit', () => std('#2b2118', 0.6, 0, { emissive: '#ffb45a', emissiveIntensity: 0.0 })),
    brick: () => mat('brick', () => std('#9b5a40', 0.9)),
    stone: () => mat('stone', () => std('#a49a88', 0.85)),
    iron: () => mat('iron', () => std('#4e4a46', 0.5, 0.6)),
    canvas: () => mat('canvas', () => std('#d8cbb0', 0.95, 0, { side: THREE.DoubleSide })),
    batik: () => mat('batikCloth', () => std('#ffffff', 0.95, 0, { map: TEX.batik(), side: THREE.DoubleSide })),
    songket: () => mat('songketCloth', () => std('#ffffff', 0.5, 0.25, { map: TEX.songket(), side: THREE.DoubleSide })),
    awningA: () => mat('awningA', () => std('#ffffff', 0.9, 0, { map: TEX.stripes('#c8463a', '#f3e4c4'), side: THREE.DoubleSide })),
    awningB: () => mat('awningB', () => std('#ffffff', 0.9, 0, { map: TEX.stripes('#2f7d74', '#efe2c0'), side: THREE.DoubleSide })),
    sack: () => mat('sack', () => std('#b39a6c', 1)),
    leaf: () => mat('leaf', () => std('#3f7a3a', 0.85)),
    leafDark: () => mat('leafDark', () => std('#2c5a2c', 0.85)),
    trunk: () => mat('trunk', () => std('#6b5034', 0.9)),
    bulb: () => mat('bulb', () => std('#ffe2a0', 0.4, 0, { emissive: '#ffc070', emissiveIntensity: 1.6 })),
    coal: () => mat('coal', () => std('#3a1a10', 0.7, 0, { emissive: '#ff5a1a', emissiveIntensity: 1.2 })),
    gold: () => mat('gold', () => std('#e1b44c', 0.35, 0.8)),
    tin: () => mat('tinIngot', () => std('#c9ccd0', 0.3, 0.9)),
  };

  // ---- geometry helpers ------------------------------------------------------------------
  function box(w, h, d, material, x, y, z, parent) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y + h / 2, z);
    if (parent) parent.add(mesh);
    return mesh;
  }
  function cyl(rt, rb, h, material, x, y, z, parent, seg = 8) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
    mesh.position.set(x, y + h / 2, z);
    if (parent) parent.add(mesh);
    return mesh;
  }
  // Gable roof along X: ridge at height h above y0, overhang included.
  function gable(w, d, h, material, x, y0, z, parent, along = 'x') {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2, 0); shape.lineTo(0, h); shape.lineTo(d / 2, 0); shape.lineTo(d / 2, 0.12); shape.lineTo(0, h + 0.14); shape.lineTo(-d / 2, 0.12); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geo.translate(0, 0, -w / 2);
    // Map UVs from world-ish positions so tile textures run down the slope.
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getZ(i) / 2.2, (Math.abs(pos.getX(i)) + pos.getY(i)) / 1.6);
    const mesh = new THREE.Mesh(geo, material);
    if (along === 'x') mesh.rotation.y = Math.PI / 2;
    mesh.position.set(x, y0, z);
    if (parent) parent.add(mesh);
    return mesh;
  }
  // Hipped/pyramid roof.
  function hip(w, d, h, material, x, y0, z, parent) {
    const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
    geo.rotateY(Math.PI / 4);
    const mesh = new THREE.Mesh(geo, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y0 + h / 2, z);
    if (parent) parent.add(mesh);
    return mesh;
  }
  function shed(w, d, h, material, x, y0, z, parent) {
    // Single-pitch lean-to, high at the back (−z), low at the front (+z).
    const geo = new THREE.BoxGeometry(w, 0.14, Math.hypot(d, h));
    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = Math.atan2(h, d);
    mesh.position.set(x, y0 + h / 2, z);
    if (parent) parent.add(mesh);
    return mesh;
  }

  // Merge every static unnamed mesh of a group by material (fewer draw calls under software GL).
  function optimise(group) {
    const utils = THREE.BufferGeometryUtils;
    if (!utils?.mergeGeometries) return group;
    group.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const buckets = new Map();
    const keep = [];
    group.traverse(node => {
      if (!node.isMesh || node === group) return;
      let dynamic = false;
      for (let p = node; p && p !== group; p = p.parent) if (p.name || p.userData?.dynamic || p.isInstancedMesh || p.isSkinnedMesh) dynamic = true;
      if (dynamic || Array.isArray(node.material) || node.morphTargetInfluences) { keep.push(node); return; }
      const key = node.material.uuid + '|' + Object.keys(node.geometry.attributes).sort().join(',') + '|' + (node.geometry.index ? 'i' : 'n');
      if (!buckets.has(key)) buckets.set(key, { material: node.material, items: [], cast: false, receive: false });
      const bucket = buckets.get(key);
      bucket.items.push(node);
      bucket.cast ||= node.castShadow !== false;
      bucket.receive ||= node.receiveShadow !== false;
    });
    for (const bucket of buckets.values()) {
      if (bucket.items.length < 2) continue;
      const geos = bucket.items.map(node => {
        const geo = node.geometry.clone();
        geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld));
        return geo;
      });
      let merged = null;
      try { merged = utils.mergeGeometries(geos, false); } catch { merged = null; }
      if (!merged) continue;
      for (const node of bucket.items) node.parent.remove(node);
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  // ---- local light-weight buildings (used when CityThreeBuildings has no asset) ------------
  // Every model follows the asset contract: X along the street, +Z to the street, y up.
  // Named children the stage looks for: 'sign' (signboard), 'lamps' (lantern group).
  const facadeMats = ['plaster', 'plasterPink', 'plasterMint', 'plasterOchre', 'plasterBlue'];
  function windowRow(group, count, width, y, z, h, material) {
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5 - count / 2) * (width / count);
      box(width / count * 0.42, h, 0.12, material || M.shutter(), x, y, z, group);
      box(width / count * 0.5, 0.14, 0.2, M.trim(), x, y + h, z, group);
    }
  }
  const LOCAL = {
    shophouse(tile, index) {
      const g = new THREE.Group();
      const variant = index % 3; // 0 early tiled two-storey, 1 Straits eclectic, 2 art-deco corner
      const floors = variant === 0 ? 2 : 3;
      const fh = 2.9;
      const wall = M[facadeMats[(index * 7) % facadeMats.length]]();
      // ground floor recessed behind the five-foot way
      box(8.8, fh, 5.2, wall, 0, 0, -3.4, g);
      box(7.6, fh * 0.75, 0.1, M.woodDark(), 0, 0, -0.78, g);
      // upper floors project over the arcade
      box(8.8, fh * (floors - 1), 6.6, wall, 0, fh, -2.6, g);
      for (let c = 0; c < 4; c++) box(0.5, fh, 0.5, M.trim(), -4.15 + c * (8.3 / 3), 0, 0.45, g);
      for (let f = 1; f < floors; f++) windowRow(g, variant === 1 ? 3 : 2, 7.6, fh * f + 0.6, 0.75, 1.7, index % 2 ? M.shutter() : M.shutterBlue());
      box(9, 0.25, 0.3, M.trim(), 0, fh, 0.82, g);
      const top = fh * floors;
      if (variant === 0) gable(9.2, 7.4, 1.8, M.tileRoof(), 0, top, -2.6, g);
      else if (variant === 1) {
        gable(9.2, 7.4, 1.5, M.tileRoof(), 0, top, -2.6, g);
        const pediment = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.3, 3, 1, false), M.trim());
        pediment.rotation.x = Math.PI / 2; pediment.rotation.z = Math.PI / 2;
        pediment.position.set(0, top + 0.6, 0.75); g.add(pediment);
      } else {
        box(9, 0.9, 6.8, M.trim(), 0, top, -2.6, g);
        box(5, 0.9, 0.4, M.trim(), 0, top + 0.9, 0.6, g);
        box(2.4, 0.8, 0.4, M.trim(), 0, top + 1.8, 0.6, g);
      }
      return g;
    },
    batik(tile, index) {
      const g = new THREE.Group();
      box(9, 3.2, 5.5, M.plasterOchre(), 0, 0, -3.4, g);
      gable(9.4, 6.4, 1.6, M.redRoof(), 0, 3.2, -3.4, g);
      // drying frames with cloth in the yard in front
      for (let k = 0; k < 3; k++) {
        const x = -3 + k * 3;
        cyl(0.08, 0.08, 2.6, M.woodDark(), x - 1.1, 0, -0.2, g, 5);
        cyl(0.08, 0.08, 2.6, M.woodDark(), x + 1.1, 0, -0.2, g, 5);
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.9), M.batik());
        cloth.position.set(x, 1.55, -0.2); g.add(cloth);
      }
      box(3.2, 0.9, 1.2, M.wood(), 2.6, 0, -1.5, g); // waxing table
      return g;
    },
    songket(tile, index) {
      const g = new THREE.Group();
      box(6, 6.4, 6, M.plaster(), -1.4, 0, -3.2, g); // tall weaving hall
      gable(6.4, 6.8, 2.2, M.redRoof(), -1.4, 6.4, -3.2, g, 'z');
      box(2.8, 3.6, 5.6, M.plasterPink(), 3.0, 0, -3.0, g); // narrow retail front
      shed(3, 2, 0.6, M.zinc(), 3.0, 3.6, -0.2, g);
      // loom frame and gold cloth rack in the open front
      box(2.2, 0.12, 1.4, M.wood(), -1.4, 1.1, -0.6, g);
      for (const x of [-2.4, -0.4]) box(0.12, 1.8, 0.12, M.woodDark(), x, 0, -0.6, g);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), M.songket());
      cloth.position.set(-1.4, 2.4, -0.15); g.add(cloth);
      return g;
    },
    nyonya(tile, index) {
      const g = new THREE.Group();
      const wall = M[index % 2 ? 'plasterMint' : 'plasterPink']();
      box(4.2, 5.6, 6.2, wall, -2.2, 0, -3.1, g);
      box(4.2, 4.8, 6.2, M.plasterBlue(), 2.2, 0, -3.1, g);
      gable(4.4, 7, 1.4, M.redRoof(), -2.2, 5.6, -3.1, g, 'z');
      gable(4.4, 7, 1.2, M.tileRoof(), 2.2, 4.8, -3.1, g, 'z');
      windowRow(g, 2, 3.6, 3.2, 0.06, 1.5, M.shutter());
      // street cake stall with steamer stacks
      box(2.6, 1.0, 1.2, M.wood(), 2.2, 0, 0.2, g);
      for (let k = 0; k < 3; k++) cyl(0.4, 0.4, 0.28, M.woodDark(), 1.4 + k * 0.8, 1.0, 0.2, g, 10);
      cyl(0.36, 0.4, 0.28, M.woodDark(), 1.4, 1.28, 0.2, g, 10);
      shed(4.4, 1.8, 0.5, M.awningB(), 2.2, 2.6, 0.1, g);
      return g;
    },
    tin(tile, index) {
      const g = new THREE.Group();
      box(8.6, 6.8, 6.4, M.brick(), 0, 0, -3.4, g);
      box(8.8, 0.6, 6.6, M.stone(), 0, 6.8, -3.4, g); // parapet capping
      box(3.0, 3.2, 0.2, M.woodDark(), -1.8, 0, -0.15, g); // loading door
      box(2.6, 0.5, 2.4, M.stone(), 2.6, 0, -0.6, g); // weigh ramp
      // crane boom
      cyl(0.18, 0.22, 7.6, M.iron(), 3.8, 0, -0.4, g, 6);
      const boom = box(0.2, 0.2, 4.2, M.iron(), 3.8, 7, 1.1, g);
      boom.rotation.x = -0.3;
      for (let k = 0; k < 3; k++) box(0.8, 0.25, 0.4, M.tin(), -3.4 + k * 0.9, 0, 0.4, g);
      return g;
    },
    pepper(tile, index) {
      const g = new THREE.Group();
      box(9, 3.6, 6.4, M.wood(), 0, 0, -3.4, g);
      gable(9.6, 7.6, 1.4, M.zinc(), 0, 3.6, -3.4, g);
      box(9, 0.5, 6.4, M.woodDark(), 0, 3.0, -3.4, g); // vent band
      shed(5, 2.0, 0.5, M.zinc(), -1.5, 2.4, 0.6, g); // loading canopy
      for (let k = 0; k < 6; k++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.5, 7, 5), M.sack());
        s.scale.set(1, 0.7, 0.8);
        s.position.set(1.6 + (k % 3) * 0.95, 0.35 + Math.floor(k / 3) * 0.66, 0.2);
        g.add(s);
      }
      return g;
    },
    kampung(tile, index) {
      const g = new THREE.Group();
      const raise = 2.2;
      for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [-5.4, -3, -0.6]) cyl(0.14, 0.16, raise, M.woodDark(), x, 0, z, g, 5);
      box(8.2, 0.25, 5.6, M.wood(), 0, raise, -3, g);
      box(7.2, 2.6, 4.4, M.wood(), 0, raise + 0.25, -3.4, g);
      windowRow(g, 3, 6.4, raise + 1.1, -1.15, 1.0, M.woodDark());
      gable(8.6, 6.2, 2.6, M.attap(), 0, raise + 2.85, -3.4, g);
      // outside stair and plank bridge
      for (let k = 0; k < 6; k++) box(1.0, 0.14, 0.36, M.wood(), 3.6, k * (raise / 6), -0.2 + k * -0.32 + 0.6, g);
      box(1.2, 0.12, 2.4, M.wood(), -2.4, 0.2, 0.2, g);
      return g;
    },
    night(tile, index) {
      const g = new THREE.Group();
      // back row: low shophouse kitchens
      box(9, 3.2, 3.6, M.plasterOchre(), 0, 0, -4.4, g);
      gable(9.4, 4.4, 1.0, M.zinc(), 0, 3.2, -4.4, g);
      // hawker stalls: counters, short awnings, charcoal stove
      for (let k = 0; k < 2; k++) {
        const x = -2.3 + k * 4.6;
        box(3.4, 1.0, 1.1, M.wood(), x, 0, -1.2, g);
        for (const dx of [-1.6, 1.6]) box(0.1, 2.5, 0.1, M.woodDark(), x + dx, 0, -0.6, g);
        shed(3.8, 1.9, 0.5, k ? M.awningB() : M.awningA(), x, 2.4, -1.1, g);
        box(0.7, 0.3, 0.5, M.coal(), x + 0.9, 1.0, -1.2, g);
      }
      // string of lamps
      for (let k = 0; k < 6; k++) cyl(0.12, 0.12, 0.2, M.bulb(), -4 + k * 1.6, 2.8, -0.3, g, 6);
      return g;
    },
    // Non-property tiles: notice boards, fee houses, rest pavilions, the ferry terminal.
    event(tile, index) {
      const g = new THREE.Group();
      box(3, 2.4, 0.3, M.wood(), 0, 0.4, -0.6, g);
      box(2.6, 1.8, 0.05, M.trim(), 0, 0.7, -0.42, g);
      gable(3.6, 1.2, 0.5, M.redRoof(), 0, 2.8, -0.6, g);
      const tree = treeModel(1.1);
      tree.position.set(-3.2, 0, -3); g.add(tree);
      return g;
    },
    fee(tile, index) {
      const g = new THREE.Group();
      box(6, 4.2, 5, M.plaster(), 0, 0, -3.4, g);
      for (let c = 0; c < 4; c++) box(0.45, 3.6, 0.45, M.trim(), -2.6 + c * (5.2 / 3), 0, -0.6, g);
      hip(7, 6, 1.8, M.redRoof(), 0, 4.2, -3.2, g);
      box(0.12, 3.2, 0.12, M.iron(), 3.6, 0, 0.6, g);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), mat('flag', () => std('#c8463a', 0.8, 0, { side: THREE.DoubleSide })));
      flag.position.set(4.2, 2.8, 0.6); g.add(flag);
      return g;
    },
    rest(tile, index) {
      const g = new THREE.Group();
      for (const x of [-1.8, 1.8]) for (const z of [-2.6, 0]) cyl(0.12, 0.12, 2.4, M.woodDark(), x, 0, z, g, 6);
      hip(4.6, 3.6, 1.4, M.attap(), 0, 2.4, -1.3, g);
      box(3, 0.4, 0.8, M.wood(), 0, 0, -1.3, g);
      const tree = treeModel(1.3);
      tree.position.set(3.3, 0, -3.5); g.add(tree);
      const tree2 = treeModel(1.0, true);
      tree2.position.set(-3.4, 0, -4); g.add(tree2);
      return g;
    },
    start(tile, index) {
      const g = new THREE.Group();
      box(8, 4.6, 5.4, M.plaster(), 0, 0, -3.6, g);
      box(3, 7.8, 3, M.plaster(), -2.8, 0, -3.6, g); // clock tower
      hip(3.4, 3.4, 1.6, M.redRoof(), -2.8, 7.8, -3.6, g);
      box(1.4, 1.4, 0.1, M.trim(), -2.8, 6, -2.04, g);
      gable(8.4, 6, 1.4, M.redRoof(), 0, 4.6, -3.6, g);
      for (let c = 0; c < 5; c++) box(0.45, 3.6, 0.45, M.trim(), -3.6 + c * 1.8, 0, -0.7, g);
      return g;
    },
  };
  function treeModel(scale = 1, palm = false) {
    const g = new THREE.Group();
    if (palm) {
      const trunk = cyl(0.13 * scale, 0.2 * scale, 5 * scale, M.trunk(), 0, 0, 0, g, 5);
      trunk.rotation.z = 0.12;
      for (let k = 0; k < 6; k++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.35 * scale, 2.6 * scale, 4), M.leaf());
        leaf.position.set(Math.cos(k) * 1.0 * scale + 0.5 * scale, 5 * scale, Math.sin(k) * 1.0 * scale);
        leaf.rotation.set(Math.sin(k) * 1.2, 0, -Math.cos(k) * 1.2 - 0.2);
        g.add(leaf);
      }
    } else {
      cyl(0.18 * scale, 0.26 * scale, 2 * scale, M.trunk(), 0, 0, 0, g, 5);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 * scale, 0), M.leafDark());
      crown.position.y = 3 * scale; crown.scale.y = 0.85; g.add(crown);
      const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0 * scale, 0), M.leaf());
      crown2.position.set(0.7 * scale, 3.6 * scale, 0.4 * scale); g.add(crown2);
    }
    return g;
  }

  function styleFor(tile, index) {
    if (tile.type !== 'property') return LOCAL[tile.type] ? tile.type : 'event';
    return STYLE_BY_DISTRICT[(tile.district ?? tile.group ?? 0) % 8];
  }

  // External assets first (the dedicated building pack); local models fill any gap.
  let assetReport = { external: 0, local: 0, errors: 0 };
  function buildingFor(tile, index) {
    const pack = globalThis.CityThreeBuildings;
    if (pack && typeof pack.build === 'function') {
      try {
        const group = pack.build(THREE, tile, index);
        if (group && group.isObject3D) { assetReport.external++; group.userData.source = 'asset'; return group; }
      } catch (error) {
        assetReport.errors++;
        console.warn('CityThreeBuildings.build failed for tile', index, error);
      }
    }
    assetReport.local++;
    const group = LOCAL[styleFor(tile, index)](tile, index);
    group.userData.source = 'local';
    return group;
  }

  // ---- signboards ------------------------------------------------------------------------
  const traderCache = new Map();
  function trader(id) {
    if (!traderCache.has(id)) traderCache.set(id, world.participants.find(item => item.id === id) || { id, name: id, mark: String(id).slice(0, 1) });
    return traderCache.get(id);
  }
  const colorsOf = id => (Sprites?.traderColors?.[id]) || { G: '#444444', T: '#dddddd' };
  function signTexture(owner, tileName) {
    const key = 'sign|' + (owner || '') + '|' + tileName;
    return canvasTexture(key, 512, 108, (g, w, h) => {
      const colors = owner ? colorsOf(owner) : { G: '#3b2a1c', T: '#f3e2b8' };
      g.fillStyle = colors.G; g.fillRect(0, 0, w, h);
      g.strokeStyle = colors.T; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = colors.T;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 76px "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';
      const text = owner ? trader(owner).name : tileName;
      g.fillText(text, w / 2, h / 2 + 2, w - 36);
    });
  }
  const markCache = new Map();
  function markTexture(id) {
    if (markCache.has(id)) return markCache.get(id);
    const colors = colorsOf(id);
    const tex = canvasTexture('mark|' + id, 192, 192, (g) => {
      g.scale(3,3);
      g.fillStyle = colors.T; g.beginPath(); g.arc(32, 32, 30, 0, TAU); g.fill();
      g.lineWidth = 5; g.strokeStyle = colors.G; g.stroke();
      g.fillStyle = colors.G; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 36px "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText(trader(id).mark || '?', 32, 34);
    });
    markCache.set(id, tex);
    return tex;
  }

  // ---- mount -----------------------------------------------------------------------------
  function mount({ canvas, layer, safeEl, onSelect = () => {}, onManualCamera }) {
    // A canvas that has already given out a 2D context cannot become WebGL: swap in a fresh one.
    let glCanvas = canvas;
    const initialQuality = startQuality();
    const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: initialQuality >= 1, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = initialQuality >= 1;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    document.documentElement.classList.add('harbour-webgl');
    injectStyle();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2400);
    const raycaster = new THREE.Raycaster();

    let layout = buildLayout(world.tiles.length);
    let state = null;
    let selected = null;
    let hovered = null;     // tile under the mouse (focus label only, no camera move)
    let keyFocus = null;    // tile label to focus after an arrow-key step
    let tracked = null;
    let follow = false;
    let active = true;
    let reduced = false;
    let speed = 1;
    let waiters = [];
    let stage = null;
    let savedGoal = null;
    let anchors = {};
    let stageHook = null;
    let turnRoute = null;
    let directingRoute = false;
    let cameraLag = 105;
    let quality = initialQuality;
    let safeMode = 'panel';
    let frameRequest = 0;
    let lastFrame = 0;
    let clock = performance.now();
    let ambient = 0;
    let dirty = true;
    const perf = { last: 0, avg: 0, frames: 0, fps: 0, fpsFrames: 0, fpsStart: performance.now() };
    const timing = { mountStart: Math.round(performance.now()) };
    const goal = { ...HOME };
    const cam = { ...HOME };
    const view = { w: 800, h: 600, k: 1, safe: { x: 0, y: 0, w: 800, h: 600 } };
    const safeGoal = { x: 0, y: 0, w: 800, h: 600 };
    const env = { rain: 0, rainGoal: 0, night: 0, nightGoal: 0 };

    // ---- lights & sky ----
    const sky = makeSky();
    scene.add(sky.mesh);
    scene.fog = new THREE.Fog('#a58aa8', 260, 900);
    const hemi = new THREE.HemisphereLight('#ffd9b0', '#4a4060', 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffc88c', 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(initialQuality >= 2 ? 2048 : 1024);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2.1;
    const rim = new THREE.DirectionalLight('#d4f6ff', 0.82);
    rim.position.set(78, 48, -115);
    scene.add(rim);
    scene.add(sun, sun.target);
    const SUN_DIR = new THREE.Vector3(-.56, .72, .72).normalize();
    const lampLights = [];
    for (let k = 0; k < (initialQuality >= 2 ? 8 : initialQuality === 1 ? 4 : 2); k++) {
      const light = new THREE.PointLight('#ffb060', 0, 34, 1.6);
      scene.add(light);
      lampLights.push(light);
    }

    // ---- static world ----
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);
    const tileGroups = [];
    const pickables = [];
    const signs = [];
    const windowsLit = [];
    let lagoon, oldTown;
    const boats = [];
    let rain = null;

    function makeSky() {
      const geo = new THREE.SphereGeometry(1600, 32, 16);
      const material = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color('#459ec9') }, mid: { value: new THREE.Color('#9ad8e6') }, low: { value: new THREE.Color('#ffedcf') }, sunDir: { value: new THREE.Vector3(-0.62, 0.18, 0.66).normalize() }, night: { value: 0 } },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; uniform float night; varying vec3 vDir;
          void main(){ float h = vDir.y; vec3 c = mix(low, mid, smoothstep(-0.02, 0.12, h)); c = mix(c, top, smoothstep(0.1, 0.55, h));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0); c += vec3(1.0,0.75,0.45) * pow(s, 64.0) * 1.4 * (1.0 - night) + vec3(1.0,0.6,0.35) * pow(s, 6.0) * 0.25 * (1.0 - night);
          c = mix(c, vec3(0.05,0.07,0.16) + vec3(0.12,0.08,0.2) * (1.0 - smoothstep(0.0,0.4,h)), night);
          c = mix(low, c, smoothstep(.005,.16,h));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          }`,
      });
      return { mesh: new THREE.Mesh(geo, material), material };
    }

    function octagonShape(apothem) {
      const pts = [];
      // Shape y is negated so that rotateX(−90°) puts board y on world +Z with normals up.
      for (let k = 0; k < SIDES; k++) { const [x, y] = vertex(k, -1, apothem); pts.push(new THREE.Vector2(x, -y)); }
      return pts;
    }
    // Shapes are drawn in (x, y) and rotated so shape-y lands on world +Z.
    function flatRing(outerApo, innerApo, material, y, depth) {
      const shape = new THREE.Shape(octagonShape(outerApo));
      if (innerApo) shape.holes.push(new THREE.Path(octagonShape(innerApo).reverse()));
      const geo = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2); // (x, y, z) → (x, z, −y): extrusion goes up, −shape-y lands on +Z
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.y = y;
      // Planar UVs in world units.
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getZ(i) / 6);
      geo.computeVertexNormals();
      return mesh;
    }

    function buildWorld() {
      oldTown?.userData.release();
      worldGroup.clear();
      tileGroups.length = 0; pickables.length = 0; signs.length = 0; windowsLit.length = 0; boats.length = 0;
      assetReport = { external: 0, local: 0, errors: 0 };
      const quay = layout.apo - LANE;
      const outer = layout.outer + 8;

      // Land: one solid octagonal ring from below the sea up to street level, then the street.
      const land = flatRing(outer, quay, std('#857a68', 0.9, 0, { side: THREE.DoubleSide }), SEA - 3, -SEA + 3 - 0.02);
      land.receiveShadow = true;
      worldGroup.add(land);
      const pavingMat = std('#ffffff', 0.78, 0, { map: repeatTex(TEX.paving(), 1, 1) });
      pavingMat.map.repeat.set(1, 1);
      const street = flatRing(layout.apo + 1.2, quay, pavingMat, 0.0);
      street.receiveShadow = true;
      worldGroup.add(street);
      const shade = canvasTexture('arcade-shade', 4, 128, (g,w,h) => {
        const gradient = g.createLinearGradient(0,0,0,h);
        gradient.addColorStop(0,'#331d20bb');
        gradient.addColorStop(.32,'#37242254');
        gradient.addColorStop(1,'#44202500');
        g.fillStyle=gradient;g.fillRect(0,0,w,h);
      });
      const lip = flatRing(layout.apo-.78, layout.apo-3.2, new THREE.MeshBasicMaterial({
        map:shade, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1,
      }), .014);
      const uv=lip.geometry.attributes.uv;
      for(let i=0;i<uv.count;i++) {
        const x=Math.abs(uv.getX(i)*6), z=Math.abs(uv.getY(i)*6);
        uv.setXY(i,.5,(Math.max(x,z,(x+z)*Math.SQRT1_2)-layout.apo+3.2)/2.42);
      }
      worldGroup.add(lip);
      const lot = flatRing(outer, layout.apo + 1.2, std('#739451', 0.95), 0.0);
      lot.receiveShadow = true;
      worldGroup.add(lot);
      const coping = flatRing(quay + 0.7, quay, std('#7a6e5d', 0.7), 0.01, 0.125);
      worldGroup.add(coping);

      if (lagoon) lagoon.dispose();
      lagoon = CityHarbourScenery.lagoon({
        renderer, scene, camera, normal: TEX.waterNormal(), sea: SEA, quay,
      });
      worldGroup.add(lagoon.surface);

      // Seawall face stepping into the water (a wet dark band at the waterline).
      const wall = flatRing(quay + 0.01, quay - 0.4, std('#5b5246', 0.6), SEA - 0.6, -SEA + 0.6);
      worldGroup.add(wall);

      // Far shore: hills, scattered houses and trees beyond the town, plus an island in the bay.
      const shore = farShore(outer);
      worldGroup.add(shore);
      worldGroup.add(island());

      // Tiles: plots, buildings, signboards, lamps.
      const tiles = state?.tiles || world.tiles;
      for (let index = 0; index < layout.count; index++) {
        const f = layout.frames[index];
        const tile = tiles[index] || {};
        const holder = new THREE.Group();
        const [x, y] = at(f, 0, 0, 0);
        holder.position.set(x, 0, y);
        holder.rotation.y = Math.atan2(-f.ty, f.tx);
        holder.userData.tile = index;
        const building = buildingFor(tile, index);
        building.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
        if (building.userData.source === 'local') optimise(building);
        else safeOptimise(building);
        holder.add(building);
        // invisible pick plate covering the tile's street + plot
        const plate = new THREE.Mesh(new THREE.BoxGeometry(TW - 0.2, 0.2, DEPTH + LANE), new THREE.MeshBasicMaterial({ visible: false }));
        plate.position.set(0, 0.1, (LANE - DEPTH) / 2);
        plate.userData.tile = index;
        holder.add(plate);
        pickables.push(plate, building);
        building.userData.tile = index;
        // Signboard over the arcade; repainted on change of ownership. A building from the
        // pack brings its own board (userData.signBoard): it is tinted and its plate repainted.
        if (tile.dock && building.userData.signPlate) {
          const plate=building.userData.signPlate;
          plate.material.map=signTexture(null,tile.name);
          plate.material.color.set('#ffffff');
        }
        if (tile.type === 'property' && building.userData?.signBoard) {
          signs[index] = { asset: building, owner: undefined, lit: undefined };
        } else if (tile.type === 'property') {
          const sign = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.95, 0.12), [M.woodDark(), M.woodDark(), M.woodDark(), M.woodDark(), new THREE.MeshStandardMaterial({ map: signTexture(null, tile.name), roughness: 0.6 }), M.woodDark()]);
          sign.position.set(0, assetSignHeight(building), 1.35);
          sign.name = 'owner-sign';
          holder.add(sign);
          signs[index] = { mesh: sign, owner: undefined };
        }
        // Docks reach into the bay.
        if (tile.dock) holder.add(pier(index));
        tileGroups[index] = { holder, building, f };
        worldGroup.add(holder);
      }
      // Trees in the back lots and along the quay corners.
      oldTown=CityHarbourScenery.scenery({
        layout, hash, at, ground: shore.userData.ground, canvasTexture, sea: SEA, quality, bulb: M.bulb(), tiles,
      });
      worldGroup.add(oldTown);
      for (let k = 0; k < 4; k++) boats.push(makeBoat(k));
      boats.forEach(boat => worldGroup.add(boat.group));
      rain = makeRain();
      scene.add(rain);
      envDirty = true;
    }

    function assetSignHeight(building) {
      const named = building.getObjectByName?.('sign');
      if (named) {
        const p = new THREE.Vector3();
        named.getWorldPosition(p);
        building.parent?.worldToLocal?.(p);
      }
      return 3.35;
    }

    // Merge static parts of an external asset but never touch named nodes or their subtrees.
    function safeOptimise(group) {
      try { optimise(group); } catch (error) { console.warn('asset merge skipped', error); }
    }

    function pier(index) {
      const g = new THREE.Group();
      const len = 14;
      box(3.6, 0.35, len, M.wood(), 0, -0.35, LANE + len / 2 - 0.3, g);
      const teak = mat('teak', () => std('#905c38', .75));
      for (const x of [-1.65,1.65]) {
        for(let k=0;k<6;k++) {
          const z=LANE+.8+k*2.5;
          cyl(.16,.2,4.05,M.woodDark(),x,SEA-1.6,z,g);
          cyl(.184,.184,.15,M.trim(),x,.7,z,g);
          if(k<5 && (x<0 || k<2)) {
            for(const y of [.35,.67])box(.1,.09,2.54,teak,x,y,z+1.25,g);
          }
          if(!k || k===5) {
            cyl(.115,.115,.26,M.bulb(),x,.87,z,g);
            cyl(.065,.195,.15,M.iron(),x,1.13,z,g);
          }
        }
      }
      for(let k=0;k<22;k++)box(3.48,.045,.594,k%3?teak:M.wood(),0,-.015,LANE+.1+k*.632,g);
      for(const [x,y,z] of [[-.93,0,11.3],[-.93,0,12.5],[-.93,.99,12.5],[.73,0,5.4]]) {
        box(1,.94,.96,M.wood(),x,y+.04,LANE+z,g);
        for(const side of [-1,1]) {
          box(.104,.99,1.014,teak,x+side*.4,y+.04,LANE+z,g);
          box(.09,1.22,.065,teak,x,y-.08,LANE+z+side*.5,g).rotation.z=.74;
        }
      }
      const boat = boatMesh(index%3 ? '#275e76' : '#127974',8.4,2.7);
      boat.position.set(3.72,SEA,LANE+len-2.4);
      boat.rotation.y = -Math.PI/2;
      g.add(boat);
      return optimise(g);
    }

    // Length runs along local X, with the pointed bow away from the wake.
    function boatMesh(color, len = 7, wid = 2.2) {
      const g = new THREE.Group(), L=len/2, W=wid/2;
      const paint=mat('hull'+color,()=>std(color,.49));
      const red=mat('rescue-red',()=>std('#d44428',.56));
      const glass=mat('wheelhouse',()=>std('#234653',.28,.12,{emissive:'#113137',emissiveIntensity:.6}));
      const profile = new THREE.Shape();
      profile.moveTo(-L,-W*.8);
      profile.quadraticCurveTo(-L,-W,-L*.7,-W);
      profile.lineTo(.48*L,-W);
      profile.quadraticCurveTo(.86*L,-.85*W,L,0);
      profile.quadraticCurveTo(.86*L,.85*W,.48*L,W);
      profile.lineTo(-L*.7,W);
      profile.quadraticCurveTo(-L,W,-L,.8*W);
      profile.closePath();
      for (const [y,depth,scale,material] of [[-.36,1.02,.99,paint],[.16,.095,1.007,red],[.67,.115,1.025,M.trim()],[.79,.055,.98,M.woodDark()]]) {
        const geo=new THREE.ExtrudeGeometry(profile,{depth,curveSegments:5,bevelEnabled:false});
        geo.rotateX(-Math.PI/2);
        const mesh=new THREE.Mesh(geo,material);
        mesh.position.y=y;mesh.scale.set(scale,1,scale);
        mesh.castShadow=true;g.add(mesh);
      }
      const cx=-.14*L;
      box(len*.568,1.26,wid*.81,M.trim(),cx,.84,0,g);
      box(len*.59,.10,wid*.84,paint,cx,1.12,0,g);
      for(let j=0;j<5;j++)for(const side of [-1,1]) {
        box(len*.087,.59,.04,glass,cx+(j-2)*len*.109,1.33,side*W*.814,g);
      }
      for(const end of [-1,1]) {
        for(const side of [-1,1])box(.05,.56,W*.63,glass,cx+end*len*.285,1.35,side*W*.38,g);
        const ring=new THREE.Mesh(new THREE.TorusGeometry(.258,.082,6,18),red);
        ring.rotation.y=Math.PI/2;ring.position.set(cx+end*len*.305,1.29,0);g.add(ring);
        for(const side of [-1,1]) {
          box(.158,.124,.15,M.trim(),ring.position.x,1.23,side*.26,g);
          box(.154,.15,.127,M.trim(),ring.position.x,1.22+side*.26,0,g);
        }
      }
      box(len*.635,.123,wid*.97,red,cx,2.09,0,g);
      box(len*.64,.062,wid*.98,M.trim(),cx,2.075,0,g);
      for(let i=-3;i<=3;i++)box(len*.61,.04,.045,red,cx,2.21,i*W*.26,g);
      cyl(.033,.06,1.15,M.woodDark(),.22*L,2.2,0,g);
      cyl(.089,.089,.14,M.bulb(),.22*L,3.36,0,g);
      box(.72,.32,.033,red,.22*L-.36,2.94,0,g);
      box(.72,.1,.042,M.trim(),.22*L-.36,3.05,0,g);
      return optimise(g);
    }

    function makeBoat(k) {
      const colors = ['#2f6f8a', '#a7432f', '#3f6f45', '#7a5232'];
      const group = boatMesh(colors[k % 4], 6 + (k % 2) * 3, 2 + (k % 2) * 0.6);
      // V-shaped wake: two foam arms opening behind the stern and a turbulent centre stripe.
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(6, 16), new THREE.MeshBasicMaterial({ color: '#f2f8f6', transparent: true, opacity: 0.6, depthWrite: false, fog: true, map: canvasTexture('wake2', 64, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.lineCap = 'round';
        for (const side of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            g.strokeStyle = `rgba(255,255,255,${0.75 - k * 0.22})`;
            g.lineWidth = 3 - k * 0.7;
            g.beginPath(); g.moveTo(w / 2 + side * (2 + k * 2), 4 + k * 10); g.lineTo(w / 2 + side * (w / 2 - 3 - k * 4), h - 10); g.stroke();
          }
        }
        const centre = g.createLinearGradient(0, 0, 0, h); centre.addColorStop(0, 'rgba(255,255,255,0.85)'); centre.addColorStop(0.6, 'rgba(255,255,255,0.2)'); centre.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = centre; g.beginPath(); g.moveTo(w / 2 - 4, 0); g.lineTo(w / 2 + 4, 0); g.lineTo(w / 2 + 9, h); g.lineTo(w / 2 - 9, h); g.closePath(); g.fill();
        // fade the far end
        g.globalCompositeOperation = 'destination-in';
        const fade = g.createLinearGradient(0, 0, 0, h); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = fade; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
      }) }));
      wake.rotation.x = -Math.PI / 2;
      const holder = new THREE.Group();
      holder.add(group);
      wake.position.set(0, 0.04, 0);
      const wakeHolder = new THREE.Group();
      wakeHolder.add(wake);
      wake.rotation.z = -Math.PI / 2;
      wake.position.x = -11;
      holder.add(wakeHolder);
      return { group: holder, radius: 33 + k * 11, speed: 0.02 + k * 0.006, phase: k * 1.7, dir: k % 2 ? 1 : -1 };
    }

    function island() {
      const g = new THREE.Group();
      // A small terraced headland, with a sandy fringe and a low grass ridge.
      const rings=[[12.2,-.55],[11.25,.6],[9.4,1.5],[7.7,2.55],[6.7,3.4],[4.8,4.36],[3,4.55],[0,4.6]];
      const tones=['#8d8066','#e5c587','#d8b87f','#7d9f48','#579049','#85a94f','#8fb657','#a7b74a'];
      const verts=[], colours=[], faces=[], count=48;
      rings.forEach(([radius,y],j)=>{
        for(let i=0;i<count;i++){
          const a=i*TAU/count;
          const r=radius*(1+.057*Math.cos(5*a)+.032*Math.sin(8*a));
          const offset=hash(i,j,945)-.5;
          verts.push(-12+r*Math.cos(a),SEA+y+offset*.06*radius,8+r*Math.sin(a));
          const c=new THREE.Color(tones[j]).multiplyScalar(1+.34*offset);
          colours.push(c.r,c.g,c.b);
          if(j) {
            const k=j*count+i, l=j*count+(i+1)%count;
            faces.push(k-count,k,l,l,l-count,k-count);
          }
        }
      });
      const ground=new THREE.BufferGeometry();
      ground.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
      ground.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
      ground.setIndex(faces);
      ground.computeVertexNormals();
      const mound=new THREE.Mesh(ground,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95}));
      mound.receiveShadow=true;
      g.add(mound);
      // Keepers' cottage. The steps lead to the landing on the calm side.
      box(4.8,.4,3.4,M.stone(),-13.1,SEA+4.34,8,g);
      box(4.42,2.56,3,M.plasterOchre(),-13.1,SEA+4.74,8,g);
      for(const x of [-14.55,-11.65]){
        box(1.14,1.21,.13,M.trim(),x,SEA+5.48,9.52,g);
        box(.83,.94,.12,M.shutterBlue(),x,SEA+5.61,9.6,g);
        for(let k=0;k<5;k++)box(.78,.04,.055,M.woodDark(),x,SEA+5.72+k*.16,9.68,g);
      }
      box(.86,1.86,.16,M.woodDark(),-13.1,SEA+4.74,9.53,g);
      for(const s of [-1,1])box(5.14,.17,2.01,M.redRoof(),-13.1,SEA+7.47,8+s*.92,g).rotation.x=s*.39;
      box(5.2,.14,.2,M.brick(),-13.1,SEA+7.94,8,g);
      for(let k=0;k<13;k++){
        const y=4.72-Math.max(0,k-3)*.36;
        box(1.33,.46,.69,M.stone(),-13.1+.7*Math.sin(k*.39),SEA+y-.46,9.93+k*.62,g);
      }
      for(let k=0;k<12;k++)box(1.87,.14,.46,M.wood(),-13.75,SEA+1.28,17.9+k*.47,g);
      for(const x of [-14.53,-12.97])for(let j=0;j<4;j++){
        cyl(.094,.14,2.85,M.woodDark(),x,SEA-.92,18+j*1.63,g);
        cyl(.115,.115,.13,M.trim(),x,SEA+1.91,18+j*1.63,g);
      }
      // lighthouse
      const signal=mat('signal-red',()=>std('#cc4633',.58));
      for(let n=0;n<5;n++) cyl(1.3-.08*(n+1),1.3-.08*n,1.8,n%2?signal:M.trim(),-9,SEA+1.5+n*1.8,6,g,16);
      cyl(1.1, 1.1, 0.6, M.redRoof(), -9, SEA + 10.5, 6, g, 10);
      const beacon = cyl(0.6, 0.6, 1, M.bulb(), -9, SEA + 11.1, 6, g, 8);
      beacon.castShadow = false;
      cyl(.08,1.08,.84,signal,-9,SEA+12.1,6,g,16);
      cyl(.06,.06,.91,M.iron(),-9,SEA+12.87,6,g);
      for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        cyl(.045,.045,1.09,M.iron(),-9+.72*Math.cos(a),SEA+11.06,6+.72*Math.sin(a),g);
      }
      for(let k=0;k<12;k++) {
        const a=k*TAU/12;
        cyl(.035,.035,.82,M.iron(),-9+1.23*Math.cos(a),SEA+10.94,6+1.23*Math.sin(a),g);
      }
      const rail=new THREE.Mesh(new THREE.TorusGeometry(1.23,.055,6,24),M.iron());
      rail.rotation.x=Math.PI/2;
      rail.position.set(-9,SEA+11.76,6);
      g.add(rail);
      cyl(1.38,1.23,.17,M.trim(),-9,SEA+10.88,6,g,16);
      return optimise(g);
    }

    // Far shore: one height field shared by the ground mesh, the woods and every house foot.
    // Clean low shore land right behind the town, a belt of low woods with two or three small
    // back-street hamlets, then foothills and two hazier ridges well back — never a wall.
    function farShore(outer) {
      const g = new THREE.Group();
      const shoreR = outer / CUT + 2; // beyond the octagonal land's corners
      const bump = (d, c, w) => Math.exp(-(((d - c) / w) ** 2));
      const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
      function ground(a, r) {
        const d = r - shoreR;
        if (d <= 0) return -0.25;
        const n1 = Math.sin(a * 3 + 1) * 0.5 + Math.sin(a * 7 + 2) * 0.3 + Math.sin(a * 13 + 0.5) * 0.2;
        const n2 = Math.sin(a * 5 + d * 0.02) * 0.5 + Math.sin(a * 11 - d * 0.015) * 0.5;
        const n3 = Math.sin(a * 4 + 2.2) * 0.6 + Math.sin(a * 9 + 0.7) * 0.4;
        const rise = smooth(0, 14, d);
        return -0.25 + rise * (0.45 + 7 * bump(d, 105, 34) * (0.55 + 0.45 * n2) +
          30 * bump(d, 215, 62) * (0.5 + 0.5 * n1) + 58 * bump(d, 440, 120) * (0.62 + 0.38 * n3));
      }
      const segs = 160;
      const steps = [-12, 0, 3, 7, 12, 18, 26, 36, 48, 62, 78, 96, 116, 140, 166, 196, 230, 268, 310, 356, 406, 460, 520, 600, 700];
      const positions = [], colors = [], index = [];
      const low = new THREE.Color('#739451'), wood = new THREE.Color('#3a805b'), ridge = new THREE.Color('#3b7360'), far = new THREE.Color('#6c9e9d');
      const c = new THREE.Color();
      for (const step of steps) {
        const r = shoreR + step;
        for (let s = 0; s <= segs; s++) {
          const a = s / segs * TAU;
          const h = ground(a, r);
          positions.push(Math.cos(a) * r, h, Math.sin(a) * r);
          if (step < 30) c.copy(low).lerp(wood, smooth(4, 22, step));
          else if (step < 200) c.copy(wood).lerp(ridge, smooth(30, 200, step));
          else c.copy(ridge).lerp(far, smooth(200, 520, step));
          c.offsetHSL((hash(s, step | 0, 9) - 0.5) * 0.02, 0, (hash(s, step | 0, 8) - 0.5) * 0.04 + clamp(h / 300, 0, 0.06));
          colors.push(c.r, c.g, c.b);
        }
      }
      // Wind each quad counter-clockwise seen from above (a, a+1, b) so the faces point up.
      for (let r = 0; r < steps.length - 1; r++) for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s, b = a + segs + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      const hills = new THREE.Mesh(geo, mat('farHills', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })));
      hills.receiveShadow = true;
      hills.name = 'far-shore';
      g.add(hills);

      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      // Low hamlets: a few short back streets of small pitched-roof houses, feet on the ground field.
      const hamlets = [0.35, 1.55, 2.6, 3.75, 5.1].map((a, k) => ({ a: a + hash(k, 41) * 0.3, rows: 2 + (k % 2), per: 5 + Math.floor(hash(k, 42) * 4), d0: 9 + hash(k, 43) * 6 }));
      const spots = [];
      hamlets.forEach((hamlet, k) => {
        for (let row = 0; row < hamlet.rows; row++) for (let i = 0; i < hamlet.per; i++) {
          if (hash(k, row, i, 44) < 0.18) continue; // gaps: yards and lanes
          const d = hamlet.d0 + row * 9 + hash(k, row, i, 45) * 1.2;
          const r = shoreR + d;
          const a = hamlet.a + ((i - hamlet.per / 2) * 6.2 + (row % 2) * 2.4) / r;
          spots.push({ a, r, w: 3.4 + hash(k, row, i, 46) * 2, dd: 3.6 + hash(k, row, i, 47) * 1.6, h: 2.4 + hash(k, row, i, 48) * 1.8 });
        }
      });
      // A handful of lone farmsteads on the foothills.
      for (let k = 0; k < 10; k++) {
        const a = hash(k, 51) * TAU, r = shoreR + 70 + hash(k, 52) * 60;
        spots.push({ a, r, w: 3.2 + hash(k, 53) * 1.5, dd: 3.4, h: 2.4 });
      }
      const houseGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      const roofGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.25, 0);
      const houses = new THREE.InstancedMesh(houseGeo, mat('farHouse', () => std('#ffffff', 0.9)), spots.length);
      const roofs = new THREE.InstancedMesh(roofGeo, mat('farRoof', () => std('#ffffff', 0.8)), spots.length);
      const walls = ['#efe2c8', '#e8d7b8', '#f2ead8', '#d9c9a8', '#e6d2c0'].map(x => new THREE.Color(x));
      const tiles = ['#9c5340', '#8a4a38', '#6b5a4c', '#7d6f66', '#a0624a'].map(x => new THREE.Color(x));
      spots.forEach((spot, k) => {
        // Sit each house on the lowest point of its footprint and sink it a little.
        const foot = Math.min(ground(spot.a, spot.r - spot.dd / 2), ground(spot.a, spot.r + spot.dd / 2), ground(spot.a - spot.w / 2 / spot.r, spot.r), ground(spot.a + spot.w / 2 / spot.r, spot.r)) - 0.3;
        q.setFromAxisAngle(up, -spot.a);
        p.set(Math.cos(spot.a) * spot.r, foot, Math.sin(spot.a) * spot.r); s3.set(spot.dd, spot.h + 0.3, spot.w);
        m.compose(p, q, s3); houses.setMatrixAt(k, m); houses.setColorAt(k, walls[k % walls.length]);
        p.y = foot + spot.h + 0.3; s3.set(spot.dd * 1.12, spot.w * 0.36 / 0.75, spot.w * 1.15 / 0.866); // ridge runs inland, gable to the bay
        m.compose(p, q, s3); roofs.setMatrixAt(k, m); roofs.setColorAt(k, tiles[Math.floor(hash(k, 49) * tiles.length)]);
      });
      houses.castShadow = roofs.castShadow = true;
      houses.receiveShadow = true;
      g.add(houses, roofs);

      // Woods: clumped low trees on the shore belt (with trunks), larger canopy on the hills.
      const crowns = [], stems = [];
      for (let k = 0; k < 1400 && crowns.length < 760; k++) {
        const a = hash(k, 61) * TAU;
        const nearBelt = k % 3 !== 0;
        const d = nearBelt ? 4 + hash(k, 62) ** 1.4 * 60 : 60 + hash(k, 62) * 190;
        const clump = Math.sin(a * 17 + d * 0.11) + Math.sin(a * 6 - 1.3);
        if (clump < (nearBelt ? -0.5 : -0.8)) continue;
        const r = shoreR + d;
        if (spots.some(spot => Math.abs(spot.r - r) < 5 && Math.abs(spot.a - a) * r < 4.5)) continue; // keep yards clear
        const sc = nearBelt ? 1.3 + hash(k, 63) * 1.1 : 2.6 + hash(k, 63) * 2.4;
        const y = ground(a, r);
        crowns.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: y + (nearBelt ? 1.55 * sc : 0.26 * sc), sc, rot: hash(k, 64) * TAU, palm: hash(k, 65) < 0.3 });
        if (nearBelt) stems.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y, sc });
      }
      const crownMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), M.leaf(), crowns.length);
      const tint = [new THREE.Color('#ffffff'), new THREE.Color('#d8e8c0'), new THREE.Color('#c0d0b0')];
      crowns.forEach((t, k) => {
        q.setFromAxisAngle(up, t.rot);
        p.set(t.x, t.y, t.z); s3.set(t.sc, t.sc * (t.palm ? 0.7 : 0.95), t.sc);
        m.compose(p, q, s3); crownMesh.setMatrixAt(k, m); crownMesh.setColorAt(k, tint[k % 3]);
      });
      const stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.2, 1, 5).translate(0, 0.5, 0), M.trunk(), stems.length);
      stems.forEach((t, k) => { q.identity(); p.set(t.x, t.y - 0.2, t.z); s3.set(t.sc, t.sc * 1.85, t.sc); m.compose(p, q, s3); stemMesh.setMatrixAt(k, m); });
      crownMesh.castShadow = true;
      g.add(crownMesh, stemMesh);
      g.userData.ground = ground;
      return g;
    }

    function makeRain() {
      const count = 1800;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 6);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#cfe2ee', transparent: true, opacity: 0.0, depthWrite: false }));
      lines.frustumCulled = false;
      lines.userData.seeds = Array.from({ length: count }, (_, k) => [hash(k, 1), hash(k, 2), hash(k, 3)]);
      return lines;
    }

    // ---- pieces ----------------------------------------------------------------------------
    const pieces = new Map();
    const pieceGroup = new THREE.Group();
    scene.add(pieceGroup);
    const merchants = new Map();
    const ringGeo = new THREE.TorusGeometry(.691,.045,8,40);
    const soleGeo = new THREE.CylinderGeometry(.612,.616,.051,36);
    const shadowGeo = new THREE.PlaneGeometry(1.95,1.95).rotateX(-Math.PI/2);
    const shadowMat = new THREE.MeshBasicMaterial({
      transparent:true,depthWrite:false,opacity:.68,
      map:canvasTexture('merchant-shadow',64,64,g=>{
        const fill=g.createRadialGradient(32,32,0,32,32,32);
        fill.addColorStop(0,'#231916ed');fill.addColorStop(.54,'#271c17ac');fill.addColorStop(1,'#24151700');
        g.fillStyle=fill;g.fillRect(0,0,64,64);
      }),
    });
    function makePiece(player) {
      let g = merchants.get(player.id);
      if(!g) {
        const colors=colorsOf(player.id);
        const index=Math.max(0,world.participants.findIndex(p=>p.id===player.id));
        const {body,pose}=CityHarbourMerchants.create(index,colors);
        g=new THREE.Group();
        const crest=new THREE.Sprite(new THREE.SpriteMaterial({
          map:markTexture(player.id),depthTest:true,transparent:true,depthWrite:false,
        }));
        crest.position.y=3.068;
        const ring=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:'#ffe08a'}));
        ring.rotation.x=Math.PI/2; ring.position.y=.051;
        const sole=new THREE.Mesh(soleGeo,std(colors.G,.61,.08));
        sole.position.y=.026;
        const edge=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:colors.T}));
        edge.rotation.x=Math.PI/2;edge.scale.set(.854,.854,.43);edge.position.y=.051;
        const shadow=new THREE.Mesh(shadowGeo,shadowMat);
        g.add(shadow,sole,edge,body,ring,crest);
        g.userData={ring,body,pose,crest,shadow,sole,edge,player:player.id};
        merchants.set(player.id,g);
      }
      pieceGroup.add(g);
      return g;
    }

    const visitorsAt = index => state.players.filter(player => !player.bankrupt && player.position === index);
    const actorId = () => turnRoute?.player ?? state.current;
    const lanePoint = index => at(layout.frames[index] || layout.frames[0], 0, WALK, 0);
    function restFor(player) {
      const f = layout.frames[player.position] || layout.frames[0];
      if (stage && stage.player === player.id && stage.tile === player.position && SHOTS[stage.type]?.piece !== undefined) {
        return at(f, SHOTS[stage.type].piece, WALK - 0.4, 0);
      }
      const visitors = visitorsAt(player.position);
      const blocked = stage && stage.tile === player.position ? SHOTS[stage.type]?.piece : undefined;
      if (blocked !== undefined && visitors.length > 1) {
        const others = visitors.filter(item => item.id !== stage.player);
        const slot = others.findIndex(item => item.id === player.id);
        // Leave a clear sight line to the performer and their gesture.
        const free = [-3.1,-1.55,0,1.55,3.1].filter(x => Math.abs(x-blocked)>1.47);
        if (slot >= 0 && others.length <= free.length) {
          free.sort((a,b)=>Math.abs(b-blocked)-Math.abs(a-blocked));
          return at(f,free[slot],WALK-.94,0);
        }
        if (slot >= 0) return at(f, (slot%5-2)*1.55, 3.49-Math.floor(slot/5)*.96,0);
      }
      const priority = id => id === tracked ? 0 : id === actorId() ? 1 : 2;
      visitors.sort((a, b) => priority(a.id) - priority(b.id));
      const slot = visitors.findIndex(item => item.id === player.id);
      // Stay in the walkable strip even when all 20 merchants share one stop.
      const cols = visitors.length > 16 ? 5 : Math.min(4, visitors.length);
      const row = Math.floor(slot / cols), col = slot % cols;
      const inRow = Math.min(cols, visitors.length - row * cols);
      // Centre a followed merchant at the front so the rest of the group
      // remains in frame. Alternate rows leave gaps between the silhouettes.
      const center=Math.floor(inRow/2);
      const order=tracked && visitors[0]?.id===tracked && row===0
        ? (col===0?center:col<=center?col-1:col) : col;
      if (visitors.length <= 4) return at(f,(order-(inRow-1)/2)*2.05,WALK,0);
      const shift = f.slot===0 ? .59 : f.slot===layout.per-1 ? -.59 : 0;
      const space = cols===5 ? 1.46 : 1.88;
      const stagger = (row % 2 ? .18 : -.18) * space;
      return at(f,shift+stagger+(order-(inRow-1)/2)*space,WALK+.82-row*(visitors.length>12 ? 1.13 : 1.55),0);
    }
    function readRoute(event) {
      const { from, to, dice } = event.data || {};
      if (!layout.frames[from] || !layout.frames[to] || !Array.isArray(dice)) return null;
      const total = dice.reduce((sum, value) => sum + value, 0);
      const stops = Array.from({ length: total + 1 }, (_, step) => (from + step) % layout.count);
      const points = [];
      for (let i = 0; i < stops.length; i++) {
        const f = layout.frames[stops[i]];
        if (i && f.side !== layout.frames[stops[i - 1]].side) {
          const [x, y] = vertex(f.side, -1, layout.apo - WALK);
          points.push([x, y, 0]);
        }
        points.push(lanePoint(stops[i]));
      }
      return { player: event.player, from, to, stops, points, arrived: false };
    }
    function syncPieces(snap) {
      // Give a stride room to read at normal speed. Keep fast playback timings.
      const hopMs = speed >= 8 ? 27 : speed === 1 ? 240 : 135 / Math.sqrt(speed);
      const n = layout.count;
      for (const player of state.players) {
        let piece = pieces.get(player.id);
        if (!piece) {
          piece = { id: player.id, tile: player.position, pos: restFor(player), path: null, alpha: player.bankrupt ? 0 : 1, gone: player.bankrupt, mesh: makePiece(player), heading: 0 };
          pieces.set(player.id, piece);
          continue;
        }
        piece.gone = player.bankrupt;
        if (piece.tile === player.position) continue;
        const points = [piece.pos.slice(), lanePoint(piece.tile)];
        let jump = false;
        if (turnRoute?.player === player.id && turnRoute.from === piece.tile && turnRoute.to === player.position) {
          points.push(...turnRoute.points.slice(1));
        } else {
          const forward = ((player.position - piece.tile) % n + n) % n;
          const backward = ((piece.tile - player.position) % n + n) % n;
          if (forward <= 18) for (let i = 1; i <= forward; i++) points.push(lanePoint((piece.tile + i) % n));
          else if (backward <= 8) for (let i = 1; i <= backward; i++) points.push(lanePoint((piece.tile - i + n) % n));
          else { points.push(lanePoint(player.position)); jump = true; }
        }
        points.push(restFor(player));
        piece.tile = player.position;
        if (reduced || snap) {
          piece.pos = points[points.length - 1];
          piece.path = null;
        } else {
          const distance = [0];
          for (let i = 1; i < points.length; i++) {
            const a = points[i - 1], b = points[i];
            distance.push(distance[i - 1] + Math.max(1.1, Math.hypot(b[0] - a[0], b[1] - a[1])));
          }
          piece.path = { points, distance, start: performance.now(), rate: jump ? hopMs * 10 / distance.at(-1) : hopMs / TW, jump };
        }
      }
      for (const [id, piece] of [...pieces]) if (!state.players.some(player => player.id === id)) { pieceGroup.remove(piece.mesh); pieces.delete(id); }
    }
    function advancePieces() {
      let moving = false;
      for (const player of state.players) {
        const piece = pieces.get(player.id);
        if (!piece) continue;
        if (piece.gone && !piece.path) {
          piece.alpha = reduced ? 0 : Math.max(0, piece.alpha - 0.05);
          if (piece.alpha > 0) moving = true;
          continue;
        }
        piece.alpha = 1;
        if (piece.path) {
          const { points, distance, start, rate, jump } = piece.path;
          const traveled = Math.max(0, (clock - start) / rate);
          const next = distance.findIndex(value => value > traveled);
          if (reduced || next < 0) {
            piece.pos = points[points.length - 1].slice();
            piece.path = null;
          } else {
            const segment = next - 1;
            const f = (traveled - distance[segment]) / (distance[next] - distance[segment]);
            const a = points[segment], b = points[next];
            const arc = jump ? Math.sin(f * Math.PI) * 5 : 0;
            piece.stride = traveled * TAU / 8;
            piece.pos = [mix(a[0], b[0], f), mix(a[1], b[1], f), arc];
            if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.2) piece.heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
            moving = true;
          }
        } else {
          const goalPos = restFor(player);
          const dx = goalPos[0] - piece.pos[0], dy = goalPos[1] - piece.pos[1];
          if (Math.abs(dx) + Math.abs(dy) > 0.02) {
            const k = reduced ? 1 : 0.25;
            piece.pos = [piece.pos[0] + dx * k, piece.pos[1] + dy * k, 0];
            moving = true;
          }
        }
      }
      if (turnRoute && !turnRoute.arrived && !pieces.get(turnRoute.player)?.path) arriveTurn();
      return moving;
    }
    function placePieces() {
      const actor = state ? actorId() : null;
      const counts=new Map();
      for(const piece of pieces.values()) if(!piece.gone)counts.set(piece.tile,(counts.get(piece.tile)||0)+1);
      for (const piece of pieces.values()) {
        const mesh = piece.mesh;
        mesh.visible = piece.alpha > 0.02;
        mesh.position.set(piece.pos[0], (piece.pos[2] || 0) + 0.02, piece.pos[1]);
        if (!piece.path) {
          const f = layout.frames[piece.tile];
          if (f) piece.heading = inwardYaw(f);
        }
        const emphasis = piece.id === actor || piece.id === tracked;
        const count=piece.path ? 1 : counts.get(piece.tile);
        const featured=stage?.player===piece.id;
        const scale = featured ? 1.35 : stage?.tile === piece.tile && count > 4 ? .81 : count > 16 ? .85 : count > 12 ? .92 : count > 8 ? 1.045 : 1.19;
        mesh.scale.setScalar(scale);
        const {ring,crest,pose,body,shadow,sole,edge}=mesh.userData;
        const moving=!!piece.path;
        const dx=camera.position.x-mesh.position.x, dz=camera.position.z-mesh.position.z;
        const delta=Math.atan2(dx,dz)-piece.heading;
        const turn=moving?0:clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-.68,.68);
        mesh.rotation.y=piece.heading+turn*.63;
        pose(ambient,piece.stride||0,moving,reduced,turn*.37,featured?stage.type:null,featured?stageT():0);
        body.position.y+=moving?0:.05;
        sole.visible=edge.visible=!moving;
        shadow.position.y=-(piece.pos[2]||0)/scale;
        ring.visible=emphasis&&!moving;
        ring.material.color.set(piece.id===tracked?'#8ad8ff':'#ffe08a');
        // A crowd gets one active badge. Individual merchants keep their own
        // shop mark while travelling, and the public roster still shows everyone.
        const focus=tracked || actor;
        crest.visible=!stage && (piece.id===focus || moving || count<=2);
        const near=clamp((cam.zoom-3)/2.5,0,1);
        crest.scale.setScalar(emphasis ? mix(1,.646,near) : mix(.77,.55,near));
      }
    }
    function arriveTurn() {
      if (!turnRoute || turnRoute.arrived) return;
      turnRoute.arrived = true;
      if (directingRoute) frameTurn(turnRoute.to, true);
    }
    const walking = () => [...pieces.values()].some(piece => piece.path);
    function resolveWalkers() { const done = waiters; waiters = []; done.forEach(resolve => resolve()); }
    function snapWalks() {
      for (const piece of pieces.values()) {
        if (!piece.path) continue;
        piece.pos = piece.path.points.at(-1).slice();
        piece.path = null;
      }
      arriveTurn();
      resolveWalkers();
    }

    // ---- ownership on the buildings ----------------------------------------------------------
    function ownerShown(tile, index) {
      if (stage && stage.type === 'buy' && stage.tile === index && stageT() < STRIKE) return null;
      return tile.owner || null;
    }
    // How many window panes glow: owned shops light up at night or in rain, a purchase lights
    // them one after another, a bankruptcy puts them out.
    function shopLights(tile, index, owner, total) {
      if (!total) return 0;
      if (stage && stage.tile === index) {
        const t = stageT();
        if (stage.type === 'buy') return Math.round(total * BUY_LAMPS.filter(at => t >= at).length / BUY_LAMPS.length);
        if (stage.type === 'bankruptcy') return t < 0.5 ? total : 0;
        if (stage.type === 'upgrade' || stage.type === 'rent') return total;
      }
      if (!owner) return 0;
      return env.night > 0.3 || env.rain > 0.5 || hash(index, 77) < 0.5 ? total : Math.ceil(total / 3);
    }
    function syncSigns() {
      if (!state) return;
      for (let index = 0; index < layout.count; index++) {
        const sign = signs[index];
        if (!sign) continue;
        const tile = state.tiles[index];
        const owner = ownerShown(tile, index);
        if (sign.asset) {
          const pack = globalThis.CityThreeBuildings;
          if (sign.owner !== owner) {
            sign.owner = owner;
            pack?.setOwner?.(sign.asset, owner ? colorsOf(owner).G : null);
            const plate = sign.asset.userData.signPlate;
            if (plate) { plate.material.map = signTexture(owner, tile.name); plate.material.color?.set('#ffffff'); plate.material.needsUpdate = true; }
          }
          const lit = shopLights(tile, index, owner, sign.asset.userData.lights?.length || 0);
          if (sign.lit !== lit) { sign.lit = lit; pack?.setLights?.(sign.asset, lit); }
          continue;
        }
        if (sign.owner === owner) continue;
        sign.owner = owner;
        sign.mesh.material[4].map = signTexture(owner, tile.name);
        sign.mesh.material[4].needsUpdate = true;
      }
    }

    // ---- staged shows -----------------------------------------------------------------------
    const SHOTS = {
      buy: { yaw: 0.42, pitch: 0.2, dist: 26, u: -1.2, v: 2.2, z: 3.0, piece: -3.0 },
      upgrade: { yaw: 0.3, pitch: 0.26, dist: 28, u: -1, v: 2, z: 3.6, piece: -3.0 },
      rent: { yaw: -0.36, pitch: 0.3, dist: 28, u: 0.8, v: 2.2, z: 2.4 },
      bankruptcy: { yaw: 0.05, pitch: 0.28, dist: 28, u: 0, v: 1.5, z: 2.6, piece: 3.2 },
      penalty: { yaw: -0.5, pitch: 0.28, dist: 24, u: 0.4, v: 1.8, z: 2.4, piece: -2.4 },
      bonus: { yaw: -0.3, pitch: 0.34, dist: 28, u: -1.2, v: 1.8, z: 2.2, piece: 0.8 },
      fee: { yaw: 0.4, pitch: 0.38, dist: 30, u: 0, v: 2.3, z: 2.2 },
      restock: { yaw: 0.65, pitch: 0.42, dist: 40, u: 0, v: LANE + 5, z: 1 },
      delivery: { yaw: 0.8, pitch: 0.38, dist: 48, u: 0, v: LANE + 9, z: 1 },
      monsoon: { yaw: 0.05, pitch: 0.5, dist: 170, u: 0, v: 3, z: 0 },
      lantern: { yaw: 0.12, pitch: 0.46, dist: 150, u: 0, v: 3, z: 0 },
    };
    const props = new THREE.Group();
    scene.add(props);
    let propState = null;
    const stageT = () => (!stage ? 0 : stage.reduced ? 1 : clamp((clock - stage.start) / stage.duration, 0, 1));
    const BASE = () => layout.outer * 2.55;
    const distFor = zoom => BASE() / Math.pow(Math.max(0.3, zoom), 1.4);
    const zoomFor = dist => Math.pow(BASE() / dist, 1 / 1.4);
    function stageShot() {
      const shot = SHOTS[stage.type];
      const f = layout.frames[stage.tile];
      if (!shot || !f || stage.manual) return;
      const target = at(f, shot.u, shot.v, 0);
      goal.yaw = shortestYaw(inwardYaw(f) + shot.yaw);
      goal.pitch = shot.pitch;
      goal.zoom = zoomFor(shot.dist);
      goal.tx = target[0]; goal.ty = target[1]; goal.tz = shot.z;
      cameraLag = 190;
    }
    function local(f, u, v, h) {
      const [x, y] = at(f, u, v);
      return new THREE.Vector3(x, h, y);
    }
    function buildProps() {
      if (propState?.pack) {
        const { pivot, halves, rest, saved } = propState.pack;
        pivot.rotation.x = rest;
        halves.forEach((half, k) => { half.position.copy(saved[k].p); half.rotation.copy(saved[k].r); half.visible = saved[k].v; });
      }
      props.clear();
      propState = null;
      if (!stage) return;
      const f = layout.frames[stage.tile];
      const holder = new THREE.Group();
      const [x, y] = at(f, 0, 0);
      holder.position.set(x, 0, y);
      holder.rotation.y = Math.atan2(-f.ty, f.tx);
      props.add(holder);
      propState = { holder, f };
      if (stage.type === 'buy' || stage.type === 'upgrade') {
        // Three paper lanterns that light one after another once the deal is struck.
        const lamps = [];
        for (let k = 0; k < 3; k++) {
          const m = new THREE.MeshStandardMaterial({ color: '#c8402e', roughness: 0.6, emissive: '#ff9040', emissiveIntensity: 0 });
          const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), m);
          lantern.scale.y = 1.25;
          lantern.position.set(-2.6 + k * 2.6, 2.75, 1.7);
          holder.add(lantern);
          lamps.push(lantern);
        }
        const glow = new THREE.PointLight('#ffb060', 0, 16, 1.4);
        glow.position.set(0, 2.6, 2.6);
        holder.add(glow);
        // Brass coins flying from the piece to the counter.
        const coins = [];
        for (let k = 0; k < 6; k++) {
          const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12), M.gold());
          coin.visible = false;
          holder.add(coin);
          coins.push(coin);
        }
        // Owner seal stamped on the signboard.
        const seal = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ map: stage.player ? markTexture(stage.player) : null, transparent: true }));
        seal.position.set(1.95, 3.35, 1.43);
        seal.visible = false;
        holder.add(seal);
        Object.assign(propState, { lamps, glow, coins, seal });
      }
      if (stage.type === 'penalty' || stage.type === 'fee' || stage.type === 'bonus') {
        const packAwning = tileGroups[stage.tile]?.building?.userData?.awning;
        if (packAwning && (stage.card === 'awning' || stage.type === 'penalty')) {
          const halves = packAwning.userData.halves?.length ? packAwning.userData.halves : packAwning.children;
          propState.pack = { pivot: packAwning, halves, rest: packAwning.userData.rest?.rotationX ?? packAwning.rotation.x, saved: halves.map(h => ({ p: h.position.clone(), r: h.rotation.clone(), v: h.visible })) };
        } else if (stage.card === 'awning' || stage.type === 'penalty') {
          // A canvas stall awning on two poles: flaps, slips a hook, tears in two.
          const segs = 12;
          const make = (side) => {
            const geo = new THREE.PlaneGeometry(2.4, 2.4, segs, segs);
            geo.translate(side * 1.2, 0, 0);
            const mesh = new THREE.Mesh(geo, M.awningA());
            mesh.castShadow = true;
            mesh.userData.base = geo.attributes.position.array.slice();
            return mesh;
          };
          const left = make(-1), right = make(1);
          const canopy = new THREE.Group();
          canopy.add(left, right);
          canopy.position.set(0.6, 2.9, 2.6);
          canopy.rotation.x = -Math.PI / 2 + 0.28;
          holder.add(canopy);
          for (const dx of [-1.8, 3.0]) cyl(0.08, 0.08, 2.9, M.woodDark(), dx, 0, 3.7, holder, 6);
          box(3.4, 1.0, 1.1, M.wood(), 0.6, 0, 3.0, holder);
          Object.assign(propState, { canopy, left, right });
        }
        // The port authority slip on a post, stamped before the amount is shown.
        const slipMat = new THREE.MeshStandardMaterial({ map: slipTexture(), roughness: 0.9, side: THREE.DoubleSide });
        const slip = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.2), slipMat);
        slip.position.set(-2.6, 2.0, 3.4);
        slip.rotation.y = 0.25;
        slip.scale.setScalar(0.001);
        holder.add(slip);
        cyl(0.07, 0.07, 1.0, M.woodDark(), -2.6, 0, 3.38, holder, 6);
        const stamp = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ map: stampTexture(), transparent: true, side: THREE.DoubleSide }));
        stamp.position.set(-2.55, 1.7, 3.45);
        stamp.rotation.y = 0.25;
        stamp.visible = false;
        holder.add(stamp);
        Object.assign(propState, { slip, stamp });
      }
      if (stage.type === 'delivery' || stage.type === 'restock') {
        const crates = [];
        for (let k = 0; k < Math.max(2, (stage.goods || []).length); k++) {
          const crate = box(1, 1, 1, M.wood(), 0, 0, 0, holder);
          crates.push(crate);
        }
        const lighter = boatMesh('#7a5232', 7.5, 2.4);
        holder.add(lighter);
        Object.assign(propState, { crates, lighter });
      }
      if (stage.type === 'bankruptcy') {
        const shutter = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.8), M.zinc());
        shutter.position.set(0, 2.8, 1.05);
        holder.add(shutter);
        Object.assign(propState, { shutter });
      }
    }
    function slipTexture() {
      return canvasTexture('slip', 128, 160, (g, w, h) => {
        g.fillStyle = '#f6edd6'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#7a2b20'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center';
        g.fillText('港务单', w / 2, 30);
        g.fillStyle = '#5a5045';
        for (let k = 0; k < 6; k++) g.fillRect(16, 46 + k * 16, w - 32 - (k % 3) * 14, 4);
      });
    }
    function stampTexture() {
      return canvasTexture('stamp', 64, 64, (g) => {
        g.strokeStyle = '#c0282a'; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 28, 0, TAU); g.stroke();
        g.fillStyle = '#c0282a'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('讫', 32, 34);
      });
    }
    const anchorsWorld = {};
    function animateProps() {
      for (const key of Object.keys(anchorsWorld)) delete anchorsWorld[key];
      if (!stage || !propState) return;
      const t = stageT();
      const { holder, f } = propState;
      const L = (u, v, h) => local(f, u, v, h);
      const top = 8;
      anchorsWorld.roof = L(0, -2, top);
      anchorsWorld.sign = L(0, 1.4, 3.35);
      anchorsWorld.signL = L(-1.8, 1.4, 3.35);
      anchorsWorld.signR = L(1.8, 1.4, 3.35);
      const actor = stage.player && pieces.get(stage.player);
      if (actor) anchorsWorld.piece = new THREE.Vector3(actor.pos[0], 2.6, actor.pos[1]);
      if (propState.lamps) {
        propState.lamps.forEach((lamp, k) => { lamp.material.emissiveIntensity = t >= BUY_LAMPS[k] ? 2.2 : 0; });
        propState.glow.intensity = t >= BUY_LAMPS[0] ? 18 * span01(t, BUY_LAMPS[0], BUY_LAMPS[2]) : 0;
        const from = actor ? new THREE.Vector3(actor.pos[0], 1.8, actor.pos[1]) : L(-3, WALK, 1.8);
        propState.coins.forEach((coin, k) => {
          const u = span01(t, 0.29 + k * 0.025, 0.42 + k * 0.025);
          coin.visible = u > 0 && u < 1;
          if (!coin.visible) return;
          const to = L(0.85, 2.6, 1.3);
          const p = from.clone().lerp(to, u);
          p.y += Math.sin(Math.PI * u) * 2.4;
          holder.worldToLocal(p);
          coin.position.copy(p);
          coin.rotation.x = u * 9;
        });
        const stamp = easeOut(span01(t, 0.53, 0.58));
        propState.seal.visible = stage.type === 'buy' && stamp > 0;
        propState.seal.scale.setScalar(Math.max(0.01, 1.6 - 0.6 * stamp));
      }
      if (propState.canopy) {
        const flap = span01(t, 0.12, 0.4), slipHook = span01(t, 0.32, 0.4), tear = easeOut(span01(t, 0.4, 0.75));
        const time = clock / 1000;
        for (const [k, half] of [propState.left, propState.right].entries()) {
          const base = half.userData.base, arr = half.geometry.attributes.position.array;
          const side = k ? 1 : -1;
          for (let i = 0; i < arr.length; i += 3) {
            const bx = base[i], by = base[i + 1];
            const wave = reduced ? 0 : Math.sin(bx * 1.6 + time * 9) * Math.cos(by * 1.3 + time * 6) * 0.28 * flap;
            const sag = slipHook * (by + 1.2) * 0.4 * (side > 0 ? 1 : 0.4);
            arr[i + 2] = base[i + 2] + wave - sag;
          }
          half.geometry.attributes.position.needsUpdate = true;
          half.geometry.computeVertexNormals();
          half.position.set(side * tear * 1.6, -tear * 1.4 * (k ? 1.4 : 1), tear * (k ? 1.2 : 0.4));
          half.rotation.set(tear * (k ? 0.9 : -0.5), tear * side * 0.4, tear * side * 0.6);
        }
        anchorsWorld.awning = L(0.6, 2.6, 2.9);
      }
      if (propState.pack) {
        const { pivot, halves, rest } = propState.pack;
        const flap = span01(t, 0.12, 0.4), slipHook = span01(t, 0.32, 0.4), tear = easeOut(span01(t, 0.4, 0.75));
        const time = clock / 1000;
        pivot.rotation.x = rest + (reduced ? 0 : Math.sin(time * 11) * 0.16 * flap * (1 - tear)) + slipHook * 0.35;
        halves.forEach((half, k) => {
          const side = k ? 1 : -1;
          half.position.set(side * tear * 1.4, -tear * 2.2 * (k ? 1.3 : 1), tear * (k ? 1.1 : 0.5));
          half.rotation.set(tear * (k ? 1.0 : -0.6), tear * side * 0.4, tear * side * 0.7);
        });
        const wp = new THREE.Vector3();
        pivot.getWorldPosition(wp);
        anchorsWorld.awning = wp;
      }
      if (propState.slip) {
        const s = easeOut(span01(t, 0.44, 0.52));
        propState.slip.scale.setScalar(Math.max(0.001, s));
        const stamp = span01(t, 0.6, 0.64);
        propState.stamp.visible = stamp > 0;
        propState.stamp.scale.setScalar(Math.max(0.01, 1.8 - 0.8 * stamp));
        anchorsWorld.slip = L(-2.6, 3.4, 2.0);
      }
      if (propState.crates) {
        const len = 14;
        const sail = easeOut(span01(t, 0.5, 0.95));
        const lighter = propState.lighter;
        lighter.position.set(3.4 + sail * 4, SEA, LANE + len - 2 + sail * 26);
        lighter.rotation.y = Math.PI / 2 + 0.15;
        propState.crates.forEach((crate, k) => {
          const u = span01(t, 0.14 + k * 0.1, 0.4 + k * 0.1);
          const from = new THREE.Vector3(-0.6 + k, 0.6, LANE + len - 4), to = new THREE.Vector3(lighter.position.x, SEA + 1.2, lighter.position.z);
          const p = from.lerp(to, u); p.y += Math.sin(Math.PI * u) * 3;
          crate.position.copy(p);
        });
        anchorsWorld.dock = L(3.4, LANE + 10, 2.5);
      }
      if (propState.shutter) {
        const drop = easeOut(span01(t, 0.18, 0.6));
        propState.shutter.scale.y = Math.max(0.01, drop);
        propState.shutter.position.y = 2.8 - 1.4 * drop;
      }
    }

    function exportAnchors() {
      const out = { t: stageT(), type: stage?.type, safe: { x: view.safe.x, y: view.safe.y, w: view.safe.w, h: view.safe.h } };
      const v = new THREE.Vector3();
      for (const [key, point] of Object.entries(anchorsWorld)) {
        const [x, y, depth] = projectCss(point);
        v.copy(point).add(new THREE.Vector3(0, 1, 0));
        const [, y2] = projectCss(v);
        if (depth > 1) continue;
        out[key] = { x, y, s: Math.max(6, Math.abs(y - y2)) };
      }
      anchors = out;
      stageHook?.(out);
    }

    // ---- camera -----------------------------------------------------------------------------
    function shortestYaw(value) {
      let delta = value - goal.yaw;
      delta = ((delta + Math.PI) % TAU + TAU) % TAU - Math.PI;
      return goal.yaw + delta;
    }
    const clampPitch = value => clamp(value, 0.14, 1.45);
    const clampZoom = value => clamp(value, 0.7, 9);
    function clampTarget() {
      const r = Math.hypot(goal.tx, goal.ty), max = layout.outer + 10;
      if (r > max) { goal.tx *= max / r; goal.ty *= max / r; }
    }
    function leaveDirection() {
      if (stage) stage.manual = true;
      savedGoal = null;
      directingRoute = false;
      follow = false;
      tracked = null;
      onManualCamera?.();
    }
    function frameTurn(index, landed) {
      const f = layout.frames[index];
      if (!f) return;
      const yaw = shortestYaw(inwardYaw(f) + 0.18);
      const target = at(f, 0, 1.6);
      goal.yaw = yaw;
      goal.pitch = landed ? 0.5 : 0.62;
      goal.zoom = landed ? zoomFor(46) : zoomFor(72);
      goal.tx = target[0]; goal.ty = target[1]; goal.tz = 0;
      if (!landed && turnRoute?.to === index) {
        const xs = turnRoute.points.map(p => p[0]), ys = turnRoute.points.map(p => p[1]);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 26;
        goal.zoom = clamp(zoomFor(extent * 1.45), 1.2, goal.zoom);
        goal.tx = mix(cx, target[0], 0.25); goal.ty = mix(cy, target[1], 0.25);
      }
      clampTarget();
    }
    function focusOn(index, zoom, pitch) {
      const f = layout.frames[index];
      if (!f) return false;
      const p = at(f, 0, 0.5);
      goal.tx = p[0]; goal.ty = p[1]; goal.tz = 1.5;
      goal.yaw = shortestYaw(inwardYaw(f));
      goal.zoom = Math.max(goal.zoom, zoom);
      if (pitch !== undefined) goal.pitch = pitch;
      clampTarget();
      return true;
    }
    function focusSide(side) {
      const index = Math.min(layout.count - 1, side * layout.per + Math.floor(layout.per / 2));
      const f = layout.frames[index];
      const mid = at(f, 0, 0);
      leaveDirection();
      goal.tx = mid[0]; goal.ty = mid[1]; goal.tz = 0;
      goal.yaw = shortestYaw(inwardYaw(f));
      goal.zoom = zoomFor(110);
      goal.pitch = 0.62;
      invalidate();
    }
    function cameraMoving() {
      return Math.abs(cam.yaw - goal.yaw) + Math.abs(cam.pitch - goal.pitch) + Math.abs(cam.zoom - goal.zoom) * 0.3 +
        (Math.abs(cam.tx - goal.tx) + Math.abs(cam.ty - goal.ty) + Math.abs(cam.tz - goal.tz)) * 0.02 > 0.0006 || safeMoving();
    }
    function safeMoving() {
      return Math.abs(view.safe.x - safeGoal.x) + Math.abs(view.safe.y - safeGoal.y) + Math.abs(view.safe.w - safeGoal.w) + Math.abs(view.safe.h - safeGoal.h) > 0.5;
    }
    function stepCamera(dt) {
      if (stage) stageShot();
      if (follow && state && !stage) {
        const actor = pieces.get(actorId());
        if (actor) { goal.tx = actor.pos[0]; goal.ty = actor.pos[1]; }
      }
      if (tracked && state && !stage) {
        const piece = pieces.get(tracked);
        if (piece) { goal.tx = piece.pos[0]; goal.ty = piece.pos[1]; }
      }
      const k = reduced ? 1 : 1 - Math.exp(-dt / cameraLag);
      for (const key of ['yaw', 'pitch', 'zoom', 'tx', 'ty', 'tz']) cam[key] += (goal[key] - cam[key]) * k;
      const ks = reduced ? 1 : 1 - Math.exp(-dt / 160);
      for (const key of ['x', 'y', 'w', 'h']) view.safe[key] += (safeGoal[key] - view.safe[key]) * ks;
      const dist = distFor(cam.zoom) * fitFactor();
      const target = new THREE.Vector3(cam.tx, cam.tz, cam.ty);
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      camera.position.set(target.x + Math.sin(cam.yaw) * cp * dist, target.y + sp * dist, target.z + Math.cos(cam.yaw) * cp * dist);
      if (camera.position.y < SEA + 1.2) camera.position.y = SEA + 1.2;
      camera.lookAt(target);
      camera.near = Math.max(0.3, dist * 0.02);
      camera.far = 3200;
      camera.aspect = view.w / view.h;
      camera.updateProjectionMatrix();
      // Frame the board in the part of the window not under the panels.
      const S = view.safe;
      const sx = ((S.x + S.w / 2) - view.w / 2) / (view.w / 2);
      const sy = -((S.y + S.h / 2) - view.h / 2) / (view.h / 2);
      camera.projectionMatrix.elements[8] -= sx;
      camera.projectionMatrix.elements[9] -= sy;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      // Shadows follow what the camera is looking at.
      const extent = clamp(dist * 0.75, 30, 190);
      sun.position.copy(target).addScaledVector(SUN_DIR, 300);
      sun.target.position.copy(target);
      const sc = sun.shadow.camera;
      if (Math.abs(sc.right - extent) > 1) {
        sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent; sc.near = 10; sc.far = 700;
        sc.updateProjectionMatrix();
      }
      return target;
    }
    // At the overview the board fits the safe rectangle; close in, the full frame is used.
    function fitFactor() {
      const S = view.safe;
      const fit = Math.max(view.h / Math.max(80, S.h), (view.w / Math.max(80, S.w)) * (view.h / view.w) * 1.55);
      const near = clamp((cam.zoom - 1) / 2.5, 0, 1);
      return mix(clamp(fit, 1, 2.6), 1, near);
    }

    function projectCss(point) {
      const v = point.clone().project(camera);
      return [(v.x + 1) / 2 * view.w, (1 - v.y) / 2 * view.h, v.z];
    }

    // ---- labels (same DOM / CSS as the 2D harbour) -------------------------------------------
    layer.replaceChildren();
    const labelLayer = document.createElement('div');
    labelLayer.className = 'stage-labels';
    const popLayer = document.createElement('div');
    popLayer.className = 'stage-pops';
    popLayer.setAttribute('aria-hidden', 'true');
    layer.append(labelLayer, popLayer);
    let labels = [];
    let districtLabels = [];
    const tilesNow = () => state?.tiles || world.tiles;
    const districtOf = index => { const tile = tilesNow()[index]; return Number.isInteger(tile?.district) ? tile.district : layout.frames[index]?.side ?? 0; };
    const districtName = d => (world.districts || [])[d] || '';
    function buildLabels() {
      labelLayer.replaceChildren();
      labels = tilesNow().slice(0, layout.count).map((tile, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tile-label is-hidden';
        button.dataset.tile = index;
        const number = document.createElement('small');
        number.textContent = String(index).padStart(2, '0');
        const name = document.createElement('span');
        const arcade = globalThis.CityGame.arcades[world.tiles[index].arcade];
        name.textContent = arcade || tile.name;
        if (arcade) button.dataset.arcade = world.tiles[index].arcade;
        const owner = document.createElement('span');
        owner.className = 'hb-owner';
        owner.hidden = true;
        const face = document.createElement('span');
        face.className = 'hb-shop';
        face.append(name, owner);
        const chips = document.createElement('span');
        chips.className = 'chips';
        button.append(number, face, chips);
        button.addEventListener('click', () => onSelect(index));
        // Arrow keys walk the street from a focused label: select the neighbour and keep focus on it.
        button.addEventListener('keydown', event => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
          if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          const next = (index + step + layout.count) % layout.count;
          keyFocus = next;
          // onSelect toggles; stepping onto the already-selected tile must keep the selection.
          if (next !== selected) onSelect(next);
          invalidate();
        });
        button.addEventListener('pointerenter', () => setHover(index));
        button.addEventListener('pointerleave', () => setHover(null));
        button.style.setProperty('--hb-d', districtColor[districtOf(index) % 8]);
        labelLayer.append(button);
        return { button, chips, owner, width: 0, height: 0, key: '', shown: false };
      });
      districtLabels = Array.from({ length: SIDES }, (_, side) => {
        const first = side * layout.per;
        if (first >= layout.count) return null;
        const d = districtOf(first + Math.floor(layout.per / 2));
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'hb-district is-hidden';
        button.style.setProperty('--hb-c', districtColor[d % 8]);
        const last = Math.min(layout.count - 1, first + layout.per - 1);
        button.append(document.createTextNode(districtName(d) || '第' + (side + 1) + '区'));
        const small = document.createElement('small');
        small.textContent = String(first).padStart(2, '0') + '–' + String(last).padStart(2, '0');
        button.append(small);
        button.title = '拉近 ' + (districtName(d) || '') + '（' + small.textContent + '）';
        button.addEventListener('click', () => focusSide(side));
        labelLayer.append(button);
        return { button, side, width: 0, height: 0 };
      }).filter(Boolean);
    }
    buildLabels();
    function chip(player, extra) {
      const node = document.createElement('i');
      const colors = colorsOf(player.id);
      node.style.background = colors.T; node.style.color = colors.G; node.style.borderColor = colors.G;
      node.textContent = trader(player.id).mark || player.name?.[0] || '?';
      node.title = player.name || trader(player.id).name;
      if (extra) node.className = 'hb-extra';
      return node;
    }
    // Tile labels are focus marks, not a street directory: the shops carry their own 3D signs.
    // Far shot (zoom < 1.6): district names + the tile of the merchant on the move.
    // Closer: at most three focus tiles — current move, selection, hover (tracked if room is left).
    // The keyboard target is reserved first when zoomed in (far shot: right after the action tile)
    // and, like every label, only shows in a collision-free, in-viewport spot within the per-zoom
    // cap; when it cannot be shown, focus falls back to the harbour canvas instead of a hidden label.
    const LABEL_NEAR_ZOOM = 1.6;
    const LABEL_NEAR_MAX = 3;
    function placeLabels() {
      if (!state) return;
      const placed = [];
      const zoomed = cam.zoom >= LABEL_NEAR_ZOOM;
      const finished = state.phase === 'finished';
      const current = finished ? undefined : turnRoute?.to ?? state.players.find(player => player.id === state.current)?.position;
      const trackedPos = tracked ? state.players.find(player => player.id === tracked)?.position : undefined;
      const focusedEl = document.activeElement;
      const focusedIndex = keyFocus ?? (focusedEl?.parentElement === labelLayer && focusedEl.dataset.tile !== undefined ? Number(focusedEl.dataset.tile) : null);
      const S = view.safe;
      const cx = S.x + S.w / 2, cy = S.y + S.h / 2;
      const order = [];
      const staging = Boolean(stage);
      const far = current ?? selected;
      for (let index = 0; index < layout.count; index++) {
        const f = layout.frames[index];
        const visitors = visitorsAt(index);
        let priority = 99;
        if (zoomed) priority = index === current ? 0 : index === selected ? 1 : index === hovered ? 1.2 : index === trackedPos ? 1.5 : 99;
        else if (index === far) priority = 0;
        if (index === focusedIndex) priority = zoomed ? -1 : Math.min(priority, 0.5);
        if (world.tiles[index].arcade) priority = Math.min(priority, 2);
        if (staging) priority = 99;
        const [x, y, depth] = projectCss(local(f, 0, -1, 10.2));
        const distance = Math.hypot(x - cx, y - cy) / Math.max(view.w, view.h);
        // hide labels behind the camera or facing away beyond the bay
        const facing = Math.sin(cam.yaw) * f.ix + Math.cos(cam.yaw) * f.iy;
        if (depth > 1 || (index !== focusedIndex && facing < -0.2 && cam.zoom > 2.2)) priority = 99;
        order.push({ index, x, y, visitors, priority, distance });
      }
      order.sort((a, b) => a.priority - b.priority || a.distance - b.distance);
      let shownFocus = 0;
      const limit = zoomed ? LABEL_NEAR_MAX : 1;
      const VW = view.w, VH = view.h;
      const hits = b => placed.some(o => b[0] < o[2] + 4 && b[2] > o[0] - 4 && b[1] < o[3] + 3 && b[3] > o[1] - 3);
      const inView = b => b[0] >= 2 && b[1] >= 2 && b[2] <= VW - 2 && b[3] <= VH - 2;
      for (const item of order) {
        const label = labels[item.index];
        if (!label) continue;
        const tile = state.tiles[item.index] || {};
        const detailed = tile.type === 'property' && (item.priority <= 1.5 || (cam.zoom > 3 && item.distance < 0.26));
        const visibleVisitors = item.priority <= 2 || item.index === selected ? item.visitors : [];
        const key = visibleVisitors.map(player => player.id).join(',') + '|' + (tile.owner || '') + '|' + (tile.level || 0) + '|' + detailed + '|' + state.weather?.kind;
        if (label.key !== key) {
          label.key = key;
          const n = visibleVisitors.length;
          const nodes = n > 4 ? [...visibleVisitors.slice(0, 2).map(p => chip(p)), ...visibleVisitors.slice(2).map(p => chip(p, true))] : visibleVisitors.map(p => chip(p));
          if (n > 4) {
            const more = document.createElement('i');
            more.className = 'hb-more';
            more.textContent = n + '人';
            nodes.splice(2, 0, more);
          }
          label.chips.replaceChildren(...nodes);
          label.button.classList.toggle('is-crowd', n > 4);
          const owner = tile.owner;
          const identity = owner ? trader(owner) : null;
          const ownership = tile.type === 'property' ? (identity ? identity.name + ' · ' + tile.level + '级 · 租金 ' + globalThis.CityGame.rentFor(state, tile) + ' 元' : '待购 · ' + tile.price + ' 元') : '';
          label.button.title = [tile.name, globalThis.CityGame.arcades[world.tiles[item.index].arcade], ownership, n ? visibleVisitors.map(p => p.name).join('、') : ''].filter(Boolean).join(' · ');
          label.owner.hidden = !detailed;
          label.owner.replaceChildren();
          if (detailed) {
            if (identity) {
              const mark = document.createElement('b');
              const colors = colorsOf(owner);
              mark.textContent = identity.mark;
              mark.style.setProperty('--hb-owner-bg', colors.T);
              mark.style.setProperty('--hb-owner-ink', colors.G);
              label.owner.append(mark);
            }
            label.owner.append(identity ? identity.name + ' · ' + tile.level + '级' : '待购');
          }
          label.button.style.borderColor = owner ? colorsOf(owner).G : '';
          label.width = 0;
        }
        if (!label.width) {
          label.width = label.button.offsetWidth || 70;
          label.height = label.button.offsetHeight || 22;
        }
        // Anchor above the tile (the pointer notch points at it); on a collision step aside —
        // up, then left / right — and fold the label away when no spot is clear.
        const w = label.width, h = label.height;
        const baseLeft = item.x - w / 2, baseTop = item.y - h - 8;
        const spots = [[0, 0], [0, -(h + 6)], [-(w / 2 + 8), -4], [w / 2 + 8, -4], [-(w / 2 + 8), -(h + 6)], [w / 2 + 8, -(h + 6)]];
        const isFocus = item.priority === 2 || (item.priority < 99 && shownFocus < limit);
        let show = false, left = baseLeft, top = baseTop, shifted = false, box2 = null;
        if (isFocus) {
          for (const [dx, dy] of spots) {
            const l = baseLeft + dx, t = baseTop + dy;
            const b = [l, t, l + w, t + h];
            const inside = l > S.x - w * 0.3 && t > S.y - 4 && b[2] < S.x + S.w + w * 0.3 && b[3] < S.y + S.h;
            if (!inside || !inView(b) || hits(b)) continue;
            show = true; left = l; top = t; box2 = b; shifted = dx !== 0 || dy !== 0;
            break;
          }
          // The anchor focus (first label) and the keyboard target may slide into the safe frame
          // when their tile sits at its edge — still collision-checked, still inside the viewport.
          const anchorOnScreen = item.x >= S.x - w && item.x <= S.x + S.w + w && item.y >= S.y - h && item.y <= S.y + S.h + h;
          if (!show && anchorOnScreen && (placed.length === 0 || item.index === focusedIndex)) {
            const lo = Math.max(2, S.x + 4), hiL = Math.min(VW - 2, S.x + S.w - 4) - w;
            const top0 = Math.max(2, S.y + 4), hiT = Math.min(VH - 2, S.y + S.h - 4) - h;
            if (hiL >= lo && hiT >= top0) {
              const cl = Math.min(hiL, Math.max(lo, baseLeft)), ct = Math.min(hiT, Math.max(top0, baseTop));
              for (const [dx, dy] of [[0, 0], [0, h + 6], [0, -(h + 6)], [-(w + 8), 0], [w + 8, 0]]) {
                const l = Math.min(hiL, Math.max(lo, cl + dx)), t = Math.min(hiT, Math.max(top0, ct + dy));
                const b = [l, t, l + w, t + h];
                if (hits(b)) continue;
                show = true; left = l; top = t; box2 = b; shifted = true;
                break;
              }
            }
          }
        }
        if (show) { placed.push(box2); shownFocus++; }
        if (show !== label.shown) {
          label.button.classList.toggle('is-hidden', !show);
          label.button.tabIndex = show ? 0 : -1;
          label.shown = show;
        }
        label.button.classList.toggle('is-shifted', show && shifted);
        label.button.classList.toggle('is-current', item.index === current && !finished);
        label.button.classList.toggle('is-selected', item.index === selected);
        label.button.classList.toggle('is-hover', item.index === hovered && item.index !== selected && item.index !== current);
        label.button.classList.toggle('is-tracked', item.index === trackedPos && item.index !== selected && item.index !== current && item.index !== hovered);
        if (show) {
          label.button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
          label.button.style.zIndex = String(Math.round(200 - item.priority * 20));
        }
      }
      // District names only where they are readable for this shot: inside the safe frame, clear of
      // the top bar, not on top of each other or of shop labels, nearest the frame centre first.
      if (keyFocus !== null) {
        const target = labels[keyFocus];
        keyFocus = null;
        if (target?.shown) target.button.focus({ preventScroll: true });
        else if (focusedEl?.parentElement === labelLayer) renderer.domElement.focus({ preventScroll: true });
      } else if (focusedEl?.parentElement === labelLayer && focusedEl.classList.contains('tile-label') && focusedEl.classList.contains('is-hidden')) {
        // Never leave keyboard focus on an invisible label: hand it to the harbour canvas.
        renderer.domElement.focus({ preventScroll: true });
      }
      const overview = cam.zoom < LABEL_NEAR_ZOOM && !stage;
      const districtSpots = districtLabels.map(district => {
        const f = layout.frames[Math.min(layout.count - 1, district.side * layout.per + Math.floor(layout.per / 2))];
        const [x, y, depth] = projectCss(local(f, 0, -DEPTH - 3, 2));
        return { district, x, y, depth, distance: Math.hypot(x - cx, y - cy) };
      }).sort((a, b) => a.distance - b.distance);
      let shownDistricts = 0;
      for (const { district, x, y, depth } of districtSpots) {
        if (!district.width) {
          district.width = district.button.offsetWidth || 90;
          district.height = district.button.offsetHeight || 30;
        }
        const box2 = [x - district.width / 2, y - district.height / 2, x + district.width / 2, y + district.height / 2];
        const clear = !placed.some(o => box2[0] < o[2] + 6 && box2[2] > o[0] - 6 && box2[1] < o[3] + 4 && box2[3] > o[1] - 4);
        const show = overview && clear && shownDistricts < 4 && depth < 1 && box2[0] > S.x + 4 && box2[2] < S.x + S.w - 4 && box2[1] > S.y + 36 && box2[3] < S.y + S.h - 8;
        if (show) { placed.push(box2); shownDistricts++; }
        district.button.classList.toggle('is-hidden', !show);
        district.button.tabIndex = show ? 0 : -1;
        if (show) district.button.style.transform = `translate(${Math.round(x - district.width / 2)}px, ${Math.round(y - district.height / 2)}px)`;
      }
    }
    function pop(index, text, kind, stack = 0) {
      const f = layout.frames[index];
      if (!f) return;
      const [px, py] = projectCss(local(f, 0, 2.6, 6));
      const node = document.createElement('span');
      node.className = 'pop pop-' + kind;
      node.textContent = text;
      node.style.left = Math.round(px) + 'px';
      node.style.top = Math.round(py - stack * 18) + 'px';
      popLayer.append(node);
      while (popLayer.childElementCount > 12) popLayer.firstElementChild.remove();
      setTimeout(() => node.remove(), reduced ? 2200 : 1700);
    }

    // Selection marker: a glowing ring on the street in front of the selected tile.
    const marker = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.2, 40), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.85, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2;
    marker.visible = false;
    scene.add(marker);

    // ---- environment: weather, night, lamps ----------------------------------------------------
    let envDirty = true;
    let envKey = '';
    const moonColour = new THREE.Color('#92baff'), nightSky = new THREE.Color('#779ada');
    const nightBounce = new THREE.Color('#4d4067');
    const dayMist = new THREE.Color('#b6d9d5'), nightMist = new THREE.Color('#344967');
    const rainMist = new THREE.Color('#91abb8');
    function applyEnv(dt, target) {
      const k = reduced ? 1 : 1 - Math.exp(-dt / 900);
      env.rain += (env.rainGoal - env.rain) * k;
      env.night += (env.nightGoal - env.night) * k;
      const dusk = 1 - env.night;
      const wet = env.rain;
      sun.intensity = (2.36 * dusk + 0.36) * (1 - wet * .7);
      sun.color.set('#ffe3be').lerp(moonColour, env.night);
      hemi.color.set('#e7f6ff').lerp(nightSky, env.night);
      hemi.groundColor.set('#efd1bd').lerp(nightBounce, env.night);
      hemi.intensity = (1.1 + .32 * dusk) * (1 - wet * .2);
      rim.intensity = .18 + .32 * dusk;
      scene.fog.color.copy(dayMist).lerp(nightMist, env.night).lerp(rainMist, wet * .77);
      // Aerial perspective follows camera distance. Never fog out the entire board at reset.
      const distance = camera.position.distanceTo(target);
      scene.fog.near = Math.max(22, distance * .97 - 16);
      scene.fog.far = scene.fog.near + mix(205, 114, wet) + distance * .44;
      sky.material.uniforms.low.value.copy(scene.fog.color);
      sky.material.uniforms.night.value = Math.max(env.night, wet * .55);
      renderer.toneMappingExposure = 1.0 - wet * .05;
      const lampLevel = Math.max(env.night, wet * 0.8, 0.25);
      M.bulb().emissiveIntensity = 0.8 + 2.4 * lampLevel;
      M.windowLit().emissiveIntensity = lampLevel * 1.6;
      oldTown.userData.windows.emissiveIntensity=env.night*1.08+wet*.17;
      const halo=oldTown.userData.glow.uniforms;
      halo.screenHeight.value=glCanvas.height;
      halo.intensity.value=.08+env.night*.96+wet*.47;
      globalThis.CityThreeBuildings?.setDusk?.(env.night,wet);
      // Eight warm lamps cluster around what the camera looks at.
      const near = layout.frames.filter(f => f.slot !== layout.per - 1).map(f => ({ i: f.index, d: Math.hypot(f.cx - target.x, f.cy - target.z) })).sort((a, b) => a.d - b.d).slice(0, lampLights.length);
      near.forEach(({ i }, k) => {
        const f = layout.frames[i];
        const [x, y] = at(f, TW / 2 - 0.4, LANE - 0.6);
        lampLights[k].position.set(x, 3.6, y);
        lampLights[k].intensity = 30 * lampLevel;
      });
      const key = Math.round(env.night * 4) + '|' + Math.round(env.rain * 4) + '|' + ownershipSig;
      if (key !== envKey) { envKey = key; envDirty = true; }
      // Rain
      if (rain) {
        rain.material.opacity = 0.55 * wet;
        rain.visible = wet > 0.03;
        if (rain.visible) {
          const pos = rain.geometry.attributes.position.array;
          const seeds = rain.userData.seeds;
          const area = clamp(distFor(cam.zoom) * 1.2, 40, 220);
          const t = reduced ? 0 : ambient;
          for (let i = 0; i < seeds.length; i++) {
            const [a, b, c] = seeds[i];
            const x = target.x + (a - 0.5) * area * 2, z = target.z + (b - 0.5) * area * 2;
            const h = 40 - ((c * 40 + t * 38) % 42);
            pos[i * 6] = x; pos[i * 6 + 1] = h; pos[i * 6 + 2] = z;
            pos[i * 6 + 3] = x + 0.4; pos[i * 6 + 4] = h + 1.6; pos[i * 6 + 5] = z;
          }
          rain.geometry.attributes.position.needsUpdate = true;
        }
      }
    }
    let ownershipSig = '';
    function updateReflections() {
      lagoon.update({env, ambient, quality, dirty: envDirty, reduced, moving: cameraMoving()});
      envDirty = false;
    }
    function animateBoats() {
      const t = ambient;
      for (const boat of boats) {
        const a = boat.phase + t * boat.speed * boat.dir;
        const r = Math.min(boat.radius, layout.apo - LANE - 12);
        boat.group.position.set(Math.cos(a) * r, SEA + Math.sin(t * 1.3 + boat.phase) * 0.08, Math.sin(a) * r);
        boat.group.rotation.y = Math.atan2(-boat.dir * Math.cos(a), -boat.dir * Math.sin(a));
      }
    }

    // ---- frame loop -----------------------------------------------------------------------------
    function animating() {
      return cameraMoving() || Math.abs(env.rain - env.rainGoal) + Math.abs(env.night - env.nightGoal) > 0.01 || Boolean(stage && stageT() < 1);
    }
    function frame(now) {
      frameRequest = 0;
      if (!active || document.hidden) return;
      const elapsed = now - lastFrame;
      const busy = dirty || animating() || walking();
      if (!busy && elapsed < (reduced ? 250 : 32)) { frameRequest = requestAnimationFrame(frame); return; }
      const dt = Math.min(100, elapsed || 16);
      lastFrame = now;
      clock = now;
      if (!reduced) ambient += dt / 1000;
      const moving = state ? advancePieces() : false;
      const t0 = performance.now();
      const target = stepCamera(dt);
      applyEnv(dt, target);
      animateBoats();
      syncSigns();
      animateProps();
      placePieces();
      if (selected !== null && layout.frames[selected]) {
        const [x, y] = at(layout.frames[selected], 0, WALK - 0.6);
        marker.position.set(x, 0.06, y);
        marker.visible = !stage && !tracked;
        marker.material.opacity = 0.55 + 0.3 * Math.sin(ambient * 4);
      } else marker.visible = false;
      const tEnv = performance.now();
      updateReflections();
      const tRender = performance.now();
      renderer.render(scene, camera);
      if (perf.frames < 3) {
        timing['frame' + perf.frames] = { env: Math.round(tRender - tEnv), render: Math.round(performance.now() - tRender), programs: renderer.info.programs?.length };
        console.info('[harbour3d] timing', JSON.stringify(timing));
      }
      placeLabels();
      if (stage) exportAnchors();
      perf.last = performance.now() - t0;
      perf.avg = perf.avg ? perf.avg * 0.95 + perf.last * 0.05 : perf.last;
      perf.frames++;
      perf.fpsFrames++;
      if (now - perf.fpsStart > 1000) { perf.fps = perf.fpsFrames * 1000 / (now - perf.fpsStart); perf.fpsFrames = 0; perf.fpsStart = now; }
      governor(perf.last, elapsed);
      dirty = false;
      if (waiters.length && !walking()) resolveWalkers();
      if (moving || animating() || !reduced) frameRequest = requestAnimationFrame(frame);
    }
    // Software GL: drop pixel ratio, then shadows, if frames stay slow.
    let slowFrames = 0;
    function governor(ms) {
      if (ms > 45) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 30 && quality > 0) {
        quality--;
        slowFrames = 0;
        if (quality === 1) { renderer.setPixelRatio(Math.min(1, renderer.getPixelRatio())); }
        if (quality === 0) { renderer.shadowMap.enabled = false; scene.traverse(node => { if (node.material) node.material.needsUpdate = true; }); }
      }
    }
    function invalidate() {
      dirty = true;
      if (!frameRequest && active) frameRequest = requestAnimationFrame(frame);
    }

    // ---- sizing & safe area ---------------------------------------------------------------------
    function measureSafe(snap) {
      const rect = glCanvas.parentElement.getBoundingClientRect();
      const inner = safeEl?.getBoundingClientRect();
      if (safeMode === 'full' || !inner || !inner.width) {
        const top = safeMode === 'full' ? Math.min(96, rect.height * 0.1) : 0;
        Object.assign(safeGoal, { x: 0, y: top, w: view.w, h: view.h - top * 2 });
      } else {
        Object.assign(safeGoal, { x: inner.left - rect.left, y: inner.top - rect.top, w: inner.width, h: inner.height });
      }
      if (snap || reduced) Object.assign(view.safe, safeGoal);
      invalidate();
    }
    function resize() {
      const rect = glCanvas.parentElement.getBoundingClientRect();
      view.w = Math.max(200, Math.round(rect.width));
      view.h = Math.max(160, Math.round(rect.height));
      const ratio = Math.min(quality >= 2 ? 1.5 : 1, window.devicePixelRatio || 1);
      renderer.setPixelRatio(ratio);
      renderer.setSize(view.w, view.h, true);
      labels.forEach(label => { label.width = 0; });
      districtLabels.forEach(label => { label.width = 0; });
      measureSafe(true);
      invalidate();
    }

    // ---- input -----------------------------------------------------------------------------------
    let drag = null;
    glCanvas.addEventListener('contextmenu', event => event.preventDefault());
    glCanvas.addEventListener('pointerdown', event => {
      glCanvas.setPointerCapture?.(event.pointerId);
      drag = { x: event.clientX, y: event.clientY, moved: false, pan: event.button === 2 || event.shiftKey, yaw: goal.yaw, pitch: goal.pitch, tx: goal.tx, ty: goal.ty };
    });
    let hoverFrame = 0, hoverEvent = null;
    glCanvas.addEventListener('pointermove', event => {
      if (!drag) {
        // Hover pick at most once per frame; only a mouse hover raises a focus label.
        if (event.pointerType !== 'mouse') return;
        hoverEvent = event;
        if (!hoverFrame) hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; if (hoverEvent && !drag) setHover(pickIndex(hoverEvent)); });
        return;
      }
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) { drag.moved = true; leaveDirection(); }
      if (drag.pan) {
        const scale = distFor(cam.zoom) / view.h * 1.1;
        const c = Math.cos(goal.yaw), s = Math.sin(goal.yaw);
        goal.tx = drag.tx - (dx * c - dy * s * 1.4) * scale;
        goal.ty = drag.ty - (-dx * s - dy * c * 1.4) * scale;
        clampTarget();
      } else {
        goal.yaw = drag.yaw - dx * 0.006;
        goal.pitch = clampPitch(drag.pitch + dy * 0.004);
      }
      invalidate();
    });
    const endDrag = event => {
      if (!drag) return;
      const wasClick = !drag.moved;
      drag = null;
      if (wasClick && event.type === 'pointerup' && event.button === 0) pick(event);
    };
    glCanvas.addEventListener('pointerup', endDrag);
    glCanvas.addEventListener('pointerleave', () => { hoverEvent = null; setHover(null); });
    glCanvas.addEventListener('pointercancel', endDrag);
    glCanvas.addEventListener('wheel', event => {
      event.preventDefault();
      leaveDirection();
      goal.zoom = clampZoom(goal.zoom * Math.exp(-event.deltaY * 0.0012));
      // zoom towards the point under the cursor
      const hit = pickPoint(event);
      if (hit && event.deltaY < 0) { goal.tx = mix(goal.tx, hit.x, 0.12); goal.ty = mix(goal.ty, hit.z, 0.12); clampTarget(); }
      invalidate();
    }, { passive: false });
    glCanvas.addEventListener('dblclick', event => {
      const index = pickIndex(event);
      if (index !== null) { focusOn(index, zoomFor(34), 0.42); leaveDirection(); invalidate(); }
    });
    function ndc(event) {
      const rect = glCanvas.getBoundingClientRect();
      return new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    }
    function pickIndex(event) {
      raycaster.setFromCamera(ndc(event), camera);
      const hits = raycaster.intersectObjects(pickables, true);
      for (const hit of hits) {
        for (let node = hit.object; node; node = node.parent) if (Number.isInteger(node.userData?.tile)) return node.userData.tile;
      }
      return null;
    }
    function pickPoint(event) {
      raycaster.setFromCamera(ndc(event), camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const p = new THREE.Vector3();
      return raycaster.ray.intersectPlane(plane, p) ? p : null;
    }
    function setHover(index) {
      if (hovered === index) return;
      hovered = index;
      invalidate();
    }
    function pick(event) {
      const index = pickIndex(event);
      if (index !== null) onSelect(index);
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(glCanvas.parentElement);
    if (safeEl) new ResizeObserver(() => measureSafe(false)).observe(safeEl);
    document.addEventListener('visibilitychange', () => { if (document.hidden) snapWalks(); else invalidate(); });
    const tBuild = performance.now();
    buildWorld();
    timing.build = Math.round(performance.now() - tBuild);
    resize();
    // Asset pack may finish loading after us (another script); rebuild once if it appears.
    if (!globalThis.CityThreeBuildings) {
      const watch = setInterval(() => {
        if (globalThis.CityThreeBuildings) { clearInterval(watch); rebuild(); }
      }, 500);
      setTimeout(() => clearInterval(watch), 8000);
    }
    function rebuild() {
      scene.remove(rain);
      buildWorld();
      for (const sign of signs) if (sign) sign.owner = undefined;
      invalidate();
    }

    const api = {
      update(game, fresh = [], options = {}) {
        const fresh0 = state === null || options.reset;
        state = game;
        if (game.tiles.length !== layout.count) {
          layout = buildLayout(game.tiles.length);
          buildLabels();
          for (const piece of pieces.values()) pieceGroup.remove(piece.mesh);
          pieces.clear();
          rebuild();
        }
        speed = options.speed || speed;
        if (options.reset) {
          for (const piece of pieces.values()) pieceGroup.remove(piece.mesh);
          pieces.clear();
          resolveWalkers();
          popLayer.replaceChildren();
          tracked = null;
          turnRoute = null;
          directingRoute = false;
        }
        const roll = !options.silent && fresh.find(event => event.type === 'roll');
        if (roll) { turnRoute = readRoute(roll); directingRoute = false; }
        syncPieces(fresh0 || !active || document.hidden);
        ownershipSig = game.tiles.map(tile => (tile.owner || '') + (tile.level || '')).join(',');
        const kind = game.weather?.kind;
        env.rainGoal = kind === 'rain' || kind === 'monsoon' || kind === 'storm' ? 1 : 0;
        env.nightGoal = kind === 'lantern' || kind === 'night' ? 1 : 0;
        if (fresh0) { env.rain = env.rainGoal; env.night = env.nightGoal; }
        const amounts = new Map();
        for (const event of fresh) {
          const data = event.data || {};
          const tile = data.tile ?? game.players.find(player => player.id === event.player)?.position;
          let delta = 0;
          if (['income', 'delivery'].includes(event.type) || (event.type === 'event' && data.amount > 0)) delta = data.amount;
          if (['rent', 'fee', 'repair'].includes(event.type) || (event.type === 'event' && data.paid)) delta = -(data.paid ?? data.amount ?? 0);
          if (['buy', 'upgrade'].includes(event.type)) delta = -(data.paid || 0);
          if (event.type === 'rent' && data.creditor) {
            const key = tile + '|in';
            amounts.set(key, { tile, value: (amounts.get(key)?.value || 0) + (data.paid || 0), kind: 'gain', prefix: trader(data.creditor).mark + ' ' });
          }
          if (event.type === 'cargo' && data.good) amounts.set(tile + '|cargo|' + data.good, { tile, value: 0, kind: 'cargo', text: '+' + (world.goods[data.good]?.name || data.good) });
          if (delta && tile !== undefined) {
            const key = tile + '|' + (delta > 0 ? 'gain' : 'loss');
            amounts.set(key, { tile, value: (amounts.get(key)?.value || 0) + delta, kind: delta > 0 ? 'gain' : 'loss', prefix: (event.player ? trader(event.player).mark : '') + ' ' });
          }
        }
        const path=pieces.get(actorId())?.path;
        const delay = fresh0 || reduced || !path ? 0 : Math.max(0,path.start+path.distance.at(-1)*path.rate-performance.now());
        const queued = [...amounts.values()];
        if (queued.length) {
          setTimeout(() => {
            const stacks = new Map();
            for (const item of queued.slice(-8)) {
              if (item.tile === undefined || item.tile === null) continue;
              const text = item.text || (item.prefix || '') + (item.value > 0 ? '+' : '−') + Math.abs(item.value);
              const stack = stacks.get(item.tile) || 0;
              stacks.set(item.tile, stack + 1);
              pop(item.tile, text, item.kind, stack);
            }
          }, speed >= 8 ? 0 : delay);
        }
        for (const label of labels) label.key = '';
        invalidate();
      },
      select(index) { selected = index; invalidate(); },
      stage(spec) {
        if (spec && layout.frames[spec.tile]) {
          if (!stage) savedGoal = { ...goal };
          stage = { ...spec, start: performance.now(), manual: false };
          clock = performance.now();
          buildProps();
          if (stage.type === 'monsoon' && !reduced) { env.rainGoal = 1; }
        } else if (stage) {
          stage = null;
          cameraLag = 105;
          for (const key of Object.keys(anchorsWorld)) delete anchorsWorld[key];
          anchors = {};
          buildProps();
          if (savedGoal) Object.assign(goal, savedGoal, { yaw: shortestYaw(savedGoal.yaw) });
          savedGoal = null;
        }
        layer.classList.toggle('is-staging', Boolean(stage));
        invalidate();
      },
      onStage(hook) { stageHook = hook; },
      setSafeMode(mode) { safeMode = mode === 'full' ? 'full' : 'panel'; measureSafe(false); },
      get anchors() { return anchors; },
      get staging() { return stage ? { type: stage.type, tile: stage.tile, t: stageT() } : null; },
      setActive(value) {
        active = value;
        glCanvas.style.visibility = value ? '' : 'hidden';
        if (value) resize(); else snapWalks();
      },
      setReduced(value) { reduced = value; if (value) snapWalks(); invalidate(); },
      rotate(step) { leaveDirection(); goal.yaw += step; invalidate(); },
      tilt() {
        leaveDirection();
        const presets = [0.3, 0.55, 0.85, 1.2, 1.45];
        const index = presets.findIndex(value => value > goal.pitch + 0.01);
        goal.pitch = presets[index === -1 ? 0 : index];
        invalidate();
      },
      zoom(step) {
        leaveDirection();
        goal.zoom = clampZoom(goal.zoom + step * Math.max(1, goal.zoom * 0.6));
        if (goal.zoom <= 1.05 && !tracked && !follow) { goal.tx = 0; goal.ty = 0; }
        invalidate();
      },
      resetCamera() { leaveDirection(); Object.assign(goal, HOME, { yaw: shortestYaw(HOME.yaw) }); invalidate(); },
      setFollow(value) {
        directingRoute = false;
        follow = Boolean(value);
        if (follow) { tracked = null; goal.zoom = Math.max(goal.zoom, 2.1); goal.pitch = clamp(goal.pitch, 0.5, 0.8); }
        invalidate();
      },
      get follow() { return follow; },
      directTurn(index) {
        follow = false;
        tracked = null;
        if (index === null) {
          // Opening shot: low three-quarter view down the first street from the ferry terminal.
          directingRoute = false;
          const a = layout.frames[0], b = layout.frames[Math.min(layout.count - 1, 5)];
          const p = at(a, 0, 0.6), q = at(b, 0, 0.6);
          Object.assign(goal, { yaw: shortestYaw(inwardYaw(layout.frames[2]) - 0.51), pitch: 0.327, zoom: zoomFor(72), tx: mix(p[0], q[0], 0.35), ty: mix(p[1], q[1], 0.35), tz: 4.6 });
          clampTarget();
        } else {
          if (!layout.frames[index]) return false;
          directingRoute = true;
          frameTurn(index, !turnRoute || turnRoute.to !== index || turnRoute.arrived || reduced);
        }
        invalidate();
        return true;
      },
      focusTile(index, options = {}) {
        if (!Number.isInteger(index) || !layout.frames[index]) return false;
        directingRoute = false;
        follow = false;
        if (!options.keepTrack) tracked = null;
        focusOn(index, zoomFor(52), 0.5);
        invalidate();
        return true;
      },
      focusPlayer(id) {
        if (!state || !id) { tracked = null; invalidate(); return false; }
        const player = state.players.find(item => item.id === id);
        if (!player) return false;
        directingRoute = false;
        tracked = id;
        follow = false;
        focusOn(player.position, zoomFor(15.7), 0.265);
        invalidate();
        return true;
      },
      track(id) { tracked = id || null; invalidate(); },
      get tracked() { return tracked; },
      camera() { return { yaw: goal.yaw, pitch: goal.pitch, zoom: goal.zoom, x: goal.tx, y: goal.ty }; },
      setCamera(spec) { Object.assign(goal, spec); invalidate(); },
      settle() {
        if (!walking() || !active || document.hidden) return Promise.resolve();
        return new Promise(resolve => { waiters.push(resolve); invalidate(); });
      },
      projectTile(index) {
        if (!layout.frames[index]) return [0, 0];
        const [x, y] = projectCss(local(layout.frames[index], 0, WALK, 0));
        return [x, y];
      },
      stats() {
        const info = renderer.info;
        return {
          renderer: 'webgl', quality, timing, tiles: layout.count, width: view.w, height: view.h, zoom: +cam.zoom.toFixed(2),
          ms: +perf.last.toFixed(2), avgMs: +perf.avg.toFixed(2), fps: +perf.fps.toFixed(1), frames: perf.frames,
          calls: info.render.calls, triangles: info.render.triangles, pieces: pieces.size, assets: { ...assetReport },
          gl: glInfo(),
        };
      },
      // test hooks
      _debug: { scene, camera, renderer, pieces, layout: () => layout, pickables, frames: () => layout.frames, three: THREE },
    };
    function glInfo() {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      } catch { return 'unknown'; }
    }
    globalThis.CityHarbour3D.instance = api;
    invalidate();
    return api;
  }

  function injectStyle() {
    // Labels share the canvas harbour's DOM, so they share its CSS (positioning and .is-hidden).
    legacy.injectStyle?.();
    if (document.getElementById('harbour3d-style')) return;
    const style = document.createElement('style');
    style.id = 'harbour3d-style';
    // The WebGL scene paints its own sky, sea and far shore: hide the painted backdrop under it and
    // drop the 2D feather mask / pixelated scaling (style.css carries the full rule set too).
    style.textContent = '.harbour-webgl .backdrop{visibility:hidden}.harbour-webgl #harbour{background:#141c24;image-rendering:auto;-webkit-mask-image:none;mask-image:none}';
    document.head.append(style);
  }

  globalThis.CityHarbour3D = { mount, wanted, instance: null };
  // Wrap the shared entry point: WebGL by default, 2D canvas as the compatibility view.
  const legacyMount = legacy.mount;
  globalThis.CityHarbour = {
    layout: legacy.layout,
    get frames() { return legacy.frames; },
    legacyMount,
    renderer: 'canvas',
    mount(options) {
      if (wanted()) {
        try {
          const api = mount(options);
          globalThis.CityHarbour.renderer = 'webgl';
          document.documentElement.dataset.renderer = 'webgl';
          return api;
        } catch (error) {
          console.warn('WebGL harbour failed, using the canvas harbour instead', error);
          document.documentElement.classList.remove('harbour-webgl');
          // The failed attempt may have claimed a WebGL context on the canvas: hand 2D a new one.
          const fresh = options.canvas.cloneNode(true);
          options.canvas.replaceWith(fresh);
          options = { ...options, canvas: fresh };
        }
      }
      document.documentElement.dataset.renderer = 'canvas';
      return legacyMount(options);
    },
  };
})();
