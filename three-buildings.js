// three-buildings.js — original stylised 3D buildings for the Kuala Bay harbour (季风商路).
//
// globalThis.CityThreeBuildings = { build, builtTypes, typeOf, setLights, setDusk, setOwner }
//   build(THREE, tile, index) -> THREE.Group
// Local frame: X runs along the street (-4.5..+4.5), Y up (floor y = 0, tallest ≈ 9),
// Z faces the street / harbour. The street-facing building line sits at z ≈ +1.0 and the
// back wall at z ≈ -6. Awnings, café stools and boat landings may reach z ≈ +2.6.
// The host renderer places, rotates and lights each group; this module never touches the
// render loop or UI.
//
// Structure is real geometry (thick tiles, louvres, columns, goods) merged per material so a
// building costs about a dozen draw calls. Each structural part is also present as an empty
// marker node with userData.type and userData.bounds, so the engine can audit variety.
// Dynamic nodes stay separate meshes:
//   group.userData.awning  pivot Group (rotate .rotation.x / hide .userData.strips to tear)
//   group.userData.sign    signboard mesh with its own material (owner colour)
//   group.userData.lights  window panes, lit progressively by setLights(group, n)
(() => {
  'use strict';

  const VERSION = 1;
  const S = { T: null, geo: new Map(), mat: new Map(), proto: new Map() };

  function ensure(T) {
    if (S.T === T) return;
    S.T = T;
    S.geo.clear();
    S.mat.clear();
    S.proto.clear();
  }

  // ---------------------------------------------------------------- materials
  // [colour, roughness, metalness, extra]
  const PALETTE = {
    plasterWhite: [0xeee6d6, 0.92, 0],
    plasterCream: [0xe8d3a8, 0.9, 0],
    plasterOchre: [0xd7a157, 0.88, 0],
    plasterMint: [0xa6c9b0, 0.9, 0],
    plasterSky: [0x9dbccc, 0.9, 0],
    plasterRose: [0xd9a596, 0.9, 0],
    plasterGrey: [0xb5afa3, 0.95, 0],
    trim: [0xf7f2e7, 0.8, 0],
    tileBlue: [0x46566a, 0.5, 0.08],
    tileTerracotta: [0xa9513a, 0.72, 0],
    tileGlazedGreen: [0x3f6f4e, 0.42, 0.05],
    timberDark: [0x4f3220, 0.78, 0],
    timberMid: [0x7a4f2c, 0.75, 0],
    timberLight: [0xa77a49, 0.7, 0],
    timberGrey: [0x8a8072, 0.92, 0],
    shutterGreen: [0x2e6a54, 0.6, 0],
    shutterBlue: [0x2f5d86, 0.6, 0],
    shutterRed: [0x8a3329, 0.6, 0],
    stoneWet: [0x6f6b64, 0.32, 0.02],
    stoneDry: [0x9c968a, 0.85, 0],
    floorTile: [0xa95e45, 0.55, 0],
    floorEncaustic: [0x3f6c78, 0.4, 0],
    brick: [0x97492f, 0.86, 0],
    iron: [0x3a3d40, 0.5, 0.7],
    ironRust: [0x6e4631, 0.7, 0.45],
    zinc: [0x9aa3a5, 0.38, 0.65],
    steel: [0xc3c7c9, 0.25, 0.85],
    thatch: [0x86663a, 1.0, 0, { flatShading: true }],
    thatchDark: [0x6a4f2c, 1.0, 0, { flatShading: true }],
    bamboo: [0xc4a45d, 0.65, 0],
    canvasRed: [0xb5362c, 0.85, 0, { side: 2 }],
    canvasWhite: [0xece3cf, 0.85, 0, { side: 2 }],
    canvasBlue: [0x2c5888, 0.85, 0, { side: 2 }],
    canvasYellow: [0xd8a42c, 0.85, 0, { side: 2 }],
    canvasGreen: [0x3d7a52, 0.85, 0, { side: 2 }],
    batikIndigo: [0x22406f, 0.9, 0, { side: 2 }],
    batikBrown: [0x8c4a20, 0.9, 0, { side: 2 }],
    batikTeal: [0x2a7a77, 0.9, 0, { side: 2 }],
    batikWax: [0xe6dcc0, 0.9, 0, { side: 2 }],
    songketRed: [0x8d1f2c, 0.55, 0.2],
    songketPurple: [0x5b2a6b, 0.55, 0.2],
    gold: [0xd4a23a, 0.32, 0.85],
    copper: [0xb06a3c, 0.35, 0.8],
    pewter: [0xa9adaf, 0.3, 0.9],
    glassDark: [0x263e48, 0.22, 0.12],
    arcTile: [0xfff8dd, 0.42, 0],
    pane: [0x537784, .32, .03, {emissive:0xffa94d, emissiveIntensity:.07}],
    kopi: [0xfff7e4, .72, 0],
    glow: [0xffd08a, 0.5, 0, { emissive: 0xffa94d, emissiveIntensity: 1.3 }],
    bulb: [0xfff0c0, 0.4, 0, { emissive: 0xffd27a, emissiveIntensity: 2.0 }],
    lanternRed: [0xc8352a, 0.6, 0, { emissive: 0x9a1a10, emissiveIntensity: 0.9 }],
    ember: [0xff6a1f, 0.9, 0, { emissive: 0xff4a10, emissiveIntensity: 2.2 }],
    charcoal: [0x1b1816, 1.0, 0],
    smoke: [0xd8d4cc, 1.0, 0, { transparent: true, opacity: 0.22, depthWrite: false }],
    water: [0x2e6c76, 0.08, 0.1, { transparent: true, opacity: 0.78 }],
    mud: [0x5c4a36, 1.0, 0],
    foliage: [0x3e7838, 0.9, 0, { flatShading: true }],
    foliageDark: [0x2a5530, 0.9, 0, { flatShading: true }],
    trunk: [0x5a4434, 0.95, 0],
    rattan: [0xc39a58, 0.85, 0],
    jute: [0xb39568, 1.0, 0],
    pepperBlack: [0x2c241c, 1.0, 0],
    pepperWhite: [0xe4dcc4, 1.0, 0],
    ceramic: [0xf2eee4, 0.28, 0],
    jarBrown: [0x6b3a1e, 0.35, 0.05],
    plasticRed: [0xc7322a, 0.45, 0],
    plasticBlue: [0x2d63a8, 0.45, 0],
    kuihGreen: [0x6dbd57, 0.6, 0],
    kuihPink: [0xe48ca6, 0.6, 0],
    kuihYellow: [0xe9c14b, 0.6, 0],
    bananaLeaf: [0x3f8a3a, 0.55, 0, { side: 2 }],
    meat: [0x8a4020, 0.7, 0],
    paper: [0xf1e8cf, 0.95, 0],
    signDark: [0x221b15, 0.55, 0.1],
    black: [0x161412, 0.8, 0],
  };

  // The painted details are baked once and shared by every shop of this type.
  function detailMap(key) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const g=canvas.getContext('2d');
    if (key==='arcTile') {
      g.fillStyle='#185968';g.fillRect(0,0,256,256);
      g.strokeStyle='#f7eac5';g.lineWidth=9;g.strokeRect(6,6,244,244);
      g.translate(128,128);
      for(let n=0;n<8;n++) {
        g.fillStyle=n%2?'#8eccbc':'#f4e4bd';
        g.beginPath();g.moveTo(0,-106);g.quadraticCurveTo(46,-78,0,-20);
        g.quadraticCurveTo(-46,-78,0,-106);g.fill();
        if (n%2) {
          g.fillStyle='#e18351';g.beginPath();g.arc(0,-133,10,0,Math.PI*2);g.fill();
        }
        g.rotate(Math.PI/4);
      }
      g.fillStyle='#fea851';g.beginPath();g.arc(0,0,23,0,Math.PI*2);g.fill();
    } else if (key==='kopi') {
      g.fillStyle='#153830';g.fillRect(0,0,256,256);
      g.lineWidth=6;g.strokeStyle='#ebb975';g.strokeRect(8,10,240,236);
      g.fillStyle='#fef2cb';g.textAlign='center';
      g.font='bold 78px Georgia,serif';g.fillText('KOPI',128,125,210);
      g.font='bold 43px sans-serif';g.fillText('PULAU',128,193,194);
    } else if (key==='pane'||key==='glow') {
      const t=g.createLinearGradient(0,0,48,255);
      t.addColorStop(0,'#a2c2ca');t.addColorStop(.58,'#e8e1c1');t.addColorStop(1,'#7d7153');
      g.fillStyle=t;g.fillRect(0,0,256,256);
      g.fillStyle='#ffffff32';
      for(const x of [0,18,136]) {
        g.beginPath();g.moveTo(x,0);g.lineTo(x+11,0);g.lineTo(x-112,256);g.lineTo(x-123,256);g.fill();
      }
      g.fillStyle='#141517';g.fillRect(120,0,16,256);
      for(const y of [76,162])g.fillRect(0,y,256,9);
      g.strokeStyle='#241e16';g.lineWidth=20;g.strokeRect(0,0,256,256);
    } else {
      g.fillStyle='#f9f6ef';g.fillRect(0,0,256,256);
      const wood=key.startsWith('timber');
      for(let i=0;i<1900;i++){
        const x=(i*121.313)%256,y=(i*97.73+i*i*.017)%256;
        g.fillStyle=i%3?'#7b532811':'#fffcf640';
        g.fillRect(x,y,wood?1:2,wood?i%38:2);
      }
      const t=g.createLinearGradient(0,0,0,256);
      t.addColorStop(0,'#4d3d2a25');t.addColorStop(.14,'#ffffee00');
      t.addColorStop(.75,'#ffffee00');t.addColorStop(1,'#34241744');
      g.fillStyle=t;g.fillRect(0,0,256,256);
    }
    const texture=new S.T.CanvasTexture(canvas);
    texture.colorSpace=S.T.SRGBColorSpace;
    texture.anisotropy=4;
    return texture;
  }

  function setDusk(night,wet) {
    const pane=S.mat.get('pane');
    if(pane)pane.emissiveIntensity=.07+night*1.15+wet*.24;
  }

  function mat(key) {
    let m = S.mat.get(key);
    if (m) return m;
    const spec = PALETTE[key];
    if (!spec) throw new Error('CityThreeBuildings: unknown material ' + key);
    const [color, roughness, metalness, extra] = spec;
    m = new S.T.MeshStandardMaterial(Object.assign({ color, roughness, metalness }, extra || {}));
    if (typeof document!=='undefined' && /^(arcTile|kopi|pane|glow|plaster|timber|canvas)/.test(key)) {
      m.map=detailMap(key);
      if(key==='pane'||key==='glow') m.emissiveMap=m.map;
    }
    m.name = 'cb-' + key;
    S.mat.set(key, m);
    return m;
  }

  // ---------------------------------------------------------------- geometry
  function geo(key) {
    let g = S.geo.get(key);
    if (g) return g;
    const T = S.T;
    if (key === 'box') g = new T.BoxGeometry(1, 1, 1);
    else if (key === 'cyl') g = new T.CylinderGeometry(0.5, 0.5, 1, 12);
    else if (key === 'cyl6') g = new T.CylinderGeometry(0.5, 0.5, 1, 6);
    else if (key === 'taper') g = new T.CylinderGeometry(0.42, 0.5, 1, 10);
    else if (key === 'rod') g = new T.CylinderGeometry(0.5, 0.5, 1, 7).rotateX(Math.PI / 2);
    else if (key === 'sphere') g = new T.IcosahedronGeometry(0.5, 1);
    else if (key === 'ball') g = new T.SphereGeometry(0.5, 12, 8);
    else if (key === 'cone') g = new T.ConeGeometry(0.5, 1, 10).translate(0, 0.5, 0);
    else if (key === 'pyramid') g = new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
    else if (key === 'half') {
      // semicircular disc in XY facing +Z (arch heads, fanlights); radius 0.5, depth 1
      g = new T.CylinderGeometry(0.5, 0.5, 1, 12, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
    } else if (key === 'gable') {
      // triangle in the ZY plane: base z -0.5..0.5 at y 0, apex y 1; extruded x -0.5..0.5
      const s = new T.Shape();
      s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.lineTo(-0.5, 0);
      g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
    } else if (key === 'wedge') {
      // right triangle ramp in ZY: y rises from 0 at z +0.5 to 1 at z -0.5; extruded on x
      const s = new T.Shape();
      s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(-0.5, 1); s.lineTo(-0.5, 0);
      g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
    } else if (key.startsWith('hip:')) {
      // hipped roof volume, base 1x1 at y 0, ridge along x of length r at y 1
      const r = Number(key.slice(4)) / 2;
      const p = [-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5, -r, 1, 0, r, 1, 0];
      const faces = [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4, 0, 3, 2, 0, 2, 1];
      const pos = [];
      for (const i of faces) pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
      g.computeVertexNormals();
    } else if (key === 'plane') g = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    else if (key === 'torus') g = new T.TorusGeometry(0.4, 0.1, 6, 14).rotateX(Math.PI / 2);
    else throw new Error('CityThreeBuildings: unknown geometry ' + key);
    S.geo.set(key, g);
    return g;
  }

  // merge [{g, m}] into one indexed BufferGeometry (position, normal, uv)
  function merge(list) {
    const T = S.T;
    let nv = 0, ni = 0;
    for (const it of list) {
      nv += it.g.attributes.position.count;
      ni += it.g.index ? it.g.index.count : it.g.attributes.position.count;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const v = new T.Vector3(), nm = new T.Matrix3();
    let vo = 0, io = 0;
    for (const { g, m } of list) {
      nm.getNormalMatrix(m);
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
        if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo;
      else for (let i = 0; i < P.count; i++) idx[io++] = i + vo;
      vo += P.count;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.setIndex(new T.BufferAttribute(idx, 1));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }

  // ---------------------------------------------------------------- kit (static geometry collector)
  class Kit {
    constructor(v) {
      const T = S.T;
      this.v = v;
      this.byMat = new Map();
      this.parts = new Map();
      this.cur = 'body';
      this.stack = [new T.Matrix4()];
      this.dyn = [];
      this._m = new T.Matrix4(); this._q = new T.Quaternion(); this._e = new T.Euler(0, 0, 0, 'YXZ');
      this._p = new T.Vector3(); this._s = new T.Vector3();
      this._a = new T.Vector3(); this._b = new T.Vector3(); this._c = new T.Vector3();
    }
    part(name) { this.cur = name; return this; }
    top() { return this.stack[this.stack.length - 1]; }
    // run fn with a local frame translated by (x,y,z) and turned by ry around Y
    at(x, y, z, ry, fn) {
      const T = S.T;
      const m = new T.Matrix4().makeRotationY(ry || 0).setPosition(x, y, z);
      this.stack.push(this.top().clone().multiply(m));
      try { fn(); } finally { this.stack.pop(); }
    }
    mirrorX(fn) {
      const m = new S.T.Matrix4().makeScale(-1, 1, 1);
      this.stack.push(this.top().clone().multiply(m));
      try { fn(); } finally { this.stack.pop(); }
    }
    _push(matKey, gk, local) {
      const m = this.top().clone().multiply(local);
      // mirrored frames flip winding; bake a mirrored copy of the geometry for those
      let g = geo(gk);
      if (m.determinant() < 0) {
        const key = gk + '~mirror';
        let mg = S.geo.get(key);
        if (!mg) {
          mg = g.clone().scale(-1, 1, 1);
          const ix = mg.index;
          if (ix) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); }
          else {
            const P = mg.attributes.position, N = mg.attributes.normal;
            for (let i = 0; i < P.count; i += 3) for (const A of [P, N]) {
              const x = A.getX(i + 1), y = A.getY(i + 1), z = A.getZ(i + 1);
              A.setXYZ(i + 1, A.getX(i + 2), A.getY(i + 2), A.getZ(i + 2)); A.setXYZ(i + 2, x, y, z);
            }
          }
          mg.computeVertexNormals();
          S.geo.set(key, mg);
        }
        g = mg;
        m.multiply(new S.T.Matrix4().makeScale(-1, 1, 1));
      }
      let arr = this.byMat.get(matKey);
      if (!arr) this.byMat.set(matKey, arr = []);
      arr.push({ g, m });
      // track part bounds from the transformed unit cube corners
      let b = this.parts.get(this.cur);
      if (!b) this.parts.set(this.cur, b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], n: 0 });
      b.n++;
      const p = this._a;
      for (let i = 0; i < 8; i++) {
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        p.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m);
        b.min[0] = Math.min(b.min[0], p.x); b.min[1] = Math.min(b.min[1], p.y); b.min[2] = Math.min(b.min[2], p.z);
        b.max[0] = Math.max(b.max[0], p.x); b.max[1] = Math.max(b.max[1], p.y); b.max[2] = Math.max(b.max[2], p.z);
      }
    }
    put(matKey, gk, x, y, z, sx, sy, sz, rx, ry, rz) {
      this._e.set(rx || 0, ry || 0, rz || 0, 'YXZ');
      this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz));
      this._push(matKey, gk, this._m.clone());
    }
    // box by centre and size
    box(m, x, y, z, w, h, d, rx, ry, rz) { this.put(m, 'box', x, y, z, w, h, d, rx, ry, rz); }
    // axis-aligned box by extents
    ab(m, x0, y0, z0, x1, y1, z1) {
      this.put(m, 'box', (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    }
    // vertical cylinder standing on y0
    cyl(m, x, y0, z, r, h, gk) { this.put(m, gk || 'cyl', x, y0 + h / 2, z, r * 2, h, r * 2); }
    ball(m, x, y, z, sx, sy, sz, gk) { this.put(m, gk || 'sphere', x, y, z, sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); }
    // rod / beam between two points
    rod(m, x0, y0, z0, x1, y1, z1, r, gk) {
      const T = S.T;
      const a = new T.Vector3(x0, y0, z0), b = new T.Vector3(x1, y1, z1);
      const dir = b.clone().sub(a);
      const len = dir.length();
      dir.normalize();
      const up = Math.abs(dir.y) > 0.95 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
      const xa = new T.Vector3().crossVectors(up, dir).normalize();
      const ya = new T.Vector3().crossVectors(dir, xa);
      const m4 = new T.Matrix4().makeBasis(xa, ya, dir);
      m4.scale(new T.Vector3(r * 2, r * 2, len));
      m4.setPosition(a.add(b).multiplyScalar(0.5));
      this._push(m, gk || 'rod', m4);
    }
    // box spanning two points (square section w x h); its local y is "up" as far as possible
    beam(m, x0, y0, z0, x1, y1, z1, w, h) {
      const T = S.T;
      const a = new T.Vector3(x0, y0, z0), b = new T.Vector3(x1, y1, z1);
      const dir = b.clone().sub(a); const len = dir.length(); dir.normalize();
      const up = Math.abs(dir.y) > 0.95 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0);
      const xa = new T.Vector3().crossVectors(up, dir).normalize();
      const ya = new T.Vector3().crossVectors(dir, xa);
      const m4 = new T.Matrix4().makeBasis(xa, ya, dir).scale(new T.Vector3(w, h, len));
      m4.setPosition(a.add(b).multiplyScalar(0.5));
      this._push(m, 'box', m4);
    }
    // sloping slab from an eave line (zE,yE) to a ridge line (zR,yR) between x0..x1; sits on the line
    slope(m, x0, x1, zE, yE, zR, yR, t, gk) {
      const T = S.T;
      const dir = new T.Vector3(0, yR - yE, zR - zE); const len = dir.length(); dir.normalize();
      const n = new T.Vector3(0, -dir.z, dir.y); if (n.y < 0) n.negate();
      const xa = new T.Vector3(1, 0, 0);
      const za = new T.Vector3().crossVectors(xa, n);
      const c = new T.Vector3((x0 + x1) / 2, (yE + yR) / 2, (zE + zR) / 2).addScaledVector(n, t / 2);
      const m4 = new T.Matrix4().makeBasis(xa, n, za).scale(new T.Vector3(Math.abs(x1 - x0), t, len)).setPosition(c);
      this._push(m, gk || 'box', m4);
      return n;
    }
    dynamic(fn) { this.dyn.push({ fn, frame: this.top().clone() }); }
  }

  // ---------------------------------------------------------------- shared assemblies
  const PI = Math.PI;

  function rng(seed) {
    let a = (seed * 2654435761 + 0x9e3779b9) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];

  // A pitched roof with real tile courses: ridge parallel to X, eaves at zF (front) and zB (back).
  // style: 'roll' (Chinese/Straits pan-and-roll tiles), 'thatch' (layered attap), 'zinc' (corrugated)
  function pitchedRoof(k, o) {
    const { x0, x1, zF, zB, yE, yR } = o;
    const zR = o.zR === undefined ? (zF + zB) / 2 : o.zR;
    const t = o.t || 0.14;
    const style = o.style || 'roll';
    const m = o.mat;
    k.part(o.part || 'roof');
    for (const [zE] of [[zF], [zB]]) {
      if (zE === null || zE === undefined) continue;
      if (o.only === 'front' && zE === zB) continue;
      const under = style === 'zinc' ? 'timberDark' : (o.under || 'timberDark');
      const n = k.slope(under, x0, x1, zE, yE, zR, yR, t * 0.6);
      const dy = yR - yE, dz = zR - zE, L = Math.hypot(dy, dz);
      const ux = dz / L, uy = dy / L; // along-slope unit (z, y)
      // eave overhang of the covering past the slab
      const ez = zE - ux * 0.12, ey = yE - uy * 0.12;
      const lift = t * 0.6;
      if (style === 'roll') {
        k.slope(m, x0, x1, ez + n.z * lift, ey + n.y * lift, zR + n.z * lift, yR + n.y * lift, t * 0.5);
        const sp = o.spacing || 0.3, r = o.tileR || 0.075;
        const off = lift + t * 0.5 + r * 0.55;
        for (let x = x0 + sp / 2; x < x1 - sp / 4; x += sp) {
          k.rod(m, x, ey - uy * 0.06 + n.y * off, ez - ux * 0.06 + n.z * off, x, yR + n.y * off, zR + n.z * off, r);
        }
        // eave fascia board under the tile ends
        k.beam('trim', x0, yE - 0.1, zE, x1, yE - 0.1, zE, 0.08, 0.22);
      } else if (style === 'thatch') {
        // overlapping attap bands, each a thick slab, stepping up the slope
        const bands = Math.max(4, Math.round(L / 0.3));
        for (let i = 0; i < bands; i++) {
          const f0 = i / bands - 0.04, f1 = (i + 1) / bands + 0.06;
          const za = ez + (zR - ez) * f0, ya = ey + (yR - ey) * f0;
          const zb = ez + (zR - ez) * Math.min(1, f1), yb = ey + (yR - ey) * Math.min(1, f1);
          const hump = 0.1 + 0.03 * (i % 2);
          k.slope(i % 2 === 1 ? 'thatchDark' : m, x0 - 0.05 - 0.04 * (i % 3), x1 + 0.05 + 0.03 * (i % 2), za + n.z * (lift + hump * 0.3), ya + n.y * (lift + hump * 0.3), zb + n.z * lift, yb + n.y * lift, hump);
        }
      } else if (style === 'zinc') {
        k.slope(m, x0, x1, ez + n.z * lift, ey + n.y * lift, zR + n.z * lift, yR + n.y * lift, 0.04);
        const off = lift + 0.05;
        for (let x = x0 + 0.12; x < x1; x += 0.24) {
          k.rod(m, x, ey + n.y * off, ez + n.z * off, x, yR + n.y * off, zR + n.z * off, 0.03);
        }
      }
    }
    // ridge
    if (o.ridge !== false) {
      const rm = o.ridgeMat || m;
      if (style === 'roll') {
        k.ab(rm, x0 - 0.05, yR + t, zR - 0.18, x1 + 0.05, yR + t + 0.26, zR + 0.18);
        k.ab('trim', x0 - 0.05, yR + t + 0.26, zR - 0.12, x1 + 0.05, yR + t + 0.32, zR + 0.12);
        if (o.swallow) {
          // upturned swallow-tail ridge ends
          for (const s of [-1, 1]) {
            const xe = s < 0 ? x0 : x1;
            k.box(rm, xe - s * 0.2, yR + t + 0.42, zR, 0.7, 0.16, 0.3, 0, 0, s * 0.45);
            k.box(rm, xe + s * 0.05, yR + t + 0.62, zR, 0.35, 0.12, 0.24, 0, 0, s * 0.9);
          }
        }
      } else if (style === 'thatch') {
        k.rod(rm, x0 - 0.1, yR + t + 0.12, zR, x1 + 0.1, yR + t + 0.12, zR, 0.2);
      } else {
        k.beam(rm, x0, yR + 0.1, zR, x1, yR + 0.1, zR, 0.3, 0.12);
      }
    }
  }

  // triangular gable wall in the ZY plane at x
  function gableWall(k, m, x, thick, zF, zB, yE, yR, zR) {
    zR = zR === undefined ? (zF + zB) / 2 : zR;
    // asymmetric gables are built from two half-gables
    if (Math.abs(zR - (zF + zB) / 2) < 1e-3) k.put(m, 'gable', x, yE, zR, thick, yR - yE, Math.abs(zF - zB));
    else {
      k.put(m, 'wedge', x, yE, (zR + zF) / 2, thick, yR - yE, Math.abs(zF - zR));
      k.put(m, 'wedge', x, yE, (zR + zB) / 2, thick, yR - yE, Math.abs(zR - zB), 0, PI);
    }
  }

  // a louvred leaf: local x from 0 to w (or -w), y 0..h, at z 0, thickness 0.06
  function louvreLeaf(k, m, w, h, slats) {
    const sgn = Math.sign(w), aw = Math.abs(w);
    const cx = sgn * aw / 2;
    k.box(m, sgn * 0.035, h / 2, 0, 0.07, h, 0.07);
    k.box(m, sgn * (aw - 0.035), h / 2, 0, 0.07, h, 0.07);
    k.box(m, cx, 0.04, 0, aw, 0.08, 0.07);
    k.box(m, cx, h - 0.04, 0, aw, 0.08, 0.07);
    k.box(m, cx, h * 0.42, 0, aw, 0.06, 0.07);
    const n = slats || Math.max(4, Math.round(h / 0.13));
    for (let i = 0; i < n; i++) {
      const y = 0.1 + (h - 0.2) * (i + 0.5) / n;
      if (Math.abs(y - h * 0.42) < 0.05) continue;
      k.box(m, cx, y, 0, aw - 0.12, 0.025, 0.09, -0.65);
    }
  }

  // window on a facade plane at z (facing +z), bottom-centre at (x, y). opts: shutter mat, open, arch, sill
  function shutterWindow(k, x, y, z, w, h, o) {
    o = o || {};
    const sm = o.mat || 'shutterGreen', trim = o.trim || 'trim';
    // recess + reveal
    k.ab('timberDark', x - w / 2, y, z - 0.06, x + w / 2, y + h, z + 0.01);
    k.ab(trim, x - w / 2 - 0.12, y - 0.1, z, x + w / 2 + 0.12, y, z + 0.16); // sill
    if (o.arch) {
      k.put(trim, 'half', x, y + h, z + 0.03, w + 0.3, w + 0.3, 0.1);
      k.put('glassDark', 'half', x, y + h, z + 0.07, w - 0.06, w - 0.06, 0.04);
      for (let i = 1; i < 4; i++) {
        const a = PI * i / 4;
        k.box(trim, x + Math.cos(a) * w * 0.24, y + h + Math.sin(a) * w * 0.24, z + 0.1, 0.03, w * 0.46, 0.03, 0, 0, a - PI / 2);
      }
    } else {
      k.ab(trim, x - w / 2 - 0.16, y + h, z, x + w / 2 + 0.16, y + h + 0.16, z + 0.14); // head
      if (o.hood) k.box(trim, x, y + h + 0.3, z + 0.18, w + 0.5, 0.08, 0.36, 0.35);
    }
    k.dynamic(dyn => dyn.pane(x, y + h / 2, z + 0.015, w - 0.04, h - 0.04));
    // leaves
    const open = o.open === undefined ? 1.9 : o.open;
    const lw = w / 2;
    k.at(x - w / 2, y + 0.02, z + 0.05, -open, () => louvreLeaf(k, sm, lw, h - 0.04));
    k.at(x + w / 2, y + 0.02, z + 0.05, open, () => louvreLeaf(k, sm, -lw, h - 0.04));
    if (o.grille) for (let i = 1; i < 5; i++) k.ab('iron', x - w / 2 + i * w / 5 - 0.015, y, z + 0.02, x - w / 2 + i * w / 5 + 0.015, y + h, z + 0.05);
  }

  // square masonry pier with base and capital, standing on y0
  function pier(k, x, z, y0, y1, w, m, cap) {
    k.ab(cap || 'trim', x - w / 2 - 0.07, y0, z - w / 2 - 0.07, x + w / 2 + 0.07, y0 + 0.3, z + w / 2 + 0.07);
    k.ab(m, x - w / 2, y0 + 0.3, z - w / 2, x + w / 2, y1 - 0.25, z + w / 2);
    k.ab(cap || 'trim', x - w / 2 - 0.09, y1 - 0.25, z - w / 2 - 0.09, x + w / 2 + 0.09, y1, z + w / 2 + 0.09);
  }

  // horizontal timber siding between y0..y1 on plane z (facing +z or -z), from x0..x1
  function siding(k, m, x0, x1, y0, y1, z, face) {
    const n = Math.max(2, Math.round((y1 - y0) / 0.24));
    for (let i = 0; i < n; i++) {
      const ya = y0 + (y1 - y0) * i / n, yb = y0 + (y1 - y0) * (i + 1) / n + 0.02;
      const zz = z + (face || 1) * (0.02 + 0.03 * (i % 2 ? 0 : 1));
      k.ab(m, x0, ya, zz - 0.04, x1, yb, zz + 0.04);
    }
  }
  // siding on a plane x (facing ±x)
  function sidingX(k, m, x, z0, z1, y0, y1) {
    const n = Math.max(2, Math.round((y1 - y0) / 0.24));
    for (let i = 0; i < n; i++) {
      const ya = y0 + (y1 - y0) * i / n, yb = y0 + (y1 - y0) * (i + 1) / n + 0.02;
      k.ab(m, x - 0.05 - 0.02 * (i % 2), ya, z0, x + 0.05 + 0.02 * (i % 2), yb, z1);
    }
  }

  function railing(k, m, x0, z0, x1, z1, y, h, step) {
    const L = Math.hypot(x1 - x0, z1 - z0); const n = Math.max(1, Math.round(L / (step || 0.22)));
    k.beam(m, x0, y + h, z0, x1, y + h, z1, 0.09, 0.08);
    k.beam(m, x0, y + 0.08, z0, x1, y + 0.08, z1, 0.07, 0.06);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      k.ab(m, x0 + (x1 - x0) * f - 0.03, y, z0 + (z1 - z0) * f - 0.03, x0 + (x1 - x0) * f + 0.03, y + h, z0 + (z1 - z0) * f + 0.03);
    }
  }

  // straight stair: from (x, y0, z0) rising to y1 at z1 (along z) of width w
  function stairZ(k, m, x, z0, z1, y0, y1, w) {
    const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.2));
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      const z = z0 + (z1 - z0) * f, y = y0 + (y1 - y0) * (i + 1) / n;
      k.box(m, x, y - 0.04, z, w, 0.07, Math.abs(z1 - z0) / n + 0.04);
    }
    for (const s of [-1, 1]) k.beam(m, x + s * w / 2, y0 + 0.05, z0, x + s * w / 2, y1, z1, 0.08, 0.2);
  }
  function stairX(k, m, z, x0, x1, y0, y1, w) {
    k.at(0, 0, 0, 0, () => {
      const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.2));
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * (i + 1) / n;
        k.box(m, x, y - 0.04, z, Math.abs(x1 - x0) / n + 0.04, 0.07, w);
      }
      for (const s of [-1, 1]) k.beam(m, x0, y0 + 0.05, z + s * w / 2, x1, y1, z + s * w / 2, 0.08, 0.2);
    });
  }

  // shallow river surface with a muddy bank under stilts/landings (part 'river-water';
  // the host may hide it with userData.optional when its own water plane covers the tile)
  function riverPatch(k, zBack, zFront) {
    k.part('river-water');
    k.ab('mud', -4.5, -0.2, zBack, 4.5, 0.06, zBack + 2.2);
    k.put('mud', 'wedge', 0, 0.06, zBack + 2.6, 9, -0.06, 0.8);
    k.ab('water', -4.5, -0.2, zBack + 2.2, 4.5, 0.04, zFront);
  }

  // ---------------------------------------------------------------- props
  function stool(k, x, z, m) {
    k.cyl(m || 'plasticRed', x, 0, z, 0.17, 0.42, 'taper');
  }
  function roundTable(k, x, z, top) {
    k.cyl('iron', x, 0, z, 0.05, 0.72);
    k.cyl('iron', x, 0, z, 0.25, 0.04);
    k.cyl(top || 'ceramic', x, 0.72, z, 0.42, 0.05);
  }
  function lantern(k, x, y, z) {
    k.rod('black', x, y + 0.22, z, x, y + 0.6, z, 0.012);
    k.ball('lanternRed', x, y, z, 0.38, 0.46, 0.38, 'ball');
    k.cyl('gold', x, y + 0.2, z, 0.1, 0.06);
    k.cyl('gold', x, y - 0.26, z, 0.1, 0.06);
    k.cyl('canvasYellow',x,y-.48,z,.033,.22,'taper');
    for (const n of [-1,1]) k.cyl('canvasYellow',x,y+n*.13,z,.163,.016);
  }
  function sack(k, x, y, z, s, m) {
    s = s || 1;
    k.ball(m || 'jute', x, y + 0.2 * s, z, 0.55 * s, 0.42 * s, 0.4 * s);
    k.ball(m || 'jute', x, y + 0.42 * s, z, 0.3 * s, 0.14 * s, 0.24 * s);
  }
  function sackStack(k, x, z, cols, rows, layers, m) {
    for (let l = 0; l < layers; l++)
      for (let i = 0; i < cols - l; i++)
        for (let j = 0; j < rows; j++)
          sack(k, x + (i + l * 0.5) * 0.56, l * 0.36, z + j * 0.44, 1, m);
  }
  function jar(k, x, y, z, s, m) {
    s = s || 1;
    k.ball(m || 'jarBrown', x, y + 0.25 * s, z, 0.42 * s, 0.5 * s, 0.42 * s, 'ball');
    k.cyl(m || 'jarBrown', x, y + 0.45 * s, z, 0.1 * s, 0.12 * s);
  }
  function basket(k, x, y, z, r, h) {
    k.cyl('rattan', x, y, z, r, h, 'taper');
    k.put('rattan', 'torus', x, y + h, z, r * 2.1, r * 1.4, r * 2.1);
  }
  function shelf(k, x0, x1, z, y0, levels, depth, m) {
    m = m || 'timberMid';
    for (const xe of [x0, x1]) k.ab(m, xe - 0.04, y0, z - depth, xe + 0.04, y0 + levels * 0.5 + 0.1, z);
    for (let i = 0; i <= levels; i++) k.ab(m, x0, y0 + 0.1 + i * 0.5, z - depth, x1, y0 + 0.14 + i * 0.5, z);
  }
  function tree(k, x, z, h, s) {
    s = s || 1;
    k.cyl('trunk', x, 0, z, 0.16 * s, h, 'taper');
    k.ball('foliage', x, h + 0.2, z, 2.2 * s, 1.5 * s, 2.0 * s);
    k.ball('foliageDark', x + 0.6 * s, h - 0.25, z + 0.3 * s, 1.5 * s, 1.0 * s, 1.4 * s);
    k.ball('foliage', x - 0.7 * s, h - 0.1, z - 0.2 * s, 1.4 * s, 1.0 * s, 1.5 * s);
  }
  function palm(k, x, z, h, lean) {
    lean = lean || 0.4;
    const tx = x + lean, ty = h;
    for (let i = 0; i < 5; i++) {
      const f0 = i / 5, f1 = (i + 1) / 5;
      k.rod('trunk', x + lean * f0 * f0, h * f0, z, x + lean * f1 * f1, h * f1, z, 0.13 - i * 0.012);
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * PI * 2;
      k.box('foliageDark', tx + Math.cos(a) * 0.8, ty - 0.15, z + Math.sin(a) * 0.8, 1.7, 0.04, 0.32, 0, -a, -0.45);
    }
  }
  function boat(k, x, y, z, len, ry, m) {
    k.at(x, y, z, ry || 0, () => {
      k.put(m || 'timberMid', 'hip:0.6', 0, 0.38, 0, len, -0.38, 0.9);
      k.ab('timberDark', -len * 0.35, 0.3, -0.42, len * 0.35, 0.4, -0.38);
      k.ab('timberDark', -len * 0.35, 0.3, 0.38, len * 0.35, 0.4, 0.42);
      k.ab('timberLight', -0.15, 0.2, -0.38, 0.15, 0.3, 0.38);
      k.ab('shutterBlue', -len * 0.3, 0.38, -0.44, len * 0.3, 0.44, -0.42);
      k.rod('timberLight', len * 0.1, 0.35, 0.2, len * 0.45, 0.6, 0.55, 0.03);
    });
  }
  function hangingCloth(k, m, x, yTop, z, w, h, ry) {
    k.box(m, x, yTop - h / 2, z, w, h, 0.02, 0, ry || 0, 0);
  }

  // ---------------------------------------------------------------- dynamic parts
  // created per instance from the cached prototype
  function makeDyn(group, frameMatrix) {
    const T = S.T;
    const ud = group.userData;
    const place = obj => { obj.applyMatrix4(frameMatrix); group.add(obj); return obj; };
    return {
      pane(x, y, z, w, h) {
        const m = new T.Mesh(geo('box'), mat('pane'));
        m.position.set(x, y, z); m.scale.set(w, h, 0.02);
        m.userData.type = 'window-light';
        ud.lights.push(place(m));
      },
      sign(x, y, z, w, h, ry) {
        const g = new T.Group();
        g.userData.type = 'signboard';
        const board = new T.Mesh(geo('box'), mat('signDark').clone());
        board.material.name = 'cb-sign';
        board.scale.set(w, h, 0.08);
        const frame = new T.Mesh(geo('box'), mat('gold'));
        frame.scale.set(w + 0.1, h + 0.1, 0.05); frame.position.z = -0.03;
        const plate = new T.Mesh(geo('box'), mat('paper').clone());
        plate.material.name = 'cb-sign-plate';
        plate.scale.set(w * 0.96, h * 0.96, 0.02); plate.position.z = 0.05;
        plate.userData.type = 'sign-plate';
        g.add(frame, board, plate);
        g.position.set(x, y, z); g.rotation.y = ry || 0;
        for (const c of g.children) { c.castShadow = true; }
        ud.sign = place(g);
        ud.signBoard = board;
        ud.signPlate = plate;
      },
      // awning hinged on its back edge at (x0..x1, y, z), reaching depth forward, drooping by tilt rad.
      // Two halves (left/right), each a pair of merged canvas meshes, so a penalty can tear it apart.
      awning(x0, x1, y, z, depth, tilt, mats, valance) {
        const pivot = new T.Group();
        pivot.userData.type = 'awning';
        pivot.userData.strips = [];
        pivot.userData.halves = [];
        pivot.position.set((x0 + x1) / 2, y, z);
        pivot.rotation.x = tilt;
        pivot.userData.rest = { rotationX: tilt };
        const w = x1 - x0, n = Math.max(4, 2 * Math.round(w / 1.1)), sw = w / n;
        for (let h = 0; h < 2; h++) {
          const half = new T.Group();
          half.userData.type = 'awning-half';
          half.position.x = (h ? 1 : -1) * 0.001;
          const per = new Map();
          for (let i = h * n / 2; i < (h + 1) * n / 2; i++) {
            const mk = mats[i % mats.length];
            if (!per.has(mk)) per.set(mk, []);
            const xm = -w / 2 + sw * (i + 0.5);
            per.get(mk).push({ g: geo('box'), m: new T.Matrix4().compose(new T.Vector3(xm, 0, depth / 2), new T.Quaternion(), new T.Vector3(sw + 0.002, 0.03, depth)) });
            if (valance) {
              const q = new T.Quaternion().setFromEuler(new T.Euler(-tilt, 0, PI));
              per.get(mk).push({ g: geo('half'), m: new T.Matrix4().compose(new T.Vector3(xm, 0, depth + 0.01), q, new T.Vector3(sw, sw * 0.6, 0.03)) });
            }
          }
          for (const [mk, list] of per) {
            const mesh = new T.Mesh(merge(list), mat(mk));
            mesh.castShadow = true; mesh.receiveShadow = true;
            mesh.userData.type = 'awning-canvas';
            half.add(mesh); pivot.userData.strips.push(mesh);
          }
          pivot.add(half); pivot.userData.halves.push(half);
        }
        const rail = new T.Mesh(geo('rod'), mat('iron'));
        rail.scale.set(0.06, 0.06, w + 0.1); rail.rotation.y = PI / 2;
        pivot.add(rail);
        ud.awning = place(pivot);
      },
    };
  }

  // ---------------------------------------------------------------- building types
  const TYPES = {};
  const DESCR = {};
  function type(name, descr, fn) { TYPES[name] = fn; DESCR[name] = descr; }

  const WALLS = ['plasterCream', 'plasterOchre', 'plasterMint', 'plasterSky', 'plasterRose', 'plasterWhite'];
  const SHUTTERS = ['shutterGreen', 'shutterBlue', 'shutterRed'];

  // Goods shown inside a shop bay, around (cx, z-depth zone), floor at y
  function goods(k, good, cx, w, zFront, y, r) {
    k.part('goods');
    const x0 = cx - w / 2 + 0.3, x1 = cx + w / 2 - 0.3;
    if (good === 'kopi') {
      shelf(k, x0, x1, -5.6, y, 3, 0.45);
      for (let x = x0 + 0.25; x < x1 - 0.1; x += 0.42) for (let l = 0; l < 3; l++) jar(k, x, y + 0.14 + l * 0.5, -5.85, 0.6, l === 1 ? 'ceramic' : 'jarBrown');
      k.ab('timberMid', x0 + 0.2, y, zFront - 1.7, x1 - 0.3, y + 1.0, zFront - 1.2);
      k.ab('stoneDry', x0 + 0.15, y + 1.0, zFront - 1.75, x1 - 0.25, y + 1.06, zFront - 1.15);
      const face=zFront-1.18;
      for(let x=x0+.31;x<x1-.31;x+=.24)k.box('timberLight',x,y+.49,face,.034,.9,.04);
      for(const h of [.09,.92])k.box('timberDark',cx-.05,y+h,face+.025,w-1.05,.085,.085);
      k.box('kopi',cx,y+.51,face+.062,Math.min(w-1.4,1.32),.71,.075);
      for (let x=x0+.55; x<x1-.75; x+=.44) {
        k.cyl('ceramic',x,y+1.06,zFront-1.38,.135,.026);
        k.cyl('ceramic',x,y+1.08,zFront-1.38,.084,.14);
        k.cyl('jarBrown',x,y+1.22,zFront-1.38,.065,.008);
      }
      k.cyl('jarBrown',x1-.55,y+1.06,zFront-1.39,.186,.34,'taper');
      k.cyl('ceramic',x1-.55,y+1.4,zFront-1.39,.18,.054);
      k.ball('jarBrown',x1-.55,y+1.47,zFront-1.39,.095);
      sackStack(k, cx - 0.6, zFront - 3.6, 3, 2, 2);
      // roasting drum
      k.rod('iron', cx + w / 2 - 0.9, y + 0.8, zFront - 3.5, cx + w / 2 - 0.9, y + 0.8, zFront - 2.6, 0.32);
      k.ab('brick', cx + w / 2 - 1.3, y, zFront - 3.6, cx + w / 2 - 0.5, y + 0.5, zFront - 2.5);
    } else if (good === 'batik' || good === 'songket') {
      const rolls = good === 'batik' ? ['batikIndigo', 'batikBrown', 'batikTeal', 'batikWax'] : ['songketRed', 'gold', 'songketPurple', 'songketRed'];
      shelf(k, x0, x1, -5.6, y, 3, 0.5);
      let i = 0;
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.24) for (let l = 0; l < 3; l++)
        k.rod(rolls[(i++) % 4], x, y + 0.24 + l * 0.5, -5.9, x, y + 0.24 + l * 0.5, -5.2, 0.1);
      k.ab('timberLight', x0 + 0.4, y, zFront - 1.9, x1 - 0.4, y + 0.85, zFront - 1.2);
      for (let j = 0; j < 4; j++) k.ab(rolls[j], x0 + 0.5 + j * 0.15, y + 0.85 + j * 0.05, zFront - 1.85, x1 - 0.5 - j * 0.1, y + 0.9 + j * 0.05, zFront - 1.25);
    } else if (good === 'kuih') {
      k.ab('timberLight', x0 + 0.2, y, zFront - 1.4, x1 - 0.2, y + 0.9, zFront - 0.9);
      k.ab('glassDark', x0 + 0.25, y + 0.9, zFront - 1.35, x1 - 0.25, y + 1.3, zFront - 0.95);
      const ks = ['kuihGreen', 'kuihPink', 'kuihYellow'];
      for (let x = x0 + 0.4, i = 0; x < x1 - 0.3; x += 0.4, i++) {
        for (let l = 0; l < 3; l++) k.ab(ks[(i + l) % 3], x - 0.14, y + 0.93 + l * 0.08, zFront - 1.25, x + 0.14, y + 1.0 + l * 0.08, zFront - 1.05);
      }
      shelf(k, x0, x1, -5.6, y, 3, 0.4);
      for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.55) for (let l = 0; l < 3; l++) k.cyl('bamboo', x, y + 0.14 + l * 0.5, -5.85, 0.22, 0.32);
    } else if (good === 'tin') {
      for (let l = 0; l < 4; l++) for (let i = 0; i < 4 - (l % 2); i++)
        k.box('pewter', cx - 0.9 + i * 0.5 + (l % 2) * 0.25, y + 0.1 + l * 0.14, zFront - 2.5, 0.42, 0.13, 0.2, 0, (l % 2) * PI / 2);
      shelf(k, x0, x1, -5.6, y, 3, 0.4, 'timberDark');
      for (let x = x0 + 0.25; x < x1 - 0.1; x += 0.35) for (let l = 0; l < 3; l++) k.cyl('pewter', x, y + 0.14 + l * 0.5, -5.85, 0.1, 0.24);
    } else if (good === 'pepper') {
      sackStack(k, cx - 1.2, zFront - 3.2, 4, 3, 3, 'jute');
    } else if (good === 'rattan') {
      for (let i = 0; i < 6; i++) basket(k, x0 + 0.3 + (i % 3) * 0.55, y + Math.floor(i / 3) * 0.5, zFront - 2.2 - (i % 2) * 0.4, 0.22, 0.45);
    } else if (good === 'food') {
      k.ab('steel', x0 + 0.2, y, zFront - 1.4, x1 - 0.2, y + 0.95, zFront - 0.9);
    }
  }

  // -- 青瓦骑楼 / 早期店屋: two-storey shophouse row, real pan-and-roll tiles, louvred upper
  //    windows, continuous five-foot way, gable firewalls. Variants: blue-grey or terracotta.
  type('early-shophouse', '早期坡瓦店屋：两层、连续五脚基、方柱、百叶窗、山墙防火墙与筒瓦屋面', (k, v) => {
    const r = v.r;
    const hero = v.hero;
    const bays = v.bays || (hero ? 2 : 3);
    const wall = v.wall, sh = v.shutter;
    const tileM = hero ? 'tileBlue' : (v.roof || 'tileTerracotta');
    const H1 = hero ? 3.5 : 3.2, H2 = hero ? 2.9 : 2.5;
    const top = H1 + H2;
    const zF = 1.0, zS = -0.9; // building line and shop front
    const bw = 9 / bays;

    k.part('five-foot-way');
    k.ab('stoneWet', -4.5, 0, zS, 4.5, 0.22, zF);
    k.ab('stoneDry', -4.5, 0, zF - 0.08, 4.5, 0.24, zF + 0.04); // kerb
    for (let i=0;i<18;i++) for(let j=0;j<3;j++) {
      k.box('arcTile',-4.25+i*.5,.232,zS+.38+j*.56,.5,.025,.56);
    }

    k.part('shop-floor');
    k.ab('floorTile', -4.3, 0, -6, 4.3, 0.2, zS);

    k.part('party-walls');
    for (const s of [-1, 1]) {
      k.ab(wall, s * 4.5 - (s > 0 ? 0.22 : 0), 0, -6, s * 4.5 + (s < 0 ? 0.22 : 0), top, zS);
      k.ab(wall, s * 4.5 - (s > 0 ? 0.22 : 0), H1, zS, s * 4.5 + (s < 0 ? 0.22 : 0), top, zF);
    }
    k.ab(wall, -4.5, 0, -6.1, 4.5, top, -5.85);

    k.part('arcade');
    for (let i = 0; i <= bays; i++) {
      const x = Math.max(-4.25, Math.min(4.25, -4.5 + i * bw));
      pier(k, x, zF - 0.3, 0.22, H1, 0.44, wall);
      for(const y of [.72,1.14])k.box('arcTile',x,y,zF-.066,.41,.41,.042);
      for(const y of [.5,1.37,1.45])k.box('trim',x,y,zF-.3,.5,.055,.5);
    }
    k.ab('trim', -4.5, H1 - 0.05, zF - 0.55, 4.5, H1 + 0.38, zF + 0.02);
    k.ab('timberDark', -4.3, H1 - 0.12, zS, 4.3, H1 - 0.04, zF - 0.5); // ceiling boards
    for (let x = -4.0; x < 4.2; x += 0.6) k.ab('timberMid', x - 0.05, H1 - 0.26, zS, x + 0.05, H1 - 0.12, zF - 0.5);

    k.part('shopfront');
    for (let b = 0; b < bays; b++) {
      const x0 = -4.5 + b * bw, x1 = x0 + bw, cx = (x0 + x1) / 2;
      const ow = bw - 1.1;
      k.ab(wall, x0, 0.2, zS - 0.2, cx - ow / 2, H1, zS);
      k.ab(wall, cx + ow / 2, 0.2, zS - 0.2, x1, H1, zS);
      k.ab(wall, cx - ow / 2, 2.75, zS - 0.2, cx + ow / 2, H1, zS);
      // vent grille in the transom
      for (let x = cx - ow / 2 + 0.15; x < cx + ow / 2; x += 0.18) k.ab('timberDark', x - 0.02, 2.75, zS - 0.25, x + 0.02, 2.75 + (H1 - 2.75) * 0.7, zS + 0.03);
      // folding timber doors stacked open on both sides
      for (const s of [-1, 1]) for (let p = 0; p < 2; p++) {
        k.box('timberDark', cx + s * (ow / 2 - 0.2 - p * 0.08), 1.45, zS + 0.1 + p * 0.09, 0.42, 2.5, 0.06, 0, s * 0.35);
      }
      // threshold step
      k.ab('stoneDry', cx - ow / 2, 0.2, zS - 0.3, cx + ow / 2, 0.3, zS + 0.05);
    }
    // interior back partition with ancestral-altar glow
    k.ab(wall, -4.3, 0.2, -5.85, 4.3, H1, -5.7);

    for (let b = 0; b < bays; b++) {
      const cx = -4.5 + (b + 0.5) * bw;
      goods(k, b === 0 || hero ? v.good : (v.good2 || v.good), cx, bw, zS, 0.2, r);
    }

    k.part('upper-floor');
    k.ab(wall, -4.28, H1, -5.85, 4.28, top - 0.05, zF - 0.4);
    k.ab(wall, -4.5, H1 + 0.38, zF - 0.4, 4.5, top, zF - 0.15);
    // string course + cornice
    k.ab('trim', -4.5, H1 + 0.38, zF - 0.15, 4.5, H1 + 0.5, zF + 0.06);
    k.ab('trim', -4.5, top - 0.2, zF - 0.2, 4.5, top, zF + 0.12);
    k.ab('trim', -4.5, top - 0.05, zF - 0.1, 4.5, top + 0.12, zF + 0.28);
    // pilasters at bay lines
    for (let i = 0; i <= bays; i++) {
      const x = Math.max(-4.32, Math.min(4.32, -4.5 + i * bw));
      k.ab('trim', x - 0.18, H1 + 0.5, zF - 0.15, x + 0.18, top - 0.2, zF + 0.02);
    }
    const wpb = hero ? 2 : 1;
    const ww = hero ? 0.95 : 1.1, wh = H2 - 1.0;
    for (let b = 0; b < bays; b++) for (let j = 0; j < wpb; j++) {
      const x = -4.5 + b * bw + bw * (j + 0.5) / wpb;
      const open = r() < 0.55 ? 1.95 : 0.06;
      shutterWindow(k, x, H1 + 0.62, zF - 0.15, ww, wh, { mat: sh, open, hood: !hero });
    }
    // timber vent panel band under the cornice (early houses)
    for (let x = -4.1; x < 4.1; x += 0.3) k.ab('timberDark', x, top - 0.42, zF - 0.17, x + 0.12, top - 0.24, zF - 0.1);

    // roof: low-pitched, ridge parallel to the street
    const yE = top + 0.05, yR = top + (hero ? 2.0 : 1.7);
    pitchedRoof(k, { x0: -4.55, x1: 4.55, zF: zF + 0.45, zB: -6.35, yE, yR, mat: tileM, swallow: hero, spacing: 0.29, tileR: 0.08, t: 0.16 });
    k.part('firewalls');
    for (const s of [-1, 1]) {
      gableWall(k, wall, s * 4.42, 0.26, zF + 0.1, -6.1, yE, yR + 0.35);
      k.ab('trim', s * 4.42 - 0.18, yE - 0.1, zF - 0.1, s * 4.42 + 0.18, yE + 0.25, zF + 0.3);
    }
    if (hero) {
      // rear kitchen chimney and air-well skylight break the roofline
      k.part('chimney');
      k.ab('brick', 2.6, yE, -5.4, 3.3, yR + 1.0, -4.7);
      k.ab('trim', 2.5, yR + 1.0, -5.5, 3.4, yR + 1.12, -4.6);
      k.part('lanterns');
      for (let b=0;b<bays;b++) for(const side of [-1,1]){
        const x=-4.5+(b+.5)*bw+side*(bw/2-.6);
        k.rod('black',x,H1-.52,zF,x,H1-.12,zF,.014);
        lantern(k,x,H1-1.09,zF);
      }
    }
    k.dynamic(d => d.sign(0, H1 + 0.18, zF + 0.07, hero ? 3.6 : 3.0, 0.5));
    k.dynamic(d => d.awning(-4.3, 4.3, H1 - 0.08, zF + 0.04, hero ? 1.5 : 1.2, 0.34, hero ? ['canvasWhite', 'canvasBlue'] : ['canvasWhite', 'canvasRed'], true));
  });

  // -- 沙嗲档: night-market satay stall with canvas canopy, charcoal trough, counter, stools
  type('satay-stall', '沙嗲档：帆布雨棚、炭火长槽与竹签、玻璃柜台、手推车、灯串、折桌塑料凳、后厨锌皮棚', (k, v) => {
    k.part('plaza');
    k.ab('stoneWet', -4.5, 0, -6, 4.5, 0.08, 1.0);
    for (let x = -4.5; x < 4.5; x += 1.5) k.ab('stoneDry', x + 0.02, 0.08, 0.9, x + 1.48, 0.1, 1.0);

    k.part('back-kitchen');
    const yb = 2.9, yf = 2.45;
    k.ab('timberGrey', -4.3, 0.08, -6, 4.3, yb, -5.85);
    for (const s of [-1, 1]) k.ab('timberGrey', s * 4.3 - 0.08, 0.08, -6, s * 4.3 + 0.08, yf, -3.7);
    siding(k, 'timberGrey', -4.3, 4.3, 0.08, yb - 0.1, -5.82, 1);
    for (let x = -4.0; x <= 4.0; x += 2.0) k.cyl('timberDark', x, 0.08, -3.75, 0.07, yf - 0.08);
    k.part('zinc-roof');
    k.slope('timberDark', -4.6, 4.6, -3.4, yf, -6.2, yb, 0.05);
    for (let x = -4.5; x < 4.6; x += 0.22) k.rod('zinc', x, yf + 0.08, -3.38, x, yb + 0.08, -6.2, 0.035);
    k.part('kitchen-goods');
    k.ab('steel', -3.9, 0.08, -5.75, -0.5, 0.92, -5.1);
    for (let x = -3.6; x < -0.6; x += 0.7) k.cyl('steel', x, 0.92, -5.4, 0.22, 0.3);
    shelf(k, 0.3, 3.9, -5.4, 0.08, 3, 0.45, 'timberMid');
    for (let x = 0.55; x < 3.8; x += 0.45) for (let l = 0; l < 3; l++) k.cyl(l === 1 ? 'plasticBlue' : 'ceramic', x, 0.22 + l * 0.5, -5.62, 0.14, 0.22);
    k.cyl('plasticBlue', 3.7, 0.08, -4.3, 0.3, 0.7);
    k.cyl('shutterRed', -3.8, 0.08, -4.2, 0.17, 0.75);

    k.part('canopy-frame');
    const poles = [[-3.9, -3.3], [3.9, -3.3], [-3.9, 0.75], [3.9, 0.75]];
    for (const [x, z] of poles) { k.cyl('iron', x, 0.08, z, 0.05, 2.95); k.cyl('iron', x, 0.08, z, 0.14, 0.06); }
    k.rod('iron', -3.9, 2.95, -3.3, 3.9, 2.95, -3.3, 0.04);
    k.rod('iron', -3.9, 2.75, 0.75, 3.9, 2.75, 0.75, 0.04);
    for (const x of [-3.9, 0, 3.9]) k.rod('iron', x, 2.95, -3.3, x, 2.75, 0.75, 0.035);

    k.part('counter');
    k.ab('shutterRed', -3.5, 0.08, -0.25, 1.1, 0.95, 0.35);
    k.ab('trim', -3.5, 0.3, 0.35, 1.1, 0.42, 0.38);
    k.ab('steel', -3.6, 0.95, -0.3, 1.2, 1.0, 0.42);
    // glass display case with skewer trays
    k.ab('steel', -3.3, 1.0, -0.2, -0.3, 1.04, 0.3);
    k.ab('glassDark', -3.3, 1.04, 0.28, -0.3, 1.45, 0.3);
    k.ab('steel', -3.3, 1.45, -0.2, -0.3, 1.48, 0.3);
    for (let i = 0; i < 5; i++) {
      const x = -3.0 + i * 0.6;
      k.ab(i % 2 ? 'ceramic' : 'steel', x - 0.25, 1.04, -0.1, x + 0.25, 1.08, 0.2);
      for (let j = 0; j < 4; j++) k.rod('meat', x - 0.2, 1.1, -0.05 + j * 0.07, x + 0.2, 1.1, -0.05 + j * 0.07, 0.025);
    }
    // peanut-sauce pots and cucumber/onion bowls
    k.cyl('steel', 0.4, 1.0, 0.05, 0.22, 0.32);
    k.cyl('meat', 0.4, 1.3, 0.05, 0.2, 0.03);
    k.cyl('ceramic', 0.85, 1.0, 0.1, 0.14, 0.1);
    k.cyl('kuihGreen', 0.85, 1.08, 0.1, 0.12, 0.03);

    k.part('charcoal-grill');
    const gx0 = 1.6, gx1 = 3.7, gz = 0.05;
    for (const x of [gx0 + 0.1, gx1 - 0.1]) for (const z of [gz - 0.2, gz + 0.2]) k.ab('iron', x - 0.03, 0.08, z - 0.03, x + 0.03, 0.78, z + 0.03);
    k.ab('ironRust', gx0, 0.78, gz - 0.3, gx1, 1.02, gz + 0.3);
    k.ab('charcoal', gx0 + 0.05, 0.98, gz - 0.25, gx1 - 0.05, 1.03, gz + 0.25);
    for (let i = 0; i < 16; i++) k.ball('ember', gx0 + 0.15 + (i % 8) * 0.25, 1.04, gz - 0.12 + Math.floor(i / 8) * 0.22, 0.14, 0.07, 0.14);
    // skewers laid across the trough
    for (let x = gx0 + 0.15; x < gx1 - 0.1; x += 0.11) {
      k.rod('bamboo', x, 1.1, gz - 0.42, x, 1.1, gz + 0.4, 0.008);
      for (let j = 0; j < 3; j++) k.box('meat', x, 1.12, gz - 0.12 + j * 0.1, 0.06, 0.05, 0.07);
    }
    // woven fan
    k.box('rattan', gx1 + 0.25, 1.25, gz + 0.3, 0.02, 0.35, 0.3, 0.3, 0, 0.4);
    k.part('smoke');
    k.ball('smoke', 2.5, 1.7, 0.1, 0.8, 0.5, 0.6);
    k.ball('smoke', 2.8, 2.25, -0.1, 1.0, 0.55, 0.7);
    k.ball('smoke', 3.3, 2.7, -0.4, 1.0, 0.35, 0.7);

    k.part('push-cart');
    k.at(-1.8, 0, -2.1, 0, () => {
      k.ab('canvasYellow', -0.9, 0.5, -0.4, 0.9, 1.05, 0.4);
      k.ab('steel', -0.95, 1.05, -0.45, 0.95, 1.1, 0.45);
      for (const s of [-1, 1]) { k.put('black', 'cyl', s * 0.6, 0.3, 0.45, 0.6, 0.08, 0.6, PI / 2); k.put('steel', 'cyl', s * 0.6, 0.3, 0.47, 0.18, 0.1, 0.18, PI / 2); }
      k.rod('iron', -0.9, 1.0, -0.3, -1.5, 0.95, -0.3, 0.025);
      k.rod('iron', -0.9, 1.0, 0.3, -1.5, 0.95, 0.3, 0.025);
      for (const s of [-1, 1]) k.rod('iron', s * 0.85, 1.1, 0.4, s * 0.85, 1.9, 0.4, 0.02);
      k.ab('canvasRed', -0.95, 1.9, -0.45, 0.95, 1.95, 0.5);
      k.cyl('steel', 0.4, 1.1, 0, 0.25, 0.35);
      k.cyl('steel', -0.3, 1.1, 0, 0.2, 0.25);
    });
    k.cyl('shutterBlue', 3.5, 0.08, -1.0, 0.18, 0.75); // gas cylinder
    k.ab('plasticBlue', 2.6, 0.08, -1.4, 3.2, 0.5, -0.9); // cooler box
    k.ab('ceramic', 2.6, 0.5, -1.4, 3.2, 0.55, -0.9);

    k.part('dining');
    for (const [x, z, c] of [[-3.0, 1.65, 'plasticRed'], [-0.6, 1.75, 'plasticBlue'], [1.9, 1.7, 'plasticRed']]) {
      roundTable(k, x, z, 'ceramic');
      for (let a = 0; a < 4; a++) stool(k, x + Math.cos(a * PI / 2 + 0.4) * 0.65, z + Math.sin(a * PI / 2 + 0.4) * 0.55, c);
      k.cyl('ceramic', x + 0.1, 0.77, z, 0.12, 0.04);
      k.cyl('meat', x + 0.1, 0.81, z, 0.08, 0.02);
    }

    k.part('string-lights');
    for (let i = 0; i < 2; i++) {
      const z = i ? 0.75 : -1.3;
      const y = i ? 2.7 : 2.85;
      for (let j = 0; j < 8; j++) {
        const xa = -3.9 + j * 0.975, xb = xa + 0.975;
        k.rod('black', xa, y, z, (xa + xb) / 2, y - 0.25, z, 0.01);
        k.rod('black', (xa + xb) / 2, y - 0.25, z, xb, y, z, 0.01);
        k.ball('bulb', (xa + xb) / 2, y - 0.32, z, 0.12, 0.14, 0.12, 'ball');
      }
    }
    k.dynamic(d => d.sign(0, 3.25, 0.78, 3.4, 0.55));
    k.dynamic(d => d.awning(-4.1, 4.1, 3.0, -3.45, 4.35, 0.06, ['canvasRed', 'canvasWhite'], true));
  });

  // -- 高脚屋: Malay house on stilts, steep attap roof with crossed gable boards, serambi verandah,
  //    external stair, boardwalk and boat landing over the river.
  type('stilt-house', '甘榜高脚屋：架空木桩、陡坡亚答屋顶与交叉搏风板、山墙百叶、外廊栏杆、外楼梯、板桥与泊船台，下部见河水', (k, v) => {
    const r = v.r;
    const yF = 1.9; // floor level
    const zinc = v.variant === 'zinc';
    k.part('river-water');
    riverPatch(k, -6, 3.6);

    k.part('stilts');
    const xs = [-3.0, -1.0, 1.0, 3.0], zs = [-5.0, -3.0, -0.8, 0.9];
    for (const x of xs) for (const z of zs) {
      if (z > 0 && x > 1.5) continue;
      k.ab('stoneDry', x - 0.2, -0.5, z - 0.2, x + 0.2, 0.15, z + 0.2); // umpak footing
      k.cyl('timberDark', x, 0.15, z, 0.11, (z > 0 ? yF - 0.3 : yF) - 0.15, 'cyl6');
    }
    // diagonal bracing
    for (const z of [-5.0, -0.8]) k.rod('timberDark', -3.0, 0.4, z, -1.0, yF - 0.2, z, 0.04);
    for (const z of [-5.0, -0.8]) k.rod('timberDark', 3.0, 0.4, z, 1.0, yF - 0.2, z, 0.04);

    k.part('floor');
    k.ab('timberMid', -3.25, yF - 0.18, -5.25, 3.25, yF, -0.6);
    const yV = yF - 0.3;
    k.ab('timberLight', -3.25, yV - 0.15, -0.6, 1.4, yV, 1.15);
    for (let x = -3.2; x < 1.4; x += 0.2) k.ab('timberMid', x, yV, -0.6, x + 0.17, yV + 0.02, 1.15);

    k.part('walls');
    const yW = yF + 2.3;
    siding(k, 'timberMid', -3.2, 3.2, yF, yW, -0.62, 1);
    siding(k, 'timberMid', -3.2, 3.2, yF, yW, -5.2, -1);
    sidingX(k, 'timberMid', -3.2, -5.2, -0.6, yF, yW);
    sidingX(k, 'timberMid', 3.2, -5.2, -0.6, yF, yW);
    k.ab('timberDark', -3.25, yW - 0.1, -5.25, 3.25, yW + 0.05, -0.55);
    for (const x of [-3.2, -1.05, 1.05, 3.2]) k.ab('timberDark', x - 0.07, yF, -0.66, x + 0.07, yW, -0.52);
    // full-height louvred windows (tingkap) with carved lower panels
    for (const x of [-2.2, 2.1]) {
      k.ab('timberLight', x - 0.55, yF + 0.05, -0.55, x + 0.55, yF + 0.6, -0.5);
      for (let i = 0; i < 3; i++) k.ab('timberDark', x - 0.45 + i * 0.35, yF + 0.15, -0.5, x - 0.25 + i * 0.35, yF + 0.5, -0.47);
      shutterWindow(k, x, yF + 0.65, -0.55, 1.0, 1.35, { mat: 'timberLight', trim: 'timberDark', open: r() < 0.5 ? 2.2 : 1.6 });
    }
    // door
    k.ab('timberDark', -0.5, yF, -0.66, 0.5, yF + 2.0, -0.6);
    k.box('timberLight', -0.15, yF + 1.0, -0.15, 0.05, 1.95, 0.7, 0, -0.6);

    k.part('verandah');
    railing(k, 'timberLight', -3.25, 1.15, 1.4, 1.15, yV, 0.75, 0.2);
    railing(k, 'timberLight', -3.25, -0.6, -3.25, 1.15, yV, 0.75, 0.2);
    for (const x of [-3.2, -1.0, 1.35]) k.cyl('timberDark', x, yV, 1.1, 0.07, 1.75, 'cyl6');

    k.part('stair');
    stairX(k, 'timberLight', 0.55, 1.4, 3.3, yV, 0.55, 0.9);
    k.ab('stoneDry', 3.2, 0.15, 0.05, 3.9, 0.55, 1.05);
    jar(k, 3.7, 0.55, -0.3, 1.0, 'jarBrown');

    k.part('roof');
    const yE = yW + 0.05, yR = yW + 2.9, zR = -2.9;
    pitchedRoof(k, { x0: -3.7, x1: 3.7, zF: 0.0, zB: -5.8, yE, yR, zR, mat: zinc ? 'zinc' : 'thatch', style: zinc ? 'zinc' : 'thatch', t: 0.12, ridgeMat: zinc ? 'zinc' : 'thatchDark' });
    // gable ends: louvred tebar layar panels and crossed barge boards (papan layang)
    k.part('gable-ends');
    for (const s of [-1, 1]) {
      const x = s * 3.45;
      gableWall(k, 'timberLight', x, 0.08, -0.2, -5.6, yE, yR - 0.15, zR);
      for (let y = yE + 0.25; y < yR - 0.5; y += 0.2) {
        const half = 2.7 * (1 - (y - yE) / (yR - yE));
        k.box('timberDark', x + s * 0.06, y, zR, 0.03, 0.04, half * 1.7, -0.5);
      }
      for (const zE of [0.0, -5.8]) {
        const dz = zR - zE;
        k.beam('timberDark', x + s * 0.1, yE - 0.1, zE, x + s * 0.1, yR + 0.55, zR + dz * 0.2, 0.06, 0.28);
      }
      k.ab('timberDark', x + s * 0.1 - 0.04, yR + 0.3, zR - 0.08, x + s * 0.1 + 0.04, yR + 0.9, zR + 0.08); // finial
    }
    k.part('verandah-roof');
    pitchedRoof(k, { x0: -3.55, x1: 1.65, zF: 1.5, zB: null, yE: yV + 1.95, yR: yE + 0.25, zR: -0.3, mat: zinc ? 'zinc' : 'thatch', style: zinc ? 'zinc' : 'thatch', t: 0.1, ridge: false, only: 'front', part: 'verandah-roof' });

    k.part('boardwalk');
    const yb = 0.55;
    for (let x = -4.5; x <= 4.5; x += 1.5) k.cyl('timberDark', x === 4.5 ? 4.4 : (x === -4.5 ? -4.4 : x), -0.4, 1.85, 0.07, yb + 0.35);
    for (let x = -4.5; x < 4.5; x += 0.25) k.box('timberGrey', x + 0.12, yb, 1.85, 0.22, 0.06, 1.1, 0, r() * 0.06 - 0.03);
    k.part('boat-landing');
    k.ab('timberLight', -4.3, 0.3, 2.3, -1.6, 0.38, 2.75);
    for (const x of [-4.2, -1.7]) k.cyl('timberDark', x, -0.4, 2.85, 0.07, 1.1);
    boat(k, -2.6, 0.0, 3.25, 3.4, 0, 'timberMid');

    k.part('goods');
    for (let i = 0; i < 4; i++) basket(k, -2.8 + i * 0.5, yV, 0.6 - (i % 2) * 0.3, 0.2, 0.38);
    k.ab('rattan', -1.0, yV, -0.4, 0.4, yV + 0.03, 0.5);
    // fish trap and net drying on the rail
    k.box('rattan', -0.6, yV + 0.62, 1.18, 1.6, 0.9, 0.02);
    k.put('rattan', 'cone', 0.9, yV + 0.05, 0.6, 0.4, 0.8, 0.4, 0, 0, PI / 2);
    // potted plants
    for (const x of [-3.0, 1.1]) { k.cyl('floorTile', x, yV, 0.95, 0.14, 0.25, 'taper'); k.ball('foliage', x, yV + 0.45, 0.95, 0.4); }
    k.part('trees');
    palm(k, 3.9, -4.8, 6.8, -0.8);
    k.dynamic(d => d.sign(-1.0, yV + 1.55, 1.13, 1.8, 0.35));
    k.dynamic(d => d.awning(1.45, 3.4, yV + 1.95, -0.55, 1.3, 0.75, ['rattan'], false));
  });

  // ================================================================ more shared assemblies
  // arched opening between x0..x1 springing at ySpring, spandrel filled up to yTop, wall slab z0..z1
  function archOpening(k, m, x0, x1, ySpring, yTop, z0, z1, trimM) {
    const w = x1 - x0, r = w / 2, xc = (x0 + x1) / 2, n = 12;
    for (let i = 0; i < n; i++) {
      const xa = x0 + w * i / n, xb = x0 + w * (i + 1) / n, xm = (xa + xb) / 2;
      const yA = ySpring + Math.sqrt(Math.max(0, r * r - (xm - xc) * (xm - xc)));
      if (yTop > yA) k.ab(m, xa, yA, z0, xb, yTop, z1);
    }
    if (trimM) for (let j = 0; j <= 10; j++) {
      const a = PI * j / 10;
      k.box(trimM, xc + Math.cos(a) * (r + 0.04), ySpring + Math.sin(a) * (r + 0.04), z1 + 0.03, 0.12, r * 0.34, 0.08, 0, 0, a - PI / 2);
    }
  }
  // hipped roof by footprint with eave slab and tile-roll hips
  function hipRoof(k, m, cx, cz, w, d, yE, h, ridge, eaveM) {
    k.ab(eaveM || 'timberDark', cx - w / 2, yE - 0.12, cz - d / 2, cx + w / 2, yE, cz + d / 2);
    k.put(m, 'hip:' + ridge, cx, yE, cz, w, h, d);
    const rl = ridge * w / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      k.rod(m, cx + sx * w / 2, yE + 0.06, cz + sz * d / 2, cx + sx * rl, yE + h + 0.06, cz, 0.08);
    if (rl > 0.01) k.rod(m, cx - rl, yE + h + 0.06, cz, cx + rl, yE + h + 0.06, cz, 0.1);
  }
  function lampPost(k, x, z, h) {
    k.cyl('iron', x, 0, z, 0.09, 0.4);
    k.cyl('iron', x, 0, z, 0.045, h);
    k.rod('iron', x, h - 0.1, z, x + 0.45, h, z, 0.025);
    k.ball('bulb', x + 0.45, h - 0.18, z, 0.2, 0.26, 0.2, 'ball');
    k.put('iron', 'cone', x + 0.45, h - 0.12, z, 0.34, 0.16, 0.34);
  }
  function bench(k, x, z, len, ry) {
    k.at(x, 0, z, ry || 0, () => {
      k.ab('timberLight', -len / 2, 0.42, -0.2, len / 2, 0.48, 0.2);
      for (const s of [-1, 1]) k.ab('iron', s * (len / 2 - 0.15) - 0.03, 0, -0.18, s * (len / 2 - 0.15) + 0.03, 0.42, 0.18);
      k.ab('timberLight', -len / 2, 0.6, -0.22, len / 2, 0.85, -0.18);
    });
  }
  function bollard(k, x, y, z) {
    k.cyl('iron', x, y, z, 0.14, 0.4);
    k.cyl('iron', x, y + 0.4, z, 0.2, 0.08);
  }
  function noticeBoard(k, x, z, w, h, ry) {
    k.at(x, 0, z, ry || 0, () => {
      for (const s of [-1, 1]) k.ab('timberDark', s * w / 2 - 0.06, 0, -0.06, s * w / 2 + 0.06, h + 0.6, 0.06);
      k.ab('timberMid', -w / 2, 1.0, -0.04, w / 2, h + 0.4, 0.04);
      const pap = ['paper', 'canvasYellow', 'paper', 'kuihPink', 'paper'];
      for (let i = 0; i < 6; i++) k.ab(pap[i % 5], -w / 2 + 0.12 + (i % 3) * (w - 0.24) / 3, 1.15 + Math.floor(i / 3) * (h - 0.75) / 2, 0.04, -w / 2 + 0.08 + ((i % 3) + 1) * (w - 0.24) / 3, 1.05 + (Math.floor(i / 3) + 1) * (h - 0.75) / 2, 0.06);
      k.box('tileTerracotta', 0, h + 0.65, 0.12, w + 0.5, 0.06, 0.55, -0.35);
      k.box('tileTerracotta', 0, h + 0.65, -0.12, w + 0.5, 0.06, 0.55, 0.35);
    });
  }
  function loom(k, x, z, ry, warp) {
    k.at(x, 0, z, ry || 0, () => {
      for (const s of [-1, 1]) {
        k.ab('timberMid', s * 0.7 - 0.05, 0, -0.9, s * 0.7 + 0.05, 1.5, -0.8);
        k.ab('timberMid', s * 0.7 - 0.05, 0, 0.6, s * 0.7 + 0.05, 0.9, 0.7);
        k.ab('timberMid', s * 0.7 - 0.04, 0.8, -0.9, s * 0.7 + 0.04, 0.88, 0.7);
      }
      k.rod('timberDark', -0.75, 1.45, -0.85, 0.75, 1.45, -0.85, 0.06);
      k.rod('timberDark', -0.75, 0.85, 0.65, 0.75, 0.85, 0.65, 0.07);
      // warp threads and the woven cloth on the breast beam
      for (let i = 0; i < 14; i++) { const xx = -0.6 + i * 1.2 / 13; k.rod(warp || 'songketRed', xx, 1.42, -0.85, xx, 0.9, 0.3, 0.008); }
      k.slope(warp || 'songketRed', -0.62, 0.62, 0.65, 0.86, 0.3, 0.9, 0.01);
      for (let i = 0; i < 4; i++) k.ab('gold', -0.6, 0.875, 0.38 + i * 0.07, 0.6, 0.885, 0.41 + i * 0.07);
      k.ab('timberLight', -0.65, 1.0, 0.0, 0.65, 1.2, 0.06); // beater
      k.ab('timberLight', -0.6, 0.38, 1.0, 0.6, 0.46, 1.3); // bench
      for (const s of [-1, 1]) k.ab('timberLight', s * 0.5 - 0.04, 0, 1.1, s * 0.5 + 0.04, 0.38, 1.2);
    });
  }
  function clothRack(k, x0, x1, z, h, mats, ry) {
    k.at((x0 + x1) / 2, 0, z, ry || 0, () => {
      const w = x1 - x0;
      for (const s of [-1, 1]) k.ab('bamboo', s * w / 2 - 0.05, 0, -0.05, s * w / 2 + 0.05, h, 0.05);
      k.rod('bamboo', -w / 2, h - 0.05, 0, w / 2, h - 0.05, 0, 0.04);
      const n = Math.max(1, Math.round(w / 0.9));
      for (let i = 0; i < n; i++) {
        const xm = -w / 2 + (i + 0.5) * w / n;
        hangingCloth(k, mats[i % mats.length], xm, h - 0.1, 0, w / n - 0.08, h * 0.72, 0);
        k.ab(i % 2 ? 'batikWax' : 'gold', xm - (w / n - 0.08) / 2, h - 0.1 - h * 0.45, 0.012, xm + (w / n - 0.08) / 2, h - 0.1 - h * 0.42, 0.02);
      }
    });
  }
  function steamer(k, x, y, z, tiers) {
    k.cyl('brick', x, y, z, 0.32, 0.55);
    k.ab('charcoal', x - 0.15, y + 0.1, z + 0.2, x + 0.15, y + 0.3, z + 0.33);
    k.cyl('steel', x, y + 0.55, z, 0.3, 0.12);
    for (let t = 0; t < tiers; t++) { k.cyl('bamboo', x, y + 0.67 + t * 0.16, z, 0.28, 0.15); k.put('timberDark', 'torus', x, y + 0.82 + t * 0.16, z, 0.7, 0.4, 0.7); }
    k.put('bamboo', 'cone', x, y + 0.67 + tiers * 0.16, z, 0.56, 0.18, 0.56);
    k.ball('smoke', x, y + 1.3 + tiers * 0.16, z, 0.6, 0.4, 0.5);
  }
  function umbrella(k, x, z, h, m1, m2) {
    k.cyl('iron', x, 0, z, 0.03, h);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * PI * 2;
      k.box(i % 2 ? m1 : m2, x + Math.cos(a) * 0.65, h - 0.1, z + Math.sin(a) * 0.65, 0.78, 0.02, 1.4, 0.26, -a + PI / 2, 0);
    }
  }
  function cart(k, x, z, ry, body, roof, wares) {
    k.at(x, 0, z, ry || 0, () => {
      k.ab(body, -0.8, 0.45, -0.38, 0.8, 1.0, 0.38);
      k.ab('steel', -0.85, 1.0, -0.42, 0.85, 1.05, 0.42);
      for (const s of [-1, 1]) {
        k.put('black', 'cyl', s * 0.55, 0.3, 0.44, 0.58, 0.07, 0.58, PI / 2);
        k.rod('iron', s * 0.8, 1.05, -0.38, s * 0.8, 1.95, -0.38, 0.02);
        k.rod('iron', s * 0.8, 1.05, 0.38, s * 0.8, 1.95, 0.38, 0.02);
      }
      k.rod('iron', -0.8, 0.95, -0.3, -1.4, 0.9, -0.3, 0.02);
      k.rod('iron', -0.8, 0.95, 0.3, -1.4, 0.9, 0.3, 0.02);
      k.slope(roof, -1.0, 1.0, 0.6, 1.92, -0.6, 2.05, 0.04);
      if (wares) wares();
    });
  }

  // ================================================================ district 0 extras
  // -- 海峡折衷店屋: tall two-and-a-half storeys, arched five-foot way, pilasters, arched fanlights,
  //    curved pediment parapet hiding a tiled roof
  type('straits-eclectic', '海峡折衷店屋：拱券五脚基、通高壁柱、拱顶百叶窗与扇形气窗、装饰山花女儿墙', (k, v) => {
    const wall = v.wall, sh = v.shutter;
    const H1 = 3.7, H2 = 3.2, top = H1 + H2, zF = 1.0, zS = -1.0;
    k.part('five-foot-way');
    k.ab('stoneWet', -4.5, 0, zS, 4.5, 0.24, zF);
    for (let i = 0; i < 18; i++) k.ab(i % 2 ? 'floorEncaustic' : 'trim', -4.5 + i * 0.5, 0.24, zS + 0.1, -4.0 + i * 0.5, 0.25, zF - 0.6);
    k.part('shop-floor');
    k.ab('floorTile', -4.3, 0, -6, 4.3, 0.22, zS);
    k.part('party-walls');
    for (const s of [-1, 1]) {
      k.ab(wall, s > 0 ? 4.28 : -4.5, 0, -6, s > 0 ? 4.5 : -4.28, top, zS);
      k.ab(wall, s > 0 ? 4.28 : -4.5, H1, zS, s > 0 ? 4.5 : -4.28, top, zF);
    }
    k.ab(wall, -4.5, 0, -6.1, 4.5, top, -5.85);
    k.part('arcade');
    // three arches across the front, piers at the bay lines
    const xs = [-4.5, -1.5, 1.5, 4.5];
    for (let i = 0; i < 3; i++) archOpening(k, wall, xs[i] + 0.3, xs[i + 1] - 0.3, H1 - 1.45, H1 + 0.4, zF - 0.5, zF, 'trim');
    for (const x of xs) {
      const cx = Math.max(-4.2, Math.min(4.2, x));
      pier(k, cx, zF - 0.25, 0.24, H1 - 1.4, 0.6, wall);
    }
    k.ab('timberDark', -4.3, H1 - 0.05, zS, 4.3, H1, zF - 0.5);
    k.part('shopfront');
    for (let i = 0; i < 3; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      k.ab(wall, xs[i], 0.22, zS - 0.2, cx - 0.9, H1, zS);
      k.ab(wall, cx + 0.9, 0.22, zS - 0.2, xs[i + 1], H1, zS);
      k.ab(wall, cx - 0.9, 2.9, zS - 0.2, cx + 0.9, H1, zS);
      k.put('trim', 'half', cx, 2.9, zS + 0.02, 1.9, 1.9, 0.08);
      k.put('glassDark', 'half', cx, 2.9, zS + 0.06, 1.6, 1.6, 0.04);
      // half-height swing doors (pintu pagar) then the inner shutters
      for (const s of [-1, 1]) {
        k.ab('timberMid', cx + s * 0.9 - (s > 0 ? 0.85 : 0), 0.6, zS + 0.04, cx + s * 0.9 + (s < 0 ? 0.85 : 0), 1.7, zS + 0.09);
        for (let j = 0; j < 4; j++) k.ab('timberLight', cx + s * (0.15 + j * 0.2) - 0.04, 0.75, zS + 0.09, cx + s * (0.15 + j * 0.2) + 0.04, 1.55, zS + 0.11);
      }
    }
    goods(k, v.good, 0, 7.5, zS, 0.22);
    if (v.cafe) {
      k.part('kopitiam-tables');
      for (const x of [-3.0, 0, 3.0]) { roundTable(k, x, zF - 0.95, 'ceramic'); for (const s of [-1, 1]) k.cyl('timberDark', x + s * 0.55, 0.24, zF - 0.95, 0.17, 0.45); }
    }
    k.part('upper-floor');
    k.ab(wall, -4.28, H1, -5.85, 4.28, top, zF - 0.35);
    k.ab(wall, -4.5, H1 + 0.4, zF - 0.35, 4.5, top, zF - 0.1);
    k.ab('trim', -4.5, H1 + 0.4, zF - 0.1, 4.5, H1 + 0.55, zF + 0.1);
    for (const x of [-4.3, -1.5, 1.5, 4.3]) {
      k.ab('trim', x - 0.22, H1 + 0.55, zF - 0.1, x + 0.22, top + 0.2, zF + 0.1);
      k.ab('trim', x - 0.3, top + 0.0, zF - 0.1, x + 0.3, top + 0.25, zF + 0.16); // capitals
    }
    for (let i = 0; i < 3; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      shutterWindow(k, cx, H1 + 0.75, zF - 0.1, 1.25, 1.75, { mat: sh, arch: true, open: i === 1 ? 2.0 : 0.05 });
      // plaster swag panel under the sill
      k.ab('trim', cx - 0.8, H1 + 0.6, zF - 0.1, cx + 0.8, H1 + 0.65, zF - 0.02);
    }
    k.ab('trim', -4.5, top + 0.25, zF - 0.2, 4.5, top + 0.45, zF + 0.22); // entablature
    k.part('pediment');
    // parapet with a curved central gable and urn finials
    k.ab(wall, -4.5, top + 0.45, zF - 0.3, 4.5, top + 1.05, zF - 0.05);
    for (let x = -4.1; x <= 4.1; x += 0.4) if (Math.abs(x) > 1.6) k.cyl('trim', x, top + 0.5, zF - 0.1, 0.08, 0.45, 'taper');
    archOpening(k, wall, -1.6, 1.6, top + 0.25, top + 0.26, zF - 0.3, zF - 0.05);
    k.put(wall, 'half', 0, top + 1.0, zF - 0.17, 3.2, 3.0, 0.26);
    k.put('trim', 'half', 0, top + 1.0, zF - 0.06, 3.4, 3.2, 0.1);
    k.put(sh, 'half', 0, top + 1.2, zF + 0.0, 1.0, 1.0, 0.06);
    k.ab('trim', -4.5, top + 1.05, zF - 0.35, 4.5, top + 1.15, zF + 0.02);
    for (const x of [-4.3, -1.65, 1.65, 4.3]) { k.cyl('trim', x, top + 1.15, zF - 0.15, 0.16, 0.12); k.ball('trim', x, top + 1.42, zF - 0.15, 0.32, 0.4, 0.32, 'ball'); }
    k.part('roof');
    pitchedRoof(k, { x0: -4.5, x1: 4.5, zF: zF - 0.4, zB: -6.3, yE: top + 0.3, yR: top + 1.85, mat: 'tileTerracotta', spacing: 0.3, tileR: 0.075 });
    k.dynamic(d => d.sign(0, H1 + 0.2, zF + 0.06, 2.8, 0.42));
    k.dynamic(d => d.awning(-4.2, 4.2, H1 - 1.4, zF + 0.05, 1.0, 0.5, ['canvasGreen', 'canvasWhite'], true));
  });

  // -- 装饰艺术转角楼: stepped parapet, rounded corner tower, horizontal sun-shade fins, flat roof
  type('deco-corner', '装饰艺术转角楼：三层平顶、阶梯形女儿墙、圆角转角塔与旗杆、水平遮阳板、钢框窗', (k, v) => {
    const wall = v.wall === 'plasterOchre' ? 'plasterCream' : v.wall;
    const fl = [3.4, 2.6, 2.4], zF = 1.0, zS = -0.9;
    const top = fl[0] + fl[1] + fl[2];
    k.part('five-foot-way');
    k.ab('stoneWet', -4.5, 0, zS, 4.5, 0.22, zF);
    k.part('mass');
    k.ab(wall, -4.5, 0, -6.1, 2.6, top, zS);
    k.ab(wall, -4.5, fl[0], zS, 2.6, top, zF);
    k.ab('timberDark', -4.3, fl[0] - 0.1, zS, 2.6, fl[0], zF - 0.3);
    k.part('corner-tower');
    // rounded corner drum at the right end of the street front
    k.cyl(wall, 3.2, 0.22, -0.6, 1.5, top + 0.4, 'cyl');
    k.ab(wall, 2.4, 0, -6.1, 4.5, top, -0.6);
    for (let i = 0; i < 3; i++) k.cyl('trim', 3.2, fl[0] + i * 2.5 - 0.1, -0.6, 1.58, 0.14);
    k.cyl('trim', 3.2, top + 0.4, -0.6, 1.2, 1.0, 'cyl');
    k.cyl(wall, 3.2, top + 1.4, -0.6, 0.85, 0.6, 'cyl');
    k.cyl('trim', 3.2, top + 2.0, -0.6, 0.5, 0.25);
    k.cyl('iron', 3.2, top + 2.2, -0.6, 0.03, 1.6); // flagpole
    k.box('canvasRed', 3.55, top + 3.5, -0.6, 0.7, 0.4, 0.02);
    // vertical fin on the drum
    k.ab('trim', 3.1, fl[0], 0.85, 3.3, top + 1.8, 1.1);
    for (let y = fl[0] + 0.4; y < top - 0.2; y += 0.55) k.ab('glassDark', 2.5, y, 0.55, 3.9, y + 0.35, 0.92);
    k.part('arcade');
    for (const x of [-4.25, -1.4, 1.4]) pier(k, x, zF - 0.25, 0.22, fl[0], 0.42, wall);
    k.part('shopfront');
    k.ab('glassDark', -4.3, 0.22, zS - 0.1, 2.4, 2.7, zS);
    for (let x = -4.0; x < 2.4; x += 0.8) k.ab('iron', x, 0.22, zS, x + 0.06, 2.7, zS + 0.05);
    k.ab(wall, -4.3, 2.7, zS - 0.1, 2.4, fl[0], zS);
    goods(k, v.good, -1.0, 6.4, zS, 0.22);
    k.part('fins');
    // ribbon windows with horizontal concrete sun-shades
    for (let f = 1; f < 3; f++) {
      const y0 = fl[0] + (f - 1) * fl[1] + 0.6;
      k.ab('glassDark', -4.2, y0, zF - 0.05, 2.3, y0 + 1.2, zF + 0.01);
      for (let x = -4.2; x <= 2.3; x += 0.65) k.ab('iron', x - 0.03, y0, zF, x + 0.03, y0 + 1.2, zF + 0.04);
      k.ab('iron', -4.2, y0 + 0.75, zF, 2.3, y0 + 0.8, zF + 0.04);
      k.ab('trim', -4.5, y0 + 1.3, zF - 0.1, 2.6, y0 + 1.42, zF + 0.55);
      k.dynamic(d => { d.pane(-2.6, y0 + 0.6, zF + 0.03, 2.6, 1.1); d.pane(0.6, y0 + 0.6, zF + 0.03, 2.6, 1.1); });
    }
    k.part('stepped-parapet');
    for (let i = 0; i < 4; i++) {
      const w = 7.1 - i * 1.5, cx = -0.95;
      k.ab(i % 2 ? 'trim' : wall, cx - w / 2, top + i * 0.38, zF - 0.4, cx + w / 2, top + (i + 1) * 0.38, zF);
    }
    for (const x of [-3.4, -0.95, 1.5]) k.ab('trim', x - 0.1, fl[0] + 0.2, zF, x + 0.1, top + 0.8, zF + 0.1);
    k.ab('stoneDry', -4.5, top - 0.05, -6.1, 2.6, top + 0.05, zF - 0.4);
    k.ab('plasterGrey', -3.5, top, -5.0, -2.0, top + 1.2, -3.6); // stair hood
    k.cyl('steel', 0.5, top, -4.5, 0.6, 1.1); // water tank
    k.dynamic(d => d.sign(-0.95, top + 0.9, zF + 0.05, 2.6, 0.6));
    k.dynamic(d => d.awning(-4.2, 2.3, fl[0] - 0.05, zF + 0.02, 1.2, 0.4, ['canvasYellow', 'canvasWhite'], false));
  });

  // -- 渡口码头: pier deck over water, pavilion with hipped roof, bollards, ticket booth, moored launch
  type('ferry-pier', '渡口码头：栈桥板面伸入水面、四坡瓦顶候船亭、系缆桩、售票亭、钟柱与靠泊渡船', (k, v) => {
    const big = v.variant === 'start';
    k.part('quay');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.45, -0.6);
    k.ab('stoneWet', -4.5, -0.2, -0.6, 4.5, 0.45, -0.2);
    for (let i = 0; i < 4; i++) k.ab('stoneDry', -1.2, 0.45 - i * 0.12, -0.2 + i * 0.3, 1.2, 0.57 - i * 0.12, 0.1 + i * 0.3);
    // The renderer supplies the real jetty and launch beyond the seawall.
    // Keep the boarding apron level and clear for the merchants gathering here.
    k.part('pier-deck');
    for (const x of [-3.85,3.85]) bollard(k,x,0,.56);
    for (let x=-4.1;x<4.1;x+=.23) k.ab('timberLight',x,0,.98,x+.215,.024,1.32);
    k.part('pavilion');
    const pw = big ? 7.2 : 5.4, pd = 3.2, pcz = -3.4;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pier(k, sx * (pw / 2 - 0.3), pcz + sz * (pd / 2 - 0.3), 0.45, 3.7, 0.36, 'trim', 'plasterGrey');
    k.ab('trim', -pw / 2, 3.6, pcz - pd / 2, pw / 2, 3.9, pcz + pd / 2);
    hipRoof(k, big ? 'tileGlazedGreen' : 'tileTerracotta', 0, pcz, pw + 1.0, pd + 1.2, 3.9, big ? 2.4 : 1.8, big ? 0.3 : 0.15);
    if (big) { k.cyl('trim', 0, 6.3, pcz, 0.35, 0.5, 'cyl6'); k.put('tileGlazedGreen', 'pyramid', 0, 6.8, pcz, 0.9, 0.9, 0.9); }
    k.at(0,.45,0,0,()=>{
      for(const x of [-1.4,1.4]) bench(k,x,pcz-.6,2);
    });
    k.part('ticket-booth');
    k.ab('timberMid', -4.3, 0.45, -5.9, -2.6, 2.7, -4.6);
    k.ab('glassDark', -4.0, 1.4, -4.6, -2.9, 2.2, -4.55);
    k.slope('zinc', -4.45, -2.45, -4.3, 2.65, -6.1, 3.0, 0.06);
    k.part('clock-post');
    k.cyl('iron', 3.6, 0.45, -1.0, 0.08, 3.3);
    k.put('trim', 'cyl', 3.6, 3.95, -1.0, 0.7, 0.7, 0.2, PI / 2);
    k.put('black', 'cyl', 3.6, 3.95, -0.88, 0.55, 0.55, 0.04, PI / 2);
    lampPost(k, -3.6, -1.0, 3.2);
    k.dynamic(d => d.sign(0, 3.75, pcz + pd / 2 + 0.02, 2.6, 0.38));
  });

  // -- 埠务署 / 税亭: small colonial office with pediment portico, steps, flagpole
  type('customs-office', '埠务署：高台阶、三角山花门廊、双柱、四坡瓦顶、旗杆与公告箱', (k, v) => {
    const wall = v.variant === 'kiosk' ? 'plasterSky' : 'plasterWhite';
    k.part('plinth');
    k.ab('stoneDry', -3.6, 0, -5.6, 3.6, 0.7, -0.6);
    for (let i = 0; i < 3; i++) k.ab('stoneDry', -1.6, 0, -0.6 + i * 0.3, 1.6, 0.7 - (i + 1) * 0.2, -0.3 + i * 0.3);
    k.part('office');
    k.ab(wall, -3.4, 0.7, -5.4, 3.4, 3.9, -2.0);
    for (const x of [-2.4, 2.4]) shutterWindow(k, x, 1.5, -2.0, 1.0, 1.7, { mat: 'shutterGreen', hood: true, open: 0.05 });
    k.ab('timberDark', -0.6, 0.7, -2.02, 0.6, 3.0, -1.96);
    k.ab('trim', -3.5, 3.9, -5.5, 3.5, 4.1, -1.9);
    k.part('portico');
    for (const x of [-1.3, 1.3]) { k.cyl('trim', x, 0.7, -0.9, 0.22, 3.2, 'cyl'); k.ab('trim', x - 0.28, 0.7, -1.18, x + 0.28, 0.9, -0.62); k.ab('trim', x - 0.3, 3.75, -1.2, x + 0.3, 3.95, -0.6); }
    k.ab('trim', -1.7, 3.95, -2.0, 1.7, 4.25, -0.5);
    gableWall(k, wall, 0, 0.1, 0.0, 0.0, 0, 0); // no-op keeps API symmetric
    k.at(0, 4.25, -0.55, PI / 2, () => k.put('trim', 'gable', 0, 0, 0, 0.25, 1.1, 3.5));
    k.at(0, 4.25, -1.3, PI / 2, () => k.put('tileTerracotta', 'gable', 0, 0.05, 0, 1.5, 1.1, 3.7));
    k.part('roof');
    hipRoof(k, 'tileTerracotta', 0, -3.7, 7.6, 4.2, 4.1, 1.7, 0.35);
    k.part('flagpole');
    k.cyl('trim', 3.0, 0.7, -0.9, 0.2, 0.3);
    k.cyl('steel', 3.0, 1.0, -0.9, 0.04, 6.0);
    k.box('canvasBlue', 3.45, 6.6, -0.9, 0.85, 0.5, 0.02);
    k.ab('shutterRed', -3.2, 0.7, -1.2, -2.6, 1.8, -0.8); // post box
    k.dynamic(d => d.sign(0, 3.4, -1.95, 2.0, 0.36));
  });

  // -- 告示亭: tiled-hood notice board with bench and street lamp (event tiles)
  type('notice-kiosk', '告示亭：瓦檐告示板、长凳、街灯，可配信号旗杆或广播喇叭', (k, v) => {
    k.part('paving');
    k.ab('stoneWet', -4.5, 0, -3.5, 4.5, 0.1, 1.0);
    k.part('notice');
    noticeBoard(k, -1.0, -1.2, 3.0, 2.0);
    bench(k, 1.6, -0.6, 1.8);
    lampPost(k, 3.6, 0.4, 3.4);
    tree(k, -3.2, -4.3, 3.0, v.variant === 'signal' ? 0.8 : 1.1);
    if (v.variant === 'signal') {
      k.part('signal-mast');
      k.cyl('timberDark', 2.6, 0, -3.2, 0.1, 7.5);
      k.rod('timberDark', 1.2, 6.5, -3.2, 4.0, 6.5, -3.2, 0.05);
      const fl = ['canvasRed', 'canvasYellow', 'canvasBlue', 'canvasWhite'];
      for (let i = 0; i < 4; i++) k.box(fl[i], 1.6 + i * 0.6, 6.0 - i * 0.2, -3.2, 0.42, 0.5, 0.02);
      for (const s of [-1, 1]) k.rod('black', 2.6, 7.4, -3.2, 2.6 + s * 2.0, 0, -3.2, 0.01);
    } else if (v.variant === 'horn') {
      k.part('loudspeaker');
      k.cyl('iron', 2.6, 0, -2.8, 0.07, 5.2);
      for (const a of [0.6, -0.6, PI]) k.at(2.6, 4.9, -2.8, a, () => k.put('steel', 'cone', 0, 0, 0.1, 0.5, 0.6, 0.5, -PI / 2));
    } else {
      k.part('drum-stand');
      k.cyl('timberDark', 2.4, 0, -2.5, 0.07, 1.6);
      k.put('timberMid', 'cyl', 2.4, 1.5, -2.5, 0.6, 1.0, 0.6, 0, 0, PI / 2); // kentung drum
    }
  });

  // -- 歇脚处: covered walkway / well court / tea hut / gazebo / banyan
  type('covered-walk', '廊下歇脚处：长单坡廊顶、木柱排、长凳与水缸', (k, v) => {
    k.part('paving');
    k.ab('stoneWet', -4.5, 0, -4.0, 4.5, 0.15, 1.0);
    k.part('colonnade');
    for (let x = -4.2; x <= 4.21; x += 1.4) { k.cyl('timberDark', x, 0.15, 0.6, 0.11, 2.6, 'cyl6'); k.cyl('timberDark', x, 0.15, -3.5, 0.11, 3.4, 'cyl6'); }
    k.rod('timberDark', -4.5, 2.75, 0.6, 4.5, 2.75, 0.6, 0.09);
    k.part('roof');
    pitchedRoof(k, { x0: -4.5, x1: 4.5, zF: 1.1, zB: null, yE: 2.75, yR: 3.6, zR: -3.9, mat: v.variant === 'zinc' ? 'zinc' : 'tileTerracotta', style: v.variant === 'zinc' ? 'zinc' : 'roll', ridge: false, only: 'front' });
    k.ab('plasterCream', -4.5, 0.15, -4.0, 4.5, 3.75, -3.7);
    k.part('furniture');
    bench(k, -2.6, -2.6, 2.4); bench(k, 1.4, -2.6, 2.4);
    jar(k, 3.5, 0.15, -2.8, 1.5);
    for (let i = 0; i < 3; i++) basket(k, -0.6 + i * 0.5, 0.15, -1.2, 0.22, 0.4);
    lantern(k, -1.4, 2.2, 0.4); lantern(k, 1.4, 2.2, 0.4);
  });
  type('well-court', '井边树荫：石砌古井与辘轳、大树、石凳、水桶', (k, v) => {
    k.part('court');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.12, 1.0);
    k.part('well');
    k.cyl('stoneDry', 0.8, 0.12, -1.0, 0.95, 0.8);
    k.cyl('water', 0.8, 0.12, -1.0, 0.7, 0.72);
    for (const s of [-1, 1]) k.ab('timberDark', 0.8 + s * 0.85 - 0.06, 0.9, -1.06, 0.8 + s * 0.85 + 0.06, 2.4, -0.94);
    k.rod('timberMid', -0.15, 2.2, -1.0, 1.75, 2.2, -1.0, 0.08);
    k.slope('tileTerracotta', -0.3, 1.9, 0.0, 2.3, -1.0, 2.8, 0.07);
    k.slope('tileTerracotta', -0.3, 1.9, -2.0, 2.3, -1.0, 2.8, 0.07);
    k.cyl('timberMid', 0.4, 1.6, -1.0, 0.18, 0.35);
    k.cyl('plasticBlue', 2.2, 0.12, -0.4, 0.22, 0.35, 'taper');
    k.part('tree');
    tree(k, -2.4, -3.6, 3.6, 1.5);
    k.cyl('stoneDry', -2.4, 0.12, -3.6, 1.1, 0.4);
    k.part('stone-seats');
    for (const [x, z] of [[-3.6, -0.6], [-1.4, -0.4], [3.4, -2.6]]) k.cyl('stoneDry', x, 0.12, z, 0.3, 0.42);
    if (v.variant === 'dye') { k.part('dye-vats'); for (let i = 0; i < 3; i++) { k.cyl('jarBrown', 2.6 + i * 0.6, 0.12, -4.4, 0.28, 0.7); k.cyl('batikIndigo', 2.6 + i * 0.6, 0.8, -4.4, 0.24, 0.02); } }
  });
  type('tea-hut', '织工茶寮：锌皮单坡小屋、木柜台、拉茶壶、长条桌与凳', (k, v) => {
    k.part('floor');
    k.ab('timberGrey', -3.8, 0, -4.8, 3.8, 0.35, 0.4);
    k.part('hut');
    for (const [x, z] of [[-3.6, 0.2], [3.6, 0.2], [-3.6, -4.6], [3.6, -4.6]]) k.cyl('timberDark', x, 0.35, z, 0.1, z > 0 ? 2.3 : 3.0, 'cyl6');
    siding(k, 'shutterGreen', -3.6, 3.6, 0.35, 3.3, -4.65, 1);
    sidingX(k, 'shutterGreen', -3.65, -4.6, -2.0, 0.35, 2.6);
    pitchedRoof(k, { x0: -4.2, x1: 4.2, zF: 0.9, zB: null, yE: 2.6, yR: 3.4, zR: -5.1, mat: 'zinc', style: 'zinc', ridge: false, only: 'front' });
    k.part('counter');
    k.ab('timberMid', -3.2, 0.35, -3.8, 0.6, 1.3, -3.2);
    k.ab('steel', -3.25, 1.3, -3.85, 0.65, 1.35, -3.15);
    for (let i = 0; i < 3; i++) k.cyl('steel', -2.6 + i * 0.5, 1.35, -3.5, 0.13, 0.3);
    k.rod('ceramic', -0.6, 1.8, -3.5, -0.6, 1.4, -3.5, 0.06); // pulled tea stream
    k.cyl('steel', -0.6, 1.8, -3.5, 0.1, 0.22);
    shelf(k, -3.2, 0.6, -4.55, 1.4, 2, 0.3);
    k.part('tables');
    for (const x of [-2.0, 1.8]) {
      k.ab('ceramic', x - 1.0, 1.05, -1.6, x + 1.0, 1.1, -0.9);
      for (const s of [-1, 1]) k.ab('timberDark', x + s * 0.8, 0.35, -1.5, x + s * 0.8 + 0.08, 1.05, -1.0);
      bench(k, x, -0.4, 2.0); bench(k, x, -2.1, 2.0, PI);
    }
    k.dynamic(d => d.sign(-1.3, 2.35, 0.95, 2.4, 0.4));
  });
  type('malay-gazebo', '甘榜雨亭（wakaf）：架高木台、四角攒尖高檐、雕花檐板与台阶', (k, v) => {
    riverPatch(k, -6, 1.0);
    k.part('platform');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.ab('stoneDry', sx * 2.2 - 0.2, -0.2, -2.6 + sz * 2.2 - 0.2, sx * 2.2 + 0.2, 0.2, -2.6 + sz * 2.2 + 0.2); k.cyl('timberDark', sx * 2.2, 0.2, -2.6 + sz * 2.2, 0.13, 3.5, 'cyl6'); }
    k.ab('timberLight', -2.5, 0.75, -4.9, 2.5, 0.9, -0.3);
    for (let x = -2.4; x < 2.5; x += 0.22) k.ab('timberMid', x, 0.9, -4.9, x + 0.18, 0.92, -0.3);
    stairZ(k, 'timberLight', 0, 0.8, -0.3, 0.1, 0.85, 1.2);
    k.part('roof');
    k.ab('timberDark', -2.5, 3.6, -4.9, 2.5, 3.75, -0.3);
    k.put('thatch', 'pyramid', 0, 3.7, -2.6, 6.4, 2.8, 6.4);
    k.put('thatchDark', 'pyramid', 0, 3.6, -2.6, 6.6, 0.5, 6.6);
    k.cyl('timberDark', 0, 6.4, -2.6, 0.06, 0.7);
    for (let i = 0; i < 20; i++) { const x = -3.0 + i * 0.32; k.put('timberLight', 'cone', x, 3.25, 0.62, 0.16, 0.3, 0.05, PI); } // carved fascia teeth
    k.part('furniture');
    k.ab('rattan', -1.6, 0.92, -3.8, 1.6, 0.95, -1.2);
    k.cyl('ceramic', -0.8, 0.95, -2.4, 0.18, 0.2);
    palm(k, 3.6, -5.0, 6.2, -0.6);
  });
  type('banyan-square', '榕树下：盘根大榕树、气根、塑料凳、水边长凳和灯串', (k, v) => {
    k.part('square');
    k.ab('stoneWet', -4.5, 0, -6, 4.5, 0.08, 1.0);
    k.part('banyan');
    k.cyl('trunk', 0, 0, -3.0, 1.1, 3.8, 'taper');
    for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2; k.rod('trunk', Math.cos(a) * 1.6, 0.05, -3 + Math.sin(a) * 1.2, Math.cos(a) * 0.4, 1.3, -3 + Math.sin(a) * 0.4, 0.18); }
    for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2 + 0.3; k.rod('trunk', Math.cos(a) * 2.8, 0.05, -3 + Math.sin(a) * 2.0, Math.cos(a) * 2.8, 4.6, -3 + Math.sin(a) * 2.0, 0.04); }
    k.ball('foliageDark', 0, 5.6, -3.0, 8.2, 3.2, 6.0);
    k.ball('foliage', -1.8, 6.3, -2.4, 4.4, 2.4, 3.8);
    k.ball('foliage', 2.0, 6.0, -3.6, 4.6, 2.4, 3.6);
    k.ball('foliage', 0.3, 7.2, -3.4, 3.6, 1.8, 3.0);
    k.part('stools');
    const cols = ['plasticRed', 'plasticBlue', 'plasticRed', 'canvasYellow'];
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; stool(k, Math.cos(a) * 2.2, -3 + Math.sin(a) * 1.8, cols[i % 4]); }
    k.part('bench');
    bench(k, -2.0, 0.5, 2.6); bench(k, 2.0, 0.5, 2.6);
    k.part('string-lights');
    for (let i = 0; i < 9; i++) { const x = -4.0 + i; k.ball('bulb', x, 2.9 - Math.sin(i / 8 * PI) * 0.4, -0.3, 0.13, 0.15, 0.13, 'ball'); }
    k.rod('black', -4.4, 3.0, -0.3, 4.4, 3.0, -0.3, 0.01);
    for (const x of [-4.4, 4.4]) k.cyl('iron', x, 0, -0.3, 0.04, 3.0);
  });

  // ================================================================ 峇迪染坊巷
  type('batik-workshop', '蜡染工坊：低长工坊、抬高气楼通风屋脊、绷布木框、蜡锅小炉、染缸，铜印染台变体', (k, v) => {
    const cap = v.variant === 'cap';
    k.part('floor');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.18, 1.0);
    k.part('walls');
    k.ab(v.wall, -4.5, 0.18, -6.0, 4.5, 2.8, -5.75);
    for (const s of [-1, 1]) k.ab(v.wall, s * 4.5 - 0.12, 0.18, -6.0, s * 4.5 + 0.12, 2.8, -1.6);
    for (let x = -4.4; x <= 4.4; x += 2.2) k.cyl('timberDark', x, 0.18, 0.2, 0.12, 2.6, 'cyl6');
    k.ab('timberDark', -4.5, 2.65, 0.05, 4.5, 2.85, 0.35);
    k.part('roof');
    // long low roof with a raised ventilating clerestory along the ridge
    pitchedRoof(k, { x0: -4.7, x1: 4.7, zF: 0.75, zB: -6.4, yE: 2.75, yR: 3.9, zR: -2.8, mat: 'tileTerracotta', ridge: false, spacing: 0.32 });
    k.part('clerestory');
    for (let x = -4.0; x <= 4.0; x += 0.5) k.ab('timberDark', x - 0.04, 3.9, -3.2, x + 0.04, 4.45, -2.4);
    for (let y = 3.98; y < 4.4; y += 0.1) { k.ab('timberMid', -4.3, y, -2.45, 4.3, y + 0.04, -2.38); k.ab('timberMid', -4.3, y, -3.22, 4.3, y + 0.04, -3.15); }
    pitchedRoof(k, { x0: -4.4, x1: 4.4, zF: -2.1, zB: -3.5, yE: 4.4, yR: 4.85, mat: 'tileTerracotta', spacing: 0.32, part: 'clerestory' });
    k.part('batik-frames');
    const cols = ['batikIndigo', 'batikBrown', 'batikTeal'];
    for (let i = 0; i < (cap ? 1 : 3); i++) {
      const x = -3.0 + i * 2.6;
      k.at(x, 0.18, -2.4, 0, () => {
        for (const s of [-1, 1]) { k.ab('timberMid', s * 0.95 - 0.04, 0, -0.04, s * 0.95 + 0.04, 1.7, 0.04); k.ab('timberMid', s * 0.95 - 0.04, 0, -0.5, s * 0.95 + 0.04, 0.4, 0.04); }
        k.ab('timberMid', -1.0, 1.65, -0.04, 1.0, 1.72, 0.04);
        k.ab('timberMid', -1.0, 0.4, -0.04, 1.0, 0.46, 0.04);
        k.ab('batikWax', -0.9, 0.46, -0.01, 0.9, 1.65, 0.01);
        for (let j = 0; j < 5; j++) k.ab(cols[(i + j) % 3], -0.8 + j * 0.34, 0.6 + (j % 2) * 0.3, 0.012, -0.6 + j * 0.34, 1.4 - (j % 2) * 0.2, 0.02);
        // wax pot on a little stove and a stool for the artisan
        k.cyl('brick', 0.6, 0, 0.7, 0.2, 0.4);
        k.cyl('copper', 0.6, 0.4, 0.7, 0.18, 0.12);
        k.cyl('timberLight', -0.3, 0, 0.8, 0.18, 0.35, 'cyl6');
      });
    }
    if (cap) {
      k.part('cap-printing-table');
      k.ab('timberMid', -1.0, 0.18, -3.8, 3.8, 1.0, -2.6);
      k.ab('batikWax', -0.9, 1.0, -3.7, 3.7, 1.03, -2.7);
      for (let x = -0.6; x < 3.6; x += 0.55) for (let z = -3.5; z < -2.75; z += 0.35) k.ab('batikIndigo', x, 1.03, z, x + 0.3, 1.035, z + 0.22);
      for (let i = 0; i < 4; i++) { k.ab('copper', -3.6 + i * 0.55, 1.15, -4.9, -3.3 + i * 0.55, 1.2, -4.6); k.cyl('timberDark', -3.45 + i * 0.55, 1.2, -4.75, 0.04, 0.18); }
      k.ab('timberMid', -4.0, 0.18, -5.2, -1.4, 1.15, -4.4);
      k.ab('ironRust', 2.6, 0.18, -5.5, 3.8, 0.7, -4.5);
      k.ab('charcoal', 2.7, 0.7, -5.4, 3.7, 0.75, -4.6);
    }
    k.part('dye-vats');
    for (let i = 0; i < 3; i++) { k.cyl('jarBrown', 2.9 + (i % 2) * 0.7, 0.18, -0.8 - Math.floor(i / 2) * 0.7, 0.32, 0.75); k.cyl(cols[i], 2.9 + (i % 2) * 0.7, 0.9, -0.8 - Math.floor(i / 2) * 0.7, 0.27, 0.03); }
    k.part('cloth-line');
    k.rod('bamboo', -4.4, 2.4, 0.6, 1.6, 2.4, 0.6, 0.03);
    for (let i = 0; i < 4; i++) hangingCloth(k, cols[i % 3], -3.7 + i * 1.4, 2.38, 0.6, 1.2, 1.5);
    k.dynamic(d => d.sign(0, 3.1, 0.42, 2.6, 0.38));
    k.dynamic(d => d.awning(-4.4, 4.4, 2.6, 0.4, 1.1, 0.45, ['batikIndigo', 'batikWax'], false));
  });
  type('drying-shed', '晾布长廊：沿巷竹晒架与长幅蜡染布、半边遮雨棚、晒杆斜撑', (k, v) => {
    k.part('lane');
    k.ab('stoneWet', -4.5, 0, -6, 4.5, 0.1, 1.0);
    k.part('drying-racks');
    const cols = ['batikIndigo', 'batikTeal', 'batikBrown', 'batikWax', 'batikIndigo'];
    for (let r = 0; r < 3; r++) {
      const z = -0.4 - r * 1.8, h = 3.4 + r * 0.4;
      for (let x = -4.2; x <= 4.21; x += 2.8) { k.cyl('bamboo', x, 0.1, z, 0.06, h); k.rod('bamboo', x, 0.1, z - 0.6, x, h * 0.6, z, 0.03); }
      k.rod('bamboo', -4.4, h, z, 4.4, h, z, 0.045);
      for (let i = 0; i < 6; i++) {
        const x = -3.75 + i * 1.5;
        hangingCloth(k, cols[(i + r) % 5], x, h - 0.04, z, 1.3, h - 0.9 - (i % 2) * 0.4);
        k.ab(i % 2 ? 'gold' : 'batikWax', x - 0.65, h - 1.0, z + 0.012, x + 0.65, h - 0.85, z + 0.02);
        k.ab('batikWax', x - 0.65, h - 2.0, z + 0.012, x + 0.65, h - 1.92, z + 0.02);
      }
    }
    k.part('shed');
    for (let x = -4.2; x <= 4.21; x += 2.1) k.cyl('timberDark', x, 0.1, -5.9, 0.09, 4.0, 'cyl6');
    pitchedRoof(k, { x0: -4.5, x1: 4.5, zF: -4.9, zB: null, yE: 3.7, yR: 4.5, zR: -6.3, mat: 'zinc', style: 'zinc', ridge: false, only: 'front' });
    for (let i = 0; i < 5; i++) k.rod(cols[i], -3.8 + i * 0.4, 0.4 + (i % 2) * 0.3, -5.6, -3.8 + i * 0.4, 0.4 + (i % 2) * 0.3, -4.9, 0.14);
    basket(k, 2.8, 0.1, -5.3, 0.4, 0.5);
  });
  type('narrow-shop', '窄面零售铺：单开间高窄两层、通高百叶门、挑出小阳台、侧旁低矮披屋与小院', (k, v) => {
    const wall = v.wall, sh = v.shutter;
    const W = 4.6, x0 = -4.5, x1 = x0 + W, H1 = 3.4, top = 6.5;
    k.part('five-foot-way');
    k.ab('stoneWet', -4.5, 0, -1.0, 4.5, 0.2, 1.0);
    k.part('tall-house');
    k.ab(wall, x0, 0, -6.1, x1, top, -1.0);
    k.ab(wall, x0, H1, -1.0, x1, top, 1.0);
    pier(k, x0 + 0.25, 0.7, 0.2, H1, 0.42, wall);
    pier(k, x1 - 0.25, 0.7, 0.2, H1, 0.42, wall);
    k.ab('timberDark', x0 + 0.6, 0.2, -1.02, x1 - 0.6, 2.9, -0.96);
    // full-height shutter doors folded open, display inside
    for (const s of [-1, 1]) k.at(s < 0 ? x0 + 0.6 : x1 - 0.6, 0.2, -0.9, s < 0 ? -1.7 : 1.7, () => louvreLeaf(k, sh, s < 0 ? 0.85 : -0.85, 2.6));
    k.ab('timberLight', x0 + 0.9, 0.2, -2.4, x1 - 0.9, 1.0, -1.6);
    if (v.good === 'songket') { clothRack(k, x0 + 0.8, x1 - 0.8, -3.0, 2.6, ['songketRed', 'gold', 'songketPurple']); }
    else {
      clothRack(k, x0 + 0.8, x1 - 0.8, -3.0, 2.6, ['batikIndigo', 'batikBrown', 'batikTeal']);
      // tailor's dummy and sewing machine
      k.cyl('timberDark', x1 - 1.0, 0.2, -1.35, 0.03, 1.1);
      k.ball('batikTeal', x1 - 1.0, 1.6, -1.35, 0.42, 0.7, 0.3);
      k.ab('black', x0 + 1.1, 1.0, -2.2, x0 + 1.5, 1.25, -1.9);
    }
    k.part('balcony');
    shutterWindow(k, (x0 + x1) / 2, H1 + 0.4, 1.0, 1.3, 2.2, { mat: sh, open: 1.9 });
    k.ab('stoneDry', x0 + 0.5, H1 + 0.3, 1.0, x1 - 0.5, H1 + 0.4, 1.55);
    railing(k, 'iron', x0 + 0.5, 1.55, x1 - 0.5, 1.55, H1 + 0.4, 0.9, 0.14);
    for (let y = H1 + 0.6; y < top - 0.3; y += 0.5) k.ab('trim', x0, y, 1.0, x0 + 0.25, y + 0.25, 1.08);
    k.ab('trim', x0, top - 0.2, -1.0, x1, top + 0.1, 1.15);
    pitchedRoof(k, { x0: x0 - 0.1, x1: x1 + 0.1, zF: 1.4, zB: -6.4, yE: top, yR: top + 1.6, mat: v.roof || 'tileTerracotta', spacing: 0.29 });
    gableWall(k, wall, x1 - 0.1, 0.2, 1.3, -6.2, top, top + 1.75);
    k.part('side-annex');
    // low lean-to with a garden yard next to the tall front
    k.ab(v.wall === 'plasterWhite' ? 'plasterCream' : 'plasterWhite', x1, 0, -6.1, 4.5, 2.6, -2.6);
    pitchedRoof(k, { x0: x1, x1: 4.6, zF: -2.2, zB: null, yE: 2.5, yR: 3.4, zR: -6.3, mat: 'tileTerracotta', ridge: false, only: 'front', spacing: 0.3 });
    k.ab('glassDark', x1 + 0.8, 1.0, -2.62, x1 + 2.0, 2.0, -2.58);
    railing(k, 'timberLight', x1, -0.5, 4.5, -0.5, 0.2, 0.9, 0.15);
    k.cyl('floorTile', 3.4, 0.2, -1.4, 0.3, 0.4, 'taper');
    k.ball('foliage', 3.4, 1.0, -1.4, 0.9);
    palm(k, 2.4, -1.9, 4.6, 0.3);
    k.dynamic(d => d.sign((x0 + x1) / 2, H1 + 0.15, 1.04, 3.2, 0.4));
    k.dynamic(d => d.awning(x0 + 0.3, x1 - 0.3, H1 - 0.15, 1.02, 1.1, 0.4, v.good === 'songket' ? ['songketRed', 'gold'] : ['batikIndigo', 'canvasWhite'], true));
  });

  // ================================================================ 宋吉锦织坊
  type('weaving-hall', '宋吉锦织造厅：通高木构厅、两重檐长脊陡顶与山墙通风格栅、敞开正面可见木织机与金线布架', (k, v) => {
    const r = v.r;
    k.part('platform');
    k.ab('timberMid', -4.3, 0, -5.8, 4.3, 0.6, 0.4);
    for (let x = -4.0; x <= 4.01; x += 2.0) for (const z of [-5.5, 0.1]) k.ab('stoneDry', x - 0.2, 0, z - 0.2, x + 0.2, 0.62, z + 0.2);
    stairZ(k, 'timberLight', 0, 1.1, 0.4, 0.0, 0.6, 1.6);
    k.part('frame');
    for (let x = -4.0; x <= 4.01; x += 2.0) for (const z of [-5.5, 0.1]) k.cyl('timberDark', x, 0.6, z, 0.14, 4.9, 'cyl6');
    k.ab('timberDark', -4.3, 5.3, -5.7, 4.3, 5.55, 0.3);
    siding(k, 'timberLight', -4.2, 4.2, 0.6, 5.3, -5.6, 1);
    for (const s of [-1, 1]) {
      sidingX(k, 'timberLight', s * 4.15, -5.6, -2.4, 0.6, 5.3);
      // tall slatted side screens
      for (let z = -2.3; z < 0.0; z += 0.18) k.ab('timberMid', s * 4.15 - 0.03, 0.6, z, s * 4.15 + 0.03, 5.3, z + 0.07);
    }
    k.ab('timberLight', -4.3, 0.6, 0.15, 4.3, 1.4, 0.3); // low front rail
    for (let x = -4.0; x < 4.0; x += 0.25) if (Math.abs(x) > 0.85) k.ab('timberDark', x, 0.65, 0.18, x + 0.08, 1.35, 0.26);
    k.part('looms');
    loom(k, -2.6, -2.2, 0, 'songketRed');
    loom(k, 0.0, -3.6, 0, 'songketPurple');
    loom(k, 2.6, -2.2, 0, 'songketRed');
    k.at(0, 0.6, 0, 0, () => {});
    k.part('gold-racks');
    for (let i = 0; i < 2; i++) clothRack(k, -3.8 + i * 4.6, -0.6 + i * 4.6, -5.2, 3.4, ['gold', 'songketRed', 'songketPurple', 'gold']);
    for (let i = 0; i < 8; i++) k.rod(i % 2 ? 'gold' : 'songketRed', -3.6 + i * 0.25, 0.75, -0.6, -3.6 + i * 0.25, 0.75, 0.0, 0.1);
    k.part('roof');
    // lower skirt roof and a steep upper roof with louvred gable screens (tebar layar)
    pitchedRoof(k, { x0: -4.9, x1: 4.9, zF: 1.1, zB: -6.4, yE: 5.3, yR: 6.2, mat: 'tileTerracotta', ridge: false, spacing: 0.3 });
    pitchedRoof(k, { x0: -4.6, x1: 4.6, zF: -0.4, zB: -4.9, yE: 6.1, yR: 9.0, mat: 'tileTerracotta', spacing: 0.3, tileR: 0.075 });
    k.part('gable-screens');
    for (const s of [-1, 1]) {
      const x = s * 4.45;
      gableWall(k, 'timberLight', x, 0.08, -0.5, -4.8, 6.1, 8.9);
      for (let y = 6.35; y < 8.6; y += 0.18) { const half = 2.15 * (1 - (y - 6.1) / 2.8); k.box('timberDark', x + s * 0.06, y, -2.65, 0.04, 0.05, half * 1.9, -0.5); }
      for (const zE of [-0.4, -4.9]) k.beam('timberDark', x + s * 0.12, 6.0, zE, x + s * 0.12, 9.5, -2.65 + (zE - -2.65) * -0.15, 0.06, 0.26);
      k.put('gold', 'cone', x + s * 0.12, 9.3, -2.65, 0.14, 0.6, 0.14);
    }
    k.dynamic(d => d.sign(0, 4.7, 0.34, 2.8, 0.42));
    k.dynamic(d => d.awning(-4.2, 4.2, 5.2, 0.35, 0.9, 0.9, ['songketRed', 'gold'], true));
  });

  // ================================================================ 娘惹糕点街
  type('nyonya-house', '娘惹糕点店屋：窄面两层、屋脊抬起的通风气窗、通风百叶门楣、半截门、廊下炉灶与蒸笼、临街糕摊', (k, v) => {
    const wall = v.wall, sh = v.shutter;
    const H1 = 3.3, top = 6.0, zF = 1.0, zS = -0.8;
    k.part('five-foot-way');
    k.ab('stoneWet', -4.5, 0, zS, 4.5, 0.2, zF);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) k.ab((i + j) % 2 ? 'floorEncaustic' : 'kuihYellow', -4.5 + i * 0.75, 0.2, zS + 0.15 + j * 0.7, -3.8 + i * 0.75, 0.21, zS + 0.8 + j * 0.7);
    k.part('mass');
    for (const s of [-1, 1]) {
      k.ab(wall, s > 0 ? 4.3 : -4.5, 0, -6.1, s > 0 ? 4.5 : -4.3, top, zS);
      k.ab(wall, s > 0 ? 4.3 : -4.5, H1, zS, s > 0 ? 4.5 : -4.3, top, zF);
    }
    k.ab(wall, -4.3, 0.2, -6.1, 4.3, top, -5.85);
    k.ab(wall, -4.3, H1, -5.9, 4.3, top, zF - 0.2);
    k.ab('trim', -4.5, H1, zF - 0.2, 4.5, H1 + 0.35, zF + 0.05);
    for (const x of [-4.25, 0, 4.25]) pier(k, x, zF - 0.25, 0.2, H1, 0.4, 'trim');
    k.part('shopfront');
    for (const cx of [-2.2, 2.2]) {
      k.ab(wall, cx - 2.1, 0.2, zS - 0.15, cx - 1.0, H1, zS);
      k.ab(wall, cx + 1.0, 0.2, zS - 0.15, cx + 2.1, H1, zS);
      // ventilation louvres over the door (fanlight band)
      k.ab('timberDark', cx - 1.0, 2.5, zS - 0.15, cx + 1.0, H1, zS);
      for (let y = 2.6; y < H1 - 0.05; y += 0.12) k.box(sh, cx, y, zS + 0.03, 1.9, 0.03, 0.1, -0.6);
      // pintu pagar half doors with carved tops
      for (const s of [-1, 1]) { k.ab(sh, cx + s * 0.02, 0.75, zS + 0.02, cx + s * 0.98, 1.85, zS + 0.07); k.put('gold', 'half', cx + s * 0.5, 1.85, zS + 0.05, 0.9, 0.5, 0.04); }
    }
    goods(k, 'kuih', -2.2, 4.2, zS, 0.2);
    goods(k, 'kuih', 2.2, 4.2, zS, 0.2);
    k.part('upper-floor');
    for (const x of [-3.2, -1.1, 1.1, 3.2]) shutterWindow(k, x, H1 + 0.6, zF - 0.2, 0.85, 1.6, { mat: sh, open: x < 0 ? 1.9 : 0.05 });
    // perforated ceramic vent tiles band
    for (let x = -4.2; x < 4.2; x += 0.35) { k.ab('kuihGreen', x, top - 0.55, zF - 0.21, x + 0.3, top - 0.25, zF - 0.17); k.ab('trim', x + 0.1, top - 0.45, zF - 0.18, x + 0.2, top - 0.35, zF - 0.15); }
    k.ab('trim', -4.5, top - 0.2, zF - 0.3, 4.5, top + 0.05, zF + 0.15);
    k.part('jack-roof');
    // two-tier "jack roof": the ridge is lifted over a louvred vent band
    pitchedRoof(k, { x0: -4.55, x1: 4.55, zF: zF + 0.4, zB: -6.3, yE: top, yR: top + 1.2, zR: -2.4, mat: 'tileTerracotta', ridge: false, spacing: 0.3 });
    for (let x = -4.2; x <= 4.2; x += 0.45) k.ab('timberDark', x - 0.04, top + 1.2, -3.0, x + 0.04, top + 1.75, -1.8);
    for (let y = top + 1.28; y < top + 1.7; y += 0.11) { k.ab(sh, -4.3, y, -1.85, 4.3, y + 0.04, -1.78); k.ab(sh, -4.3, y, -3.02, 4.3, y + 0.04, -2.95); }
    pitchedRoof(k, { x0: -4.6, x1: 4.6, zF: -1.4, zB: -3.4, yE: top + 1.7, yR: top + 2.35, mat: 'tileTerracotta', spacing: 0.3, swallow: true, part: 'jack-roof' });
    for (const s of [-1, 1]) gableWall(k, wall, s * 4.42, 0.22, zF + 0.2, -6.1, top, top + 1.3, -2.4);
    k.part('kuih-stall');
    // street table with trays under a small umbrella, steamers on the arcade stove
    k.ab('timberLight', -1.4, 0.2, zF + 0.3, 0.8, 0.95, zF + 1.0);
    const ks = ['kuihGreen', 'kuihPink', 'kuihYellow', 'bananaLeaf'];
    for (let i = 0; i < 4; i++) { k.cyl('rattan', -1.1 + i * 0.55, 0.95, zF + 0.65, 0.24, 0.04); for (let j = 0; j < 3; j++) k.ab(ks[(i + j) % 4], -1.25 + i * 0.55, 0.99 + j * 0.05, zF + 0.55, -0.95 + i * 0.55, 1.03 + j * 0.05, zF + 0.75); }
    umbrella(k, 1.4, zF + 0.9, 2.3, 'canvasRed', 'canvasWhite');
    steamer(k, 3.4, 0.2, zF - 0.4, 3);
    steamer(k, -3.6, 0.2, zF - 0.4, 2);
    k.dynamic(d => d.sign(0, H1 + 0.17, zF + 0.08, 3.4, 0.42));
    k.dynamic(d => d.awning(-4.3, 4.3, H1 - 0.05, zF + 0.05, 1.0, 0.45, ['canvasGreen', 'kuihPink'], true));
  });

  // ================================================================ 锡矿旧埠
  type('lampan-shed', '琉琅洗锡棚：锌皮长棚、木架溜槽（palong）、淘锡木盘、蓄水桶与砂堆', (k, v) => {
    riverPatch(k, -6, -3.2);
    k.part('yard');
    k.ab('mud', -4.5, 0, -3.2, 4.5, 0.12, 1.0);
    k.part('shed');
    for (let x = -4.2; x <= 4.21; x += 2.1) for (const z of [-4.8, 0.4]) k.cyl('timberDark', x, 0.12, z, 0.1, z > 0 ? 3.0 : 3.8, 'cyl6');
    pitchedRoof(k, { x0: -4.6, x1: 4.6, zF: 0.9, zB: null, yE: 3.0, yR: 3.9, zR: -5.3, mat: 'zinc', style: 'zinc', ridge: false, only: 'front' });
    k.part('palong-sluice');
    // long inclined timber trough on trestles carrying water down to the pans
    for (let i = 0; i < 5; i++) {
      const x = -4.0 + i * 2.0, y = 2.2 - i * 0.35;
      for (const s of [-1, 1]) k.ab('timberGrey', x - 0.05, 0.12, -2.0 + s * 0.4 - 0.05, x + 0.05, y, -2.0 + s * 0.4 + 0.05);
      k.ab('timberGrey', x - 0.1, y - 0.08, -2.5, x + 0.1, y, -1.5);
    }
    k.beam('timberMid', -4.4, 2.35, -2.0, 4.4, 0.75, -2.0, 0.6, 0.12);
    for (const s of [-1, 1]) k.beam('timberMid', -4.4, 2.5, -2.0 + s * 0.3, 4.4, 0.9, -2.0 + s * 0.3, 0.06, 0.3);
    k.beam('water', -4.3, 2.43, -2.0, 4.3, 0.83, -2.0, 0.5, 0.02);
    k.part('water-tank');
    k.cyl('ironRust', -3.6, 0.12, -4.6, 0.8, 1.6);
    k.cyl('water', -3.6, 1.68, -4.6, 0.72, 0.05);
    k.part('dulang-pans');
    for (let i = 0; i < 4; i++) { k.put('timberMid', 'cone', -2.4 + i * 1.3, 0.12, -0.2, 0.8, -0.2, 0.8, PI); k.cyl('stoneDry', -2.4 + i * 1.3, 0.1, -0.2, 0.3, 0.05); }
    k.ab('timberMid', 2.5, 0.12, -0.4, 3.8, 0.45, 0.3);
    k.part('ore-heap');
    k.put('stoneDry', 'cone', 3.4, 0.12, -4.2, 2.0, 1.0, 1.6);
    k.put('pepperBlack', 'cone', 2.0, 0.12, -4.6, 1.2, 0.6, 1.0);
    k.dynamic(d => d.sign(0, 2.85, 0.98, 2.4, 0.36));
  });
  type('smelter', '锡锭熔炉：砖砌炉身与高烟囱、炉口火光、铸模槽、锡锭垛与侧边棚', (k, v) => {
    k.part('yard');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.15, 1.0);
    k.part('furnace');
    k.ab('brick', -3.0, 0.15, -4.4, 0.4, 2.6, -1.6);
    k.ab('brick', -2.7, 2.6, -4.1, 0.1, 3.2, -1.9);
    k.put('brick', 'pyramid', -1.3, 3.2, -3.0, 2.6, 1.0, 2.0);
    archOpening(k, 'brick', -1.9, -0.7, 0.7, 1.4, -1.65, -1.55);
    k.ab('ember', -1.85, 0.2, -1.8, -0.75, 1.25, -1.7);
    k.ab('ironRust', -2.2, 0.15, -1.5, -0.4, 0.5, -0.4); // tapping trough
    for (let i = 0; i < 5; i++) k.ab('pewter', -2.0 + i * 0.32, 0.5, -1.2, -1.8 + i * 0.32, 0.55, -0.7);
    k.part('chimney');
    k.ab('brick', -0.2, 0.15, -5.6, 0.8, 9.2, -4.6);
    for (const y of [3.0, 6.0, 8.8]) k.ab('stoneDry', -0.3, y, -5.7, 0.9, y + 0.2, -4.5);
    k.ab('black', -0.05, 9.2, -5.45, 0.65, 9.25, -4.75);
    k.ball('smoke', 0.4, 9.9, -5.0, 1.2, 0.8, 1.0); k.ball('smoke', 0.9, 10.6, -5.3, 1.6, 0.9, 1.2);
    k.part('shed');
    for (const [x, z] of [[1.2, 0.4], [4.2, 0.4], [1.2, -4.0], [4.2, -4.0]]) k.cyl('timberDark', x, 0.15, z, 0.1, 3.0, 'cyl6');
    pitchedRoof(k, { x0: 0.9, x1: 4.6, zF: 0.9, zB: -4.4, yE: 2.9, yR: 3.8, mat: 'zinc', style: 'zinc' });
    k.part('ingot-stacks');
    for (const [sx, sz] of [[1.8, -1.6], [3.4, -1.6], [2.6, -3.2]]) for (let l = 0; l < 6; l++) for (let i = 0; i < 3; i++)
      k.box('pewter', sx + (l % 2 ? (i - 1) * 0.22 : 0), 0.22 + l * 0.12, sz + (l % 2 ? 0 : (i - 1) * 0.22), l % 2 ? 0.2 : 0.62, 0.11, l % 2 ? 0.62 : 0.2);
    k.dynamic(d => d.sign(2.8, 2.6, 0.45, 2.2, 0.36));
  });
  type('weigh-house', '锡器工坊兼称重房：低矮砖台、门前大杆秤吊架、工作台与锡器陈列、半开百叶', (k, v) => {
    k.part('plinth');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.45, 1.0);
    k.part('house');
    k.ab('brick', -4.0, 0.45, -5.8, 2.0, 1.2, -1.2);
    k.ab('plasterGrey', -4.0, 1.2, -5.8, 2.0, 3.5, -1.2);
    for (const x of [-2.8, 0.6]) shutterWindow(k, x, 1.5, -1.2, 1.1, 1.5, { mat: 'shutterBlue', open: x < 0 ? 1.9 : 0.05, grille: true });
    k.ab('timberDark', -1.5, 0.45, -1.22, -0.4, 2.9, -1.16);
    hipRoof(k, 'tileTerracotta', -1.0, -3.5, 6.8, 5.4, 3.5, 1.9, 0.4);
    k.part('weighbridge');
    // steelyard gantry with hanging scale pan
    for (const x of [2.6, 4.2]) k.ab('timberDark', x - 0.09, 0.45, -0.95, x + 0.09, 4.2, -0.77);
    k.ab('timberDark', 2.3, 4.2, -1.0, 4.5, 4.45, -0.72);
    k.rod('iron', 3.4, 4.2, -0.86, 3.4, 3.5, -0.86, 0.02);
    k.rod('iron', 2.4, 3.5, -0.86, 4.4, 3.5, -0.86, 0.04);
    k.ball('iron', 4.3, 3.2, -0.86, 0.28);
    for (const s of [-1, 1]) k.rod('iron', 2.6, 3.5, -0.86, 2.6 + s * 0.35, 2.3, -0.86, 0.01);
    k.cyl('iron', 2.6, 2.25, -0.86, 0.4, 0.05);
    for (let i = 0; i < 4; i++) k.box('pewter', 2.6, 2.33 + i * 0.07, -0.86, 0.36, 0.06, 0.16, 0, i * 0.8);
    k.ab('ironRust', 2.4, 0.45, -2.2, 4.4, 0.55, -0.3); // platform scale
    k.part('workbench');
    k.ab('timberMid', -3.8, 0.45, -0.6, -0.2, 1.3, 0.1);
    for (let i = 0; i < 6; i++) k.cyl('pewter', -3.5 + i * 0.6, 1.3, -0.25, 0.14 + (i % 3) * 0.04, 0.18 + (i % 2) * 0.2);
    k.cyl('pewter', 0.6, 0.45, -0.3, 0.3, 0.6);
    k.dynamic(d => d.sign(-1.0, 3.2, -1.1, 2.6, 0.4));
    k.dynamic(d => d.awning(-4.0, 2.0, 2.95, -1.15, 1.3, 0.55, ['zinc'], false));
  });
  type('tin-warehouse', '锡锭货栈：高大压顶女儿墙仓库、加厚台基卸货坡道、木吊杆与滑轮、锡锭托盘', (k, v) => {
    k.part('loading-dock');
    k.ab('stoneDry', -4.5, 0, -6.1, 4.5, 1.0, -1.0);
    k.put('stoneDry', 'wedge', -2.0, 0, 0.0, 2.6, 1.0, 2.0, 0, PI);
    for (let i = 0; i < 6; i++) k.ab('timberGrey', -3.3 + 0.02, 0.0, -0.98 + i * 0.33, -0.7, 0.05 + (1 - i / 6) * 0.95, -0.7 + i * 0.33);
    k.part('warehouse');
    k.ab('brick', -4.4, 1.0, -6.0, 4.4, 2.0, -1.1);
    k.ab('plasterGrey', -4.4, 2.0, -6.0, 4.4, 7.4, -1.1);
    for (const x of [-4.4, -1.5, 1.5, 4.4]) k.ab('brick', x - 0.25, 1.0, -1.2, x + 0.25, 7.6, -0.9);
    k.ab('timberDark', -1.0, 1.0, -1.15, 1.0, 4.2, -1.05);
    k.ab('timberMid', 1.1, 1.0, -1.05, 1.3, 4.2, -0.4);
    k.ab('timberDark', -0.8, 5.0, -1.15, 0.8, 6.3, -1.05); // loft door
    for (const x of [-3.0, 3.0]) for (const y of [2.6, 5.2]) shutterWindow(k, x, y, -1.1, 0.8, 1.2, { mat: 'shutterGreen', open: 0.05, grille: true });
    k.part('parapet');
    k.ab('plasterGrey', -4.5, 7.4, -6.1, 4.5, 8.3, -0.95);
    k.ab('trim', -4.6, 8.3, -6.2, 4.6, 8.5, -0.85);
    k.ab('trim', -4.6, 7.2, -1.0, 4.6, 7.35, -0.8);
    k.ab('plasterGrey', -1.5, 8.5, -1.05, 1.5, 9.1, -0.95);
    k.put('plasterGrey', 'half', 0, 9.1, -1.0, 3.0, 1.2, 0.1);
    k.part('derrick');
    k.ab('timberDark', 0.8, 6.3, -1.1, 1.0, 6.5, 1.2);
    k.rod('iron', 0.9, 6.3, 1.1, 0.9, 3.0, 1.1, 0.012);
    k.put('iron', 'torus', 0.9, 6.25, 1.05, 0.4, 0.3, 0.4, PI / 2);
    k.ab('timberGrey', 0.5, 2.6, 0.8, 1.3, 2.7, 1.4); // pallet on the hook
    for (let i = 0; i < 3; i++) k.ab('pewter', 0.55 + i * 0.25, 2.7, 0.9, 0.75 + i * 0.25, 2.8, 1.3);
    k.part('ingot-pallets');
    for (const x of [2.0, 3.4]) { k.ab('timberGrey', x - 0.55, 1.0, -0.9, x + 0.55, 1.12, -0.1); for (let l = 0; l < 5; l++) for (let i = 0; i < 3; i++) k.box('pewter', x + (l % 2 ? (i - 1) * 0.3 : 0), 1.18 + l * 0.12, -0.5 + (l % 2 ? 0 : (i - 1) * 0.25), l % 2 ? 0.25 : 0.9, 0.11, l % 2 ? 0.7 : 0.22); }
    k.dynamic(d => d.sign(0, 4.6, -1.0, 3.0, 0.5));
  });
  type('miner-mansion', '矿家大宅：两层四坡大屋、门廊双层柱与楼上阳台栏杆、法式百叶长窗、前院铁栏与棕榈', (k, v) => {
    const wall = v.wall === 'plasterMint' ? 'plasterMint' : 'plasterCream';
    k.part('garden');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.1, 1.0);
    railing(k, 'iron', -4.4, 0.9, -1.4, 0.9, 0.1, 1.1, 0.15);
    railing(k, 'iron', 1.4, 0.9, 4.4, 0.9, 0.1, 1.1, 0.15);
    for (const x of [-1.4, 1.4]) { k.ab('trim', x - 0.22, 0.1, 0.68, x + 0.22, 1.6, 1.12); k.ball('trim', x, 1.75, 0.9, 0.3); }
    palm(k, -3.6, -0.2, 5.4, 0.4); palm(k, 3.7, -0.3, 5.0, -0.3);
    k.part('house');
    k.ab('stoneDry', -4.0, 0.1, -5.9, 4.0, 0.7, -1.6);
    k.ab(wall, -3.8, 0.7, -5.7, 3.8, 6.6, -1.8);
    k.ab('trim', -3.9, 3.6, -5.8, 3.9, 3.8, -1.7);
    for (const x of [-2.9, 2.9]) for (const y of [1.0, 4.1]) shutterWindow(k, x, y, -1.8, 0.95, 2.0, { mat: 'shutterGreen', arch: y > 2, open: y > 2 ? 0.05 : 1.9 });
    k.part('portico');
    k.ab('stoneDry', -1.9, 0.1, -1.8, 1.9, 0.7, 0.3);
    for (let i = 0; i < 3; i++) k.ab('stoneDry', -1.2, 0.1, 0.3 + i * 0.25, 1.2, 0.6 - i * 0.2, 0.55 + i * 0.25);
    for (const x of [-1.6, -0.9, 0.9, 1.6]) { k.cyl('trim', x, 0.7, 0.0, 0.16, 2.9); k.cyl('trim', x, 3.8, 0.0, 0.12, 2.3); }
    k.ab('trim', -1.95, 3.55, -1.8, 1.95, 3.85, 0.35);
    railing(k, 'trim', -1.9, 0.3, 1.9, 0.3, 3.85, 0.85, 0.16);
    k.ab('timberDark', -0.6, 0.7, -1.82, 0.6, 3.0, -1.76);
    k.put('glassDark', 'half', 0, 3.0, -1.78, 1.2, 1.2, 0.04);
    shutterWindow(k, 0, 4.1, -1.8, 1.0, 2.0, { mat: 'shutterGreen', open: 1.9 });
    pitchedRoof(k, { x0: -2.2, x1: 2.2, zF: 0.75, zB: null, yE: 6.1, yR: 7.3, zR: -1.8, mat: 'tileTerracotta', ridge: false, only: 'front', spacing: 0.29 });
    k.ab('trim', -2.2, 6.0, -1.8, 2.2, 6.2, 0.6);
    k.at(0, 6.2, 0.45, 0, () => k.put(wall, 'gable', 0, 0, 0, 0.1, 1.0, 1.0));
    k.put('trim', 'gable', 0, 6.2, 0.5, 0.06, 1.0, 1.0);
    k.part('roof');
    hipRoof(k, 'tileTerracotta', 0, -3.75, 8.8, 5.2, 6.6, 2.4, 0.3);
    k.ab('brick', 2.2, 7.6, -5.0, 2.8, 9.0, -4.4);
    k.dynamic(d => d.sign(0, 3.35, 0.37, 2.4, 0.36));
  });

  // ================================================================ 胡椒货仓
  type('pepper-godown', '胡椒长仓：长跨通风仓栈、屋脊气楼百叶、山墙百叶窗、门前麻袋垛、悬挑装卸雨棚，拼舱变体带码头台阶', (k, v) => {
    const quay = v.variant === 'quay', short = v.variant === 'short';
    const W = short ? 3.6 : 4.5;
    k.part('plinth');
    k.ab('stoneDry', -W, 0, -6.1, W, 0.7, -1.4);
    if (quay) {
      k.part('quay-steps');
      riverPatch(k, 0.4, 3.6);
      for (let i = 0; i < 4; i++) k.ab('stoneWet', -2.0, 0.7 - (i + 1) * 0.18, -1.4 + i * 0.45, 2.0, 0.7 - i * 0.18, -0.95 + i * 0.45);
    } else {
      k.part('yard');
      k.ab('stoneWet', -4.5, 0, -1.4, 4.5, 0.1, 1.0);
    }
    k.part('godown');
    k.ab('timberGrey', -W + 0.1, 0.7, -5.95, W - 0.1, 3.8, -1.6);
    for (let x = -W + 0.2; x < W; x += 0.3) k.ab('timberMid', x, 0.7, -1.62, x + 0.18, 3.8, -1.55);
    for (let x = -W + 0.1; x <= W; x += 1.5) k.ab('timberDark', x - 0.08, 0.7, -1.66, x + 0.08, 3.9, -1.5);
    // wide sliding loading doors
    k.ab('timberDark', -1.3, 0.7, -1.55, 1.3, 3.2, -1.45);
    k.ab('ironRust', -1.4, 3.2, -1.55, 1.4, 3.28, -1.4);
    // high ventilation louvres
    for (let x = -W + 0.6; x < W - 0.5; x += 1.5) for (let y = 3.0; y < 3.6; y += 0.1) k.box('timberDark', x + 0.4, y, -1.47, 0.9, 0.03, 0.1, -0.6);
    k.part('roof');
    pitchedRoof(k, { x0: -W - 0.2, x1: W + 0.2, zF: -0.9, zB: -6.5, yE: 3.8, yR: 5.6, mat: 'zinc', style: 'zinc', ridge: false });
    k.part('monitor-vent');
    for (let x = -W + 0.3; x < W - 0.2; x += 0.4) k.ab('timberDark', x - 0.03, 5.6, -4.0, x + 0.03, 6.25, -3.4);
    for (let y = 5.7; y < 6.2; y += 0.1) { k.box('timberGrey', 0, y, -3.4, 2 * W - 0.4, 0.03, 0.1, -0.6); k.box('timberGrey', 0, y, -4.0, 2 * W - 0.4, 0.03, 0.1, 0.6); }
    pitchedRoof(k, { x0: -W + 0.1, x1: W - 0.1, zF: -3.0, zB: -4.4, yE: 6.2, yR: 6.6, mat: 'zinc', style: 'zinc', part: 'monitor-vent' });
    k.part('gable-louvres');
    for (const s of [-1, 1]) {
      gableWall(k, 'timberGrey', s * (W - 0.05), 0.1, -1.6, -5.95, 3.8, 5.55);
      for (let y = 4.0; y < 5.1; y += 0.12) k.box('timberDark', s * (W + 0.02), y, -3.75, 0.04, 0.03, 1.0, -0.6);
    }
    k.part('loading-canopy');
    for (const x of [-2.2, 2.2]) k.rod('iron', x, 3.7, -1.5, x, 3.0, 0.6, 0.04);
    k.slope('zinc', -2.5, 2.5, 0.8, 3.0, -1.5, 3.65, 0.05);
    k.part('sack-stacks');
    if (!quay) { sackStack(k, -4.2, -0.9, 4, 2, 3, 'jute'); sackStack(k, 1.9, -0.9, 4, 2, 2, 'jute'); }
    else { sackStack(k, -4.2, 0.6, 3, 2, 2, 'jute'); sackStack(k, 2.6, 0.6, 3, 2, 2, 'jute'); }
    k.ab('timberGrey', -0.6, 0.7, -2.6, 0.6, 0.85, -1.7);
    sack(k, 0, 0.85, -2.1, 1, 'jute');
    if (quay) { k.part('boat'); boat(k, 0.5, 0.0, 2.8, 4.2, 0, 'timberDark'); for (let i = 0; i < 3; i++) sack(k, -0.6 + i * 0.6, 0.35, 2.8, 0.7); }
    k.dynamic(d => d.sign(0, 4.2, -1.45, 3.0, 0.45));
  });
  type('drying-yard', '白胡椒晒场：开敞晒坪与竹席上的白胡椒、木耙、浸豆水缸、低矮单坡晒棚', (k, v) => {
    k.part('yard');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.15, 1.0);
    k.part('mats');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x = -3.2 + i * 2.6, z = -2.6 + j * 2.4;
      k.ab('rattan', x - 1.1, 0.15, z - 0.9, x + 1.1, 0.18, z + 0.9);
      k.ab(j ? 'pepperWhite' : 'pepperBlack', x - 0.95, 0.18, z - 0.75, x + 0.95, 0.22, z + 0.75);
      k.put(j ? 'pepperWhite' : 'pepperBlack', 'cone', x + 0.3, 0.18, z, 0.6, 0.15, 0.5);
    }
    k.rod('timberLight', -1.5, 0.3, 0.2, -0.2, 1.5, 0.9, 0.025);
    k.ab('timberLight', -1.7, 0.2, 0.05, -1.2, 0.3, 0.35);
    k.part('soak-tubs');
    for (let i = 0; i < 3; i++) { k.cyl('timberMid', 3.4, 0.15, -0.2 - i * 0.9, 0.38, 0.7); k.cyl('water', 3.4, 0.82, -0.2 - i * 0.9, 0.33, 0.03); }
    k.part('shed');
    for (let x = -4.2; x <= 4.21; x += 2.8) k.cyl('timberDark', x, 0.15, -4.4, 0.09, 2.4, 'cyl6');
    pitchedRoof(k, { x0: -4.5, x1: 4.5, zF: -4.0, zB: null, yE: 2.4, yR: 3.0, zR: -6.3, mat: 'thatch', style: 'thatch', ridge: false, only: 'front' });
    k.ab('timberGrey', -4.4, 0.15, -6.1, 4.4, 3.0, -5.9);
    sackStack(k, -3.8, -5.6, 5, 1, 2, 'jute');
  });
  type('raised-store', '高台公仓：加高石台基与大台阶、去年水位刻线、两层厚墙仓、双坡瓦顶与通风老虎窗', (k, v) => {
    k.part('high-plinth');
    k.ab('stoneDry', -4.2, 0, -6.0, 4.2, 1.8, -1.2);
    k.ab('ceramic', -4.21, 1.15, -6.0, 4.21, 1.2, -1.19); // flood line
    for (let i = 0; i < 6; i++) k.ab('stoneWet', -1.6, 0, -1.2 + i * 0.32, 1.6, 1.8 - i * 0.3, -0.88 + i * 0.32);
    for (const s of [-1, 1]) k.ab('stoneDry', s * 1.6 - 0.15 + (s > 0 ? 0 : 0), 0, -1.2, s * 1.6 + 0.15, 1.9, 0.75);
    k.part('store');
    k.ab('plasterWhite', -4.0, 1.8, -5.8, 4.0, 6.6, -1.4);
    for (const x of [-4.0, 4.0]) k.ab('trim', x - 0.2, 1.8, -1.5, x + 0.2, 6.6, -1.25);
    k.ab('timberDark', -0.9, 1.8, -1.42, 0.9, 4.2, -1.35);
    for (const x of [-2.6, 2.6]) for (const y of [2.3, 4.6]) shutterWindow(k, x, y, -1.4, 0.8, 1.2, { mat: 'shutterRed', open: 0.05, grille: true });
    k.ab('trim', -4.1, 6.5, -5.9, 4.1, 6.75, -1.25);
    k.part('roof');
    pitchedRoof(k, { x0: -4.4, x1: 4.4, zF: -0.9, zB: -6.3, yE: 6.7, yR: 8.4, mat: 'tileTerracotta', spacing: 0.3 });
    for (const s of [-1, 1]) gableWall(k, 'plasterWhite', s * 4.0, 0.3, -1.4, -5.8, 6.7, 8.3);
    k.part('dormer');
    k.ab('plasterWhite', -0.8, 7.0, -2.4, 0.8, 8.1, -1.6);
    for (let y = 7.15; y < 7.95; y += 0.12) k.box('shutterRed', 0, y, -1.56, 1.2, 0.03, 0.1, -0.6);
    hipRoof(k, 'tileTerracotta', 0, -2.0, 2.0, 1.4, 8.1, 0.6, 0.2);
    k.part('sack-stacks');
    sackStack(k, -4.0, 0.0, 3, 2, 2, 'jute');
    k.dynamic(d => d.sign(0, 4.7, -1.35, 2.8, 0.5));
  });
  type('drain-station', '雨沟维修站：明沟与铁闸门、手摇绞盘、水泵棚、高水位刻线柱与疏沟工具', (k, v) => {
    k.part('yard');
    k.ab('stoneDry', -4.5, 0, -6, 4.5, 0.3, -0.8);
    k.ab('stoneDry', -4.5, 0, 0.2, 4.5, 0.3, 1.0);
    k.part('drain');
    k.ab('stoneWet', -4.5, -0.4, -0.8, 4.5, -0.2, 0.2);
    k.ab('water', -4.5, -0.2, -0.75, 4.5, 0.05, 0.15);
    for (const s of [-1, 1]) k.ab('stoneWet', -4.5, -0.4, s > 0 ? 0.15 : -0.85, 4.5, 0.3, s > 0 ? 0.25 : -0.75);
    k.part('sluice-gate');
    for (const x of [-0.9, 0.9]) k.ab('ironRust', x - 0.12, -0.3, -0.9, x + 0.12, 2.4, -0.7);
    k.ab('ironRust', -1.0, 2.4, -0.95, 1.0, 2.6, -0.65);
    k.ab('iron', -0.8, 0.3, -0.84, 0.8, 1.4, -0.76);
    k.put('iron', 'cyl', 0, 2.85, -0.8, 0.6, 0.12, 0.6, PI / 2);
    k.rod('iron', 0, 2.6, -0.8, 0, 1.4, -0.8, 0.04);
    k.part('pump-house');
    k.ab('brick', -4.0, 0.3, -5.6, -1.0, 2.8, -2.6);
    k.ab('timberDark', -3.0, 0.3, -2.62, -2.0, 2.2, -2.56);
    pitchedRoof(k, { x0: -4.3, x1: -0.7, zF: -2.2, zB: -6.0, yE: 2.8, yR: 3.7, mat: 'zinc', style: 'zinc' });
    k.rod('iron', -1.0, 1.2, -3.0, 1.5, 1.2, -3.0, 0.15);
    k.rod('iron', 1.5, 1.2, -3.0, 1.5, 0.0, -0.4, 0.15);
    k.part('flood-gauge');
    k.ab('trim', 3.6, 0.3, -1.1, 3.8, 3.2, -0.95);
    for (let i = 0; i < 6; i++) k.ab(i % 2 ? 'black' : 'canvasRed', 3.58, 0.5 + i * 0.45, -0.94, 3.82, 0.55 + i * 0.45, -0.92);
    k.part('tools');
    for (let i = 0; i < 3; i++) k.rod('timberLight', 2.0 + i * 0.3, 0.3, -2.0, 2.2 + i * 0.3, 2.0, -2.4, 0.03);
    k.cyl('ironRust', 2.6, 0.3, -4.0, 0.35, 0.7);
    k.dynamic(d => d.sign(-2.5, 2.4, -2.5, 2.2, 0.36));
  });

  // ================================================================ 甘榜高脚河岸
  type('longhouse', '藤席长屋：长条架空木屋、贯通长廊与多扇门、长脊亚答屋顶、廊下编席', (k, v) => {
    const yF = 1.6;
    riverPatch(k, -6, 1.6);
    k.part('stilts');
    for (let x = -4.2; x <= 4.21; x += 1.4) for (const z of [-4.6, -2.0, 0.6]) { k.ab('stoneDry', x - 0.18, -0.2, z - 0.18, x + 0.18, 0.15, z + 0.18); k.cyl('timberDark', x, 0.15, z, 0.1, yF - 0.15, 'cyl6'); }
    k.part('ruai-gallery');
    k.ab('timberMid', -4.5, yF - 0.15, -4.8, 4.5, yF, 0.8);
    for (let x = -4.5; x < 4.5; x += 0.2) k.ab('bamboo', x, yF, -1.6, x + 0.17, yF + 0.02, 0.8);
    railing(k, 'bamboo', -4.5, 0.8, 4.5, 0.8, yF, 0.7, 0.3);
    for (let x = -4.2; x <= 4.21; x += 2.8) k.cyl('timberDark', x, yF, 0.7, 0.08, 1.9, 'cyl6');
    k.part('rooms');
    siding(k, 'timberGrey', -4.5, 4.5, yF, yF + 2.2, -1.6, 1);
    for (let i = 0; i < 4; i++) {
      const x = -3.4 + i * 2.25;
      k.ab('timberDark', x - 0.4, yF, -1.55, x + 0.4, yF + 1.8, -1.5);
      if (i % 2) k.box('timberMid', x - 0.6, yF + 0.9, -1.25, 0.04, 1.75, 0.6, 0, 0.4);
    }
    k.ab('timberGrey', -4.5, yF, -4.8, 4.5, yF + 2.2, -4.6);
    k.part('roof');
    pitchedRoof(k, { x0: -4.7, x1: 4.7, zF: 1.25, zB: -5.3, yE: yF + 2.0, yR: yF + 4.6, zR: -2.6, mat: 'thatch', style: 'thatch', ridgeMat: 'thatchDark' });
    k.part('mat-weaving');
    for (let i = 0; i < 3; i++) {
      const x = -3.0 + i * 2.6;
      k.ab(i % 2 ? 'rattan' : 'bamboo', x - 0.8, yF + 0.02, -0.9, x + 0.8, yF + 0.04, 0.2);
      for (let j = 0; j < 5; j++) k.ab(j % 2 ? 'shutterRed' : 'black', x - 0.7 + j * 0.3, yF + 0.04, -0.8, x - 0.6 + j * 0.3, yF + 0.05, 0.1);
    }
    for (let i = 0; i < 4; i++) k.rod('rattan', 3.4, yF + 0.2 + i * 0.25, -1.3, 3.4, yF + 0.2 + i * 0.25, 0.3, 0.12);
    k.part('ladder');
    for (let i = 0; i < 7; i++) k.ab('timberLight', -0.5, 0.15 + i * 0.22, 1.0 + (7 - i) * 0.12, 0.5, 0.2 + i * 0.22, 1.12 + (7 - i) * 0.12);
    for (const s of [-1, 1]) k.beam('timberDark', s * 0.55, 0.0, 1.95, s * 0.55, yF, 0.85, 0.08, 0.12);
    k.dynamic(d => d.sign(2.0, yF + 2.35, 1.0, 2.4, 0.36));
  });
  type('mangrove-jetty', '红树平码头：低平木台、红树气根、藤篮堆、系艇小舟、带锌皮小棚的潮位标尺', (k, v) => {
    riverPatch(k, -6, 3.6);
    k.part('mangroves');
    for (const [x, z, s] of [[-3.4, -4.6, 1.1], [3.2, -5.0, 1.0], [0.4, -5.4, 0.8]]) {
      for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2; k.rod('trunk', x + Math.cos(a) * 1.0 * s, 0.0, z + Math.sin(a) * 0.8 * s, x, 1.2 * s, z, 0.05); }
      k.cyl('trunk', x, 1.1 * s, z, 0.12, 1.2 * s);
      k.ball('foliageDark', x, 2.6 * s, z, 2.6 * s, 1.4 * s, 2.0 * s);
    }
    k.part('platform');
    for (let x = -4.0; x <= 4.01; x += 2.0) for (const z of [-2.8, -0.6, 1.6]) k.cyl('timberDark', x, -0.3, z, 0.1, 0.95);
    for (let x = -4.4; x < 4.4; x += 0.22) k.ab('timberGrey', x, 0.55, -3.0, x + 0.2, 0.62, 1.8);
    for (const x of [-3.0, 0.0, 3.0]) bollard(k, x, 0.62, 1.6);
    k.part('hut');
    for (const [x, z] of [[1.4, -2.8], [4.2, -2.8], [1.4, -1.0], [4.2, -1.0]]) k.cyl('timberDark', x, 0.62, z, 0.07, 2.0, 'cyl6');
    pitchedRoof(k, { x0: 1.1, x1: 4.5, zF: -0.6, zB: -3.2, yE: 2.5, yR: 3.2, mat: 'zinc', style: 'zinc' });
    k.part('baskets');
    for (let i = 0; i < 10; i++) basket(k, -3.8 + (i % 5) * 0.55, 0.62 + Math.floor(i / 5) * 0.48, -2.0 + Math.floor(i / 5) * 0.2, 0.24, 0.45);
    for (let i = 0; i < 4; i++) basket(k, 2.0 + i * 0.6, 0.62, -1.9, 0.26, 0.5);
    k.part('tide-gauge');
    k.ab('trim', -4.3, -0.2, 1.9, -4.15, 2.0, 2.0);
    for (let i = 0; i < 5; i++) k.ab('black', -4.32, 0.2 + i * 0.4, 1.99, -4.13, 0.24 + i * 0.4, 2.02);
    k.part('boats');
    boat(k, -1.5, 0.0, 2.7, 3.6, 0.08, 'shutterBlue');
    boat(k, 2.4, 0.0, 2.9, 3.0, -0.1, 'timberMid');
    k.dynamic(d => d.sign(2.8, 2.25, -0.55, 2.0, 0.34));
  });
  type('bridge-toll', '浮桥修缮捐：高脚木板桥跨水、桥中收费小亭、竹扶手与修桥木料堆', (k, v) => {
    riverPatch(k, -6, 3.6);
    k.part('plank-bridge');
    for (let x = -4.5; x <= 4.5; x += 1.5) for (const z of [-1.6, 0.0]) k.cyl('timberDark', x, -0.3, z, 0.08, 1.35);
    for (let x = -4.5; x < 4.5; x += 0.24) k.box('timberGrey', x + 0.11, 1.05, -0.8, 0.21, 0.07, 1.9, 0, (x * 13 % 3 - 1) * 0.02);
    railing(k, 'bamboo', -4.5, 0.15, 4.5, 0.15, 1.08, 0.8, 0.75);
    railing(k, 'bamboo', -4.5, -1.75, 4.5, -1.75, 1.08, 0.8, 0.75);
    k.part('toll-hut');
    for (const [x, z] of [[-1.2, -2.0], [1.2, -2.0], [-1.2, -4.2], [1.2, -4.2]]) k.cyl('timberDark', x, -0.3, z, 0.09, 1.4);
    k.ab('timberMid', -1.4, 1.0, -4.4, 1.4, 1.1, -1.8);
    siding(k, 'shutterBlue', -1.3, 1.3, 1.1, 3.1, -4.3, 1);
    sidingX(k, 'shutterBlue', -1.3, -4.3, -2.0, 1.1, 3.1);
    sidingX(k, 'shutterBlue', 1.3, -4.3, -2.0, 1.1, 3.1);
    k.ab('timberMid', -1.3, 1.1, -2.05, 1.3, 2.0, -1.95);
    k.ab('timberLight', -1.4, 2.0, -2.1, 1.4, 2.05, -1.8);
    k.put('thatch', 'pyramid', 0, 3.1, -3.1, 3.6, 1.6, 3.2);
    k.part('timber-pile');
    for (let l = 0; l < 3; l++) for (let i = 0; i < 4 - l; i++) k.rod('timberLight', 2.4 + i * 0.25 + l * 0.12, 1.15 + l * 0.2, -3.5, 2.4 + i * 0.25 + l * 0.12, 1.15 + l * 0.2, -2.2, 0.11);
    k.ab('timberMid', 2.2, 1.0, -3.8, 4.0, 1.1, -1.9);
    for (const x of [2.3, 3.9]) k.cyl('timberDark', x, -0.3, -2.9, 0.08, 1.35);
    k.dynamic(d => d.sign(0, 2.6, -1.78, 1.8, 0.32));
  });

  // ================================================================ 夜市食巷
  type('market-canopy', '夜市摊位：一排三顶独立尖帐篷、折叠长桌与货篮、帐间灯串、木板地台', (k, v) => {
    k.part('plaza');
    k.ab('stoneWet', -4.5, 0, -6, 4.5, 0.08, 1.0);
    const cols = [['canvasRed', 'canvasWhite'], ['canvasBlue', 'canvasWhite'], ['canvasYellow', 'canvasRed']];
    for (let i = 0; i < 3; i++) {
      const cx = -3.0 + i * 3.0, cz = -1.6 - (i % 2) * 1.2;
      k.part('tent');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl('iron', cx + sx * 1.3, 0.08, cz + sz * 1.3, 0.04, 2.3);
      k.put(cols[i][0], 'pyramid', cx, 2.38, cz, 2.9, 1.1, 2.9);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(cols[i][1], cx + sx * 0.72, 2.25, cz + sz * 1.45, 1.44, 0.25, 0.02, 0, sz > 0 ? 0 : 0, 0);
      for (const sx of [-1, 1]) k.box(cols[i][1], cx + sx * 1.45, 2.25, cz, 0.02, 0.25, 2.88);
      k.part('stall-table');
      k.ab('timberLight', cx - 1.1, 0.75, cz + 0.4, cx + 1.1, 0.8, cz + 1.1);
      for (const sx of [-1, 1]) k.ab('iron', cx + sx * 1.0, 0.08, cz + 0.7, cx + sx * 1.0 + 0.04, 0.75, cz + 0.74);
      k.ab('canvasWhite', cx - 1.12, 0.45, cz + 1.08, cx + 1.12, 0.8, cz + 1.12);
      const wares = [['kuihGreen', 'kuihPink', 'kuihYellow'], ['batikIndigo', 'batikTeal', 'batikBrown'], ['meat', 'bananaLeaf', 'jarBrown']][i];
      for (let j = 0; j < 4; j++) { k.cyl('rattan', cx - 0.8 + j * 0.53, 0.8, cz + 0.75, 0.22, 0.06); k.ball(wares[j % 3], cx - 0.8 + j * 0.53, 0.92, cz + 0.75, 0.32, 0.14, 0.28); }
      for (const s of [-1, 1]) k.cyl('plasticBlue', cx + s * 0.6, 0.08, cz - 0.6, 0.25, 0.4);
    }
    k.part('string-lights');
    for (let i = 0; i < 12; i++) { const x = -4.4 + i * 0.8; k.ball('bulb', x, 2.55 - Math.sin((i % 4) / 3 * PI) * 0.25, 0.3, 0.12, 0.14, 0.12, 'ball'); }
    k.rod('black', -4.5, 2.6, 0.3, 4.5, 2.6, 0.3, 0.01);
    lampPost(k, 4.0, 0.6, 3.6);
    k.dynamic(d => d.sign(-3.0, 2.0, -0.13, 1.8, 0.32));
    k.dynamic(d => d.awning(-4.3, -1.7, 2.3, 0.0, 0.9, 0.55, ['canvasRed', 'canvasWhite'], true));
  });
  type('hawker-carts', '手推档：两架分开的手推车与大阳伞、冰刨机或拉茶壶、折叠凳与水边长凳', (k, v) => {
    const tea = v.variant === 'tea';
    k.part('plaza');
    k.ab('stoneWet', -4.5, 0, -6, 4.5, 0.08, 1.0);
    k.part('carts');
    cart(k, -2.2, -1.6, 0.15, tea ? 'shutterRed' : 'kuihGreen', tea ? 'canvasRed' : 'canvasGreen', () => {
      if (tea) {
        for (let i = 0; i < 3; i++) k.cyl('steel', -0.5 + i * 0.45, 1.05, 0, 0.13, 0.32);
        k.rod('pepperWhite', 0.6, 1.9, 0, 0.6, 1.3, 0, 0.04);
        k.cyl('steel', 0.6, 1.75, 0, 0.09, 0.2); k.cyl('steel', 0.6, 1.05, 0, 0.1, 0.22);
      } else {
        k.ab('steel', -0.5, 1.05, -0.2, -0.1, 1.5, 0.2); k.put('steel', 'cyl', -0.3, 1.6, 0, 0.4, 0.08, 0.4, PI / 2);
        k.ball('pepperWhite', 0.3, 1.15, 0, 0.36, 0.2, 0.36);
        for (let i = 0; i < 3; i++) k.cyl('ceramic', 0.0 + i * 0.25, 1.05, 0.25, 0.08, 0.1);
      }
    });
    cart(k, 2.4, -2.6, -0.2, tea ? 'shutterBlue' : 'canvasYellow', 'canvasWhite', () => {
      for (let i = 0; i < 4; i++) k.cyl(['kuihPink', 'kuihGreen', 'kuihYellow', 'ceramic'][i], -0.6 + i * 0.4, 1.05, 0, 0.12, 0.25);
    });
    umbrella(k, -3.8, 0.2, 2.6, 'canvasRed', 'canvasYellow');
    umbrella(k, 0.2, 0.2, 2.6, 'canvasBlue', 'canvasWhite');
    k.part('seating');
    for (const [x, z] of [[-3.8, 0.2], [0.2, 0.2]]) { roundTable(k, x, z, 'plasticRed'); for (let a = 0; a < 3; a++) stool(k, x + Math.cos(a * 2.1) * 0.65, z + Math.sin(a * 2.1) * 0.55, 'plasticBlue'); }
    bench(k, 3.0, 0.4, 2.4);
    k.part('water-edge');
    k.ab('stoneDry', -4.5, 0.08, -6.0, 4.5, 0.6, -5.6);
    for (let x = -4.2; x < 4.3; x += 1.2) k.cyl('iron', x, 0.6, -5.8, 0.04, 0.9);
    k.rod('iron', -4.4, 1.45, -5.8, 4.4, 1.45, -5.8, 0.03);
    k.dynamic(d => d.sign(-2.2, 2.55, -1.1, 1.6, 0.3, 0.15));
  });

  // -- 椰浆饭档 / 炭烤鱼档 reuse the stall bones with different counters and a waterfront
  type('fish-grill', '炭烤鱼档：水边长条炭炉与蕉叶烤鱼、低矮帆布棚、长凳面向水面、冰鲜鱼箱', (k, v) => {
    k.part('plaza');
    k.ab('stoneWet', -4.5, 0, -2.0, 4.5, 0.08, 1.0);
    riverPatch(k, -6, -2.0);
    k.ab('stoneDry', -4.5, -0.2, -2.3, 4.5, 0.4, -2.0);
    k.part('canopy-frame');
    for (const x of [-4.0, 0, 4.0]) for (const z of [-1.7, 0.6]) k.cyl('iron', x, 0.08, z, 0.04, z > 0 ? 2.4 : 2.7);
    k.rod('iron', -4.0, 2.4, 0.6, 4.0, 2.4, 0.6, 0.03);
    k.rod('iron', -4.0, 2.7, -1.7, 4.0, 2.7, -1.7, 0.03);
    k.part('grill');
    k.ab('brick', -3.6, 0.08, -0.6, 1.0, 0.85, 0.1);
    k.ab('charcoal', -3.5, 0.8, -0.5, 0.9, 0.86, 0.0);
    for (let i = 0; i < 18; i++) k.ball('ember', -3.4 + (i % 9) * 0.5, 0.87, -0.4 + Math.floor(i / 9) * 0.3, 0.2, 0.08, 0.16);
    k.ab('iron', -3.55, 0.95, -0.55, 0.95, 0.97, 0.05);
    for (let i = 0; i < 6; i++) { k.box('bananaLeaf', -3.1 + i * 0.7, 1.0, -0.25, 0.6, 0.02, 0.42); k.ball('meat', -3.1 + i * 0.7, 1.06, -0.25, 0.5, 0.1, 0.22); }
    k.ball('smoke', -1.4, 1.8, -0.4, 1.4, 0.5, 0.8); k.ball('smoke', -0.6, 2.5, -0.8, 1.6, 0.5, 0.9);
    k.part('fish-boxes');
    for (let i = 0; i < 3; i++) { k.ab('plasticBlue', 1.6 + i * 0.75, 0.08, -0.6, 2.2 + i * 0.75, 0.5, 0.0); k.ab('pepperWhite', 1.65 + i * 0.75, 0.5, -0.55, 2.15 + i * 0.75, 0.52, -0.05); }
    k.part('waterside-benches');
    for (const x of [-2.6, 1.6]) { k.ab('timberLight', x - 1.4, 0.7, -1.6, x + 1.4, 0.75, -1.1); for (const s of [-1, 1]) k.ab('iron', x + s * 1.2, 0.08, -1.4, x + s * 1.2 + 0.05, 0.7, -1.3); bench(k, x, -0.75, 2.6); }
    k.dynamic(d => d.sign(2.4, 2.7, 0.62, 2.4, 0.4));
    k.dynamic(d => d.awning(-4.2, 4.2, 2.72, -1.75, 2.45, 0.11, ['canvasBlue', 'canvasWhite'], true));
  });
  type('rice-stall', '椰浆饭档：木板小铺面、成摞蕉叶三角包、大饭锅与参巴锅、挑出铁皮檐与菜单板、外侧小灶', (k, v) => {
    k.part('plaza');
    k.ab('stoneWet', -4.5, 0, -6, 4.5, 0.08, 1.0);
    k.part('kiosk');
    k.ab('timberMid', -3.5, 0.08, -4.6, 2.5, 2.8, -4.4);
    for (const s of [-1, 1]) sidingX(k, 'shutterGreen', s < 0 ? -3.5 : 2.5, -4.6, -1.4, 0.08, 2.8);
    k.ab('shutterGreen', -3.5, 0.08, -1.6, 2.5, 1.0, -1.2);
    k.ab('timberLight', -3.6, 1.0, -1.7, 2.6, 1.06, -1.0);
    // propped-up front shutter as an eave
    k.slope('shutterGreen', -3.6, 2.6, -0.3, 2.65, -1.4, 2.85, 0.06);
    for (const x of [-3.4, 2.4]) k.rod('timberDark', x, 1.06, -1.1, x, 2.6, -0.35, 0.03);
    pitchedRoof(k, { x0: -3.8, x1: 2.8, zF: -1.2, zB: -4.9, yE: 2.8, yR: 3.4, mat: 'zinc', style: 'zinc' });
    k.part('rice-and-sambal');
    k.cyl('steel', -2.8, 1.06, -1.35, 0.32, 0.4);
    k.cyl('pepperWhite', -2.8, 1.4, -1.35, 0.3, 0.05);
    k.cyl('steel', -2.0, 1.06, -1.35, 0.25, 0.3);
    k.cyl('canvasRed', -2.0, 1.3, -1.35, 0.23, 0.04);
    for (let l = 0; l < 3; l++) for (let i = 0; i < 6 - l; i++) k.put('bananaLeaf', 'pyramid', -1.2 + i * 0.28 + l * 0.14, 1.06 + l * 0.17, -1.35, 0.26, 0.18, 0.2);
    for (let i = 0; i < 3; i++) k.cyl('ceramic', 1.0 + i * 0.4, 1.06, -1.3, 0.14, 0.12);
    shelf(k, -3.2, 2.2, -4.4, 0.08, 4, 0.3, 'timberMid');
    for (let x = -3.0; x < 2.0; x += 0.4) for (let l = 0; l < 4; l++) k.cyl(l % 2 ? 'jarBrown' : 'ceramic', x, 0.22 + l * 0.5, -4.55, 0.12, 0.2);
    k.part('side-stove');
    k.ab('brick', 3.0, 0.08, -2.4, 4.2, 0.8, -1.4);
    k.ab('ember', 3.2, 0.3, -1.42, 3.6, 0.55, -1.38);
    k.cyl('iron', 3.6, 0.8, -1.9, 0.45, 0.2);
    k.ball('smoke', 3.6, 1.6, -1.9, 0.8, 0.5, 0.7);
    k.part('seating');
    for (const x of [-2.6, 0.4]) { k.ab('timberLight', x - 1.0, 0.72, -0.2, x + 1.0, 0.78, 0.5); for (const s of [-1, 1]) k.ab('timberDark', x + s * 0.8, 0.08, 0.0, x + s * 0.8 + 0.06, 0.72, 0.3); }
    for (const x of [-3.4, -1.8, -0.4, 1.2]) stool(k, x, 0.9, 'plasticRed');
    k.dynamic(d => d.sign(-0.5, 3.15, -1.15, 2.6, 0.4));
  });

  // ---------------------------------------------------------------- dispatch
  // tile index -> [type, variant overrides]
  function typeOf(tile, index) {
    const d = tile && typeof tile.district === 'number' ? tile.district : Math.floor(index / 8);
    const t = tile && tile.type;
    const fixed = INDEX_TYPES[index];
    if (fixed) return fixed;
    // fallbacks by district / tile type
    if (t === 'start' || (tile && tile.dock)) return ['ferry-pier', {}];
    if (t === 'event') return ['notice-kiosk', {}];
    if (t === 'fee') return ['customs-office', {}];
    if (t === 'rest') return ['covered-walk', {}];
    const byDistrict = ['early-shophouse', 'batik-workshop', 'weaving-hall', 'nyonya-house', 'tin-warehouse', 'pepper-godown', 'stilt-house', 'satay-stall'];
    return [byDistrict[d] || 'early-shophouse', {}];
  }
  const INDEX_TYPES = {
    // 0 · 骑楼咖啡街
    0: ['ferry-pier', { variant: 'start' }],
    1: ['early-shophouse', { bays: 3, roof: 'tileTerracotta' }],
    2: ['straits-eclectic', { cafe: true }],
    3: ['notice-kiosk', {}],
    4: ['deco-corner', {}],
    5: ['covered-walk', {}],
    6: ['early-shophouse', { hero: true, wall: 'plasterRose', shutter: 'shutterGreen' }],
    7: ['customs-office', {}],
    // 1 · 峇迪染坊巷
    8: ['batik-workshop', {}],
    9: ['batik-workshop', { variant: 'cap' }],
    10: ['notice-kiosk', {}],
    11: ['drying-shed', {}],
    12: ['well-court', { variant: 'dye' }],
    13: ['straits-eclectic', {}],
    14: ['narrow-shop', {}],
    15: ['notice-kiosk', { variant: 'signal' }],
    // 2 · 宋吉锦织坊
    16: ['ferry-pier', {}],
    17: ['weaving-hall', {}],
    18: ['narrow-shop', { roof: 'tileBlue' }],
    19: ['notice-kiosk', {}],
    20: ['narrow-shop', {}],
    21: ['customs-office', { variant: 'kiosk' }],
    22: ['weaving-hall', {}],
    23: ['tea-hut', {}],
    // 3 · 娘惹糕点街
    24: ['nyonya-house', {}],
    25: ['nyonya-house', {}],
    26: ['notice-kiosk', {}],
    27: ['straits-eclectic', { cafe: true }],
    28: ['well-court', {}],
    29: ['nyonya-house', {}],
    30: ['nyonya-house', {}],
    31: ['customs-office', { variant: 'kiosk' }],
    // 4 · 锡矿旧埠
    32: ['ferry-pier', {}],
    33: ['lampan-shed', {}],
    34: ['smelter', {}],
    35: ['notice-kiosk', { variant: 'horn' }],
    36: ['weigh-house', {}],
    37: ['customs-office', { variant: 'kiosk' }],
    38: ['tin-warehouse', {}],
    39: ['miner-mansion', {}],
    // 5 · 胡椒货仓
    40: ['notice-kiosk', {}],
    41: ['pepper-godown', {}],
    42: ['drying-yard', {}],
    43: ['covered-walk', { variant: 'zinc' }],
    44: ['pepper-godown', { variant: 'short' }],
    45: ['drain-station', {}],
    46: ['raised-store', {}],
    47: ['pepper-godown', { variant: 'quay' }],
    // 6 · 甘榜高脚河岸
    48: ['ferry-pier', {}],
    49: ['stilt-house', {}],
    50: ['mangrove-jetty', {}],
    51: ['notice-kiosk', {}],
    52: ['stilt-house', { variant: 'zinc' }],
    53: ['malay-gazebo', {}],
    54: ['longhouse', {}],
    55: ['bridge-toll', {}],
    // 7 · 夜市食巷
    56: ['market-canopy', {}],
    57: ['satay-stall', {}],
    58: ['notice-kiosk', { variant: 'horn' }],
    59: ['hawker-carts', {}],
    60: ['banyan-square', {}],
    61: ['rice-stall', {}],
    62: ['hawker-carts', { variant: 'tea' }],
    63: ['fish-grill', {}],
  };

  function build(T, tile, index) {
    ensure(T);
    index = index | 0;
    let [name, over] = typeOf(tile, index);
    if (!TYPES[name]) name = 'early-shophouse';
    const key = name + '#' + index;
    let proto = S.proto.get(key);
    if (!proto) {
      const r = rng(index * 7919 + 17);
      const v = Object.assign({
        r, index, tile,
        good: (tile && tile.good) || 'kopi',
        wall: pick(r, WALLS), shutter: pick(r, SHUTTERS),
      }, over || {});
      const k = new Kit(v);
      TYPES[name](k, v);
      const meshes = [];
      for (const [mk, list] of k.byMat) meshes.push({ mk, geometry: merge(list) });
      const parts = [];
      for (const [pn, b] of k.parts) parts.push({ type: pn, bounds: { min: b.min, max: b.max }, pieces: b.n });
      proto = { name, meshes, parts, dyn: k.dyn };
      S.proto.set(key, proto);
    }
    const group = new T.Group();
    group.name = 'cb-' + name + '-' + index;
    group.userData = {
      type: name, structure: name, description: DESCR[name], tileIndex: index,
      district: tile && tile.district, lights: [], awning: null, sign: null,
      parts: proto.parts.map(p => p.type), version: VERSION,
    };
    for (const { mk, geometry } of proto.meshes) {
      const m = new T.Mesh(geometry, mat(mk));
      m.name = 'cb-' + mk;
      m.userData.type = 'merged:' + mk;
      const transparent = PALETTE[mk][3] && PALETTE[mk][3].transparent;
      m.castShadow = !transparent && mk !== 'ember' && mk !== 'bulb';
      m.receiveShadow = true;
      group.add(m);
    }
    const markers = new T.Group();
    markers.name = 'cb-structure';
    markers.userData.type = 'structure';
    for (const p of proto.parts) {
      const o = new T.Object3D();
      o.name = 'part-' + p.type;
      o.userData = { type: p.type, bounds: p.bounds, pieces: p.pieces };
      o.position.set((p.bounds.min[0] + p.bounds.max[0]) / 2, (p.bounds.min[1] + p.bounds.max[1]) / 2, (p.bounds.min[2] + p.bounds.max[2]) / 2);
      markers.add(o);
    }
    group.add(markers);
    for (const { fn, frame } of proto.dyn) fn(makeDyn(group, frame));
    return group;
  }

  function builtTypes() { return Object.keys(TYPES); }

  // light the first n window panes (n = true/Infinity for all, 0 to switch off)
  function setLights(group, n) {
    const L = (group && group.userData.lights) || [];
    const count = n === true ? L.length : Math.max(0, Math.min(L.length, Number(n) || 0));
    L.forEach((m, i) => { m.material = mat(i < count ? 'glow' : 'pane'); });
    return count;
  }
  // tint the signboard with the owner's colour (null resets)
  function setOwner(group, color) {
    const b = group && group.userData.signBoard;
    if (!b) return false;
    b.material.color.set(color == null ? PALETTE.signDark[0] : color);
    return true;
  }

  globalThis.CityThreeBuildings = {
    version: VERSION, build, builtTypes, typeOf, setLights, setDusk, setOwner,
    describe: name => DESCR[name],
  };
})();
