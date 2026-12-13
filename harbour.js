(() => {
  'use strict';

  // 立体港景 · an octagonal harbour town drawn live on a transparent canvas.
  //
  // Eight districts form the eight sides of a ring around the bay; each side carries its
  // share of the board (8 × 8 = 64 tiles). Buildings sit on the outer edge facing the bay,
  // the street runs in front of them and the quay drops into the water. The canvas never
  // paints a backdrop: outside the ring the sea fades to transparent so the page's own
  // panorama shows through.
  //
  // Rendering is split for cost: (1) flat ground + water and (2) every static solid are
  // cached in two offscreen canvases and only rebuilt when the camera, weather or board
  // ownership changes. Each animation frame then blits both and adds the live layer —
  // ferries and wakes, smoke, lamp reflections, flags, birds, rain and the pieces.
  const world = globalThis.CityWorld;
  const Sprites = globalThis.CitySprites;
  const TAU = Math.PI * 2;
  const SIDES = 8;
  const TW = 10; // street frontage of one tile
  const DEPTH = 8; // building depth behind the street line
  const ARCADE = 2; // covered five-foot way inside the building line
  const LANE = 6.5; // street between the arcade and the quay edge
  const WALK = 4.38; // clear waterside walking line, beyond counters and shop displays
  const BACK = 5; // back lane / kampung strip behind the shops
  const SEA = -1.6; // water level: a clear quay drop with a wet band at the waterline
  const PHI0 = -Math.PI / 8 * 0; // side 0 faces +x
  const HOME = { yaw: -0.18, pitch: 0.76, zoom: 1, tx: 0, ty: 0, tz: 0 };
  // Key light is fixed to the painted backdrop: a low dusk sun from the left of frame, a
  // touch in front, so every shadow on the board falls to the right like the panorama's.
  const LIGHT = [-0.5, 0.42, 0.78];
  const HAZE = [126, 92, 138]; // dusk violet the far shore fades into
  const CUT = Math.cos(Math.PI / SIDES);

  const districtColor = ['#2f9a96', '#3a5fa8', '#d0533f', '#8a5a32', '#4f8a4a', '#c08a1e', '#8e3b6b', '#5f7480'];
  const pastel = ['#f2c38b', '#9fd0c0', '#f4dc8c', '#a9c6e0', '#eaa9a0', '#c7b6dc', '#f0e6cc', '#b9d98f'];
  const P = {
    lane: '#c6ae88', laneWet: '#7d7a78', coping: '#b9ab92', arcade: '#a8553f', lot: '#6e5f50', garden: '#6f7d58', mud: '#4c5d4c',
    quay: '#857a68', seawall: '#6d6455', roof: '#b5523e', roof2: '#9c4636', attap: '#8a6a3c', zinc: '#7f8a8c',
    trim: '#f6ead0', column: '#efe2c4', shutter: '#4f7a6a', closed: '#6a7b74', opening: '#2e2622', lit: '#f6b45a', glass: '#33465a',
    wood: '#7a5232', woodDark: '#4a311f', pile: '#4f3622', canvas: '#8b8f86', lamp: '#ffd27a', white: '#f3ead6', stone: '#a49a88',
    leaf: '#3f7a3a', leafDark: '#2c5a2c', trunk: '#6b5034', sand: '#d8c08e',
  };

  const STYLE_RULES = [
    [/夜市|食巷|小吃|美食|pasar/i, 'stalls'],
    [/仓|栈|货|码头|转运|godown/i, 'godown'],
    [/甘榜|高脚|水上|河岸|渔村|kampung/i, 'stilt'],
    [/峇迪|宋吉|织|染|手作|工坊|作坊|工艺/i, 'workshop'],
    [/娘惹|峇峇|糕|nyonya/i, 'nyonya'],
    [/锡|矿|旧埠|会馆|殖民|政府|广场|钟楼|公署|埠务/i, 'civic'],
    [/香料|胡椒|药材/i, 'godown'],
    [/店屋|骑楼|五脚基|老街|街/i, 'shophouse'],
  ];
  const STYLE_FALLBACK = ['shophouse', 'workshop', 'stalls', 'godown', 'stilt', 'civic', 'stalls', 'godown'];

  function norm3(v) {
    const length = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / length, v[1] / length, v[2] / length];
  }
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const mix = (a, b, t) => a + (b - a) * t;
  function hash(...values) {
    let h = 2166136261;
    for (const value of values) h = Math.imul(h ^ (value | 0), 16777619);
    h ^= h >>> 13;
    return (Math.imul(h, 2246822519) >>> 0) / 4294967296;
  }

  // ---- layout ------------------------------------------------------------------------
  function buildLayout(count) {
    const per = Math.max(1, Math.ceil(count / SIDES));
    const sideLen = per * TW;
    const apo = sideLen / 2 / Math.tan(Math.PI / SIDES);
    const frames = [];
    for (let index = 0; index < count; index++) {
      const side = Math.min(SIDES - 1, Math.floor(index / per));
      const slot = index - side * per;
      const phi = PHI0 + side * TAU / SIDES;
      const nx = Math.cos(phi), ny = Math.sin(phi);
      const tx = -ny, ty = nx;
      const u = (slot + 0.5 - per / 2) * TW;
      frames.push({ index, side, slot, phi, nx, ny, tx, ty, ix: -nx, iy: -ny, cx: nx * apo + tx * u, cy: ny * apo + ty * u });
    }
    return { count, per, apo, quay: apo - LANE, back: apo + DEPTH, outer: apo + DEPTH + BACK, frames };
  }

  function at(f, u, v, z = 0) {
    return [f.cx + f.tx * u + f.ix * v, f.cy + f.ty * u + f.iy * v, z];
  }

  function sideFrame(layout, side, apothem) {
    const phi = PHI0 + side * TAU / SIDES;
    const nx = Math.cos(phi), ny = Math.sin(phi);
    return { side, phi, nx, ny, tx: -ny, ty: nx, ix: -nx, iy: -ny, cx: nx * apothem, cy: ny * apothem };
  }

  function vertex(side, edge, apothem) {
    const a = PHI0 + side * TAU / SIDES + edge * Math.PI / SIDES;
    const r = apothem / CUT;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }

  function headingFrame(x, y, angle) {
    const tx = Math.cos(angle), ty = Math.sin(angle);
    return { cx: x, cy: y, tx, ty, ix: -ty, iy: tx, nx: ty, ny: -tx };
  }

  // Soft round light sprite, tinted per colour once.
  const glowCache = new Map();
  function glowSprite(color) {
    let canvas = glowCache.get(color);
    if (canvas) return canvas;
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d');
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.25, color + 'aa');
    gradient.addColorStop(1, color + '00');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
    glowCache.set(color, canvas);
    return canvas;
  }

  const rgbCache = new Map();
  function rgb(hex) {
    let value = rgbCache.get(hex);
    if (!value) {
      const n = parseInt(hex.slice(1, 7), 16);
      value = [n >> 16 & 255, n >> 8 & 255, n & 255];
      rgbCache.set(hex, value);
    }
    return value;
  }

  let styleInjected = false;
  function injectStyle() {
    if (styleInjected || document.getElementById('harbour-scene-style')) return;
    styleInjected = true;
    const style = document.createElement('style');
    style.id = 'harbour-scene-style';
    style.textContent = `
.stage-labels .hb-district{position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;padding:2px 9px 3px;border:0;border-bottom:3px solid var(--hb-c);background:#121a2ccc;color:#f6e7bf;font:700 13px/1.2 var(--sans,system-ui,sans-serif);letter-spacing:.12em;white-space:nowrap;transition:opacity .25s;box-shadow:0 2px 8px #0006}
.stage-labels .hb-district small{display:block;font-size:10px;font-weight:600;letter-spacing:.02em;opacity:.78}
.stage-labels .hb-district.is-hidden{opacity:0;pointer-events:none}
.stage-labels .tile-label{box-shadow:inset 4px 0 var(--hb-d,transparent),2px 2px #10162680;padding-left:8px}
.stage-labels .tile-label .hb-shop{display:grid;gap:1px;text-align:left}
.stage-labels .tile-label .hb-owner{display:flex;align-items:center;gap:4px;color:#5b4730;font:700 10px/1.25 var(--sans,system-ui,sans-serif)}
.stage-labels .tile-label .hb-owner[hidden]{display:none}
.stage-labels .tile-label .hb-owner b{display:grid;place-items:center;width:13px;height:13px;background:var(--hb-owner-bg);color:var(--hb-owner-ink);border:1px solid var(--hb-owner-bg);font-size:9px}
.stage-labels .tile-label.is-current{box-shadow:inset 4px 0 #d68d31,0 2px 8px #1512289e;z-index:240}
.stage-labels .tile-label .chips i.hb-more{width:auto;min-width:18px;padding:0 3px;background:#1b1a2b;color:#ffd27a;border-color:#ffd27a}
.stage-labels .tile-label .chips i.hb-extra{display:none}
.stage-labels .tile-label.is-crowd:is(:hover,:focus-visible,.is-selected){max-width:230px;white-space:normal;z-index:300!important}
.stage-labels .tile-label.is-crowd:is(:hover,:focus-visible,.is-selected) .chips{flex-wrap:wrap;max-width:150px}
.stage-labels .tile-label.is-crowd:is(:hover,:focus-visible,.is-selected) .chips i.hb-extra{display:grid}
.stage-labels .tile-label.is-crowd:is(:hover,:focus-visible,.is-selected) .chips i.hb-more{display:none}
#harbour{image-rendering:auto}
`;
    document.head.append(style);
  }

  function mount({ canvas, layer, safeEl, onSelect, onManualCamera }) {
    injectStyle();
    const context = canvas.getContext('2d', { alpha: true });
    const groundCanvas = document.createElement('canvas');
    const solidCanvas = document.createElement('canvas');
    const groundCtx = groundCanvas.getContext('2d');
    const shadowCanvas = document.createElement('canvas');
    const shadowCtx = shadowCanvas.getContext('2d');
    const solidCtx = solidCanvas.getContext('2d');
    let g = context; // current drawing target

    let layout = buildLayout(world.tiles.length);
    const cam = { ...HOME };
    const goal = { ...HOME };
    const view = { w: 320, h: 200, k: 1, f: 1, ox: 0, oy: 0, R: 400, cy: 1, sy: 0, cp: 1, sp: 0, cam: [0, 0, 0], tx: 0, ty: 0, tz: 0, safe: { x: 0, y: 0, w: 320, h: 200 } };
    const env = { rain: 0, night: 0, wet: 0, rainGoal: 0, nightGoal: 0, tint: [1, 0.96, 0.92], key: '' };
    const shadeCache = new Map();
    const pieces = new Map();
    const effects = [];
    const tileTop = [];
    const smokeSources = [];
    const lampPoints = [];
    let labels = [];
    let districtLabels = [];
    let state = null;
    let selected = null;
    let reduced = false;
    let follow = false;
    let tracked = null;
    let turnRoute = null;
    let directingRoute = false;
    let active = true;
    let frameRequest = 0;
    let lastFrame = 0;
    let clock = performance.now();
    let ambient = 0; // seconds of ambient animation; frozen when motion is reduced
    let speed = 1;
    let waiters = [];
    let dirty = true;
    let groundKey = '';
    let solidKey = '';
    let tilesSig = '';
    let quality = 2;
    let motionLod = 0; // 1 while the camera is moving: cheaper rebuilds, full detail once it rests
    let slowFrames = 0;
    let fastFrames = 0;
    let lightning = 0;
    const perf = { last: 0, avg: 0, rebuilds: 0, frames: 0 };
    let labelKey = '';

    // ---- staged events ---------------------------------------------------------------------
    // A show is played on the real board: the camera drops to the shopfront where the piece
    // landed and the building itself acts (signboard changes hands, lights come on, an awning
    // tears). `stage` holds the event; its clock runs with the frame loop.
    let stage = null;
    let savedGoal = null;
    let anchors = {};
    let stageHook = null;
    const span01 = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
    const easeOut = t => 1 - (1 - t) ** 3;
    const stageT = () => (!stage ? 0 : stage.reduced ? 1 : clamp((clock - stage.start) / stage.duration, 0, 1));
    const staged = (index, ...types) => Boolean(stage && stage.tile === index && (!types.length || types.includes(stage.type)));
    const STRIKE = 0.44;
    const INK_CONTACT = 0.62;
    const BUY_LAMPS = [0.47, 0.51, 0.56];
    const tradeDesk = { u: 0.85, v: 2.6, top: 1.28, block: 1.49 };
    const noticeSlip = { u: -2.4, v: -1.2, halfWidth: 1.14, halfHeight: 0.93 };
    // What the audience should see right now: before the gavel falls a bought shop is still for sale.
    function ownerShown(tile, index) {
      if (staged(index, 'buy') && stageT() < STRIKE) return null;
      return tile.owner || null;
    }
    function stampShown(index) {
      return staged(index, 'buy') ? easeOut(span01(stageT(), 0.53, 0.58)) : 1;
    }
    function levelShown(tile, index) {
      const level = clamp(tile.level || 0, 0, 3);
      if (!staged(index, 'upgrade')) return level;
      return Math.max(0, level - 1) + easeOut(span01(stageT(), 0.3, 0.62));
    }
    function shopLit(tile, index) {
      if (staged(index, 'buy')) return purchaseLamp(index, 0);
      if (staged(index, 'bankruptcy')) return stageT() < 0.5;
      if (staged(index, 'upgrade', 'rent')) return true;
      return Boolean(ownerShown(tile, index)) && (env.night > 0.3 || env.rain > 0.5 || hash(index, 77) < 0.5);
    }
    function purchaseLamp(index, lamp, fallback = false) {
      return staged(index, 'buy') ? stageT() >= BUY_LAMPS[lamp] : fallback;
    }

    layer.replaceChildren();
    const labelLayer = document.createElement('div');
    labelLayer.className = 'stage-labels';
    const popLayer = document.createElement('div');
    popLayer.className = 'stage-pops';
    popLayer.setAttribute('aria-hidden', 'true');
    layer.append(labelLayer, popLayer);

    const traderCache = new Map();
    function trader(id) {
      if (!traderCache.has(id)) {
        const found = world.participants.find(item => item.id === id);
        traderCache.set(id, found || { id, name: id, mark: String(id).slice(0, 1) });
      }
      return traderCache.get(id);
    }
    const colorsOf = id => Sprites.traderColors[id] || { G: '#444444', T: '#dddddd' };
    const tilesNow = () => state?.tiles || world.tiles;

    function districtOf(index) {
      const tile = tilesNow()[index];
      if (Number.isInteger(tile?.district)) return tile.district;
      if (Number.isInteger(tile?.group) && layout.count >= 40) return tile.group;
      return layout.frames[index]?.side ?? 0;
    }
    const districtName = d => (world.districts || [])[d] || '';
    const styleCache = new Map();
    function styleOf(d) {
      if (!styleCache.has(d)) {
        const name = districtName(d);
        const rule = STYLE_RULES.find(([pattern]) => pattern.test(name));
        styleCache.set(d, rule ? rule[1] : STYLE_FALLBACK[d % STYLE_FALLBACK.length]);
      }
      return styleCache.get(d);
    }
    const sideStyle = side => styleOf(districtOf(Math.min(layout.count - 1, side * layout.per + Math.floor(layout.per / 2))));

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
        const arcade = globalThis.CityGame.arcades[world.tiles[index]?.arcade];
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
        button.innerHTML = '';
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

    // ---- colour --------------------------------------------------------------------
    // One colour temperature for the whole board: faces turned to the low sun warm up, faces
    // in shade take the violet of the dusk sky, and distance fades everything into the haze
    // of the painted far shore. `haze` is set per drawn item from its camera depth.
    let haze = 0;
    function shade(hex, factor) {
      const q = Math.round(factor * 32);
      const hq = Math.round(haze * 10);
      const key = hex + q + '|' + hq + env.key;
      let value = shadeCache.get(key);
      if (!value) {
        const [r, gr, b] = rgb(hex);
        const k = q / 32;
        const w = clamp((k - 0.74) / 0.32, -1, 1);
        const tint = w >= 0 ? [1 + 0.07 * w, 1 + 0.01 * w, 1 - 0.08 * w] : [1 + 0.05 * w, 1 + 0.02 * w, 1 - 0.1 * w];
        const h = hq / 10 * 0.46 * (1 - env.night * 0.4);
        const channel = (c, i) => Math.max(0, Math.min(255, Math.round(mix(c * k * env.tint[i] * tint[i], HAZE[i] * (0.7 + env.tint[i] * 0.3), h))));
        value = 'rgb(' + channel(r, 0) + ',' + channel(gr, 1) + ',' + channel(b, 2) + ')';
        if (shadeCache.size > 9000) shadeCache.clear();
        shadeCache.set(key, value);
      }
      return value;
    }
    const sun = norm3(LIGHT);
    const eye = [0, 1];
    let topLight = 1;
    const lightOf = (nx, ny, nz) => 0.52 + 0.44 * Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]) + 0.17 * Math.max(0, nx * eye[0] + ny * eye[1]);
    const hazeFor = depth => clamp((depth - view.R) / (layout.outer * 1.25), 0, 1);

    // ---- projection ----------------------------------------------------------------
    function setupView() {
      view.cy = Math.cos(cam.yaw); view.sy = Math.sin(cam.yaw);
      view.cp = Math.cos(cam.pitch); view.sp = Math.sin(cam.pitch);
      view.R = layout.outer * 3.6;
      view.tx = 0; view.ty = 0; view.f = 1; view.ox = 0; view.oy = 0;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const r = layout.outer / CUT;
      for (let k = 0; k < 16; k++) {
        const a = k / 16 * TAU;
        for (const z of [0, 7]) {
          const p = project([Math.cos(a) * r, Math.sin(a) * r, z]);
          if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        }
      }
      const S = view.safe;
      const fit = Math.min(S.w * 0.94 / (maxX - minX), S.h * 0.9 / (maxY - minY));
      const blend = clamp((cam.zoom - 1) / 0.8, 0, 1);
      view.f = fit * cam.zoom;
      view.tx = cam.tx; view.ty = cam.ty; view.tz = cam.tz;
      view.ox = S.x + S.w / 2 - (minX + maxX) / 2 * view.f * (1 - blend);
      view.oy = S.y + S.h / 2 - (minY + maxY) / 2 * view.f * (1 - blend) + S.h * 0.055 * blend;
      view.fit = fit;
      const [jx, jy] = stageShake();
      view.ox += jx; view.oy += jy;
      view.cam = [cam.tx + view.R * view.cp * view.sy, cam.ty + view.R * view.cp * view.cy, view.R * view.sp + cam.tz];
      // Light rides with the camera so it always agrees with the fixed painted sky.
      const L = norm3([-view.cy * 0.66 + view.sy * 0.2, view.sy * 0.66 + view.cy * 0.2, 0.7]);
      sun[0] = L[0]; sun[1] = L[1]; sun[2] = L[2];
      eye[0] = view.sy; eye[1] = view.cy;
      topLight = lightOf(0, 0, 1);
    }

    function project(p) {
      const x = p[0] - view.tx, y = p[1] - view.ty, z = p[2] - view.tz;
      const x1 = x * view.cy - y * view.sy;
      const y1 = x * view.sy + y * view.cy;
      const yv = -y1 * view.sp + z * view.cp;
      const zv = view.R - (y1 * view.cp + z * view.sp);
      const s = view.f * view.R / zv;
      return [view.ox + x1 * s, view.oy - yv * s, zv, s];
    }

    // Screen point → ground plane (z = level).
    function unproject(sx, sy, level = 0) {
      const a = (view.oy - sy) / (view.f * view.R);
      // yv = -y1·sp + z·cp,  zv = R - y1·cp - z·sp,  yv = a·zv
      const lz = level - view.tz;
      const y1 = (lz * view.cp - a * (view.R - lz * view.sp)) / (view.sp - a * view.cp);
      const zv = view.R - y1 * view.cp - lz * view.sp;
      if (zv <= 1) return null;
      const s = view.f * view.R / zv;
      const x1 = (sx - view.ox) / s;
      return [x1 * view.cy + y1 * view.sy + view.tx, -x1 * view.sy + y1 * view.cy + view.ty];
    }

    const facing = (nx, ny, nz, p) => nx * (view.cam[0] - p[0]) + ny * (view.cam[1] - p[1]) + nz * (view.cam[2] - p[2]) > 0;
    const onScreen = (p, margin) => p[0] > -margin && p[0] < view.w + margin && p[1] > -margin && p[1] < view.h + margin * 1.6;

    // ---- primitives ----------------------------------------------------------------
    let items = [];

    function path(points) {
      g.beginPath();
      g.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
      g.closePath();
    }

    function fillPoly(points, fill, seam) {
      path(points);
      g.fillStyle = fill;
      g.fill();
      if (seam) {
        g.strokeStyle = fill;
        g.stroke();
      }
    }

    function ground(points3, color, flat = 1) {
      const pts = points3.map(project);
      haze = hazeFor(pts[0][2]);
      fillPoly(pts, shade(color, flat * topLight), true);
      haze = 0;
    }

    function quad(f, u0, u1, v0, v1, z, color, flat = 1) {
      ground([at(f, u0, v0, z), at(f, u1, v0, z), at(f, u1, v1, z), at(f, u0, v1, z)], color, flat);
    }

    function pushItem(point, draw, bias = 0) {
      items.push({ depth: project(point)[2] + bias, draw });
    }

    // Oriented box in a tile frame.
    function box(f, u0, u1, v0, v1, z0, z1, color, opt) {
      if (z1 - z0 < 0.02) return;
      const top = opt?.top || color;
      const c = [
        at(f, u0, v0, z0), at(f, u1, v0, z0), at(f, u1, v1, z0), at(f, u0, v1, z0),
        at(f, u0, v0, z1), at(f, u1, v0, z1), at(f, u1, v1, z1), at(f, u0, v1, z1),
      ];
      const center = at(f, (u0 + u1) / 2, (v0 + v1) / 2, (z0 + z1) / 2);
      pushItem(center, () => {
        const s = c.map(project);
        const side = (a, b, cc, d, nx, ny, col) => {
          const m = [(c[a][0] + c[cc][0]) / 2, (c[a][1] + c[cc][1]) / 2, (z0 + z1) / 2];
          if (!facing(nx, ny, 0, m)) return;
          fillPoly([s[a], s[b], s[cc], s[d]], shade(col, lightOf(nx, ny, 0)), true);
        };
        side(0, 3, 7, 4, -f.tx, -f.ty, color);
        side(1, 2, 6, 5, f.tx, f.ty, color);
        side(0, 1, 5, 4, -f.ix, -f.iy, opt?.back || color);
        side(3, 2, 6, 7, f.ix, f.iy, opt?.front || color);
        if (view.cam[2] > z1) fillPoly([s[4], s[5], s[6], s[7]], shade(top, lightOf(0, 0, 1)), true);
      }, opt?.bias || 0);
    }

    // Gable roof with its ridge along u. Overhangs are the caller's business.
    function gable(f, u0, u1, v0, v1, z0, h, color, end, opt) {
      if (h < 0.05) return;
      const vm = (v0 + v1) / 2;
      const a0 = at(f, u0, v0, z0), a1 = at(f, u1, v0, z0), b0 = at(f, u0, v1, z0), b1 = at(f, u1, v1, z0);
      const r0 = at(f, u0, vm, z0 + h), r1 = at(f, u1, vm, z0 + h);
      const half = Math.abs(v1 - v0) / 2;
      const sA = norm3([-f.ix * h, -f.iy * h, half]), sB = norm3([f.ix * h, f.iy * h, half]);
      pushItem(at(f, (u0 + u1) / 2, vm, z0 + h * 0.35), () => {
        const pa0 = project(a0), pa1 = project(a1), pb0 = project(b0), pb1 = project(b1), pr0 = project(r0), pr1 = project(r1);
        const mA = at(f, (u0 + u1) / 2, (v0 + vm) / 2, z0 + h / 2), mB = at(f, (u0 + u1) / 2, (v1 + vm) / 2, z0 + h / 2);
        if (facing(sA[0], sA[1], sA[2], mA)) fillPoly([pa0, pa1, pr1, pr0], shade(color, lightOf(...sA)), true);
        if (facing(sB[0], sB[1], sB[2], mB)) fillPoly([pb0, pb1, pr1, pr0], shade(color, lightOf(...sB)), true);
        const ec = end || color;
        if (facing(-f.tx, -f.ty, 0, a0)) fillPoly([pa0, pb0, pr0], shade(ec, lightOf(-f.tx, -f.ty, 0)), true);
        if (facing(f.tx, f.ty, 0, a1)) fillPoly([pa1, pb1, pr1], shade(ec, lightOf(f.tx, f.ty, 0)), true);
        if (opt?.ridge) {
          g.strokeStyle = shade(opt.ridge, 1);
          g.lineWidth = Math.max(1, pr0[3] * 0.25);
          g.beginPath(); g.moveTo(pr0[0], pr0[1]); g.lineTo(pr1[0], pr1[1]); g.stroke();
          g.lineWidth = 0.6;
        }
      }, opt?.bias || 0);
    }

    // Four-sided hip / pyramid roof over a rectangle in a frame.
    function hip(f, u0, u1, v0, v1, z0, h, color, ridgeInset = 0) {
      const um = (u0 + u1) / 2;
      const ri = Math.min(ridgeInset, (u1 - u0) / 2);
      const vm = (v0 + v1) / 2;
      const c = [at(f, u0, v0, z0), at(f, u1, v0, z0), at(f, u1, v1, z0), at(f, u0, v1, z0)];
      const r0 = at(f, um - ri, vm, z0 + h), r1 = at(f, um + ri, vm, z0 + h);
      const hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
      const nV0 = norm3([-f.ix * h, -f.iy * h, hv]), nV1 = norm3([f.ix * h, f.iy * h, hv]);
      const nU0 = norm3([-f.tx * h, -f.ty * h, hu - ri]), nU1 = norm3([f.tx * h, f.ty * h, hu - ri]);
      pushItem(at(f, um, vm, z0 + h * 0.3), () => {
        const s = c.map(project), p0 = project(r0), p1 = project(r1);
        const side = (pts, n, m) => { if (facing(n[0], n[1], n[2], m)) fillPoly(pts, shade(color, lightOf(...n)), true); };
        side([s[0], s[1], p1, p0], nV0, at(f, um, v0, z0));
        side([s[3], s[2], p1, p0], nV1, at(f, um, v1, z0));
        side([s[0], s[3], p0], nU0, at(f, u0, vm, z0));
        side([s[1], s[2], p1], nU1, at(f, u1, vm, z0));
      });
    }

    // Vertical panel on the plane v = const, facing the bay (+i).
    function decal(f, u0, u1, v, z0, z1, color, opt) {
      if (z1 - z0 < 0.03) return;
      const pts = [at(f, u0, v, z0), at(f, u1, v, z0), at(f, u1, v, z1), at(f, u0, v, z1)];
      const nx = opt?.back ? -f.ix : f.ix, ny = opt?.back ? -f.iy : f.iy;
      pushItem(at(f, (u0 + u1) / 2, v, (z0 + z1) / 2), () => {
        if (!facing(nx, ny, 0, pts[0])) return;
        fillPoly(pts.map(project), opt?.raw ? color : shade(color, opt?.flat ?? lightOf(nx, ny, 0)));
      }, (opt?.bias ?? -0.06));
    }

    // Free quad (awning, cloth, gangway) drawn from both sides.
    function sheet(points, color, flat = 1, bias = 0) {
      const center = points.reduce((sum, p) => [sum[0] + p[0] / points.length, sum[1] + p[1] / points.length, sum[2] + p[2] / points.length], [0, 0, 0]);
      pushItem(center, () => fillPoly(points.map(project), shade(color, flat), true), bias);
    }

    function sprite(point, name, colors, height, opt = {}) {
      const image = Sprites.render(name, colors);
      if (!image) return;
      pushItem(point, () => drawSprite(image, point, height, opt), opt.bias ?? 0);
    }

    function drawSprite(image, point, height, opt = {}) {
      const [sx, sy, , scale] = project(point);
      const wanted = height * scale / image.height;
      const k = wanted >= 1.5 ? Math.round(wanted * 2) / 2 : Math.max(0.5, wanted);
      const w = image.width * k, h = image.height * k;
      if (opt.alpha !== undefined) g.globalAlpha = opt.alpha;
      g.drawImage(image, Math.round(sx - w / 2), Math.round(sy - h), Math.round(w), Math.round(h));
      g.globalAlpha = 1;
      return [sx, sy - h, w, h];
    }

    function glowAt(point, radius, color, strength) {
      const [sx, sy, , scale] = project(point);
      const r = Math.max(2, radius * scale);
      if (sx < -r || sy < -r || sx > view.w + r || sy > view.h + r) return;
      g.globalAlpha = Math.min(1, strength);
      g.drawImage(glowSprite(color), sx - r, sy - r, r * 2, r * 2);
      g.globalAlpha = 1;
    }

    // ---- ground + water layer ---------------------------------------------------------
    function drawSea() {
      const L = layout;
      if (!L) return;
      const r = L.outer + 30;
      const center = project([0, 0, SEA]);
      const right = project([view.cy * r, -view.sy * r, SEA]);
      const left = project([-view.cy * r, view.sy * r, SEA]);
      const far = project([-view.sy * r, -view.cy * r, SEA]);
      const near = project([view.sy * r, view.cy * r, SEA]);
      const rx = Math.max(10, (right[0] - left[0]) / 2);
      const cyE = (far[1] + near[1]) / 2;
      const ry = Math.max(4, (near[1] - far[1]) / 2);
      // Base water colour: warm dusk reflection far, deep teal near.
      const night = env.night, rain = env.rain;
      const top = mixHex(mixHex('#b9808e', '#3b4f7a', night), '#5b6f7c', rain * 0.7);
      const middle = mixHex(mixHex('#2c8c9c', '#1d4f6a', night), '#3f6470', rain * 0.6);
      const bottom = mixHex(mixHex('#1a5a70', '#0f2c44', night), '#2a4a55', rain * 0.6);
      g.save();
      // Sunset glow sits on the far water only; the screen span keeps close-ups teal.
      const span = view.h * 0.55;
      const gradient = g.createLinearGradient(0, far[1], 0, far[1] + span * 2);
      gradient.addColorStop(0, top);
      gradient.addColorStop(0.3, middle);
      gradient.addColorStop(1, bottom);
      g.fillStyle = gradient;
      const y0 = clamp(far[1] - 4, 0, view.h), y1 = clamp(near[1] + 4, 0, view.h);
      if (y1 > y0 && cam.zoom <= 2.4) g.fillRect(0, y0, view.w, y1 - y0);
      // Feather the edge to transparent so the panorama's own water takes over. Close up the
      // bay fills the frame, so the costly full-frame feather pass is skipped.
      g.globalCompositeOperation = 'destination-in';
      g.translate(center[0], cyE);
      g.scale(1, ry / rx);
      const mask = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      mask.addColorStop(0, 'rgba(0,0,0,0.97)');
      mask.addColorStop(0.62, 'rgba(0,0,0,0.93)');
      mask.addColorStop(0.8, 'rgba(0,0,0,0.6)');
      mask.addColorStop(0.92, 'rgba(0,0,0,0.2)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = mask;
      if (cam.zoom <= 2.4) g.fillRect(-rx, -rx, rx * 2, rx * 2);
      g.restore();
      // The enclosed bay is always solid water, whatever the feathers do at the rim.
      const bay = [];
      for (let side = 0; side < SIDES; side++) bay.push(project([...vertex(side, -1, L.quay + 0.2), SEA]));
      path(bay);
      g.fillStyle = gradient;
      g.fill();
    }

    function mixHex(a, b, t) {
      const x = rgb(a), y = rgb(b);
      return '#' + [0, 1, 2].map(i => Math.round(mix(x[i], y[i], clamp(t, 0, 1))).toString(16).padStart(2, '0')).join('');
    }

    function ringBand(side, a0, a1, z, color, flat = 1) {
      const p = [vertex(side, -1, a0), vertex(side, 1, a0), vertex(side, 1, a1), vertex(side, -1, a1)];
      ground(p.map(([x, y]) => [x, y, z]), color, flat);
    }

    function ringWall(side, apothem, z0, z1, color, outward) {
      const a = vertex(side, -1, apothem), b = vertex(side, 1, apothem);
      const f = sideFrame(layout, side, apothem);
      const nx = outward ? f.nx : -f.nx, ny = outward ? f.ny : -f.ny;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (z0 + z1) / 2];
      if (!facing(nx, ny, 0, mid)) return;
      ground([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], color, lightOf(nx, ny, 0));
    }

    function hull(points) {
      const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = [], upper = [];
      for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
      for (const p of pts.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
      return lower.slice(0, -1).concat(upper.slice(0, -1));
    }

    // Long dusk shadows from the low sun, plus contact shadow where walls meet the ground and
    // under the quay lip. Everything goes into one mask first so overlaps never double up.
    let shadowBox = null;
    function drawShadows() {
      const L = layout;
      const sg = shadowCtx;
      sg.setTransform(1, 0, 0, 1, 0, 0);
      if (shadowBox) sg.clearRect(shadowBox[0], shadowBox[1], shadowBox[2] - shadowBox[0], shadowBox[3] - shadowBox[1]);
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      sg.fillStyle = '#000';
      const k = 1 / Math.max(0.3, sun[2]);
      const sx = -sun[0] * k, sy = -sun[1] * k;
      const poly = points => {
        const s0 = points.map(project);
        for (const q of s0) {
          if (q[0] < box[0]) box[0] = q[0]; if (q[1] < box[1]) box[1] = q[1];
          if (q[0] > box[2]) box[2] = q[0]; if (q[1] > box[3]) box[3] = q[1];
        }
        sg.beginPath();
        sg.moveTo(s0[0][0], s0[0][1]);
        for (let i = 1; i < s0.length; i++) sg.lineTo(s0[i][0], s0[i][1]);
        sg.closePath();
        sg.fill();
      };
      const tiles = tilesNow();
      for (let index = 0; index < L.count; index++) {
        const f = L.frames[index];
        if (!onScreen(project(at(f, 0, -3, 0)), 160)) continue;
        const tile = tiles[index] || {};
        const style = styleOf(districtOf(index));
        const front = tile.type === 'property' ? (style === 'godown' || style === 'stilt' ? -2.4 : style === 'stalls' ? -1.8 : -3.95) : -2.4;
        const h = Math.min(13, (tileTop[index] || 6) * 0.82);
        const base = [[-TW / 2 + 0.25, -DEPTH], [TW / 2 - 0.25, -DEPTH], [TW / 2 - 0.25, front], [-TW / 2 + 0.25, front]].map(([u, v]) => at(f, u, v, 0));
        const cast = base.map(([x, y]) => [x + sx * h, y + sy * h, 0]);
        poly(hull([...base, ...cast].map(([x, y]) => [x, y])).map(([x, y]) => [x, y, 0.02]));
        // Contact shadow at the foot of the shopfront, and the covered five-foot way's shade.
        const covered = front === -3.95 && overhang(cutaway(f)) > 0 ? frontOf(f) - 0.4 : front + 0.9;
        poly([at(f, -TW / 2 + 0.2, front, 0.02), at(f, TW / 2 - 0.2, front, 0.02), at(f, TW / 2 - 0.2, covered, 0.02), at(f, -TW / 2 + 0.2, covered, 0.02)]);
      }
      for (let side = 0; side < SIDES; side++) {
        // The quay lip shades a band of water below it.
        const a0 = L.quay, a1 = L.quay - 1.5;
        poly([[...vertex(side, -1, a0), SEA], [...vertex(side, 1, a0), SEA], [...vertex(side, 1, a1), SEA], [...vertex(side, -1, a1), SEA]]);
      }
      const x0 = clamp(Math.floor(box[0]), 0, view.w), y0 = clamp(Math.floor(box[1]), 0, view.h);
      const x1 = clamp(Math.ceil(box[2]), 0, view.w), y1 = clamp(Math.ceil(box[3]), 0, view.h);
      shadowBox = [x0, y0, x1, y1];
      if (x1 <= x0 || y1 <= y0) return;
      const prev = g.globalAlpha;
      g.globalAlpha = 0.3 + env.rain * 0.05 - env.night * 0.12;
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(shadowCanvas, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = prev;
    }

    function drawGroundLayer() {
      g = groundCtx;
      g.clearRect(0, 0, view.w, view.h);
      g.lineWidth = 0.6;
      g.lineJoin = 'round';
      drawSea();
      const L = layout;
      const wet = env.wet;
      const laneColor = mixHex(P.lane, P.laneWet, wet * 0.75);
      // Islet in the middle of the bay is drawn with the solids; its sandbar goes here.
      for (let side = 0; side < SIDES; side++) {
        const style = sideStyle(side);
        const stilt = style === 'stilt';
        ringWall(side, L.quay, SEA, 0, P.seawall, false);
        ringWall(side, L.quay - 0.01, SEA, SEA + 0.42, '#3b3532', false);
        ringWall(side, L.quay - 0.02, -0.2, 0, '#cbbf9f', false);
        if (!stilt) ringWall(side, L.outer, SEA, 0, P.seawall, true);
        ringBand(side, L.quay - 0.7, L.quay, 0.02, P.coping);
        ringBand(side, L.quay, L.apo, 0, laneColor);
        if (stilt) {
          ringBand(side, L.apo + ARCADE, L.outer, SEA + 0.1, '#2c5d63', 0.95);
          ringWall(side, L.apo + ARCADE, SEA, 0, '#5a4330', true);
          ringBand(side, L.apo, L.apo + ARCADE, 0, '#8a6a48', 0.95);
        } else {
          ringBand(side, L.apo, L.apo + ARCADE, 0, P.arcade, 0.92);
          ringBand(side, L.apo + ARCADE, L.back, 0, P.lot, 0.95);
          ringBand(side, L.back, L.outer, 0, style === 'godown' ? '#7c7466' : P.garden, 0.95);
        }
      }
      const tiles = tilesNow();
      const detail = tileDetailGlobal();
      for (let index = 0; index < L.count; index++) {
        const f = L.frames[index];
        const tile = tiles[index] || {};
        if (!onScreen(project(at(f, 0, 2)), 120)) continue;
        const d = districtOf(index);
        // Tile divider across the street and district kerb along the quay.
        quad(f, TW / 2 - 0.08, TW / 2 + 0.08, 0, LANE - 0.7, 0.01, '#7c6a52');
        quad(f, -TW / 2 + 0.4, TW / 2 - 0.4, LANE - 1.25, LANE - 0.75, 0.015, districtColor[d % 8]);
        const style = styleOf(d);
        const arcaded = tile.type === 'property' && (style === 'shophouse' || style === 'nyonya' || style === 'civic' || style === 'workshop');
        if (arcaded) {
          // Five-foot way: the covered walk floored with terracotta tiles, as on Penang streets.
          quad(f, -TW / 2 + 0.2, TW / 2 - 0.2, -3.92, -0.05, 0.008, '#9a5441', 0.96);
          if (detail >= 2) for (let i = 0; i < 10; i++) for (let j = 0; j < 4; j++) {
            if ((i + j) % 2) continue;
            const u = -TW / 2 + 0.25 + i * 0.955, v = -3.9 + j * 0.96;
            quad(f, u + 0.04, u + 0.91, v + 0.04, v + 0.92, 0.01, '#b46a4c', 0.98);
          }
        } else if (detail >= 2) {
          quad(f, -TW / 2 + 0.2, TW / 2 - 0.2, -1.95, -0.05, 0.008, '#a99677', 0.96);
        }
        if (detail >= 2) {
          // Granite slabs on the street, with joints and puddles that pick up the sky when wet.
          for (const v of [1.4, 2.9]) quad(f, -TW / 2, TW / 2, v, v + 0.07, 0.011, '#7f6e5a', 0.95);
          for (let u = -3.75; u < 5; u += 2.5) quad(f, u, u + 0.07, 0, LANE - 1.3, 0.011, '#7f6e5a', 0.95);
          if (wet > 0.2) quad(f, -3.6 + (index % 3), -1.2 + (index % 3), 1.2, 2.6, 0.012, '#9fb6c8', 0.7 + wet * 0.3);
        }
        if (tile.type === 'property') {
          const shownOwner = ownerShown(tile, index);
          const colors = shownOwner ? colorsOf(shownOwner) : { G: '#7a6a54', T: '#e8d9b8' };
          quad(f, -3.6, 3.6, 2.05, 2.95, 0.024, colors.G, 1.05);
          quad(f, -3.28, 3.28, 2.27, 2.75, 0.027, colors.T, 1.02);
          if (shownOwner) {
            const p = project(at(f, -1.8, 2.53, 0.033));
            if (p[3] > 2.55 * view.k || index === selected) {
              g.fillStyle = shade(colors.G, 0.91);
              g.font = `800 ${Math.max(9 * view.k, p[3] * 0.88)}px system-ui, sans-serif`;
              g.textAlign = 'center';
              g.textBaseline = 'middle';
              g.fillText(trader(shownOwner).mark, p[0], p[1]);
            }
            for (let level = 0; level < Math.floor(levelShown(tile, index)); level++) {
              const u = 1.35 + level * 0.68;
              quad(f, u, u + 0.35, 2.17, 2.87, 0.031, colors.G, 1.1);
            }
          }
        }
        if (tile.drain) {
          quad(f, -4, 4, 3.07, 3.42, 0.02, '#3b4a4f');
          for (let u = -3.8; u < 4; u += 0.6) quad(f, u, u + 0.2, 3.12, 3.37, 0.025, '#22302f');
        }
        if (index === selected) outline(f, '#fffaf0', 0.32);
      }
      drawShadows();
      // Pier decks over the water.
      for (let index = 0; index < L.count; index++) {
        const tile = tiles[index] || {};
        if (!isDock(tile, index)) continue;
        const f = L.frames[index];
        const length = tile.type === 'start' ? 22 : 12;
        quad(f, -1.6, 1.6, LANE, LANE + length, -0.25, '#9a7a52');
        if (detail >= 1) for (let v = LANE + 1; v < LANE + length; v += 1.2) quad(f, -1.6, 1.6, v, v + 0.12, -0.24, '#6f5338');
        if (tile.type === 'start') quad(f, -4, 4, LANE + length - 0.5, LANE + length + 3.5, -0.25, '#9a7a52');
      }
      g = context;
    }

    function outline(f, color, width) {
      const [u0, u1, v0, v1] = [-TW / 2 + 0.2, TW / 2 - 0.2, -ARCADE + 0.1, LANE - 0.3];
      quad(f, u0, u1, v0, v0 + width, 0.03, color);
      quad(f, u0, u1, v1 - width, v1, 0.03, color);
      quad(f, u0, u0 + width, v0, v1, 0.03, color);
      quad(f, u1 - width, u1, v0, v1, 0.03, color);
    }

    function isDock(tile, index) {
      if (tile.type === 'start') return true;
      if (tile.dock || tile.port || tile.wharf) return true;
      return /dock|port|wharf|pier|jetty|harbou?r/i.test(tile.type || '') && index !== 0;
    }

    // ---- level of detail ------------------------------------------------------------
    function tilePixels(f) {
      return TW * project(at(f, 0, 0, 2))[3];
    }
    function tileDetailGlobal() {
      const px = TW * view.f;
      const bias = quality - 2 - motionLod;
      return px > 46 - bias * 12 ? 2 : px > 22 - bias * 6 ? 1 : 0;
    }
    function detailFor(f) {
      const px = tilePixels(f);
      const bias = quality - 2 - motionLod * 1.5;
      return px > 40 - bias * 14 ? 2 : px > 18 - bias * 6 ? 1 : 0;
    }

    function cutaway(f) {
      const dx = view.cam[0] - f.cx, dy = view.cam[1] - f.cy, dz = view.cam[2];
      const dot = (f.nx * dx + f.ny * dy) / Math.hypot(dx, dy, dz);
      const cut = clamp((dot + 0.07) / 0.46, 0, 1);
      return cut > 0.85 ? 1 : cut;
    }

    // ---- buildings ----------------------------------------------------------------------
    const nightLit = () => env.night > 0.5;
    const windowLit = (index, a, b) => nightLit() || hash(index, a, b) < 0.32 + env.rain * 0.25;

    function counter(f, tile, index, u0, u1, v0, v1, d, height = 0.93) {
      const paint = districtColor[districtOf(index) % 8];
      box(f, u0, u1, v0, v1, 0, height - 0.14, paint, { front: paint });
      box(f, u0 - 0.12, u1 + 0.12, v0 - 0.1, v1 + 0.1, height - 0.14, height, '#c99d63', { top: '#e3bc82' });
      if (!tile.good) return;
      const sample = (u0 + u1) / 2;
      const v = (v0 + v1) / 2;
      sprite(at(f, sample, v, height), tile.good, {}, 1.08, { bias: -0.1 });
      if (d < 2) return;
      sprite(at(f, mix(u0, u1, 0.22), v, height), tile.good, {}, 0.83, { bias: -0.1 });
      sprite(at(f, mix(u0, u1, 0.79), v, height), tile.good, {}, 0.78, { bias: -0.1 });
    }

    // ---- shared facade pieces --------------------------------------------------------------
    const SERIF = '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "Noto Sans CJK SC", serif';
    // Paint a flat 2D panel onto the vertical plane v = const of a frame (signboards, notices,
    // shutters). `paint(g, W, H, flat)` draws in a local W×H box; lighting comes from `flat`.
    function facePanel(f, u0, u1, v, z0, z1, paint, opt = {}) {
      const a = at(f, u0, v, z1), b = at(f, u1, v, z1), c = at(f, u0, v, z0);
      const flat = opt.flat ?? lightOf(f.ix, f.iy, 0);
      pushItem(at(f, (u0 + u1) / 2, v, (z0 + z1) / 2), () => {
        if (!facing(f.ix, f.iy, 0, a)) return;
        const pa = project(a), pb = project(b), pc = project(c);
        if (Math.abs(pc[1] - pa[1]) < (opt.minPx ?? 2.5)) return;
        const W = 120, H = W * (z1 - z0) / (u1 - u0);
        g.save();
        g.setTransform((pb[0] - pa[0]) / W, (pb[1] - pa[1]) / W, (pc[0] - pa[0]) / H, (pc[1] - pa[1]) / H, pa[0], pa[1]);
        paint(g, W, H, flat, Math.abs(pc[1] - pa[1]));
        g.restore();
      }, opt.bias ?? -0.09);
    }

    // Lacquered shop signboard: black board, gilt edge and the shop's own name. A shop with
    // an owner carries the owner's seal (东家印记) at the right end.
    function signboard(f, u0, u1, v, z0, z1, name, owner, lit, opt = {}) {
      facePanel(f, u0, u1, v, z0, z1, (g, W, H, flat, px) => {
        const glow = lit ? 1.18 : 1;
        g.fillStyle = shade('#2b1d18', flat);
        g.fillRect(0, 0, W, H);
        g.strokeStyle = shade('#c59a4c', flat * 1.08);
        g.lineWidth = Math.max(1.2, H * 0.09);
        g.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H - H * 0.16);
        const sealW = owner ? H * 0.78 : 0;
        if (px > 7) {
          g.fillStyle = shade(lit ? '#ffe2a0' : '#d9b26a', flat * glow);
          const size = Math.min(H * 0.6, (W - sealW - H * 0.5) / Math.max(2, name.length) * 0.98);
          g.font = `900 ${size}px ${SERIF}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(name, (W - sealW) / 2, H * 0.54);
        }
        if (owner) {
          const colors = colorsOf(owner);
          const x = W - sealW - H * 0.12, y = H * 0.11, s = H * 0.78;
          const stamp = opt.stamp ?? 1;
          g.globalAlpha = stamp;
          g.fillStyle = shade(colors.G, flat * 1.1);
          g.fillRect(x, y, s, s);
          g.strokeStyle = shade(colors.T, flat * 1.1);
          g.lineWidth = Math.max(1, s * 0.08);
          g.strokeRect(x + s * 0.1, y + s * 0.1, s * 0.8, s * 0.8);
          if (px > 6) {
            g.fillStyle = shade(colors.T, flat * 1.15);
            g.font = `900 ${s * 0.62}px ${SERIF}`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(trader(owner).mark, x + s / 2, y + s * 0.54);
          }
          g.globalAlpha = 1;
        }
      }, opt);
    }

    // Timber jalousie: a frame of horizontal slats, the shutter every Straits shophouse has.
    function jalousie(f, u0, u1, v, z0, z1, color, d) {
      decal(f, u0, u1, v, z0, z1, color);
      if (d < 2) return;
      const slats = Math.max(3, Math.round((z1 - z0) / 0.2));
      const dark = shade(color, 0.62);
      facePanel(f, u0, u1, v + 0.01, z0, z1, (g, W, H, flat, px) => {
        if (px < 8) return;
        g.fillStyle = dark;
        for (let i = 1; i < slats; i++) g.fillRect(W * 0.08, H * i / slats - 0.6, W * 0.84, Math.max(0.8, H / slats * 0.32));
        g.fillRect(W * 0.47, 0, W * 0.06, H);
      }, { bias: -0.1, minPx: 6 });
    }

    // Glazed tile ribs running from eave to ridge on the bay-facing roof slope.
    function roofRibs(f, u0, u1, vEave, vRidge, z0, h, color) {
      const rib = shade(color, 0.7);
      const lip = shade(color, 1.25);
      pushItem(at(f, (u0 + u1) / 2, mix(vEave, vRidge, 0.5), z0 + h * 0.5), () => {
        const n = Math.round((u1 - u0) / 0.42);
        g.strokeStyle = rib;
        g.lineWidth = Math.max(0.6, project(at(f, 0, vEave, z0))[3] * 0.07);
        g.beginPath();
        for (let i = 1; i < n; i++) {
          const u = mix(u0, u1, i / n);
          const a = project(at(f, u, vEave, z0)), b = project(at(f, u, vRidge, z0 + h));
          g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
        }
        g.stroke();
        const a = project(at(f, u0, vEave, z0)), b = project(at(f, u1, vEave, z0));
        g.strokeStyle = lip;
        g.lineWidth = Math.max(1, a[3] * 0.16);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        g.lineWidth = 0.6;
      }, -0.25);
    }

    // Shelves seen through an open shop door: lit back wall, planks and stock.
    function shelves(f, tile, u0, u1, v, z0, z1, lit, d) {
      decal(f, u0, u1, v, z0, z1, lit ? '#f0b765' : '#3a2a22', { flat: lit ? 1.08 + env.night * 0.2 : undefined });
      if (d < 2) return;
      facePanel(f, u0, u1, v + 0.01, z0, z1, (g, W, H, flat, px) => {
        if (px < 10) return;
        g.fillStyle = shade('#6b4128', flat * (lit ? 1 : 0.6));
        for (const y of [0.3, 0.55, 0.8]) g.fillRect(0, H * y, W, H * 0.045);
        const jar = { kopi: ['#5a3522', '#c08a4a'], batik: ['#2f4f8f', '#e8c25a'], songket: ['#6a2040', '#ffd56b'], kuih: ['#3fae6a', '#e85f8a'], tin: ['#9aa3a8', '#d9dde0'], pepper: ['#3a2a22', '#b99a62'], rattan: ['#a07850', '#d8b47a'], food: ['#b8433a', '#f4c430'] }[tile.good] || ['#6f7680', '#c9b38a'];
        for (const [row, y] of [0.3, 0.55, 0.8].entries()) {
          for (let k = 0; k < 6; k++) {
            const w = W * 0.1, x = W * (0.06 + k * 0.155) + (row % 2) * W * 0.04;
            g.fillStyle = shade(jar[(k + row) % 2], flat * (lit ? 1.05 : 0.6));
            g.fillRect(x, H * y - H * 0.13, w, H * 0.13);
          }
        }
      }, { bias: -0.1, minPx: 8 });
    }

    function hangingLantern(f, u, v, z, lit, size = 0.32) {
      box(f, u - 0.02, u + 0.02, v - 0.02, v + 0.02, z, z + 0.35, P.woodDark);
      box(f, u - size, u + size, v - size, v + size, z - size * 1.6, z, lit ? '#e8452f' : '#8e2f2a', { top: '#5a1f1c' });
      if (lit) lampPoints.push({ p: at(f, u, v, z - size * 0.8), color: '#ff9a4a', kind: 'lantern-hero', index: f.index, size: 0.7 });
    }

    // How far upper floors reach over the five-foot way. Seen from above they stay set back so
    // the shopfront is never hidden; as the camera drops to eye level the arcade closes over.
    const overhang = cut => (cut > 0.3 ? 0 : clamp((0.74 - cam.pitch) / 0.34, 0, 1));
    const QINGWA = /青瓦/;

    function shopfront(f, tile, index, h1, d, look) {
      const { wall, lit } = look;
      const z1 = Math.min(h1 - 0.24, 2.5);
      const fw = -3.9;
      // Party-wall pilasters, a low plinth and the timber shopfront: door with shelves inside,
      // louvred windows either side.
      decal(f, -4.8, 4.8, fw, 0, 0.42, '#7a6a58');
      shelves(f, tile, -1.15, 1.15, fw + 0.02, 0.05, z1, lit, d);
      for (const u of [-1.3, 1.3]) decal(f, u - 0.16, u + 0.16, fw + 0.04, 0, z1 + 0.1, P.woodDark);
      decal(f, -1.3, 1.3, fw + 0.04, z1, z1 + 0.16, P.woodDark);
      for (const side of [-1, 1]) {
        const uc = side * 2.85;
        const windowOn = purchaseLamp(index, side < 0 ? 0 : 1, lit);
        decal(f, uc - 1.05, uc + 1.05, fw + 0.02, 0.62, z1, P.trim);
        decal(f, uc - 0.86, uc + 0.86, fw + 0.03, 0.74, z1 - 0.12, windowOn ? '#e9a95a' : P.glass, { flat: windowOn ? 1.05 + env.night * 0.2 : undefined });
        if (d >= 2) {
          jalousie(f, uc - 0.86, uc - 0.02, fw + 0.05, 0.74, z1 - 0.12, look.shutter, d);
          if (!windowOn) jalousie(f, uc + 0.02, uc + 0.86, fw + 0.05, 0.74, z1 - 0.12, look.shutter, d);
        }
      }
      // Square columns of the five-foot way, with capitals and bases close up.
      for (const u of [-4.55, 4.55]) {
        box(f, u - 0.24, u + 0.24, -0.46, -0.06, 0, h1, P.column);
        if (d >= 2) {
          box(f, u - 0.31, u + 0.31, -0.53, 0.01, 0, 0.24, '#b5926c');
          box(f, u - 0.3, u + 0.3, -0.52, 0, h1 - 0.3, h1 - 0.16, P.trim);
        }
      }
      box(f, -4.85, 4.85, -0.48, -0.1, h1 - 0.16, h1, P.trim);
      if (d >= 2) for (const [i, u] of [-3.2, 3.2].entries()) hangingLantern(f, u, -0.9, h1 - 0.3, purchaseLamp(index, i, lit));
      // Couplet boards on the columns: red lacquer, gilt characters read top to bottom.
      if (d >= 2) for (const [k, u] of [-4.55, 4.55].entries()) {
        const words = look.couplet[k];
        facePanel(f, u - 0.19, u + 0.19, -0.04, 0.55, h1 - 0.42, (g, W, H, flat, px) => {
          g.fillStyle = shade('#9e2b25', flat);
          g.fillRect(0, 0, W, H);
          g.fillStyle = shade('#e7b65a', flat * 1.05);
          if (px > 60) {
            g.font = `900 ${W * 0.7}px ${SERIF}`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            for (let i = 0; i < words.length; i++) g.fillText(words[i], W / 2, H * (i + 0.5) / words.length);
          } else {
            for (let i = 0; i < words.length; i++) g.fillRect(W * 0.3, H * (i + 0.25) / words.length, W * 0.4, H * 0.5 / words.length);
          }
        }, { bias: -0.12, minPx: 14 });
      }
      // The arcade ceiling throws the upper shopfront into shade.
      if (look.over > 0.05) facePanel(f, -4.8, 4.8, fw + 0.07, 0, h1, (g, W, H) => {
        const grad = g.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, `rgba(24, 14, 34, ${0.62 * look.over})`);
        grad.addColorStop(0.55, `rgba(24, 14, 34, ${0.22 * look.over})`);
        grad.addColorStop(1, 'rgba(24, 14, 34, 0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, W, H);
      }, { bias: -0.13, minPx: 10 });
      if (d >= 1 && tile.good && tile.good !== 'batik' && tile.good !== 'songket') {
        counter(f, tile, index, -3.6, 1.05, -0.5, 0.92, d);
        if (tile.good === 'kopi' && d >= 2) {
          // Marble-topped kopitiam table with stools.
          box(f, 2.49, 2.83, 0.89, 1.25, 0, 0.72, P.woodDark);
          box(f, 1.89, 3.51, 0.42, 1.72, 0.72, 0.84, '#efe7da', { top: '#f4efe6' });
          for (const [du, dv] of [[-0.95, 0], [0.95, 0]]) box(f, 2.66 + du - 0.2, 2.66 + du + 0.2, 1.07 + dv - 0.2, 1.07 + dv + 0.2, 0, 0.46, '#8a3b2a', { top: '#b8433a' });
          box(f, 2.48, 2.79, 0.93, 1.25, 0.84, 1.04, P.white, { top: '#6c3b24' });
        }
      }
      if (env.rain > 0.5 && d >= 1) {
        const awning = tile.good === 'kopi' ? '#4b8069' : '#a45d43';
        sheet([at(f, -4.65, -0.1, h1 + 0.05), at(f, 4.65, -0.1, h1 + 0.05), at(f, 4.65, 1.6, h1 - 0.55), at(f, -4.65, 1.6, h1 - 0.55)], awning, 1.02);
      }
    }

    function shophouse(f, tile, index, cut, d, variant) {
      const level = levelShown(tile, index);
      const civic = variant === 'civic';
      const nyonya = variant === 'nyonya';
      const qing = QINGWA.test(tile.name || '');
      const floors = 2 + level;
      const h1 = 3.0 - cut * 1.48;
      const upper = (floors - 1) * 2.35 * (1 - cut);
      const top = h1 + upper;
      const wall = qing ? '#ecd6a6' : civic ? (index % 2 ? P.white : '#e8dcc0') : nyonya ? ['#f2b5c4', '#a8dcc8', '#f6d6a0', '#b9d0f0', '#d8c2ec'][index % 5] : pastel[(index * 5 + f.side) % pastel.length];
      const shutter = qing ? '#2f6f5e' : nyonya ? '#3c7f9a' : P.shutter;
      const lit = shopLit(tile, index);
      const owner = ownerShown(tile, index);
      const u0 = -TW / 2 + 0.2, u1 = TW / 2 - 0.2;
      const over = overhang(cut);
      const front = mix(-3.05, -0.3, over);
      box(f, u0, u1, -DEPTH, -3.95, 0, h1, wall);
      const couplet = qing ? ['咖啡飘香', '骑楼迎客'] : nyonya ? ['娘惹糕香', '四季平安'] : civic ? ['港埠通达', '商旅安康'] : ['生意兴隆', '财源广进'];
      if (d >= 1) shopfront(f, tile, index, h1, d, { wall, lit, shutter, couplet, over: overhang(cut) });
      const roof = qing ? '#4d6f76' : index % 3 ? P.roof : P.roof2;
      if (upper > 0.1) {
        box(f, u0, u1, -DEPTH, front, h1, top, wall, { bias: -0.2 });
        if (d >= 1) decal(f, u0, u1, front + 0.03, h1, h1 + 0.28, P.trim, { bias: -0.08 });
        // Fascia signboard over the five-foot way, between the columns.
        if (d >= 1 && tile.type === 'property' && cut < 0.5) {
          signboard(f, -3.7, 3.7, front + 0.06, h1 + 0.12, h1 + 0.86, tile.name, owner, purchaseLamp(index, 2, lit), { stamp: stampShown(index) });
        }
        if (d >= 1 && cut < 0.5) {
          for (let floor = 0; floor < floors - 1; floor++) {
            const z = h1 + (floor === 0 ? 1.0 : 0.42 + floor * 2.35) * (1 - cut);
            const windowTop = Math.min(z + (floor === 0 ? 1.22 : 1.52) * (1 - cut), top - 0.12);
            if (windowTop - z < 0.3) continue;
            const bays = d >= 2 ? [-3, 0, 3] : [-2.4, 2.4];
            for (const [b, u] of bays.entries()) {
              const on = purchaseLamp(index, Math.min(2, b + floor), lit || windowLit(index, floor, b));
              decal(f, u - 0.85, u + 0.85, front + 0.03, z, windowTop, P.trim);
              decal(f, u - 0.6, u + 0.6, front + 0.05, z + 0.15, windowTop - 0.15, on ? P.lit : P.glass, { flat: on ? 1.05 + env.night * 0.2 : undefined });
              if (d >= 2 && !civic) {
                jalousie(f, u - 1.2, u - 0.66, front + 0.06, z + 0.08, windowTop - 0.08, shutter, d);
                jalousie(f, u + 0.66, u + 1.2, front + 0.06, z + 0.08, windowTop - 0.08, shutter, d);
              }
              if (d >= 2 && on) lampPoints.push({ p: at(f, u, front + 0.4, (z + windowTop) / 2), color: '#ffc46b', kind: 'window', index, size: 0.9 });
            }
            if (d >= 2) for (const u of [-4.6, -1.5, 1.5, 4.6]) decal(f, u - 0.14, u + 0.14, front + 0.05, z - 0.25, windowTop + 0.1, mixHex(wall, '#ffffff', 0.35));
          }
          if (d >= 2) {
            decal(f, u0, u1, front + 0.03, top - 0.42, top - 0.1, P.trim);
            decal(f, u0 + 0.3, u1 - 0.3, front + 0.04, top - 0.36, top - 0.28, shade(wall, 0.7), { raw: true });
          }
        }
        if (civic) hip(f, u0 - 0.3, u1 + 0.3, -DEPTH - 0.3, front + 0.25, top, 1.64 * (1 - cut), '#5f6f73', 3);
        else {
          gable(f, u0 - 0.15, u1 + 0.15, -DEPTH - 0.3, front + 0.3, top, 1.65 * (1 - cut), roof, wall, { ridge: d >= 2 ? (qing ? '#2f474d' : '#7c3326') : null });
          if (d >= 2 && (qing || d >= 3)) roofRibs(f, u0 - 0.1, u1 + 0.1, front + 0.3, (-DEPTH - 0.3 + front + 0.3) / 2, top, 1.65 * (1 - cut), roof);
        }
      } else {
        if (civic) hip(f, u0 - 0.15, u1 + 0.15, -DEPTH - 0.2, -3.7, h1, 0.43, '#5f6f73', 3);
        else gable(f, u0 - 0.15, u1 + 0.15, -DEPTH - 0.2, -3.7, h1, 0.43, roof, wall);
      }
      if (nyonya && d >= 1) {
        box(f, 1.4, 3.8, 0.46, 1.5, 0, 0.78, '#806055', { top: '#f6ead0' });
        for (const [k, c] of ['#3fae6a', '#e85f8a', '#f4c430', '#7b4fb0'].entries()) box(f, 1.6 + k * 0.55, 2.0 + k * 0.55, 0.65, 1.3, 0.78, 1.04, c);
        // Peranakan tile dado either side of the door.
        if (d >= 2) for (const u of [-2.85, 2.85]) facePanel(f, u - 1.05, u + 1.05, -3.86, 0.1, 0.6, (g, W, H, flat) => {
          for (let i = 0; i < 6; i++) { g.fillStyle = shade(i % 2 ? '#3c7f9a' : '#f2e6c9', flat); g.fillRect(i * W / 6, 0, W / 6, H); }
          g.fillStyle = shade('#d0533f', flat);
          for (let i = 0; i < 6; i++) g.fillRect(i * W / 6 + W / 24, H * 0.35, W / 12, H * 0.3);
        });
      }
      return top + (upper > 0.1 ? 1.65 * (1 - cut) : 0.43);
    }

    function workshop(f, tile, index, cut, d) {
      const top = shophouse(f, tile, index, cut, d, 'workshop');
      if (d >= 1) {
        counter(f, tile, index, 0.65, 3.75, -0.25, 1.22, d);
        const songket = /songket|宋吉|锦/.test(String(tile.good) + tile.name);
        const colors = songket ? [['#6a2040', '#ffd56b'], ['#2c2f6b', '#e8c25a']] : [['#2f4f8f', '#f6e7bf'], ['#8a3b2a', '#f2c38b'], ['#1f6a5a', '#f4dc8c']];
        const racks = [-3.48, -1.82];
        const rail = 2.53 - cut * 0.63;
        for (const [k, u] of racks.entries()) {
          const [a, b] = colors[(k + index) % colors.length];
          sheet([at(f, u - 0.68, 0.65, 0.38), at(f, u + 0.68, 0.65, 0.38), at(f, u + 0.68, 0.65, rail), at(f, u - 0.68, 0.65, rail)], a, 1.05, -0.2);
          if (d >= 2) {
            decal(f, u - 0.48, u - 0.28, 0.67, 0.48, rail - 0.08, b, { bias: -0.28 });
            decal(f, u + 0.18, u + 0.39, 0.67, 0.48, rail - 0.08, b, { bias: -0.28 });
          }
        }
        for (const u of [-4.34, -0.97]) box(f, u - 0.08, u + 0.08, 0.56, 0.75, 0, rail + 0.13, P.woodDark);
        box(f, -4.45, -0.9, 0.56, 0.75, rail, rail + 0.13, P.woodDark);
      }
      return top;
    }

    function stalls(f, tile, index, cut, d) {
      const raining = env.rain > 0.5;
      const level = levelShown(tile, index);
      const count = 2 + Math.min(2, Math.round(level));
      const width = (TW - 0.6) / count;
      const back = 2.6 - cut * 1.36;
      box(f, -TW / 2 + 0.2, TW / 2 - 0.2, -DEPTH, -4.75, 0, back + 0.32, '#6d4a33', { top: '#5a3b2b' });
      gable(f, -TW / 2, TW / 2, -DEPTH - 0.2, -4.63, back + 0.32, 0.8 * (1 - cut * 0.6), P.zinc);
      for (let i = 0; i < count; i++) {
        const a = -TW / 2 + 0.3 + i * width + 0.15, b = a + width - 0.3;
        counter(f, tile, index, a, b, -1.8, -0.55, d);
        const stripes = (i + index) % 2 ? ['#b8433a', '#f3ead6'] : ['#c2571a', '#f4dc8c'];
        const zb = 3.0 - cut * 1.25, zf = 2.42 - cut * 0.84;
        const front = raining ? -1.2 : -2.85;
        if (d >= 1) for (const u of [a + 0.1, b - 0.1]) box(f, u - 0.09, u + 0.09, front - 0.16, front, 0, zf, P.woodDark);
        const n = d >= 2 ? 6 : 2;
        const sw = (b - a + 0.2) / n;
        for (let s = 0; s < n; s++) {
          const x0 = a - 0.1 + s * sw, x1 = x0 + sw;
          sheet([at(f, x0, -4.65, zb), at(f, x1, -4.65, zb), at(f, x1, front, zf), at(f, x0, front, zf)], stripes[s % 2], 1.02, -0.05);
          const hem = raining && (s === 0 || s === n - 1) ? Math.min(0.48, zf - 0.74) : 0.24;
          sheet([at(f, x0, front, zf), at(f, x1, front, zf), at(f, x1, front + 0.08, zf - hem), at(f, x0, front + 0.08, zf - hem)], stripes[s % 2], 0.86, -0.07);
        }
      }
      if (d >= 1 && /沙嗲|炭烤|夜市摊/.test(tile.name)) {
        box(f, 1.4, 3.95, 0.34, 1.37, 0, 0.81, '#3a2f2a', { top: '#d96535' });
        if (d >= 2) for (let u = 1.7; u < 3.74; u += 0.32) {
          box(f, u, u + 0.12, 0.41, 1.25, 0.81, 0.91, '#e4a65e');
        }
        smokeSources.push({ p: at(f, 2.72, 0.82, 0.99), kind: 'grill', index, covered: raining });
      }
      if (d >= 1) for (let i = 0; i < 4; i++) lampPoints.push({ p: at(f, -3.75 + i * 2.5, -2.3, 2.04 - cut * 0.44), color: '#ffb347', kind: 'lantern', index, size: 0.74 });
      return back + 1.12;
    }

    function godown(f, tile, index, cut, d) {
      const level = levelShown(tile, index);
      const full = 4.4 + level * 1.4;
      const h = full - cut * (full - 1.37);
      // Whitewashed brick warehouses with tarred plinths, timber doors and zinc roofs.
      const wall = ['#d9ccb0', '#cdbb98', '#e0d4ba', '#c8b48e'][index % 4];
      const u0 = -TW / 2 + 0.2, u1 = TW / 2 - 0.2;
      box(f, u0, u1, -DEPTH, -2.4, 0, h, wall);
      if (d >= 1) {
        decal(f, u0, u1, -2.38, 0, 0.51, '#5e5044');
        decal(f, -2.0, 2.0, -2.37, 0.05, Math.min(h - 0.15, 3.2), '#3a2a1e');
        decal(f, -1.68, 1.68, -2.35, 0.08, Math.min(h - 0.32, 2.94), '#b7824b', { flat: 0.9 + env.night * 0.32 });
        for (const u of [-3.5, 3.5]) {
          decal(f, u - 0.6, u + 0.6, -2.37, 1.5, Math.min(h - 0.6, 2.7), '#4a3a2e');
          if (d >= 2 && h > 2.25) decal(f, u - 0.75, u + 0.75, -2.36, Math.min(h - 0.6, 2.7), Math.min(h - 0.45, 2.85), '#f3ead6');
        }
        if (d >= 2 && h > 4) for (const u of [-3, -1.5, 0, 1.5, 3]) decal(f, u - 0.3, u + 0.3, -2.37, h - 0.9, h - 0.5, '#4a3a2e');
      }
      // Loading veranda.
      const vz = 2.55 - cut * 0.98;
      const roofEdge = env.rain > 0.5 ? -0.83 : -1.74;
      if (d >= 1) for (const u of [-4.4, 4.4]) box(f, u - 0.14, u + 0.14, roofEdge - 0.1, roofEdge + 0.18, 0, vz, P.woodDark);
      box(f, -TW / 2 + 0.1, TW / 2 - 0.1, -2.6, roofEdge, vz, vz + 0.16, '#8f9a9c', { top: '#a7b0b0' });
      gable(f, -TW / 2, TW / 2, -DEPTH - 0.3, -2.23, h, 1.3 * (1 - cut), index % 2 ? '#8f9a9c' : '#7d8a8e', wall, { ridge: d >= 2 ? '#5f6a6e' : null });
      if (d >= 1) {
        const good = tile.good;
        box(f, -4.25, -1.7, -0.55, 0.92, 0, 0.23, '#a58458', { top: '#c69a5e' });
        for (const [u, z] of (d >= 2 ? [[-3.83, 0.23], [-2.72, 0.23], [-3.24, 0.76], [3.21, 0], [2.24, 0]] : [[-3.1, 0.23], [2.85, 0]])) {
          sprite(at(f, u, 0.5, z), good, {}, 1.18, { bias: -0.15 });
        }
        if (/pepper|胡椒/.test(String(good) + tile.name)) {
          box(f, -1.05, 1.35, 0.58, 1.75, 0, 0.17, '#b99a62', { top: '#49362d' });
        } else {
          box(f, 1.65, 3.05, 0.3, 1.2, 0, 0.3, '#8a6a48', { top: '#b98a55' });
        }
      }
      if (d >= 2 && level > 0) {
        smokeSources.push({ p: at(f, 3.5, -5.5, h + 1.5), kind: 'chimney', index });
        box(f, 3.2, 3.8, -5.8, -5.2, h, h + 1.4, '#5a4a40');
      }
      return h + 1.3 * (1 - cut);
    }

    function stilt(f, tile, index, cut, d) {
      // Kampung house on stilts over the river: kajang walls, attap roof with crossed horns.
      const level = levelShown(tile, index);
      const floor = 2.6 - cut * 0.8;
      const wallH = (2.5 + level * 0.6) * (1 - cut * 0.55);
      const u0 = -TW / 2 + 0.9, u1 = TW / 2 - 0.9;
      const piles = d >= 2 ? [-3.9, -1.3, 1.3, 3.9] : [-3.9, 3.9];
      for (const u of piles) for (const v of d >= 1 ? [-DEPTH + 0.5, -4.4, -2.2, -0.7] : [-DEPTH + 0.5, -0.7]) {
        box(f, u - 0.14, u + 0.14, v - 0.14, v + 0.14, SEA, floor, P.pile);
      }
      box(f, u0 - 0.5, u1 + 0.5, -DEPTH + 0.2, -0.45, floor - 0.25, floor, '#8a6a48', { top: '#a8875c' });
      const wall = ['#d2b07a', '#c49a62', '#dcc08a'][index % 3];
      box(f, u0, u1, -DEPTH + 0.6, -2.4, floor, floor + wallH, wall);
      if (d >= 1) {
        decal(f, -0.7, 0.7, -2.36, floor + 0.05, floor + Math.min(wallH - 0.25, 2.0), shopLit(tile, index) ? P.lit : P.opening, { flat: shopLit(tile, index) ? 1 + env.night * 0.2 : undefined });
        for (const u of [-2.6, 2.6]) {
          const lit = windowLit(index, 1, u);
          decal(f, u - 0.55, u + 0.55, -2.36, floor + 0.8, floor + Math.min(wallH - 0.3, 1.8), lit ? P.lit : '#3a2a22');
          if (d >= 2) {
            decal(f, u - 1.05, u - 0.58, -2.34, floor + 0.8, floor + Math.min(wallH - 0.3, 1.8), '#5f7f5a');
            decal(f, u + 0.58, u + 1.05, -2.34, floor + 0.8, floor + Math.min(wallH - 0.3, 1.8), '#5f7f5a');
          }
        }
        // Low veranda rail and a ladder down to the boardwalk.
        box(f, u0 - 0.3, -1.0, -0.62, -0.47, floor, floor + 0.65, '#a07850');
        box(f, 1.0, u1 + 0.3, -0.62, -0.47, floor, floor + 0.65, '#a07850');
        for (let k = 0; k < 3; k++) box(f, -0.7, 0.7, -0.45 + k * 0.4, -0.15 + k * 0.4, 0, floor * (1 - k / 3) - 0.1, '#8a6a48');
      }
      const roofZ = floor + wallH, roofH = 3.3 * (1 - cut * 0.7);
      gable(f, u0 - 1.0, u1 + 1.0, -DEPTH - 0.2, -1.2, roofZ, roofH, index % 2 ? P.attap : '#7a5a34', wall, { ridge: d >= 2 ? '#4e3a22' : null });
      if (d >= 2 && cut < 0.5) {
        const vm = (-DEPTH - 0.2 - 1.2) / 2;
        for (const u of [u0 - 1.0, u1 + 1.0]) {
          box(f, u - 0.08, u + 0.08, vm - 0.6, vm - 0.45, roofZ + roofH - 0.2, roofZ + roofH + 0.9, '#4e3a22');
          box(f, u - 0.08, u + 0.08, vm + 0.45, vm + 0.6, roofZ + roofH - 0.2, roofZ + roofH + 0.9, '#4e3a22');
        }
      }
      if (d >= 1) counter(f, tile, index, 1.55, 4.08, 0.15, 1.39, d, 0.76);
      if (d >= 1 && index % 2 === 0) smokeSources.push({ p: at(f, -3, -5.5, roofZ + roofH * 0.7), kind: 'kitchen', index });
      return roofZ + roofH;
    }

    function ferryTerminal(f, tile, index, cut, d) {
      const h = 1 - cut * 0.55;
      // Terminal hall with a clock tower.
      box(f, -4.6, 2.2, -DEPTH, -ARCADE, 0, 4.6 * h, '#f3ead6');
      if (d >= 1) for (const u of [-3.8, -1.2, 1.4]) decal(f, u - 0.6, u + 0.6, -ARCADE + 0.04, 0.2, 3.0 * h, P.lit, { flat: 1 });
      hip(f, -4.9, 2.5, -DEPTH - 0.3, -ARCADE + 0.3, 4.6 * h, 1.8 * h, '#3f7a6e', 2);
      box(f, 2.4, 4.8, -5.0, -2.6, 0, 11 * h, '#efe2c4');
      if (d >= 1) {
        decal(f, 2.85, 4.35, -2.56, 8.0 * h, 9.5 * h, '#fffaf0', { flat: 1.1 });
        decal(f, 3.45, 3.75, -2.54, 8.2 * h, 9.3 * h, '#3a2f2a');
      }
      hip(f, 2.2, 5.0, -5.2, -2.4, 11 * h, 2.4 * h, '#b5523e');
      // Ferry gate sits across the arcade, leaving the waterfront walking line open.
      box(f, -4.6, -4.1, -0.8, -0.38, 0, 3.9 * h, '#b8433a');
      box(f, 4.1, 4.6, -0.8, -0.38, 0, 3.9 * h, '#b8433a');
      if (cut < 0.55) box(f, -4.9, 4.9, -0.91, -0.33, 3.9 * h, 4.47 * h, '#b8433a', { top: '#ffd27a' });
      // Pier piles.
      if (d >= 1) for (let v = LANE + 2; v < LANE + 22; v += 3) for (const u of [-1.7, 1.7]) box(f, u - 0.15, u + 0.15, v - 0.15, v + 0.15, SEA, 0.2, P.pile);
      lampPoints.push({ p: at(f, 0, LANE + 21, 1.8), color: '#ffd27a', kind: 'pier', index, size: 1.6 });
      box(f, -0.12, 0.12, LANE + 20.9, LANE + 21.1, -0.2, 1.6, P.woodDark);
      return 13.5 * h;
    }

    // Notice board on the river steps, with a hawker's stall under a striped awning beside it.
    // A staged "awning" penalty bends and tears this awning in the merchant's own colours.
    function noticeKiosk(f, tile, index, cut, d) {
      const h = 1 - cut * 0.55;
      box(f, -4.6, -0.2, -DEPTH + 1, -3.0, 0, 3.0 * h, '#d9c7a0');
      gable(f, -4.9, 0.1, -DEPTH + 0.6, -2.6, 3.0 * h, 1.3, P.roof);
      // The board itself: two posts, a little roof and pinned notices facing the street.
      for (const u of [-4.3, -0.5]) box(f, u - 0.13, u + 0.13, -1.62, -1.36, 0, 3.15 * h, P.woodDark);
      box(f, -4.45, -0.35, -1.6, -1.3, 0.75, 2.95 * h, P.wood);
      box(f, -4.7, -0.1, -2.0, -0.95, 2.95 * h, 3.15 * h, '#7c3326', { top: '#9c4636' });
      if (d >= 1) for (const [u, z, c] of [[-3.6, 1.15, '#fffaf0'], [-2.45, 1.75, '#f6e7bf'], [-1.3, 1.0, '#e8d6a8'], [-1.15, 2.05, '#fffaf0']]) {
        if (z + 0.72 < 2.95 * h) decal(f, u - 0.48, u + 0.48, -1.27, z, z + 0.72, c, { flat: 1.05 });
      }
      // Hawker stall: counter, four poles and an awning sloping to the street.
      const stall = staged(index, 'penalty') && stage.card === 'awning' ? stage.player : null;
      const stripes = stall ? [colorsOf(stall).G, colorsOf(stall).T] : ['#b8433a', '#f3ead6'];
      const ua = 0.6, ub = 4.5;
      box(f, ua + 0.2, ub - 0.2, -1.3, -0.3, 0, 0.92, '#6d4a33', { top: '#c99d63' });
      if (d >= 1) for (const k of [0, 1, 2]) box(f, ua + 0.6 + k * 1.15, ua + 1.1 + k * 1.15, -1.0, -0.6, 0.92, 1.15, ['#e8a83a', '#7a5232', '#3fae6a'][k]);
      awning(f, index, ua, ub, -1.5, 1.3, 2.75 * h, 2.2 * h, stripes, d);
      // Signal mast with bunting at the river steps.
      box(f, -4.85, -4.6, 1.0, 1.25, 0, 7.5 * h, P.woodDark);
      flagPoles.push({ base: at(f, -4.72, 1.12, 7.5 * h), colors: ['#b8433a', '#f4dc8c', '#2f9a96'], kind: 'signal' });
      if (d >= 2) sprite(at(f, -2.4, -1.1, 3.25 * h), 'monsoon', {}, 1.2, { bias: -0.3 });
      return 7.5 * h;
    }

    // A gust loads the front rail first. Once the latch breaks, the loose side
    // pulls a tear through the cloth and carries the separated panel onto the quay.
    function awning(f, index, ua, ub, vb, vf, zb, zf, stripes, d) {
      const storm = staged(index, 'penalty') && stage.card === 'awning';
      const t = storm ? stageT() : 0;
      const gust = span01(t, 0.17, 0.255) * (1 - span01(t, 0.45, 0.57));
      const pull = gust * (0.78 + 0.22 * Math.sin((t - 0.23) * 102));
      const buckle = easeOut(span01(t, 0.31, 0.399));
      const split = span01(t, 0.4, 0.47);
      const loose = easeOut(span01(t, 0.462, 0.56));
      const drop = span01(t, 0.56, 0.71);
      const skid = easeOut(span01(t, 0.7, 0.75));
      const sag = easeOut(span01(t, 0.41, 0.55));
      const sides = d >= 2 || storm ? [5, 3] : [2, 2];
      const rows = storm ? [0, 0.2, 0.38, 0.58, 0.76, 0.91, 1] : [0, 0.5, 1];
      const seam = (ua - 0.14) + (ub - ua + 0.28) * sides[0] / (sides[0] + sides[1]);
      const rod = (a, b, w = 0.18, color = P.woodDark, edge = '#bd9061') => {
        const pa = at(f, ...a), pb = at(f, ...b);
        pushItem(pa.map((value, i) => (value + pb[i]) / 2), () => {
          const q = project(pa), r = project(pb);
          const width = Math.max(1, (q[3] + r[3]) / 2 * w);
          g.save();
          g.lineCap = 'round'; g.lineWidth = width;
          g.strokeStyle = shade(color, 0.97);
          g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(r[0], r[1]); g.stroke();
          if (d > 0) {
            g.strokeStyle = shade(edge, 0.89); g.lineWidth = width * 0.24;
            g.beginPath(); g.moveTo(q[0] - width * 0.17, q[1] - width * 0.14);
            g.lineTo(r[0] - width * 0.17, r[1] - width * 0.14); g.stroke();
          }
          g.restore();
        }, -0.045);
      };
      const left = [ua - pull * 0.04, vf + pull * 0.48, zf + pull * 0.23];
      const right = [ub + pull * 0.38 + buckle * 0.42, vf + pull * 0.72 + buckle * 0.45, zf + pull * 0.3 - buckle * 0.79];
      rod([ua, vb, 0], [ua, vb, zb]);
      rod([ub, vb, 0], [ub, vb, zb]);
      rod([ua, vf, 0], left);
      const knee = [ub + pull * 0.07, vf + pull * 0.15, zf * 0.43];
      rod([ub, vf, 0], knee, 0.21);
      const tip = [mix(right[0], ub + 1.04, sag), mix(right[1], vf + 1.37, sag), mix(right[2], 0.19, sag)];
      const end = [knee[0] + sag * 0.21, knee[1] + sag * 0.42, mix(knee[2], 0.35, sag)];
      rod(end, tip);
      if (buckle > 0) rod(knee, [knee[0] + 0.13, knee[1] + 0.11, knee[2] + 0.12], 0.085, '#d2ae7d');
      const railEnd = [mix(right[0], seam + 0.13, sag), mix(right[1], vf + 0.35, sag), mix(right[2], zf - 0.63, sag)];
      rod(left, railEnd, 0.14, '#5f3b2d');
      if (storm) {
        // The eyelet visibly opens before the front seam parts; its two halves
        // remain on the rail and on the falling end of the support.
        const open = easeOut(span01(t, 0.315, 0.39));
        const collar = [right[0] - sag * 0.55, right[1] - sag * 0.04, right[2] - sag * 0.35];
        const brass = '#b48650', glint = '#ead0a5';
        rod([collar[0] - 0.12, collar[1], collar[2]], [collar[0] + 0.12, collar[1], collar[2]], 0.28, brass, glint);
        rod(collar, [collar[0] + 0.11 + open * 0.19, collar[1] + open * 0.1, collar[2] - 0.12 - open * 0.18], 0.095, brass, glint);
      }
      const tearEdge = (x, depth) => x + split * 0.22 * Math.sin(depth * 39 + 0.8);
      function canvasPoint(x, depth, free, edge) {
        const w = (x - ua + 0.14) / (ub - ua + 0.28);
        const rip = split > 0 ? span01(depth, 1 - split * 1.18, 1.12 - split * 1.18) : 0;
        const strain = Math.sin(depth * Math.PI);
        const flap = pull * strain * (0.43 * Math.sin(w * 7.0 - t * 117) + 0.63);
        const seamDrag = sag * depth * w ** 2 * (free ? -0.28 : 1);
        const p = [
          (edge ? tearEdge(x, depth) : x) + depth * w * (pull * 0.38 + buckle * 0.39) + rip * (free ? 0.31 : -0.15),
          mix(vb, vf + pull * (0.48 + 0.22 * w), depth) + seamDrag * 0.22,
          mix(zb, zf + pull * (0.23 + 0.07 * w) - buckle * 0.62 * w, depth) + flap - seamDrag * 0.68
        ];
        if (!free || loose <= 0) return at(f, ...p);
        const carryX = (1 - drop) * loose * 1.06 + drop * 0.79;
        const carryY = loose * 0.86 + drop * 2.37 + skid * 0.37;
        const curl = w * loose * (1 - drop) * Math.sin((depth - t) * 14) * 0.77;
        const lift = Math.sin(loose * Math.PI * 0.63) * (1 - drop) * 1.28;
        const groundedY = vf + 1.38 + depth * 0.95 + skid * 0.37;
        return at(f,
          p[0] + carryX + curl * 0.27,
          mix(p[1] + carryY, groundedY, drop),
          mix(p[2] + lift + curl, 0.085 + 0.17 * Math.abs(Math.sin(depth * 12 - w * 2.7)), drop ** 2)
        );
      }
      for (const [section, count] of sides.entries()) {
        const free = section === 1;
        const start = free ? seam : ua - 0.14;
        const end = free ? ub + 0.14 : seam;
        for (let i = 0; i < count; i++) {
          const x0 = mix(start, end, i / count), x1 = mix(start, end, (i + 1) / count);
          const seam0 = free && i === 0, seam1 = !free && i === count - 1;
          const color = stripes[(i + (free ? sides[0] : 0)) % 2];
          for (let j = 1; j < rows.length; j++) {
            const a = rows[j - 1], b = rows[j];
            const points = [canvasPoint(x0, a, free, seam0), canvasPoint(x1, a, free, seam1),
              canvasPoint(x1, b, free, seam1), canvasPoint(x0, b, free, seam0)];
            const facet = storm ? 0.94 + Math.cos(j * 1.36 + i * 0.42) * (0.055 + pull * 0.05) : 1 - j * 0.045;
            sheet(points, color, facet, -0.07);
          }
          const p = canvasPoint(x0, 1, free, seam0), q = canvasPoint(x1, 1, free, seam1);
          const hem = mix(0.29, 0.045, free ? drop : 0);
          sheet([p, q, [q[0] + f.ix * 0.06, q[1] + f.iy * 0.06, Math.max(0.055, q[2] - hem)],
            [p[0] + f.ix * 0.06, p[1] + f.iy * 0.06, Math.max(0.055, p[2] - hem)]], color, 0.79, -0.1);
        }
      }
      if (split > 0) {
        // Fine pale fibers on both edges make the tear readable at the full stage scale.
        const a = 1 - split;
        for (let row = 1; row <= 6; row++) {
          const depth = row / 7;
          if (depth < a) continue;
          for (const free of [false, true]) {
            const root = canvasPoint(seam, depth, free, true);
            const tip = canvasPoint(seam + (free ? -1 : 1) * (0.08 + hash(row, 7) * 0.14), depth + 0.025, free, true);
            sheet([root, tip, [root[0], root[1], root[2] + 0.036]], '#e9d3b1', 0.92, -0.11);
          }
        }
      }
    }

    function pavilion(f, tile, index, cut, d) {
      const h = 1 - cut * 0.5;
      const posts = d >= 1 ? [-3.4, 0, 3.4] : [-3.4, 3.4];
      for (const u of posts) for (const v of [-6.4, -2.2]) box(f, u - 0.18, u + 0.18, v - 0.18, v + 0.18, 0, 2.6 * h, P.woodDark);
      box(f, -3.8, 3.8, -6.8, -1.8, 0.7, 1.0, P.wood, { top: '#b98a55' });
      gable(f, -4.6, 4.6, -7.4, -1.2, 2.6 * h, 3.0 * h, P.attap, '#c9a46a', { ridge: '#5a4328' });
      // Palm by the pavilion.
      palm(at(f, 3.6, 0.6), 7.5, index);
      return 6.0 * h;
    }

    function customs(f, tile, index, cut, d) {
      if (tile.drain) {
        box(f, -4.4, -0.6, -DEPTH + 1, -2.0, 0, 2.8 - cut, '#a8b5a6');
        gable(f, -4.7, -0.3, -DEPTH + 0.6, -1.6, 2.8 - cut, 1.2, '#5f6f73');
        box(f, 1, 4.4, -4.0, -2.4, 0, 1.0, P.wood, { top: '#9a7a52' });
        if (d >= 2) for (const u of [1.6, 2.6, 3.6]) box(f, u - 0.3, u + 0.3, -3.6, -3.0, 1.0, 1.6, '#6f7680');
        return 4.5;
      }
      const top = shophouse(f, tile, index, cut, d, 'civic');
      box(f, 4.2, 4.42, 1.4, 1.62, 0, 7.4 * (1 - cut * 0.5), P.woodDark);
      flagPoles.push({ base: at(f, 4.31, 1.51, 7.4 * (1 - cut * 0.5)), colors: ['#2f4f8f', '#f6e7bf'], kind: 'civic' });
      return top;
    }

    function dockShed(f, tile, index, cut, d) {
      box(f, -4.4, 4.4, -DEPTH + 1.5, -2.0, 0, 3.0 - cut, '#7f8a8c');
      gable(f, -4.6, 4.6, -DEPTH + 1.2, -1.6, 3.0 - cut, 1.0, P.zinc);
      if (d >= 1) for (let v = LANE + 2; v < LANE + 12; v += 3) for (const u of [-1.7, 1.7]) box(f, u - 0.15, u + 0.15, v - 0.15, v + 0.15, SEA, 0.2, P.pile);
      box(f, 2.4, 3.6, 1.6, 2.8, 0, 1.0, '#8a6a48', { top: '#b98a55' });
      lampPoints.push({ p: at(f, 1.4, LANE + 11.5, 1.6), color: '#ffd27a', kind: 'pier', index, size: 1.3 });
      return 4.2;
    }

    function palm(base, height, seed) {
      const lean = (hash(seed, 7) - 0.5) * 1.6;
      const top = [base[0] + lean, base[1] + lean * 0.4, height];
      const mid = [(base[0] + top[0]) / 2 + 0.25, (base[1] + top[1]) / 2, height / 2];
      pushItem([base[0], base[1], height * 0.5], () => {
        const a = project(base), m = project(mid), t = project(top);
        g.strokeStyle = shade(P.trunk, 1);
        g.lineWidth = Math.max(1, a[3] * 0.38);
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0], m[1], t[0], t[1]); g.stroke();
        const s = t[3];
        for (let k = 0; k < 7; k++) {
          const ang = k / 7 * TAU + seed;
          const ex = t[0] + Math.cos(ang) * 3.2 * s, ey = t[1] + Math.sin(ang) * 1.3 * s + 1.4 * s;
          const cx = t[0] + Math.cos(ang) * 1.8 * s, cy = t[1] - 0.9 * s + Math.sin(ang) * 0.5 * s;
          g.strokeStyle = shade(k % 2 ? P.leaf : P.leafDark, 1);
          g.lineWidth = Math.max(1, s * 0.5);
          g.beginPath(); g.moveTo(t[0], t[1]); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
        }
        g.lineCap = 'butt';
        g.lineWidth = 0.6;
      });
    }

    const flagPoles = [];

    // ---- district landmarks ----------------------------------------------------------------
    // One hero structure per district so each street reads from across the bay. Anything tall
    // stands behind the street line (v < 0) or out over the water; nothing hangs over the
    // five-foot way where pieces stand, so landmarks never hide a piece or the target shop.
    // A frame standing across the street at (u, v) of f, its +i facing back along the street
    // (flip: forward along it), so panels on it read correctly from that side.
    function crossFrame(f, u, v, flip) {
      const [x, y] = at(f, u, v, 0);
      return headingFrame(x, y, Math.atan2(f.ty, f.tx) + (flip ? -Math.PI / 2 : Math.PI / 2));
    }

    function polyline(points, color, width, bias = 0) {
      pushItem(points[Math.floor(points.length / 2)], () => {
        const s = points.map(project);
        g.strokeStyle = shade(color, 1);
        g.lineWidth = Math.max(0.7, s[0][3] * width);
        g.beginPath();
        s.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.stroke();
        g.lineWidth = 0.6;
      }, bias);
    }

    // Long batik lengths draped from a bamboo rack on the roof terrace down the upper facade.
    function batikDrying(f, index, top, h1, cut, d) {
      const z1 = top + 1.5 * (1 - cut), z0 = Math.max(h1 + 1.1, z1 - 5.2);
      const cloths = [['#2f4f8f', '#f6e7bf'], ['#8a3b2a', '#f2c38b'], ['#1f6a5a', '#f4dc8c'], ['#5a2f6a', '#e8c25a'], ['#c2571a', '#2f2a4a']];
      for (const u of [-4.3, 4.3]) box(f, u - 0.08, u + 0.08, -2.9, -2.74, h1, z1 + 0.2, '#c9a46a');
      polyline([at(f, -4.5, -2.6, z1), at(f, 4.5, -2.6, z1)], '#b18a52', 0.12, -0.3);
      const n = d >= 2 ? 5 : 3;
      for (let k = 0; k < n; k++) {
        const u = mix(-3.4, 3.4, n === 1 ? 0.5 : k / (n - 1));
        const sway = (k % 2) * 0.05;
        const [a, b] = cloths[(k + index) % cloths.length];
        const len = z1 - z0 - (k % 2) * 0.8;
        facePanel(f, u - 0.6, u + 0.6, -2.55 + sway, z1 - len, z1, (g, W, H, flat, px) => {
          g.fillStyle = shade(a, flat);
          g.fillRect(0, 0, W, H);
          if (px < 10) return;
          // Canting motifs: rows of lozenges and dots in the second colour, a border at each end.
          g.fillStyle = shade(b, flat);
          g.fillRect(0, 0, W, H * 0.04); g.fillRect(0, H * 0.96, W, H * 0.04);
          const step = W * 0.34;
          for (let y = step * 0.8; y < H - step * 0.5; y += step) for (let x = step * ((y / step) % 2 ? 0.5 : 0); x < W; x += step) {
            g.beginPath();
            g.moveTo(x, y - step * 0.32); g.lineTo(x + step * 0.22, y); g.lineTo(x, y + step * 0.32); g.lineTo(x - step * 0.22, y);
            g.closePath(); g.fill();
          }
        }, { bias: -0.16, flat: lightOf(f.ix, f.iy, 0) * 1.04 });
      }
      // Indigo and soga dye vats on the side yard.
      if (d >= 1) for (const [u, c] of [[-4.0, '#22365e'], [-3.1, '#6a3a1e']]) {
        box(f, u - 0.36, u + 0.36, -0.5, 0.2, 0, 0.62, '#6b5034', { top: c });
      }
    }

    // A frame loom in the arcade, gold weft on a crimson warp.
    function loom(f, u, v, d) {
      const w = 1.3, h = 1.7;
      for (const du of [-w / 2, w / 2]) for (const dv of [-0.5, 0.5]) box(f, u + du - 0.05, u + du + 0.05, v + dv - 0.05, v + dv + 0.05, 0, h, P.woodDark);
      box(f, u - w / 2, u + w / 2, v - 0.55, v + 0.55, h - 0.08, h + 0.05, P.wood);
      box(f, u - w / 2 + 0.1, u + w / 2 - 0.1, v + 0.4, v + 0.55, 0.55, 0.65, P.wood);
      sheet([at(f, u - 0.5, v - 0.45, h - 0.1), at(f, u + 0.5, v - 0.45, h - 0.1), at(f, u + 0.5, v + 0.45, 0.62), at(f, u - 0.5, v + 0.45, 0.62)], '#7a1e3a', 1.05, -0.04);
      if (d >= 2) for (let k = 0; k < 4; k++) {
        const z = mix(0.75, h - 0.25, k / 3), vv = mix(v + 0.42, v - 0.42, k / 3);
        polyline([at(f, u - 0.48, vv, z), at(f, u + 0.48, vv, z)], '#ffd56b', 0.06, -0.06);
      }
    }

    // Terengganu roof: crossed gable horns (silang gunting) and a long songket banner.
    function songketHouse(f, index, top, h1, cut, d) {
      const vm = (-DEPTH - 0.3 + -2.75) / 2;
      const peak = top;
      for (const u of [-TW / 2 + 0.05, TW / 2 - 0.05]) {
        polyline([at(f, u, vm - 0.2, peak - 0.2), at(f, u, vm + 0.9, peak + 1.1)], '#4a311f', 0.16, -0.32);
        polyline([at(f, u, vm + 0.2, peak - 0.2), at(f, u, vm - 0.9, peak + 1.1)], '#4a311f', 0.16, -0.32);
      }
      if (d < 1 || cut > 0.6) return;
      for (const u of [-3.8, 3.8]) facePanel(f, u - 0.55, u + 0.55, -2.6, h1 + 0.95, h1 + 4.2 * (1 - cut), (g, W, H, flat, px) => {
        g.fillStyle = shade('#7a1e3a', flat); g.fillRect(0, 0, W, H);
        if (px < 10) return;
        g.strokeStyle = shade('#ffd56b', flat * 1.12); g.lineWidth = W * 0.05;
        g.strokeRect(W * 0.08, W * 0.08, W * 0.84, H - W * 0.16);
        g.fillStyle = shade('#ffd56b', flat * 1.12);
        for (let y = W * 0.45; y < H - W * 0.3; y += W * 0.55) {
          g.beginPath(); g.moveTo(W / 2, y - W * 0.22); g.lineTo(W * 0.74, y); g.lineTo(W / 2, y + W * 0.22); g.lineTo(W * 0.26, y); g.closePath(); g.fill();
        }
        g.fillRect(0, H - W * 0.18, W, W * 0.06);
      }, { bias: -0.16 });
    }

    // Stacked bamboo steamers by the door with a column of steam.
    function steamers(f, index, u, v, d) {
      box(f, u - 0.75, u + 0.75, v - 0.6, v + 0.6, 0, 0.7, '#5a4a40', { top: '#2f2622' });
      for (let k = 0; k < (d >= 2 ? 5 : 3); k++) {
        box(f, u - 0.55, u + 0.55, v - 0.5, v + 0.5, 0.7 + k * 0.3, 0.97 + k * 0.3, k % 2 ? '#c9a46a' : '#b8925a', { top: '#d8b47a' });
      }
      smokeSources.push({ p: at(f, u, v, 2.4), kind: 'kitchen', index });
      if (d >= 1) lampPoints.push({ p: at(f, u, v + 0.6, 0.4), color: '#ff8a3a', kind: 'window', index, size: 0.6 });
    }

    // Tin smelter: tall brick stack behind the works, a glowing furnace mouth at its foot.
    function smelter(f, index, cut, d) {
      const h = 13 * (1 - cut * 0.5);
      box(f, 1.6, 3.4, -7.6, -5.8, 0, h, '#8a4a36');
      if (d >= 1) for (let z = 1.6; z < h - 0.5; z += 2.2) box(f, 1.52, 3.48, -7.68, -5.72, z, z + 0.22, '#6e3a2c');
      box(f, 1.4, 3.6, -7.8, -5.6, h, h + 0.4, '#5a2e24');
      smokeSources.push({ p: at(f, 2.5, -6.7, h + 0.6), kind: 'chimney', index });
      box(f, -1.6, 1.6, -2.9, -0.9, 0, 1.6, '#6e5a4c', { top: '#5a4a40' });
      decal(f, -0.7, 0.7, -0.88, 0.15, 1.1, '#ff8a3a', { flat: 1.25 + env.night * 0.3 });
      lampPoints.push({ p: at(f, 0, -0.5, 0.7), color: '#ff7a2a', kind: 'window', index, size: 1.2 });
      if (d >= 2) for (let k = 0; k < 4; k++) box(f, 2.2 + (k % 2) * 0.5, 2.6 + (k % 2) * 0.5, -0.4 + Math.floor(k / 2) * 0.45, -0.05 + Math.floor(k / 2) * 0.45, 0, 0.2 + (k > 1 ? 0.2 : 0), '#cfd6da', { top: '#e4e9ec' });
    }

    // Palong: a long timber sluice on trestles, the tin-washing chute of the old mines.
    function palong(f, index, cut, d) {
      const z0 = 0.8, z1 = 4.2 * (1 - cut * 0.5);
      const pts = [];
      for (let k = 0; k <= 4; k++) {
        const u = mix(-4.4, 4.4, k / 4), z = mix(z1, z0, k / 4);
        box(f, u - 0.08, u + 0.08, -1.5, -1.36, 0, z, P.woodDark);
        box(f, u - 0.08, u + 0.08, -0.6, -0.46, 0, z, P.woodDark);
        pts.push([u, z]);
      }
      for (let k = 0; k < 4; k++) {
        const [ua, za] = pts[k], [ub, zb] = pts[k + 1];
        sheet([at(f, ua, -1.5, za), at(f, ub, -1.5, zb), at(f, ub, -0.46, zb), at(f, ua, -0.46, za)], '#9a7a52', 1.0, -0.05);
        if (d >= 2) sheet([at(f, ua, -1.3, za + 0.05), at(f, ub, -1.3, zb + 0.05), at(f, ub, -0.66, zb + 0.05), at(f, ua, -0.66, za + 0.05)], '#7fb8c4', 1.05, -0.06);
      }
    }

    // Pepper drying mats on the apron, black and white corns raked in rows.
    function pepperMats(f, index, d) {
      for (const [u0, u1, c] of [[-4.3, -1.6, '#2b211c'], [-1.3, 1.4, '#e8dcc0'], [1.7, 4.3, '#3a2a22']]) {
        box(f, u0, u1, -0.4, 1.5, 0, 0.06, '#b99a62', { top: c });
        if (d >= 2) for (let k = 1; k < 4; k++) polyline([at(f, u0 + 0.2, mix(-0.4, 1.5, k / 4), 0.08), at(f, u1 - 0.2, mix(-0.4, 1.5, k / 4), 0.08)], c === '#e8dcc0' ? '#c9b892' : '#5a4636', 0.05, -0.02);
      }
    }

    // Timber derrick at the quay edge, boom out over the water with a sack on the hook.
    function derrick(f, index, cut, d) {
      const h = 9 * (1 - cut * 0.4);
      const base = [3.9, LANE - 0.4];
      box(f, base[0] - 0.3, base[0] + 0.3, base[1] - 0.3, base[1] + 0.3, 0, h, P.woodDark);
      box(f, base[0] - 0.7, base[0] + 0.7, base[1] - 0.7, base[1] + 0.7, 0, 0.5, '#6d6455');
      const tip = at(f, base[0] - 1.2, LANE + 4.2, h - 1.4);
      polyline([at(f, base[0], base[1], 1.2), tip], '#5a3b26', 0.2, -0.04);
      polyline([at(f, base[0], base[1], h), tip], '#3a2a22', 0.05, -0.04);
      const hook = [tip[0], tip[1], tip[2] - 3.2];
      polyline([tip, hook], '#3a2a22', 0.04, -0.04);
      if (d >= 1) pushItem(hook, () => {
        const p = project(hook);
        const s = p[3];
        g.fillStyle = shade('#c9a46a', 1);
        g.beginPath(); g.ellipse(p[0], p[1] + s * 0.5, s * 0.55, s * 0.7, 0, 0, TAU); g.fill();
        g.fillStyle = shade('#8a6a48', 1);
        g.fillRect(p[0] - s * 0.2, p[1] - s * 0.1, s * 0.4, s * 0.2);
      });
    }

    // Kelong fish trap out on the river and a painted perahu at the house ladder.
    function kampungWater(f, index, d) {
      const v0 = LANE + 5, v1 = LANE + 10;
      for (const u of [-3, -1, 1, 3]) for (const v of [v0, v1]) box(f, u - 0.1, u + 0.1, v - 0.1, v + 0.1, SEA, 2.0, P.pile);
      box(f, -3.2, 3.2, v0 - 0.2, v1 + 0.2, 1.7, 1.86, '#8a6a48', { top: '#a8875c' });
      gable(f, -1.4, 1.4, v0 + 1.2, v0 + 3.6, 1.86, 1.4, P.attap, '#c49a62');
      if (d >= 1) for (const u of [-3, 3]) polyline([at(f, u, v0, 1.8), at(f, u * 1.6, v0 - 3, SEA + 0.2)], '#3a2a22', 0.04, -0.02);
      // Perahu with a painted bow, moored by the boardwalk.
      const hull = [at(f, -3.8, LANE + 1.8, SEA + 0.1), at(f, 2.8, LANE + 1.8, SEA + 0.1), at(f, 3.8, LANE + 2.4, SEA + 0.9), at(f, 2.8, LANE + 3.0, SEA + 0.6), at(f, -3.8, LANE + 3.0, SEA + 0.6), at(f, -4.6, LANE + 2.4, SEA + 1.0)];
      sheet(hull, '#2f6f8f', 1.0, 0.02);
      sheet([at(f, -3.8, LANE + 1.8, SEA + 0.6), at(f, 2.8, LANE + 1.8, SEA + 0.6), at(f, 2.8, LANE + 3.0, SEA + 0.6), at(f, -3.8, LANE + 3.0, SEA + 0.6)], '#8a6a48', 0.95, 0.01);
      if (d >= 2) {
        polyline([at(f, -4.5, LANE + 2.4, SEA + 1.0), at(f, 3.7, LANE + 2.4, SEA + 0.9)], '#f4dc8c', 0.08, 0.0);
        polyline([at(f, -4.6, LANE + 2.4, SEA + 1.0), at(f, -4.9, LANE + 2.4, SEA + 1.7)], '#b8433a', 0.12, 0.0);
      }
    }

    // Night-market gateway at the head of the lane: two red posts and a lit name board,
    // high enough for every piece to walk under it.
    function marketGate(f, index, cut, d) {
      const h = 6.4 * (1 - cut * 0.4);
      const u = -TW / 2 + 0.25;
      for (const v of [-2.9, LANE - 0.7]) box(f, u - 0.22, u + 0.22, v - 0.22, v + 0.22, 0, h, '#b8433a', { top: '#7c2630' });
      const mid = (-2.9 + LANE - 0.7) / 2;
      // The board faces the bay along the lane; seen in profile it is a thin beam.
      box(f, u - 0.16, u + 0.16, -3.3, LANE - 0.3, h - 0.2, h + 0.15, '#7c2630', { top: '#ffd27a' });
      if (d >= 1) for (const flip of [false, true]) facePanel(crossFrame(f, u, mid, flip), -2.6, 2.6, 0.2, h - 1.25, h - 0.25, (g, W, H, flat, px) => {
        g.fillStyle = shade('#2b1d18', flat); g.fillRect(0, 0, W, H);
        g.strokeStyle = shade('#ffd27a', flat * 1.1); g.lineWidth = H * 0.08; g.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H - H * 0.16);
        if (px < 8) return;
        g.fillStyle = shade('#ffe2a0', flat * (1.1 + env.night * 0.3));
        g.font = `900 ${H * 0.58}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('巴刹夜市', W / 2, H * 0.54);
      }, { bias: -0.3, flat: 1.05 + env.night * 0.25 });
      for (const v of [-2.9, LANE - 0.7]) lampPoints.push({ p: at(f, u, v, h - 0.6), color: '#ffb347', kind: 'lantern', index, size: 1.0 });
    }

    // A string of paper lanterns across a night-market stall row.
    function lanternString(f, index, cut, d) {
      const z = 3.9 * (1 - cut * 0.4), v = -3.0;
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const u = mix(-TW / 2, TW / 2, k / 10);
        pts.push(at(f, u, v, z - Math.sin(Math.PI * k / 10) * 0.55));
      }
      polyline(pts, '#3a2a22', 0.03, -0.2);
      for (let k = 1; k < 10; k += 2) {
        const p = pts[k];
        const color = k % 4 === 1 ? '#e8452f' : '#f4a43a';
        pushItem(p, () => {
          const s = project(p);
          const r = s[3] * 0.32;
          g.fillStyle = shade(color, 1.05 + env.night * 0.35);
          g.beginPath(); g.ellipse(s[0], s[1] + r * 1.2, r, r * 1.25, 0, 0, TAU); g.fill();
          g.fillStyle = shade('#5a1f1c', 1);
          g.fillRect(s[0] - r * 0.6, s[1] - r * 0.15, r * 1.2, r * 0.3);
        }, -0.22);
        lampPoints.push({ p: [p[0], p[1], p[2] - 0.4], color: '#ffad5a', kind: 'lantern', index, size: 0.55 });
      }
    }

    // Coffee roaster's blade sign: a tall vertical board on the arcade column.
    function bladeSign(f, index, h1, top, cut, d, text) {
      const z0 = h1 + 0.95, z1 = Math.min(top - 0.3, z0 + 3.2);
      if (z1 - z0 < 1 || cut > 0.5) return;
      const front = mix(-3.05, -0.3, overhang(cut));
      box(f, -TW / 2 + 0.35, -TW / 2 + 0.55, front + 0.05, front + 1.55, z0 - 0.04, z1 + 0.04, '#2b1d18');
      if (d >= 1) for (const flip of [false, true]) facePanel(crossFrame(f, -TW / 2 + 0.45, front + 0.8, flip), -0.7, 0.7, 0.11, z0, z1, (g, W, H, flat, px) => {
        g.fillStyle = shade('#2b1d18', flat); g.fillRect(0, 0, W, H);
        g.strokeStyle = shade('#c59a4c', flat); g.lineWidth = W * 0.06; g.strokeRect(W * 0.08, W * 0.08, W * 0.84, H - W * 0.16);
        if (px < 16) return;
        g.fillStyle = shade('#ffe2a0', flat * (1.05 + env.night * 0.35));
        g.font = `900 ${W * 0.62}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        [...text].forEach((ch, i) => g.fillText(ch, W / 2, H * (i + 0.5) / text.length));
      }, { bias: -0.2 });
      lampPoints.push({ p: at(f, -TW / 2 + 0.45, front + 0.9, (z0 + z1) / 2), color: '#ffc46b', kind: 'window', index, size: 0.8 });
    }

    function landmark(f, tile, index, cut, d, top) {
      const name = tile.name || '';
      const h1 = 3.0 - cut * 1.48;
      if (/青瓦骑楼/.test(name)) bladeSign(f, index, h1, top, cut, d, '咖啡');
      else if (/白咖啡焙房/.test(name)) bladeSign(f, index, h1, top, cut, d, '焙房');
      else if (/晾布长廊/.test(name)) batikDrying(f, index, top - 1.65 * (1 - cut), h1, cut, d);
      else if (/金线织机/.test(name) && d >= 1) loom(f, -2.9, 0.3, d);
      else if (/宋吉锦庄/.test(name)) songketHouse(f, index, top, h1, cut, d);
      else if (/九层糕坊/.test(name) && d >= 1) steamers(f, index, -3.4, 0.4, d);
      else if (/锡锭熔炉/.test(name)) smelter(f, index, cut, d);
      else if (/琉琅洗锡棚/.test(name)) palong(f, index, cut, d);
      else if (/白胡椒晒场/.test(name) && d >= 1) pepperMats(f, index, d);
      else if (/拼舱货栈/.test(name)) derrick(f, index, cut, d);
      else if (/藤席长屋/.test(name) && d >= 1) kampungWater(f, index, d);
      if (styleOf(districtOf(index)) === 'stalls' && tile.type === 'property') {
        lanternString(f, index, cut, d);
        if (index === 0 || districtOf(index - 1) !== districtOf(index)) marketGate(f, index, cut, d);
      }
    }

    function buildTradeDesk(f, tile, index) {
      const { u, v, top, block } = tradeDesk;
      for (const x of [u - 1.0, u + 1.4]) for (const y of [v - 0.47, v + 0.45]) {
        box(f, x - 0.09, x + 0.09, y - 0.09, y + 0.09, 0, top - 0.1, '#533327');
      }
      box(f, u - 1.15, u + 1.55, v - 0.58, v + 0.56, top - 0.23, top, '#795038', { top: '#c99a65' });
      box(f, u - 0.53, u + 0.53, v - 0.38, v + 0.28, top, block, '#502d22', { top: '#975e3d' });
      const page = (x, y, z = top + 0.02) => at(f, u + x, v + y, z);
      sheet([page(0.66, -0.4), page(1.35, -0.43), page(1.41, 0.25), page(0.72, 0.28)], '#ecdcba', 1.02, -0.18);
      for (const y of [-0.22, -0.08, 0.06]) {
        sheet([page(0.79, y, top + 0.025), page(1.25, y, top + 0.025), page(1.25, y + 0.025, top + 0.025), page(0.79, y + 0.025, top + 0.025)], '#a28a69', 1, -0.2);
      }
      const owner = ownerShown(tile, index);
      signboard(f, u - 1.03, u + 1.43, v + 0.57, top - 0.28, top - 0.04, tile.name, owner, purchaseLamp(index, 2), { minPx: 2, stamp: stampShown(index) });
    }

    function buildTile(index) {
      const f = layout.frames[index];
      const tile = tilesNow()[index] || {};
      const centre = project(at(f, 0, -3, 2));
      if (!onScreen(centre, Math.max(80, tilePixels(f) * 1.6))) {
        tileTop[index] = 6;
        return;
      }
      const cut = cutaway(f);
      const d = Math.max(detailFor(f), index === turnRoute?.to || index === selected ? 1 : 0);
      const style = styleOf(districtOf(index));
      let top;
      if (tile.type === 'start') top = ferryTerminal(f, tile, index, cut, d);
      else if (tile.type === 'event') top = noticeKiosk(f, tile, index, cut, d);
      else if (isDock(tile, index)) top = dockShed(f, tile, index, cut, d);
      else if (tile.type === 'rest') top = pavilion(f, tile, index, cut, d);
      else if (tile.type === 'fee') top = customs(f, tile, index, cut, d);
      else if (tile.type !== 'property') top = noticeKiosk(f, tile, index, cut, d);
      else if (style === 'stalls') top = stalls(f, tile, index, cut, d);
      else if (style === 'godown') top = godown(f, tile, index, cut, d);
      else if (style === 'stilt') top = stilt(f, tile, index, cut, d);
      else if (style === 'workshop') top = workshop(f, tile, index, cut, d);
      else top = shophouse(f, tile, index, cut, d, style);
      if (tile.type === 'property') landmark(f, tile, index, cut, d, top);
      if (staged(index, 'buy')) buildTradeDesk(f, tile, index);
      tileTop[index] = Math.max(top, /锡锭熔炉/.test(tile.name || '') ? 13.4 * (1 - cut * 0.5) : /拼舱货栈/.test(tile.name || '') ? 9 : 0);
      // Quay lamp every other tile; a mooring post on the rest.
      if (d >= 1 && index % 2 === 0) {
        box(f, -TW / 2 + 0.3, -TW / 2 + 0.5, LANE - 0.6, LANE - 0.4, 0, 3.0, '#2f3a3a');
        lampPoints.push({ p: at(f, -TW / 2 + 0.4, LANE - 0.5, 3.1), color: '#ffd27a', kind: 'quay', index, size: 1.2, n: [f.ix, f.iy] });
      } else if (d >= 2) {
        box(f, -4.45, -3.97, LANE - 0.5, LANE - 0.2, 0, 0.6, '#3a3a3a');
      }
    }

    // Vertices between districts: coconut palms and a lamp.
    function buildCorners() {
      const L = layout;
      for (let side = 0; side < SIDES; side++) {
        const [x, y] = vertex(side, 1, L.apo + DEPTH + 2);
        const p = project([x, y, 0]);
        if (!onScreen(p, 60)) continue;
        palm([x, y, 0], 8 + hash(side) * 3, side * 3.1);
        const [x2, y2] = vertex(side, 1, L.outer - 1.2);
        palm([x2 + 1.5 * Math.cos(side), y2 + 1.5 * Math.sin(side), 0], 6.5 + hash(side, 2) * 2, side * 1.7 + 1);
        const [qx, qy] = vertex(side, 1, L.quay + 1.0);
        const f = headingFrame(qx, qy, 0);
        box(f, -0.15, 0.15, -0.15, 0.15, 0, 3.6, '#2f3a3a');
        const r = Math.hypot(qx, qy) || 1;
        lampPoints.push({ p: [qx, qy, 3.7], color: '#ffe2a0', kind: 'quay', index: -1, size: 1.5, n: [-qx / r, -qy / r] });
      }
    }

    // The landmark on the bay's axis: a striped lighthouse on a rocky islet.
    const islet = { r: 10 };
    function buildLandmark() {
      const f = headingFrame(0, 0, 0);
      const ring = (r0, z0, z1, color, sides = 10) => {
        // Polygonal drum made of narrow boxes.
        for (let k = 0; k < sides; k++) {
          const a = k / sides * TAU;
          const fr = headingFrame(Math.cos(a) * r0 * 0.88, Math.sin(a) * r0 * 0.88, a + Math.PI / 2);
          const w = r0 * Math.sin(Math.PI / sides) * 1.05;
          box(fr, -w, w, -r0 * 0.22, r0 * 0.12, z0, z1, color, { top: color });
        }
      };
      ring(islet.r, SEA, 0.2, '#6d6455');
      ring(islet.r * 0.72, 0.2, 0.9, '#8a7f6a');
      // Sand and rocks.
      box(f, -6, -3.5, 2.5, 5, 0.2, 0.7, '#7a7062');
      box(f, 3, 5.5, -5.5, -3, 0.2, 0.9, '#6d6455');
      // Tower: stacked tapering drums, red and white bands.
      const bands = [[0.9, 3.4, '#f3ead6', 2.6], [3.4, 6.0, '#b8433a', 2.35], [6.0, 8.6, '#f3ead6', 2.1], [8.6, 11.2, '#b8433a', 1.9], [11.2, 13.4, '#f3ead6', 1.7]];
      for (const [z0, z1, color, r] of bands) box(f, -r, r, -r, r, z0, z1, color);
      box(f, -2.4, 2.4, -2.4, 2.4, 13.4, 13.8, '#2f3a3a');
      box(f, -1.3, 1.3, -1.3, 1.3, 13.8, 15.6, '#ffe7a8', { top: '#ffe7a8' });
      hip(f, -1.7, 1.7, -1.7, 1.7, 15.6, 1.8, '#7c2630');
      // Keeper's cottage and a little jetty facing the ferry terminal.
      const ff = layout.frames[0];
      const dir = Math.atan2(ff.cy, ff.cx);
      const jf = headingFrame(Math.cos(dir) * 6, Math.sin(dir) * 6, dir);
      box(jf, -2.2, 2.2, -2.6, 1.6, 0.9, 3.0, '#e8dcc0');
      gable(jf, -2.5, 2.5, -2.9, 1.9, 3.0, 1.3, P.roof);
      box(jf, 3.5, 10, -0.8, 0.8, -0.3, 0.1, '#9a7a52');
      palm([-5, 3, 0.8], 7, 11);
      palm([4.5, 4.5, 0.8], 6, 5);
      lampPoints.push({ p: [0, 0, 14.7], color: '#fff1c0', kind: 'beacon', index: -2, size: 3.2 });
    }

    function buildSolidLayer() {
      g = solidCtx;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, view.w, view.h);
      g.lineWidth = 0.6;
      g.lineJoin = 'round';
      items = [];
      smokeSources.length = 0;
      lampPoints.length = 0;
      flagPoles.length = 0;
      for (let index = 0; index < layout.count; index++) buildTile(index);
      buildCorners();
      items.sort((a, b) => b.depth - a.depth);
      for (const item of items) { haze = hazeFor(item.depth); item.draw(); }
      haze = 0;
      items = [];
      g = context;
    }

    // ---- live layer: water, boats, smoke, lights ------------------------------------------
    // Ferry and sampan routes. Each returns {x, y, a} for ambient seconds t.
    function routes() {
      const L = layout;
      const q = L.quay;
      const f0 = L.frames[0];
      const term = [f0.cx + f0.ix * (LANE + 20) + f0.tx * 7, f0.cy + f0.iy * (LANE + 20) + f0.ty * 7];
      const across = [-term[0] * 0.78, -term[1] * 0.78];
      const rainSlow = 1 - env.rain * 0.35;
      return [
        { kind: 'ferry', len: 9, wid: 3.2, color: '#e9e2cf', trim: '#2f6f8f', period: 64, pingpong: [term, across], bend: 46, phase: 0.05, slow: rainSlow },
        { kind: 'sampan', len: 5, wid: 1.6, color: '#8a5a32', trim: '#c9a46a', period: 46, pingpong: [[Math.cos(2.2) * (q - 10), Math.sin(2.2) * (q - 10)], [Math.cos(5.4) * (q - 12), Math.sin(5.4) * (q - 12)]], bend: -44, phase: 0.4, slow: rainSlow },
        { kind: 'bumboat', len: 6.5, wid: 2.2, color: '#b8433a', trim: '#f4dc8c', period: 120, circle: q * 0.62, phase: 0.2, slow: rainSlow },
        { kind: 'sampan', len: 4.6, wid: 1.5, color: '#6b4630', trim: '#e8a83a', period: 150, circle: q * 0.4, dir: -1, phase: 0.7, slow: rainSlow },
        { kind: 'fisher', len: 7, wid: 2.4, color: '#2f6f8f', trim: '#f3ead6', period: 210, circle: q * 0.77, phase: 0.1, slow: rainSlow },
      ];
    }

    function routePos(route, t) {
      const time = t * route.slow;
      if (route.circle) {
        const dir = route.dir || 1;
        const a = dir * (time / route.period) * TAU + route.phase * TAU;
        return { x: Math.cos(a) * route.circle, y: Math.sin(a) * route.circle, a: a + dir * Math.PI / 2 };
      }
      // Ping-pong with a dwell at each pier.
      const cycle = ((time / route.period + route.phase) % 1 + 1) % 1;
      const dwell = 0.12;
      let s, back = false;
      if (cycle < dwell) s = 0;
      else if (cycle < 0.5) s = (cycle - dwell) / (0.5 - dwell);
      else if (cycle < 0.5 + dwell) { s = 1; back = true; } else { s = 1 - (cycle - 0.5 - dwell) / (0.5 - dwell); back = true; }
      const eased = s * s * (3 - 2 * s);
      const [a, b] = route.pingpong;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const cx = mx - dy / len * route.bend, cy = my + dx / len * route.bend;
      const e = eased, ie = 1 - e;
      const x = ie * ie * a[0] + 2 * ie * e * cx + e * e * b[0];
      const y = ie * ie * a[1] + 2 * ie * e * cy + e * e * b[1];
      const tx = 2 * ie * (cx - a[0]) + 2 * e * (b[0] - cx), ty = 2 * ie * (cy - a[1]) + 2 * e * (b[1] - cy);
      let angle = Math.atan2(ty, tx);
      if (back) angle += Math.PI;
      return { x, y, a: angle };
    }

    function drawWater() {
      const L = layout;
      const t = ambient;
      const night = env.night, rain = env.rain;
      // Drifting glints on the bay and the open sea.
      const count = quality >= 2 ? 90 : quality === 1 ? 60 : 36;
      g.lineCap = 'round';
      for (let k = 0; k < count; k++) {
        const outer = k % 3 === 0;
        const ang = hash(k, 1) * TAU;
        const rad = outer ? L.outer + 4 + hash(k, 2) * 40 : Math.sqrt(hash(k, 2)) * (L.quay - 4);
        if (!outer && rad < islet.r + 2) continue;
        const drift = Math.sin(t * 0.35 + k) * 1.4;
        const x = Math.cos(ang) * rad + drift, y = Math.sin(ang) * rad;
        const len = 1.4 + hash(k, 3) * 2.6;
        const a = project([x, y, SEA]), b = project([x + view.cy * len, y - view.sy * len, SEA]);
        if (!onScreen(a, 10)) continue;
        const fade = outer ? clamp(1 - (rad - L.outer - 4) / 40, 0, 1) : 1;
        const tw = 0.5 + 0.5 * Math.sin(t * 1.3 + k * 1.7);
        g.globalAlpha = (0.18 + 0.32 * tw) * fade * (1 - rain * 0.5);
        g.strokeStyle = k % 4 === 0 ? '#ffc89a' : k % 4 === 1 ? '#f2a3b4' : '#bfeee4';
        g.lineWidth = Math.max(0.8, a[3] * 0.18);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
      g.globalAlpha = 1;
      // Close up, add world-anchored ripples around the camera target so the water never goes flat.
      if (cam.zoom > 1.4) {
        const span = 90 / cam.zoom;
        const cell = Math.pow(2, Math.round(Math.log2(span / 5)));
        const ci = Math.floor(cam.tx / cell), cj = Math.floor(cam.ty / cell);
        const reach = Math.ceil(span / cell);
        const chop = 1 + env.rain * 1.5;
        for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
          const x = (i + hash(i, j, 11)) * cell + Math.sin(t * 0.5 * chop + i * 1.3 + j) * cell * 0.15;
          const y = (j + hash(i, j, 12)) * cell;
          const r = Math.hypot(x, y);
          if (r > L.quay - 1.5 && r < L.outer + 2) continue;
          if (r < islet.r + 1) continue;
          const len = cell * (0.25 + hash(i, j, 13) * 0.3);
          const a = project([x, y, SEA]), b = project([x + view.cy * len, y - view.sy * len, SEA]);
          if (!onScreen(a, 10)) continue;
          const tw = 0.5 + 0.5 * Math.sin(t * 1.1 * chop + i * 2.1 + j * 1.7);
          g.globalAlpha = (0.12 + 0.3 * tw) * (r > L.outer ? clamp(1 - (r - L.outer) / 30, 0, 1) : 1);
          g.strokeStyle = (i + j) % 3 === 0 ? '#ffc89a' : env.rain > 0.5 ? '#c9dde6' : '#bfeee4';
          g.lineWidth = Math.max(0.8, a[3] * 0.16);
          g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        }
        g.globalAlpha = 1;
      }
      // Lamp reflections: wobbling columns of light below each lit point at the waterline.
      const strength = 0.35 + night * 0.55 + rain * 0.15;
      for (const lamp of lampPoints) {
        if (lamp.kind !== 'quay' && lamp.kind !== 'pier' && lamp.kind !== 'beacon') continue;
        // Only lamps with open water between them and the camera reflect.
        if (lamp.n && lamp.n[0] * (view.cam[0] - lamp.p[0]) + lamp.n[1] * (view.cam[1] - lamp.p[1]) < 0) continue;
        const base = project([lamp.p[0], lamp.p[1] + 0, SEA]);
        if (!onScreen(base, 20)) continue;
        const s = base[3];
        const len = (lamp.kind === 'beacon' ? 9 : 5) * s;
        for (let j = 0; j < 6; j++) {
          const y = base[1] + 1 + j * len / 6;
          const wobble = reduced ? 0 : Math.sin(t * 2.4 + j * 1.9 + lamp.p[0]) * s * 0.5;
          const w = s * (lamp.kind === 'beacon' ? 1.4 : 0.8) * (1 - j / 8);
          g.globalAlpha = strength * (1 - j / 7) * 0.7;
          g.fillStyle = lamp.color;
          g.fillRect(base[0] - w / 2 + wobble, y, w, Math.max(1, s * 0.22));
        }
      }
      g.globalAlpha = 1;
      // Rain rings.
      if (rain > 0.05 && !reduced) {
        g.strokeStyle = '#d8f2ff';
        g.lineWidth = 1;
        const rings = Math.round((quality >= 1 ? 50 : 24) * rain);
        for (let k = 0; k < rings; k++) {
          const phase = (t * 0.9 + hash(k, 5)) % 1;
          const cycle = Math.floor(t * 0.9 + hash(k, 5));
          const ang = hash(k, cycle, 6) * TAU, rad = Math.sqrt(hash(k, cycle, 7)) * (L.quay - 3);
          const p = project([Math.cos(ang) * rad, Math.sin(ang) * rad, SEA]);
          const r = (0.3 + phase * 1.4) * p[3];
          g.globalAlpha = (1 - phase) * 0.5;
          g.beginPath(); g.ellipse(p[0], p[1], r, r * view.sp * 0.9 + 0.3, 0, 0, TAU); g.stroke();
        }
        g.globalAlpha = 1;
      }
    }

    function drawWake(route, t, fade = 1) {
      const now = routePos(route, t);
      const prev = routePos(route, t - 0.4);
      const moving = Math.hypot(now.x - prev.x, now.y - prev.y) > 0.15;
      if (!moving) return;
      const samples = quality >= 1 ? 9 : 5;
      const sides = [[], []];
      const centre = [];
      for (let k = 0; k < samples; k++) {
        const p = routePos(route, t - k * 0.55);
        const nx = -Math.sin(p.a), ny = Math.cos(p.a);
        const spread = route.wid * 0.45 + k * 0.55;
        const back = route.len * 0.45;
        const bx = p.x - Math.cos(p.a) * back, by = p.y - Math.sin(p.a) * back;
        sides[0].push(project([bx + nx * spread, by + ny * spread, SEA]));
        sides[1].push(project([bx - nx * spread, by - ny * spread, SEA]));
        centre.push(project([bx, by, SEA]));
      }
      g.strokeStyle = '#eafcf6';
      for (const line of [...sides, centre]) {
        for (let k = 1; k < line.length; k++) {
          g.globalAlpha = (1 - k / samples) * (line === centre ? 0.35 : 0.55) * fade;
          g.lineWidth = Math.max(0.8, line[k][3] * (line === centre ? 0.5 : 0.22));
          g.beginPath(); g.moveTo(line[k - 1][0], line[k - 1][1]); g.lineTo(line[k][0], line[k][1]); g.stroke();
        }
      }
      g.globalAlpha = 1;
    }

    function boatSolid(x, y, angle, spec, bob, cargo) {
      const f = headingFrame(x, y, angle);
      const L = spec.len, W = spec.wid;
      const z0 = SEA - 0.2 + bob, z1 = SEA + 0.75 + bob;
      const hull = [[-L / 2, -W / 2], [L / 2 - W * 0.6, -W / 2], [L / 2, 0], [L / 2 - W * 0.6, W / 2], [-L / 2, W / 2]];
      pushItem([x, y, SEA + 0.3], () => {
        const low = hull.map(([u, v]) => project(at(f, u, v * 0.8, z0)));
        const high = hull.map(([u, v]) => project(at(f, u, v, z1)));
        // Shadow on the water.
        g.globalAlpha = 0.25;
        fillPoly(hull.map(([u, v]) => project(at(f, u + 0.4, v * 1.15, SEA))), '#0b1f2a');
        g.globalAlpha = 1;
        for (let i = 0; i < hull.length; i++) {
          const j = (i + 1) % hull.length;
          const a = at(f, hull[i][0], hull[i][1], z1), b = at(f, hull[j][0], hull[j][1], z1);
          const ex = b[0] - a[0], ey = b[1] - a[1];
          const len = Math.hypot(ex, ey) || 1;
          const nx = ey / len, ny = -ex / len;
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z1];
          if (!facing(nx, ny, 0, mid)) continue;
          fillPoly([low[i], low[j], high[j], high[i]], shade(i === 0 ? spec.trim : spec.color, lightOf(nx, ny, 0)), true);
        }
        fillPoly(high, shade('#b98a55', 1.0), true);
        // Trim stripe along the gunwale.
        g.strokeStyle = shade(spec.trim, 1.05);
        g.lineWidth = Math.max(1, high[0][3] * 0.18);
        path(high); g.stroke();
        g.lineWidth = 0.6;
      });
      if (spec.kind === 'ferry') {
        box(f, -L * 0.32, L * 0.22, -W * 0.36, W * 0.36, z1, z1 + 1.5, '#f3ead6', { top: '#2f6f8f' });
        for (const u of [-L * 0.25, -L * 0.1, L * 0.05]) {
          lampPoints.push({ p: at(f, u, W * 0.37, z1 + 0.9), color: '#ffd27a', kind: 'cabin', index: -3, size: 0.8, live: true });
        }
        box(f, -L * 0.18, -L * 0.04, -0.35, 0.35, z1 + 1.5, z1 + 2.8, '#b8433a', { top: '#3a2f2a' });
      } else if (spec.kind === 'bumboat') {
        box(f, -L * 0.3, L * 0.18, -W * 0.38, W * 0.38, z1, z1 + 1.1, '#f4dc8c', { top: '#b8433a' });
      } else if (spec.kind === 'fisher') {
        box(f, -L * 0.35, -L * 0.1, -W * 0.3, W * 0.3, z1, z1 + 1.2, '#f3ead6', { top: '#5f6f73' });
        box(f, L * 0.1, L * 0.14, -0.06, 0.06, z1, z1 + 4.2, P.woodDark);
      } else {
        // Sampan: a rower with a conical hat.
        box(f, -L * 0.3, -L * 0.18, -0.3, 0.3, z1, z1 + 0.9, '#2f4f8f', { top: '#c9a46a' });
        hip(f, -L * 0.34, -L * 0.14, -0.45, 0.45, z1 + 0.9, 0.5, '#d8c08e');
      }
      for (const [i, good] of (cargo || []).entries()) {
        const u = (i - (cargo.length - 1) / 2) * 1.1 + L * 0.15;
        sprite(at(f, u, 0, z1), good, {}, 0.9, { bias: -0.6 });
      }
    }

    function buildBoats() {
      const t = ambient;
      for (const route of routes()) {
        const p = routePos(route, t);
        const scr = project([p.x, p.y, SEA]);
        if (!onScreen(scr, 60)) continue;
        let alpha = 1;
        if (route.kind === 'fisher') {
          // Outside the ring: only show it while the town is not in front of it.
          const r = Math.hypot(p.x, p.y), c = Math.hypot(view.cam[0], view.cam[1]) || 1;
          const dot = (p.x * view.cam[0] + p.y * view.cam[1]) / (r * c);
          alpha = clamp((dot - 0.15) / 0.3, 0, 1);
          if (alpha <= 0) continue;
        }
        drawWake(route, t, alpha);
        const bob = reduced ? 0 : Math.sin(t * 1.6 + route.phase * 9) * 0.12;
        const first = items.length;
        boatSolid(p.x, p.y, p.a, route, bob);
        if (alpha < 1) for (let i = first; i < items.length; i++) {
          const draw = items[i].draw;
          items[i].draw = () => { g.globalAlpha = alpha; draw(); g.globalAlpha = 1; };
        }
        if (route.kind === 'ferry') smokeSources.push({ p: [p.x - Math.cos(p.a) * route.len * 0.11, p.y - Math.sin(p.a) * route.len * 0.11, SEA + 3.8], kind: 'funnel', live: true });
      }
      // Moored kolek boats by every dock and at kampung sides.
      for (let index = 0; index < layout.count; index++) {
        const tile = tilesNow()[index] || {};
        const f = layout.frames[index];
        const kampung = styleOf(districtOf(index)) === 'stilt' && index % 3 === 1;
        if (!(isDock(tile, index) && tile.type !== 'start') && !kampung) continue;
        const v = kampung ? LANE + 2.2 : LANE + 6;
        const p = at(f, kampung ? 0 : 3.4, v);
        if (!onScreen(project(p), 40)) continue;
        const bob = reduced ? 0 : Math.sin(ambient * 1.3 + index) * 0.1;
        boatSolid(p[0], p[1], Math.atan2(f.iy, f.ix) + (kampung ? Math.PI / 2 : 0), { kind: 'sampan', len: 4.4, wid: 1.4, color: kampung ? '#2f6f8f' : '#8a5a32', trim: '#f4dc8c' }, bob);
      }
      // Delivery: a cargo boat loads at the tile's quay then sails toward the lighthouse.
      for (const effect of effects) {
        if (effect.type !== 'delivery') continue;
        const f = layout.frames[effect.tile] || layout.frames[0];
        const tt = clamp((clock - effect.start) / effect.duration, 0, 1);
        const dock = tilesNow()[effect.tile]?.type === 'start' ? LANE + 18 : LANE + 4;
        const goods = effect.goods;
        if (tt < 0.55) {
          const loaded = goods.slice(0, Math.ceil(tt / 0.55 * goods.length));
          const p = at(f, 3.2, dock);
          boatSolid(p[0], p[1], Math.atan2(f.iy, f.ix), { kind: 'bumboat', len: 6, wid: 2.2, color: '#a3a47f', trim: '#ffd27a' }, 0, loaded);
          const hop = (tt / 0.55 * goods.length) % 1;
          const good = goods[Math.min(goods.length - 1, Math.floor(tt / 0.55 * goods.length))];
          const a = at(f, 0, 2.4, 0.4), b = at(f, 3.2, dock, 0.4);
          if (good) sprite([mix(a[0], b[0], hop), mix(a[1], b[1], hop), 0.4 + Math.sin(hop * Math.PI) * 3], good, {}, 1.2, { bias: -2 });
        } else {
          const s = (tt - 0.55) / 0.45;
          const p = at(f, 3.2 + s * 6, dock + s * 26);
          boatSolid(p[0], p[1], Math.atan2(f.iy, f.ix), { kind: 'bumboat', len: 6, wid: 2.2, color: '#a3a47f', trim: '#ffd27a' }, 0, goods);
        }
      }
    }

    function drawSmoke() {
      const t = ambient;
      const wind = [0.9 + env.rain * 2.6, 0.4 + env.rain * 0.8];
      const puffs = quality >= 2 ? 7 : quality === 1 ? 5 : 3;
      for (const source of smokeSources) {
        if (source.covered && env.rain > 0.5) continue;
        const base = project(source.p);
        if (!onScreen(base, 60)) continue;
        const rise = source.kind === 'grill' ? 1 : 0.8;
        for (let k = 0; k < puffs; k++) {
          const phase = reduced ? k / puffs : ((t * (source.kind === 'funnel' ? 0.45 : 0.28) + k / puffs + hash(source.index ?? 0, k) * 0.1) % 1);
          const z = source.p[2] + phase * 7 * rise;
          const sway = Math.sin(t * 0.8 + k + (source.index ?? 0)) * 0.4;
          const p = project([source.p[0] + wind[0] * phase * 3 + sway, source.p[1] + wind[1] * phase * 3, z]);
          const r = (0.45 + phase * 1.7) * p[3];
          const alpha = (source.kind === 'grill' ? 0.36 : 0.28) * (1 - phase) * Math.min(1, phase * 6);
          g.globalAlpha = alpha;
          g.fillStyle = phase < 0.2 && source.kind === 'grill' ? '#f2c9a0' : env.night > 0.5 ? '#9aa0b0' : '#d9d2c8';
          g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill();
        }
      }
      g.globalAlpha = 1;
    }

    function drawLights() {
      const t = ambient;
      const night = env.night, rain = env.rain;
      const base = 0.35 + night * 0.6;
      g.save();
      g.globalCompositeOperation = 'lighter';
      const lanternEffect = effects.find(item => item.type === 'lantern');
      for (const [n, lamp] of lampPoints.entries()) {
        if (lamp.kind === 'beacon') continue;
        let s = base;
        if (lamp.kind === 'lantern') {
          s = (0.25 + night * 0.75) * (rain > 0.5 ? 0.35 : 1);
          if (lanternEffect) s *= clamp(((clock - lanternEffect.start) / 1600) * 5 - (n % 8) * 0.5, 0, 1);
        }
        const flicker = reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 7 + n * 2.3);
        glowAt(lamp.p, (lamp.size || 1) * 1.8, lamp.color, s * flicker * 0.8);
      }
      // Lighthouse: lamp plus a rotating beam, stronger at night and in rain.
      const top = [0, 0, 14.7];
      const pt = project(top);
      if (onScreen(pt, 200)) {
        const beam = 0.25 + night * 0.5 + rain * 0.3;
        const ang = reduced ? 0.6 : t * 0.7;
        for (const offset of [0, Math.PI]) {
          const a = ang + offset;
          const len = 70;
          const p1 = project([Math.cos(a - 0.09) * len, Math.sin(a - 0.09) * len, 12]);
          const p2 = project([Math.cos(a + 0.09) * len, Math.sin(a + 0.09) * len, 12]);
          const gradient = g.createLinearGradient(pt[0], pt[1], (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2);
          gradient.addColorStop(0, `rgba(255,240,190,${0.5 * beam})`);
          gradient.addColorStop(1, 'rgba(255,240,190,0)');
          g.fillStyle = gradient;
          g.beginPath(); g.moveTo(pt[0], pt[1]); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.closePath(); g.fill();
        }
        glowAt(top, 4.5, '#fff1c0', 0.6 + beam * 0.5);
      }
      g.restore();
    }

    function drawFlags() {
      const t = ambient;
      const wind = 1 + env.rain * 1.4;
      for (const [n, pole] of flagPoles.entries()) {
        const h = pole.height || 2.2;
        const b = project(pole.base), tp = project([pole.base[0], pole.base[1], pole.base[2] + h]);
        if (!onScreen(b, 30)) continue;
        g.strokeStyle = shade('#3a2f2a', 1);
        g.lineWidth = Math.max(1, b[3] * 0.14);
        g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(tp[0], tp[1]); g.stroke();
        const s = tp[3];
        const len = 2.0 * s;
        const hgt = 1.0 * s;
        const wave = reduced ? 0 : Math.sin(t * 5 * wind + n) * 0.25 * s;
        const dir = Math.cos(cam.yaw * 0.3 + 0.4) > 0 ? 1 : -1;
        const x0 = tp[0], y0 = tp[1];
        g.fillStyle = pole.colors[0];
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dir * len * 0.5, y0 + wave, x0 + dir * len, y0 + hgt * 0.45 + wave * 1.5);
        g.quadraticCurveTo(x0 + dir * len * 0.5, y0 + hgt + wave, x0, y0 + hgt);
        g.closePath(); g.fill();
        if (pole.colors[1]) {
          g.fillStyle = pole.colors[1];
          g.beginPath(); g.arc(x0 + dir * len * 0.36, y0 + hgt * 0.48 + wave * 0.7, Math.max(1, hgt * 0.2), 0, TAU); g.fill();
        }
      }
    }

    function drawBirds() {
      if (env.rain > 0.6) return;
      const t = ambient;
      g.strokeStyle = env.night > 0.5 ? '#c8d0e0' : '#2a2a35';
      g.lineWidth = 1.2;
      for (let k = 0; k < 5; k++) {
        const r = 30 + k * 11;
        const a = t * (0.06 + k * 0.012) * (k % 2 ? 1 : -1) + k * 1.3;
        const p = project([Math.cos(a) * r, Math.sin(a) * r * 0.8, 24 + k * 3 + Math.sin(t + k) * 1.5]);
        if (!onScreen(p, 10)) continue;
        const s = p[3] * 0.9, flap = reduced ? 0.3 : Math.sin(t * 6 + k * 2) * 0.6;
        g.beginPath();
        g.moveTo(p[0] - s, p[1] - s * flap);
        g.quadraticCurveTo(p[0] - s * 0.4, p[1] - s * 0.2, p[0], p[1]);
        g.quadraticCurveTo(p[0] + s * 0.4, p[1] - s * 0.2, p[0] + s, p[1] - s * flap);
        g.stroke();
      }
    }

    function drawRain(amount = env.rain, slant = 0.32) {
      if (amount < 0.03) return;
      const t = stage && !reduced ? (clock - stage.start) / 1000 + ambient : ambient;
      const count = Math.round((quality >= 2 ? 260 : quality === 1 ? 170 : 90) * amount);
      g.strokeStyle = 'rgba(200,225,240,0.5)';
      g.lineWidth = 1;
      g.beginPath();
      const span = view.h + 60;
      for (let k = 0; k < count; k++) {
        const speedY = reduced ? 0 : t * 520 * (0.8 + hash(k, 9) * 0.4);
        const x0 = hash(k, 1) * (view.w + span * slant) - span * slant * 0.5;
        const y = ((hash(k, 2) * span + speedY) % span) - 30;
        const x = x0 + y * slant;
        const len = 9 + hash(k, 3) * 10;
        g.moveTo(x, y);
        g.lineTo(x - len * slant, y - len);
      }
      g.stroke();
      // Darken only what this canvas has drawn, leaving the page backdrop to its owner.
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(18,28,48,${0.16 * amount})`;
      g.fillRect(0, 0, view.w, view.h);
      if (lightning > 0) {
        g.fillStyle = `rgba(235,240,255,${lightning * 0.35})`;
        g.fillRect(0, 0, view.w, view.h);
      }
      g.restore();
    }

    // ---- pieces --------------------------------------------------------------------------
    const visitorsAt = index => state.players.filter(player => !player.bankrupt && player.position === index);
    const actorId = () => turnRoute?.player ?? state.current;
    const lanePoint = index => at(layout.frames[index] || layout.frames[0], 0, WALK, 0);

    function representatives(index) {
      const visitors = visitorsAt(index);
      const priority = id => id === actorId() ? 0 : id === tracked ? 1 : 2;
      return visitors.sort((a, b) => priority(a.id) - priority(b.id)).slice(0, visitors.length > 4 ? 3 : 4);
    }

    function restFor(player) {
      if (stage && stage.player === player.id && stage.tile === player.position && SHOTS[stage.type]?.piece !== undefined) {
        return at(layout.frames[player.position], SHOTS[stage.type].piece, WALK + 0.3, 0);
      }
      const group = representatives(player.position);
      const slot = group.findIndex(item => item.id === player.id);
      const f = layout.frames[player.position] || layout.frames[0];
      const lead = group[0]?.id === actorId();
      const offsets = lead ? [0, -2.7, 2.7, -4.25] : group.length === 4 ? [-3.6, -1.2, 1.2, 3.6] : [0, -2.65, 2.65];
      return at(f, offsets[slot] ?? 0, WALK + (lead && slot === 0 ? 0.46 : 0), 0);
    }

    function readRoute(event) {
      const { from, to, dice } = event.data;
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
      const hopMs = speed >= 8 ? 27 : 135 / Math.sqrt(speed);
      const n = layout.count;
      for (const player of state.players) {
        let piece = pieces.get(player.id);
        if (!piece) {
          piece = { id: player.id, tile: player.position, pos: restFor(player), path: null, alpha: player.bankrupt ? 0 : 1, gone: player.bankrupt };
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
      for (const id of [...pieces.keys()]) if (!state.players.some(player => player.id === id)) pieces.delete(id);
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
            const middle = segment > 0 && segment < points.length - 2;
            const arc = middle ? Math.sin(f * Math.PI) * (jump ? 14 : 1.1) : 0;
            piece.pos = [mix(a[0], b[0], f), mix(a[1], b[1], f), arc];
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

    function arriveTurn() {
      if (!turnRoute || turnRoute.arrived) return;
      turnRoute.arrived = true;
      if (directingRoute) frameTurn(turnRoute.to, true);
    }

    // ---- stage director: camera shots and props for staged events --------------------------------
    // Each shot is framed from the bay looking at the shopfront: yaw offset from square-on,
    // pitch, look-at point (u along the street, v toward the bay, z height) and how much of
    // the window one 10-unit frontage fills.
    const SHOTS = {
      buy: { yaw: 0.2, pitch: 0.27, u: -1.8, v: 1.4, z: 2.7, width: 0.34, lag: 190, piece: -3.3 },
      upgrade: { yaw: 0.14, pitch: 0.3, u: -1.4, v: 1.2, z: 4.6, width: 0.26, lag: 200, piece: -3.3 },
      rent: { yaw: -0.28, pitch: 0.34, u: 0.8, v: 2.2, z: 2.3, width: 0.31, lag: 180 },
      bankruptcy: { yaw: 0.02, pitch: 0.3, u: 0, v: 1.5, z: 2.6, width: 0.3, lag: 260, piece: 3.4 },
      penalty: { yaw: -0.42, pitch: 0.36, u: 0.9, v: 1.6, z: 1.9, width: 0.31, lag: 150, piece: -1.9 },
      bonus: { yaw: -0.3, pitch: 0.36, u: -1.2, v: 1.8, z: 1.9, width: 0.32, lag: 190, piece: 0.8 },
      fee: { yaw: 0.4, pitch: 0.4, u: 0, v: 2.3, z: 2.0, width: 0.33, lag: 170 },
      restock: { yaw: 0.6, pitch: 0.44, u: 0, v: LANE + 3.5, z: 0.7, width: 0.24, lag: 190 },
      delivery: { yaw: 0.8, pitch: 0.4, u: 0, v: LANE + 8, z: 0.9, width: 0.16, lag: 220 },
      monsoon: { yaw: 0.05, pitch: 0.62, u: 0, v: 3, z: 0, width: 0.085, lag: 280 },
      lantern: { yaw: 0.12, pitch: 0.52, u: 0, v: 3, z: 0, width: 0.09, lag: 280 },
    };

    function stageShot() {
      const shot = SHOTS[stage.type];
      const f = layout.frames[stage.tile];
      if (!shot || !f || stage.manual) return;
      const target = at(f, shot.u, shot.v, 0);
      goal.yaw = shortestYaw(inwardYaw(f) + shot.yaw);
      goal.pitch = shot.pitch;
      goal.zoom = clamp(safeGoal.w * shot.width / (TW * (view.fit || 1)), 1, 16);
      goal.tx = target[0]; goal.ty = target[1]; goal.tz = shot.z;
      cameraLag = shot.lag;
    }

    // Buildings only need rebuilding while part of one moves (the sign seal, rising floors, the
    // awning in the wind); in between, the cached layers hold and frames stay cheap.
    function stageBuildKey() {
      const t = reduced ? 1 : stageT();
      const windows = { buy: [[STRIKE - 0.005, 0.585]], upgrade: [[0.3, 0.63]], penalty: stage.card === 'awning' ? [[0.16, 0.755]] : [] }[stage.type] || [];
      for (const [i, [a, b]] of windows.entries()) if (t >= a && t <= b) return i + ':' + Math.round(t * 400);
      return 'w' + windows.filter(([a]) => t > a).length;
    }

    // A slow push-in and, under a storm, a slight dutch tilt, done on the canvas by the
    // compositor so the scene does not have to be redrawn for them.
    let lens = { scale: 1, rotate: 0, ox: 0, oy: 0 };
    function applyLens() {
      const t = stage ? stageT() : 0;
      const storm = stage && stage.card === 'awning' ? span01(t, 0.04, 0.2) * (1 - span01(t, 0.7, 0.95)) : 0;
      const next = stage && !reduced ? { scale: 1 + 0.05 * (t * t * (3 - 2 * t)), rotate: -1.4 * storm } : { scale: 1, rotate: 0 };
      const S = view.safe;
      next.ox = (S.x + S.w / 2) / view.k;
      next.oy = (S.y + S.h / 2) / view.k;
      if (Math.abs(next.scale - lens.scale) < 0.0005 && Math.abs(next.rotate - lens.rotate) < 0.01 && next.ox === lens.ox) return;
      lens = next;
      canvas.style.transformOrigin = `${next.ox}px ${next.oy}px`;
      canvas.style.transform = next.scale === 1 && !next.rotate ? '' : `scale(${next.scale.toFixed(4)}) rotate(${next.rotate.toFixed(3)}deg)`;
    }
    function lensPoint(x, y) {
      const a = lens.rotate * Math.PI / 180, c = Math.cos(a) * lens.scale, s = Math.sin(a) * lens.scale;
      const dx = x - lens.ox, dy = y - lens.oy;
      return [lens.ox + dx * c - dy * s, lens.oy + dx * s + dy * c];
    }

    // Small jolts that belong to an action: the gavel landing, a gust, the stamp.
    function stageShake() {
      if (!stage || reduced) return [0, 0];
      const t = stageT();
      let amp = 0;
      if (stage.type === 'buy') amp = 1.7 * (1 - span01(t, STRIKE, STRIKE + 0.025)) * (t >= STRIKE ? 1 : 0);
      if (stage.type === 'penalty' && stage.card === 'awning') amp = 1.1 * span01(t, 0.18, 0.27) * (1 - span01(t, 0.4, 0.48));
      if (!amp) return [0, 0];
      const k = view.k;
      return [Math.sin(clock * 0.09) * amp * k, Math.cos(clock * 0.113) * amp * k * 0.7];
    }

    // Storm or warm light local to the shot, blended into the scene tint.
    function stageTint(tint) {
      if (!stage) return tint;
      const t = stageT();
      if (stage.type === 'penalty' || stage.type === 'fee' || stage.type === 'bankruptcy') {
        const k = easeOut(span01(t, 0.02, 0.22)) * 0.75;
        return tint.map((v, i) => mix(v, [0.72, 0.8, 0.95][i], k));
      }
      if (stage.type === 'buy' || stage.type === 'upgrade' || stage.type === 'bonus' || stage.type === 'delivery') {
        const k = stage.type === 'buy' ? span01(t, STRIKE, STRIKE + 0.1) : span01(t, 0.3, 0.5);
        return tint.map((v, i) => mix(v, [1.1, 0.98, 0.86][i], k * 0.55));
      }
      return tint;
    }

    function frontOf(f) {
      return mix(-3.05, -0.3, overhang(cutaway(f)));
    }

    function coinAt(x, y, r, spin = 0) {
      const w = r * Math.max(0.25, Math.abs(Math.cos(spin)));
      g.fillStyle = '#8b5428';
      g.beginPath(); g.ellipse(x, y + r * 0.18, w, r, 0, 0, TAU); g.fill();
      g.fillStyle = '#f2c35c';
      g.beginPath(); g.ellipse(x, y, w, r, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff0b8';
      g.fillRect(x - w * 0.25, y - r * 0.55, Math.max(1, w * 0.35), r * 0.5);
    }

    // A coin path in world space, drawn with an arc and a little spin.
    function coinFlight(from, to, t, a, b, n, lift = 2.5) {
      for (let i = 0; i < n; i++) {
        const u = span01(t, a + i * 0.025, b + i * 0.025);
        if (u <= 0 || u >= 1) continue;
        const e = easeOut(u);
        const p = [mix(from[0], to[0], e), mix(from[1], to[1], e), mix(from[2], to[2], e) + Math.sin(Math.PI * u) * lift];
        const q = project(p);
        coinAt(q[0], q[1], Math.max(2, q[3] * 0.22), u * 9 + i);
      }
    }

    function sparks(point, t, a, color = '#ffe2a0', n = 14, reach = 1.6) {
      const u = span01(t, a, a + 0.12);
      if (u <= 0 || u >= 1) return;
      const c = project(point);
      g.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const ang = i / n * TAU + hash(i, 4) * 0.5;
        const r = easeOut(u) * reach * c[3] * (0.6 + hash(i, 9) * 0.6);
        const size = Math.max(1.5, c[3] * 0.1 * (1 - u));
        g.globalAlpha = 1 - u;
        g.fillRect(c[0] + Math.cos(ang) * r, c[1] + Math.sin(ang) * r * 0.7 - u * c[3] * 0.4, size, size);
      }
      g.globalAlpha = 1;
    }

    function gavel(f, t) {
      if (t <= 0.1) return;
      const { u, v, top, block } = tradeDesk;
      const enter = easeOut(span01(t, 0.10, 0.22));
      const cock = easeOut(span01(t, 0.26, 0.36));
      const swing = span01(t, 0.398, STRIKE);
      const recoil = Math.sin(Math.PI * span01(t, 0.45, 0.49));
      const park = easeOut(span01(t, 0.56, 0.74));
      const settle = Math.sin(Math.PI * span01(t, 0.74, 0.81));
      const angle = (0.36 * enter + 0.62 * cock) * (1 - swing ** 3) + recoil * 0.12 - park * 0.23 + settle * 0.04;
      const c = project(at(f, u - park * 0.71, v - park * 0.2, mix(block, top + 0.01, park)));
      const s = c[3];
      const lift = Math.sin(Math.max(0, angle)) * 1.76 + (1 - enter) * 0.76 + Math.sin(park * Math.PI) * 0.39;
      const dx = s * ((1 - Math.cos(angle)) * 1.76 + (1 - enter) * 0.7);
      const x = c[0] + dx, y = c[1] - (0.46 + lift) * s;
      g.save();
      g.globalAlpha = enter;
      g.fillStyle = 'rgba(31, 15, 10, 0.32)';
      g.beginPath();
      g.ellipse(c[0] + dx * 0.18, c[1] + s * 0.025, s * (0.43 + lift * 0.09), s * 0.105, 0, 0, TAU);
      g.fill();
      if (swing > 0 && swing < 1) {
        g.strokeStyle = 'rgba(226, 178, 111, 0.32)';
        g.lineCap = 'round';
        g.lineWidth = s * 0.075;
        g.beginPath();
        g.moveTo(x + s * 0.15, y - s * 0.3);
        g.quadraticCurveTo(x + s * 0.23, y - s * 0.56, x + s * 0.39, y - s * 0.66);
        g.stroke();
      }
      g.translate(x, y);
      g.rotate(angle);
      g.scale(s, s);
      fillPoly([[0.26, -0.09], [1.46, -0.17], [1.77, -0.15], [1.83, -0.01], [1.73, 0.14], [0.22, 0.09]], '#673e29');
      fillPoly([[0.27, -0.09], [1.53, -0.15], [1.73, -0.10], [1.61, -0.05], [0.26, 0.02]], '#ab7750');
      const wood = g.createLinearGradient(0, -0.46, 0, 0.46);
      wood.addColorStop(0, '#b7855b');
      wood.addColorStop(0.31, '#8c5537');
      wood.addColorStop(1, '#41251d');
      fillPoly([[-0.47, -0.35], [-0.35, -0.44], [0.35, -0.44], [0.48, -0.31], [0.48, 0.32], [0.35, 0.46], [-0.36, 0.46], [-0.47, 0.34]], wood);
      for (const x of [-0.35, 0.26]) {
        g.fillStyle = '#ac7848'; g.fillRect(x, -0.443, 0.105, 0.9);
        g.fillStyle = '#e2b77e'; g.fillRect(x, -0.42, 0.043, 0.49);
      }
      g.fillStyle = 'rgba(255, 216, 169, 0.24)'; g.fillRect(-0.21, -0.27, 0.42, 0.035);
      g.restore();
    }

    function strikeDust(f, t) {
      const hit = span01(t, STRIKE, STRIKE + 0.085);
      if (hit <= 0 || hit >= 1) return;
      const { u, v, block } = tradeDesk;
      g.save();
      for (let i = 0; i < 8; i++) {
        const travel = easeOut(hit) * (0.42 + hash(i, 1) * 0.75);
        const side = i % 2 ? -1 : 1;
        const z = block + hit * (1 - hit) * (0.8 + hash(i, 6) * 1.8);
        const p = project(at(f, u + side * travel, v + (hash(i, 5) - 0.5) * travel, z));
        g.globalAlpha = (1 - hit) ** 2 * (0.33 + hash(i, 7) * 0.4);
        g.strokeStyle = i % 3 ? '#d9b38b' : '#ffe0a4';
        g.lineWidth = Math.max(0.4, p[3] * 0.028);
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(p[0] - side * p[3] * 0.15 * (1 - hit), p[1] + p[3] * 0.035);
        g.stroke();
      }
      g.restore();
    }

    function wind(t, strength) {
      if (strength <= 0) return;
      g.save();
      g.strokeStyle = 'rgba(225,238,248,0.55)';
      g.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const y = view.h * (0.12 + hash(i, 2) * 0.7);
        const speed = 0.7 + hash(i, 3) * 0.8;
        const x = ((t * speed * 3.2 + hash(i, 1)) % 1.2 - 0.1) * view.w;
        const len = view.w * (0.04 + hash(i, 5) * 0.08) * strength;
        g.globalAlpha = strength * (0.3 + hash(i, 6) * 0.5);
        g.lineWidth = Math.max(1, view.k * (1 + hash(i, 7) * 1.5));
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + len * 0.5, y - len * 0.05, x + len, y + len * 0.08);
        g.stroke();
      }
      g.restore();
    }

    function paperSlip(f, type, t) {
      const W = 128, H = 112;
      const slip = noticeSlip;
      const fee = type === 'fee';
      const u = fee ? 0 : slip.u, v = fee ? 1.2 : slip.v;
      const z = fee ? 2.2 : 1.81 * (1 - cutaway(f) * 0.55) + 0.12;
      if (!fee && !facing(f.ix, f.iy, 0, at(f, u, v, z))) return;
      const c = project(at(f, u, v, z));
      const a = project(at(f, u - slip.halfWidth, v, z + slip.halfHeight));
      const b = project(at(f, u + slip.halfWidth, v, z + slip.halfHeight));
      const d = project(at(f, u - slip.halfWidth, v, z - slip.halfHeight));
      const landing = span01(t, 0.465, 0.577);
      if (landing <= 0) return;
      const approach = easeOut(landing);
      const stamp = type !== 'bonus';
      const tremor = span01(t, INK_CONTACT, 0.681);
      const ripple = stamp ? Math.sin(tremor * TAU * 2) * (1 - tremor) ** 2 : 0;
      const fold = Math.sin(landing * Math.PI) * (1 - approach);
      const landingScale = fee ? c[3] * 2.3 / W : (b[0] - a[0]) / W;
      const skew = fee ? 0 : (d[0] - a[0]) / H;
      const lean = fee ? 0 : (b[1] - a[1]) / W;
      const heightScale = fee ? c[3] * 1.94 / H : (d[1] - a[1]) / H;
      g.save();
      g.translate(
        mix(view.safe.x + view.safe.w * 0.95, fee ? c[0] : (b[0] + d[0]) / 2, approach),
        mix(view.safe.y + view.safe.h * 0.22, fee ? c[1] : (b[1] + d[1]) / 2, approach) - fold * c[3] * 5
      );
      g.rotate((1 - approach) * 1.05);
      g.transform(landingScale * (1 - fold * 0.6), lean * approach, skew * approach + ripple * landingScale * 0.08, heightScale, 0, 0);
      g.translate(-W / 2, -H / 2);
      g.globalAlpha = Math.min(1, landing * 5);
      fillPoly([[4, 5], [W + 5, 4], [W + 6, H + 5 + ripple * 8], [5, H + 6]], 'rgba(27, 19, 24, 0.52)');
      const paper = g.createLinearGradient(0, 0, 0, H);
      paper.addColorStop(0, '#fff4d8');
      paper.addColorStop(0.7, '#ede1c7');
      paper.addColorStop(1, '#d9c5a1');
      fillPoly([[0, 0], [W, 0], [W, H - 10 + ripple * 4], [W - 10, H + ripple * 4], [0, H]], paper);
      fillPoly([[W, H - 10 + ripple * 4], [W - 10, H + ripple * 4], [W - 10, H - 10 + ripple * 4]], '#baa786');
      g.strokeStyle = '#9b7855'; g.lineWidth = 1.5;
      g.strokeRect(7, 6, W - 14, H - 14);
      g.fillStyle = '#3b2e2a';
      g.font = `900 17px ${SERIF}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(type === 'bonus' ? '港务通告' : '港务单', W / 2, 20);
      g.fillStyle = '#a0896a';
      g.fillRect(14, 31, W - 28, 2);
      for (let i = 0; i < 4; i++) {
        g.fillRect(14, 42 + i * 13, 8, 2);
        g.fillRect(28, 42 + i * 13, (W - 46) * (0.74 + hash(i, 8) * 0.25), 2);
      }
      g.fillStyle = '#986839';
      g.beginPath(); g.arc(W / 2, 5, 2.2, 0, TAU); g.fill();
      if (stamp) {
        const ix = W * 0.685, iy = H * 0.72;
        if (t >= INK_CONTACT) impression(ix, iy, span01(t, INK_CONTACT, 0.636));
        stampPress(ix, iy, t);
      }
      g.restore();
    }

    function impression(x, y, set) {
      g.save();
      g.translate(x, y);
      g.rotate(-0.125);
      g.globalAlpha = 0.72 + set * 0.24;
      g.strokeStyle = '#a83433'; g.lineWidth = 3.2;
      g.strokeRect(-26, -17, 52, 34);
      g.lineWidth = 0.8; g.strokeRect(-22, -13, 44, 26);
      g.fillStyle = '#a83433';
      g.font = `900 14px ${SERIF}`;
      g.fillText('核付', 0, 1);
      g.fillStyle = '#e7d6bb';
      for (let i = 0; i < 14; i++) {
        const x = mix(-25, 22, hash(i, 3)), y = i % 2 ? 16 : -16;
        g.fillRect(x, y, 0.8 + hash(i, 5) * 1.4, 0.9);
      }
      g.restore();
    }

    function stampPress(x, y, t) {
      if (t <= 0.554 || t >= 0.736) return;
      const enter = span01(t, 0.554, 0.584);
      const down = span01(t, 0.585, INK_CONTACT);
      const lift = easeOut(span01(t, 0.644, 0.736));
      const height = 52 * (1 - down ** 3) + lift * 60;
      const compression = Math.sin(Math.PI * span01(t, INK_CONTACT, 0.644));
      g.save();
      g.globalAlpha = (1 - lift) * 0.24 * enter;
      g.fillStyle = '#563522';
      g.beginPath(); g.ellipse(x + height * 0.16, y + 2, 28 + height * 0.13, 10 + height * 0.04, -0.125, 0, TAU); g.fill();
      g.globalAlpha = enter * (1 - lift ** 3);
      g.translate(x + height * 0.45, y - height);
      g.rotate(-0.125 + (1 - down) * 0.18 - lift * 0.22);
      g.scale(1 + compression * 0.025, 1 - compression * 0.035);
      fillPoly([[-26, 16], [26, 16], [26, 21], [-26, 21]], '#5a2526');
      fillPoly([[-26, -14], [26, -14], [26, 16], [-26, 16]], '#75452e');
      fillPoly([[-26, -14], [-16, -27], [35, -27], [26, -14]], '#b98154');
      fillPoly([[26, -14], [35, -27], [35, 5], [26, 16]], '#502e26');
      g.fillStyle = '#ad7850'; g.fillRect(-24, -12, 48, 2);
      const brass = g.createLinearGradient(-10, 0, 13, 0);
      brass.addColorStop(0, '#775037');
      brass.addColorStop(0.45, '#e3b87d');
      brass.addColorStop(1, '#855237');
      fillPoly([[-7, -18], [-9, -39], [-13, -49], [-9, -55], [8, -55], [13, -48], [9, -39], [9, -18]], brass);
      g.restore();
    }

    function drawStage() {
      if (!stage) return;
      const f = layout.frames[stage.tile];
      if (!f) return;
      const t = stageT();
      const type = stage.type;
      const actor = pieces.get(stage.player);
      const head = actor ? [actor.pos[0], actor.pos[1], 1.6] : at(f, 0, WALK, 1.6);
      const front = frontOf(f);
      anchorsWorld.piece = [head[0], head[1], 2.3];
      anchorsWorld.sign = at(f, 0, front + 0.1, 3.5);
      anchorsWorld.signL = at(f, -3.8, front + 0.1, 3.5);
      anchorsWorld.signR = at(f, 3.8, front + 0.1, 3.5);
      anchorsWorld.roof = at(f, -TW / 2, -3, (tileTop[stage.tile] || 8) - 0.6);
      anchorsWorld.door = at(f, 0, -3.9, 1.2);
      if (stage.card === 'awning') anchorsWorld.awning = at(f, 2.55, 1.3, 2.6);
      if (type === 'buy') {
        const { u, v, top } = tradeDesk;
        gavel(f, t);
        strikeDust(f, t);
        for (const [i, x] of [-3.2, 3.2, 2.75].entries()) {
          const light = span01(t, BUY_LAMPS[i], BUY_LAMPS[i] + 0.035);
          const afterglow = span01(t, BUY_LAMPS[i] + 0.035, BUY_LAMPS[i] + 0.165);
          if (light > 0 && afterglow < 1) {
            const point = at(f, x, i === 2 ? front + 0.11 : -0.8, i === 2 ? 3.49 : 2.47);
            glowAt(point, i === 2 ? 1.37 : 1.1, '#ffc078', light * (1 - afterglow) * 0.37);
          }
        }
        coinFlight(head, at(f, u + 0.9, v, top), t, 0.52, 0.66, 4, 1.1);
      } else if (type === 'upgrade') {
        const up = span01(t, 0.2, 0.75);
        if (up > 0 && up < 1) {
          const top = tileTop[stage.tile] || 8;
          for (const u of [-4.9, 4.9]) {
            const a = project(at(f, u, 0.3, 0)), b = project(at(f, u, 0.3, top));
            g.strokeStyle = '#c9a46a'; g.lineWidth = Math.max(1, a[3] * 0.12);
            g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
            for (let z = 1.5; z < top; z += 1.5) {
              const c = project(at(f, -4.9, 0.3, z)), d = project(at(f, 4.9, 0.3, z));
              g.globalAlpha = 0.8; g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.stroke(); g.globalAlpha = 1;
            }
          }
        }
        sparks(at(f, 0, front, tileTop[stage.tile] - 1.5 || 6), t, 0.6, '#fff1c0', 18, 3);
        coinFlight(head, at(f, 0, -3.4, 1.1), t, 0.2, 0.36, 5, 2.4);
      } else if (type === 'rent') {
        const owner = pieces.get(stage.creditor);
        const to = at(f, 2.95, front + 0.1, 3.5);
        coinFlight(head, to, t, 0.28, 0.5, 7, 3);
        if (t > 0.5) glowAt(to, 2.2, colorsOf(stage.creditor).T, 0.8 * (1 - span01(t, 0.6, 1)));
        if (owner) anchorsWorld.owner = [owner.pos[0], owner.pos[1], 2.9];
      } else if (type === 'penalty' || type === 'bonus' || type === 'fee') {
        const storm = type === 'penalty' && stage.card === 'awning';
        if (storm) {
          wind(t, span01(t, 0.12, 0.23) * (1 - span01(t, 0.49, 0.63)) * 0.55);
          drawRain(span01(t, 0.06, 0.2) * (1 - span01(t, 0.86, 1)) * 0.75, 0.55);
        } else if (type === 'penalty') {
          // Other notices (damp godown): tarpaulin and sandbags slide in at the board.
          const lay = easeOut(span01(t, 0.12, 0.42));
          for (let i = 0; i < 4; i++) {
            const q = project(at(f, -4 + i * 0.95, -0.9, 0.18 + (i % 2) * 0.3));
            const drop = (1 - lay) * q[3] * 4;
            g.fillStyle = i % 2 ? '#a89060' : '#8f7a50';
            g.beginPath(); g.ellipse(q[0], q[1] - drop, q[3] * 0.5, q[3] * 0.26, 0, 0, TAU); g.fill();
          }
          drawRain(span01(t, 0.05, 0.2) * 0.4, 0.2);
        }
        if (type === 'fee') {
          // Toll bar swings down across the street in front of the piece.
          const arm = easeOut(span01(t, 0.12, 0.3));
          const post = project(at(f, -4.2, LANE - 0.8, 0)), pivot = project(at(f, -4.2, LANE - 0.8, 1.3));
          const end = at(f, mix(-4.2, -4.2, arm), LANE - 0.8, 1.3);
          const tip = project(at(f, -4.2 + 8 * arm, LANE - 0.8, 1.3 + 6 * (1 - arm)));
          g.strokeStyle = '#3a2a22'; g.lineWidth = Math.max(2, post[3] * 0.3);
          g.beginPath(); g.moveTo(post[0], post[1]); g.lineTo(pivot[0], pivot[1]); g.stroke();
          g.lineWidth = Math.max(2, post[3] * 0.24);
          const segs = 8;
          for (let i = 0; i < segs; i++) {
            g.strokeStyle = i % 2 ? '#f3ead6' : '#b8433a';
            g.beginPath();
            g.moveTo(mix(pivot[0], tip[0], i / segs), mix(pivot[1], tip[1], i / segs));
            g.lineTo(mix(pivot[0], tip[0], (i + 1) / segs), mix(pivot[1], tip[1], (i + 1) / segs));
            g.stroke();
          }
          void end;
        }
        anchorsWorld.slip = type === 'fee' ? at(f, 0, 1.2, 2.2) : at(f, noticeSlip.u, noticeSlip.v, 1.81 * (1 - cutaway(f) * 0.55) + 0.12);
        paperSlip(f, type, t);
        if (type !== 'bonus') {
          coinFlight(head, at(f, -2.4, 0.2, 0.3), t, 0.68, 0.84, 5, 1.2);
        } else {
          for (let i = 0; i < 9; i++) {
            const u = span01(t, 0.42 + i * 0.03, 0.62 + i * 0.03);
            if (u <= 0 || u >= 1) continue;
            const q = project([head[0] + (hash(i, 2) - 0.5) * 2, head[1] + (hash(i, 3) - 0.5) * 2, 6 - u * 5]);
            coinAt(q[0], q[1], Math.max(2, q[3] * 0.22), u * 10 + i);
          }
        }
      } else if (type === 'restock' || type === 'delivery') {
        const length = state?.tiles[stage.tile]?.type === 'start' ? 22 : 12;
        const pierEnd = at(f, 0, LANE + length - 1, 0);
        anchorsWorld.dock = at(f, 0, LANE + 3, 1.5);
        if (type === 'restock') {
          // A crate is lowered from the godown hoist onto the pier beside the merchant.
          const drop = easeOut(span01(t, 0.14, 0.44));
          const crate = at(f, 1.8, LANE + 2.2, 0.2 + (1 - drop) * 7);
          const top = project(at(f, 1.8, LANE + 2.2, 8)), c = project(crate);
          g.strokeStyle = '#3a2a22'; g.lineWidth = Math.max(1, c[3] * 0.06);
          g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(c[0], c[1] - c[3] * 1.2); g.stroke();
          const s = c[3];
          g.fillStyle = '#6f4a2c'; g.fillRect(c[0] - s * 0.8, c[1] - s * 1.3, s * 1.6, s * 1.3);
          g.fillStyle = '#a8784a'; g.fillRect(c[0] - s * 0.72, c[1] - s * 1.22, s * 1.44, s * 1.14);
          g.fillStyle = '#6f4a2c'; g.fillRect(c[0] - s * 0.72, c[1] - s * 0.7, s * 1.44, s * 0.08);
          const image = stage.goods?.[0] && Sprites.render(stage.goods[0], {});
          if (image) g.drawImage(image, Math.round(c[0] - s * 0.5), Math.round(c[1] - s * 1.15), Math.round(s), Math.round(s * image.height / image.width));
          anchorsWorld.dock = crate;
          coinFlight(head, at(f, 1.8, LANE + 2.2, 1.4), t, 0.5, 0.66, 4, 1.6);
        } else {
          // A lighter takes the crates aboard at the pier head and sails out.
          const sail = easeOut(span01(t, 0.5, 0.95));
          const bx = at(f, 3.4 + sail * 4, LANE + length - 2 + sail * 26, 0);
          items = [];
          boatSolid(bx[0], bx[1], Math.atan2(f.iy, f.ix) + 0.15, { kind: 'bumboat', len: 7.5, wid: 2.4, color: '#7a5232', trim: '#b8433a' }, Math.sin(clock * 0.003) * 0.08, sail > 0.02 ? stage.goods : []);
          items.sort((a, b) => b.depth - a.depth);
          for (const item of items) item.draw();
          items = [];
          anchorsWorld.dock = [bx[0], bx[1], 2.5];
          for (const [i, good] of (stage.goods || []).entries()) {
            const u = span01(t, 0.14 + i * 0.1, 0.4 + i * 0.1);
            if (u <= 0 || u >= 1) continue;
            const from = at(f, -0.6 + i, LANE + length - 4, 0.6), to = [bx[0], bx[1], 0.5];
            const q = project([mix(from[0], to[0], u), mix(from[1], to[1], u), mix(from[2], to[2], u) + Math.sin(Math.PI * u) * 3]);
            const image = Sprites.render(good, {});
            if (image) g.drawImage(image, Math.round(q[0] - q[3] * 0.6), Math.round(q[1] - q[3] * 1.2), Math.round(q[3] * 1.2), Math.round(q[3] * 1.2));
          }
          void pierEnd;
          coinFlight([bx[0], bx[1], 1.5], head, t, 0.6, 0.8, 6, 3);
        }
      } else if (type === 'bankruptcy') {
        const drop = easeOut(span01(t, 0.18, 0.6));
        if (drop > 0) {
          const a = project(at(f, -4.3, -0.2, 2.6)), b = project(at(f, 4.3, -0.2, 2.6)), c = project(at(f, -4.3, -0.2, 2.6 - 2.6 * drop));
          g.fillStyle = '#6d6f76';
          g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(b[0] + (c[0] - a[0]), c[1] + (b[1] - a[1])); g.lineTo(c[0], c[1]); g.closePath(); g.fill();
          g.strokeStyle = '#9a9ca3'; g.lineWidth = 1;
          for (let k = 1; k < 14 * drop; k++) {
            const y0 = mix(a[1], c[1], k / (14 * drop)), y1 = y0 + (b[1] - a[1]);
            g.beginPath(); g.moveTo(a[0] + (c[0] - a[0]) * k / (14 * drop), y0); g.lineTo(b[0] + (c[0] - a[0]) * k / (14 * drop), y1); g.stroke();
          }
        }
      } else if (type === 'monsoon') {
        if (!reduced && t > 0.18 && t < 0.24) lightning = Math.max(lightning, 0.9);
        wind(t * 0.7, span01(t, 0.05, 0.2) * 0.8);
      }
    }

    // Screen anchors for the show's captions, in CSS pixels.
    let anchorsWorld = {};
    function exportAnchors() {
      const out = { t: stageT(), type: stage?.type, safe: { x: view.safe.x / view.k, y: view.safe.y / view.k, w: view.safe.w / view.k, h: view.safe.h / view.k } };
      for (const [key, point] of Object.entries(anchorsWorld)) {
        const p = project(point);
        const [x, y] = lensPoint(p[0] / view.k, p[1] / view.k);
        out[key] = { x, y, s: p[3] / view.k * lens.scale };
      }
      anchors = out;
      stageHook?.(out);
    }

    function drawPieces() {
      const list = [];
      const visible = new Set();
      const occupied = new Set(state.players.filter(player => !player.bankrupt).map(player => player.position));
      for (const position of occupied) for (const player of representatives(position)) visible.add(player.id);
      const finished = state.phase === 'finished';
      for (const player of state.players) {
        const piece = pieces.get(player.id);
        if (!piece || piece.alpha <= 0 || (!piece.path && !piece.gone && !visible.has(player.id))) continue;
        const p = project(piece.pos);
        if (!onScreen(p, 40)) continue;
        list.push({ player, piece, p });
      }
      const leader = entry => entry.player.id === actorId() || entry.player.id === tracked;
      list.sort((a, b) => Number(leader(a)) - Number(leader(b)) || b.p[2] - a.p[2]);
      for (const { player, piece, p } of list) {
        const colors = colorsOf(player.id);
        const isCurrent = player.id === actorId() && !finished;
        const isTracked = player.id === tracked;
        const prominent = isCurrent || isTracked;
        const scale = prominent ? 1.07 : 0.76;
        const s = p[3];
        const ground = project([piece.pos[0], piece.pos[1], 0]);
        g.globalAlpha = piece.alpha;
        // Shadow and a coloured base disc: the seat colour survives at any zoom.
        const rx = Math.max((prominent ? 5.5 : 3) * view.k, 1.02 * s * scale), ry = rx * (0.35 + view.sp * 0.5);
        g.fillStyle = 'rgba(15,12,25,0.35)';
        g.beginPath(); g.ellipse(ground[0], ground[1] + ry * 0.25, rx * 1.15, ry * 1.15, 0, 0, TAU); g.fill();
        g.fillStyle = colors.G;
        g.beginPath(); g.ellipse(p[0], p[1], rx, ry, 0, 0, TAU); g.fill();
        g.strokeStyle = isCurrent ? '#ffd27a' : isTracked ? '#fffaf0' : colors.T;
        g.lineWidth = (prominent ? 2.15 : 1) * view.k;
        g.stroke();
        if (isCurrent && !reduced) {
          const pulse = (ambient * 1.2) % 1;
          g.globalAlpha = (1 - pulse) * 0.8;
          g.strokeStyle = '#ffd27a';
          g.beginPath(); g.ellipse(ground[0], ground[1], rx * (1.2 + pulse * 1.4), ry * (1.2 + pulse * 1.4), 0, 0, TAU); g.stroke();
          g.globalAlpha = piece.alpha;
        }
        const image = Sprites.render(player.id, colors);
        if (image) {
          const height = Math.max(stage ? 1.9 * scale : 3.85 * scale, (prominent ? 22 : 13) * view.k / s);
          const box = drawSprite(image, [piece.pos[0], piece.pos[1], piece.pos[2] + 0.25], height, { alpha: piece.alpha });
          if (isCurrent || isTracked) {
            const bounce = reduced || piece.path ? 0 : Math.abs(Math.sin(ambient * 3)) * 3;
            const mx = Math.round(box[0]), my = Math.round(box[1] - 6 - bounce);
            g.fillStyle = isCurrent ? '#ffd27a' : '#fffaf0';
            g.strokeStyle = '#1b1a2b';
            g.lineWidth = 1;
            g.beginPath(); g.moveTo(mx - 5, my - 5); g.lineTo(mx + 5, my - 5); g.lineTo(mx, my + 1); g.closePath(); g.fill(); g.stroke();
          }
        }
        g.globalAlpha = 1;
      }
    }

    function drawFocusPulse() {
      for (const effect of effects) {
        if (effect.type !== 'focus') continue;
        const f = layout.frames[effect.tile];
        if (!f) continue;
        const k = clamp((clock - effect.start) / effect.duration, 0, 1);
        g.globalAlpha = (1 - k) * 0.9;
        g.strokeStyle = '#fffaf0';
        g.lineWidth = 2;
        const grow = 1 + k * 0.6;
        const pts = [[-5, -ARCADE], [5, -ARCADE], [5, LANE], [-5, LANE]].map(([u, v]) => project(at(f, u * grow, (v - 2) * grow + 2, 0.05)));
        path(pts); g.stroke();
        g.globalAlpha = 1;
      }
      if (turnRoute) return;
      const current = state.players.find(player => player.id === state.current);
      if (current && state.phase !== 'finished') {
        const f = layout.frames[current.position];
        if (f) {
          const pulse = reduced ? 0.6 : 0.45 + Math.sin(ambient * 3) * 0.2;
          g.globalAlpha = pulse;
          g.strokeStyle = '#ffd27a';
          g.lineWidth = 2;
          const pts = [[-4.8, 0.1], [4.8, 0.1], [4.8, LANE - 0.4], [-4.8, LANE - 0.4]].map(([u, v]) => project(at(f, u, v, 0.05)));
          path(pts); g.stroke();
          g.globalAlpha = 1;
        }
      }
    }

    function drawTurnRoute() {
      if (!turnRoute) return;
      const { points, stops, from, to, arrived } = turnRoute;
      const f = layout.frames[to];
      const k = view.k;
      g.save();
      g.lineJoin = 'round';
      g.lineCap = 'round';
      const dst = [[-4.64, 3.43], [4.64, 3.43], [4.64, 5.78], [-4.64, 5.78]].map(([u, v]) => project(at(f, u, v, 0.05)));
      path(dst);
      g.fillStyle = arrived ? '#ffcf5850' : '#ffd78a23';
      g.fill();
      g.strokeStyle = '#39281cd9';
      g.lineWidth = (arrived ? 4 : 3) * k;
      g.stroke();
      g.strokeStyle = arrived ? '#ffe6a5' : '#e8b462';
      g.lineWidth = (arrived ? 2 : 1.4) * k;
      g.stroke();

      g.globalAlpha = arrived ? 0.66 : 1;
      g.beginPath();
      for (const [i, point] of points.entries()) {
        const [x, y] = project(point);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = '#32251ee6';
      g.lineWidth = 5 * k;
      g.stroke();
      g.strokeStyle = '#ffe3a1';
      g.lineWidth = 2.35 * k;
      g.stroke();
      for (const index of stops) {
        const [x, y] = project(lanePoint(index));
        const end = index === to || index === from;
        g.beginPath();
        g.arc(x, y, (end ? 5.1 : 2.5) * k, 0, TAU);
        g.fillStyle = index === from ? '#29353c' : '#ffe3a1';
        g.fill();
        if (end) {
          g.lineWidth = 1.65 * k;
          g.strokeStyle = index === from ? '#ffe3a1' : '#39281c';
          g.stroke();
        }
      }
      g.restore();
    }

    // ---- labels ----------------------------------------------------------------------------
    function chip(player, extra) {
      const node = document.createElement('i');
      const colors = colorsOf(player.id);
      node.style.background = colors.T;
      node.style.color = colors.G;
      node.style.borderColor = colors.G;
      node.textContent = trader(player.id).mark || player.name?.[0] || '?';
      node.title = player.name || trader(player.id).name;
      if (extra) node.className = 'hb-extra';
      return node;
    }

    function placeLabels() {
      const k = view.k;
      const placed = [];
      const zoomed = cam.zoom >= 1.55;
      const current = turnRoute?.to ?? state.players.find(player => player.id === state.current)?.position;
      const trackedPos = tracked ? state.players.find(player => player.id === tracked)?.position : undefined;
      const cx = view.safe.x + view.safe.w / 2, cy = view.safe.y + view.safe.h / 2;
      const order = [];
      for (let index = 0; index < layout.count; index++) {
        const f = layout.frames[index];
        const visitors = visitorsAt(index);
        let priority = index === current ? 0 : index === selected ? 1 : index === trackedPos ? 1.5 : visitors.length > 4 ? 2 : visitors.length && zoomed ? 3 : 6;
        if (!zoomed && priority === 6) priority = 99;
        const near = cutaway(f) > 0.6;
        const anchor = near ? at(f, 0, 4.25, 0.06) : at(f, 0, -5.2, (tileTop[index] || 4.5) + 0.35);
        const p = project(anchor);
        const distance = Math.hypot(p[0] - cx, p[1] - cy) / Math.max(view.w, view.h);
        order.push({ index, x: p[0], y: p[1], near, visitors, priority, distance });
      }
      order.sort((a, b) => a.priority - b.priority || a.distance - b.distance);
      let shownPlain = 0;
      for (const item of order) {
        const label = labels[item.index];
        if (!label) continue;
        const tile = state.tiles[item.index] || {};
        const detailed = tile.type === 'property' && (item.priority <= 1.5 || (cam.zoom > 2.7 && item.distance < 0.26));
        const visibleVisitors = item.priority <= 2 || item.index === selected ? item.visitors : [];
        const key = visibleVisitors.map(player => player.id).join(',') + '|' + (tile.owner || '') + '|' + (tile.level || 0) + '|' + detailed + '|' + state.weather.kind;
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
          label.button.title = [tile.name, ownership, n ? visibleVisitors.map(p => p.name).join('、') : ''].filter(Boolean).join(' · ');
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
        const left = item.x / k - label.width / 2, top = item.near ? item.y / k + 8 : item.y / k - label.height - 2;
        const box = [left, top, left + label.width, top + label.height];
        const S = view.safe;
        const inside = item.priority < 99 && left > S.x / k - label.width * 0.3 && top > S.y / k - 4 && box[2] < (S.x + S.w) / k + label.width * 0.3 && box[3] < (S.y + S.h) / k;
        const overlaps = placed.some(o => box[0] < o[2] + 2 && box[2] > o[0] - 2 && box[1] < o[3] + 1 && box[3] > o[1] - 1);
        let show = inside && (!overlaps || item.priority <= 1);
        if (show && item.priority === 6 && ++shownPlain > (cam.zoom > 2.5 ? 8 : 4)) show = false;
        if (show) placed.push(box);
        if (show !== label.shown) {
          label.button.classList.toggle('is-hidden', !show);
          label.button.tabIndex = show ? 0 : -1;
          label.shown = show;
        }
        label.button.classList.toggle('is-current', item.index === current && state.phase !== 'finished');
        label.button.classList.toggle('is-selected', item.index === selected);
        if (show) {
          label.button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
          label.button.style.zIndex = String(Math.round(200 - item.priority * 20));
        }
      }
      // District names: visible in the overview, out of the way once zoomed in.
      for (const district of districtLabels) {
        const f = sideFrame(layout, district.side, layout.outer + 3);
        const p = project([f.cx, f.cy, 2]);
        if (!district.width) {
          district.width = district.button.offsetWidth || 90;
          district.height = district.button.offsetHeight || 30;
        }
        const left = p[0] / k - district.width / 2, top = p[1] / k - district.height / 2;
        const box = [left, top, left + district.width, top + district.height];
        const S = view.safe;
        const inside = left > S.x / k + 2 && top > S.y / k + 2 && box[2] < (S.x + S.w) / k - 2 && box[3] < (S.y + S.h) / k - 2;
        const overlaps = placed.some(o => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]);
        const show = cam.zoom < 1.9 && inside && !overlaps;
        if (show) placed.push(box);
        district.button.classList.toggle('is-hidden', !show);
        district.button.tabIndex = show ? 0 : -1;
        district.button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      }
    }

    function pop(index, text, kind, stack = 0) {
      const f = layout.frames[index];
      if (!f) return;
      const [px, py] = project(at(f, 0, 2.6, 5.5));
      const node = document.createElement('span');
      node.className = 'pop pop-' + kind;
      node.textContent = text;
      node.style.left = Math.round(px / view.k) + 'px';
      node.style.top = Math.round(py / view.k - stack * 18) + 'px';
      popLayer.append(node);
      while (popLayer.childElementCount > 12) popLayer.firstElementChild.remove();
      setTimeout(() => node.remove(), reduced ? 2200 : 1700);
    }

    // ---- loop ------------------------------------------------------------------------------
    function cameraMoving() {
      return Math.abs(cam.yaw - goal.yaw) + Math.abs(cam.pitch - goal.pitch) + Math.abs(cam.zoom - goal.zoom) * 0.5 +
        (Math.abs(cam.tx - goal.tx) + Math.abs(cam.ty - goal.ty) + Math.abs(cam.tz - goal.tz)) * 0.01 > 0.0008 || safeMoving();
    }

    // Eased by elapsed time rather than per frame, so a slow machine (or a screen recorder)
    // sees the same camera move in the same time as a fast one.
    let cameraLag = 105;
    function stepCamera(dt) {
      const k = reduced ? 1 : 1 - Math.exp(-dt / cameraLag);
      for (const key of ['yaw', 'pitch', 'zoom', 'tx', 'ty', 'tz']) {
        cam[key] += (goal[key] - cam[key]) * k;
        if (Math.abs(goal[key] - cam[key]) < (key === 'tx' || key === 'ty' || key === 'tz' ? 0.02 : 0.0004)) cam[key] = goal[key];
      }
      const ks = reduced ? 1 : 1 - Math.exp(-dt / 170);
      for (const key of ['x', 'y', 'w', 'h']) {
        view.safe[key] += (safeGoal[key] - view.safe[key]) * ks;
        if (Math.abs(safeGoal[key] - view.safe[key]) < 0.5) view.safe[key] = safeGoal[key];
      }
    }
    const safeMoving = () => ['x', 'y', 'w', 'h'].some(key => view.safe[key] !== safeGoal[key]);

    function stepEnvironment(dt) {
      const k = reduced ? 1 : Math.min(1, dt * 0.0016);
      env.rain += (env.rainGoal - env.rain) * k;
      env.night += (env.nightGoal - env.night) * k;
      env.wet += ((env.rainGoal > 0.5 ? 1 : env.nightGoal > 0.5 ? 0.6 : 0) - env.wet) * k * 0.6;
      if (Math.abs(env.rain - env.rainGoal) < 0.01) env.rain = env.rainGoal;
      if (Math.abs(env.night - env.nightGoal) < 0.01) env.night = env.nightGoal;
      // Dusk by default; grey-blue under monsoon rain; deep blue night with lanterns.
      const dusk = [1.03, 0.96, 0.9], wet = [0.74, 0.8, 0.9], night = [0.56, 0.6, 0.84];
      env.tint = stageTint([0, 1, 2].map(i => mix(mix(dusk[i], wet[i], env.rain), night[i], env.night * (1 - env.rain * 0.5))));
      env.key = '|' + env.tint.map(v => v.toFixed(2)).join(',');
      if (env.rain > 0.6 && !reduced && lightning <= 0 && Math.random() < dt / 9000) lightning = 1;
      lightning = Math.max(0, lightning - dt / 260);
    }

    function render(dt) {
      if (stage) stageShot();
      stepCamera(dt);
      motionLod = cameraMoving() && !reduced && !stage ? 1 : 0;
      stepEnvironment(dt);
      followTarget();
      setupView();
      const camKey = [cam.yaw, cam.pitch, cam.zoom, cam.tx, cam.ty, cam.tz, view.safe.x, view.safe.y, view.safe.w, view.safe.h].map(v => v.toFixed(4)).join(',') + '|' + view.w + 'x' + view.h + '|' + quality + motionLod;
      const stageKey = stage ? stage.type + stage.tile + ':' + stageBuildKey() : '';
      const gk = camKey + env.key + (env.wet * 10 | 0) + '|' + tilesSig + '|' + selected + '|' + (stage ? stage.type + stage.tile + (stageT() >= STRIKE) : '');
      if (gk !== groundKey) {
        const g0 = performance.now();
        drawGroundLayer();
        perf.ground = performance.now() - g0;
        groundKey = gk;
      }
      const sk = camKey + env.key + (env.rain > 0.5) + (env.night > 0.5) + '|' + tilesSig + '|' + selected + '|' + turnRoute?.to + '|' + stageKey;
      if (sk !== solidKey) {
        perf.rebuilds++;
        const s0 = performance.now();
        buildSolidLayer();
        perf.solid = performance.now() - s0;
        solidKey = sk;
      }
      g = context;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, view.w, view.h);
      g.imageSmoothingEnabled = false;
      g.drawImage(groundCanvas, 0, 0);
      drawWater();
      if (state && !stage) drawFocusPulse();
      g.drawImage(solidCanvas, 0, 0);
      solidCtx.imageSmoothingEnabled = false;
      // Boats sort among themselves; static solids are already down.
      items = [];
      const staticSmoke = smokeSources.length;
      const staticLamps = lampPoints.length;
      buildBoats();
      if (onScreen(project([0, 0, 6]), 120)) buildLandmark();
      items.sort((a, b) => b.depth - a.depth);
      g.lineWidth = 0.6;
      for (const item of items) { haze = hazeFor(item.depth); item.draw(); }
      haze = 0;
      items = [];
      drawFlags();
      drawSmoke();
      drawLights();
      smokeSources.length = staticSmoke;
      lampPoints.length = staticLamps;
      if (!stage) drawTurnRoute();
      if (state) drawPieces();
      if (stage) {
        anchorsWorld = {};
        drawStage();
      }
      drawBirds();
      drawRain();
      applyLens();
      if (stage) exportAnchors();
      if (state) {
        const lk = camKey + '|' + tilesSig + '|' + selected + '|' + tracked + '|' + state.current + '|' + state.phase + '|' + turnRoute?.to + '|' + state.weather.kind + '|' +
          state.players.map(player => player.bankrupt ? 'x' : player.position).join(',');
        if (lk !== labelKey) {
          labelKey = lk;
          const l0 = performance.now();
          placeLabels();
          perf.labels = performance.now() - l0;
        }
      }
    }

    function animating() {
      return cameraMoving() || Math.abs(env.rain - env.rainGoal) + Math.abs(env.night - env.nightGoal) > 0.01 || effects.length > 0 || Boolean(stage && stageT() < 1);
    }

    const walking = () => [...pieces.values()].some(piece => piece.path);
    function resolveWalkers() {
      const done = waiters;
      waiters = [];
      done.forEach(resolve => resolve());
    }

    function snapWalks() {
      for (const piece of pieces.values()) {
        if (!piece.path) continue;
        piece.pos = piece.path.points.at(-1).slice();
        piece.path = null;
      }
      arriveTurn();
      resolveWalkers();
    }

    function frame(now) {
      frameRequest = 0;
      if (!active || document.hidden) return;
      const elapsed = now - lastFrame;
      const busy = dirty || animating() || walking();
      // Ambient-only frames run at ~30 fps; anything the player caused runs every frame.
      if (!busy && elapsed < 32) {
        frameRequest = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(100, elapsed || 16);
      lastFrame = now;
      clock = now;
      if (!reduced) ambient += dt / 1000;
      for (let i = effects.length - 1; i >= 0; i--) if (clock - effects[i].start > effects[i].duration) effects.splice(i, 1);
      const moving = state ? advancePieces() : false;
      const t0 = performance.now();
      render(dt);
      perf.last = performance.now() - t0;
      perf.avg = perf.avg ? perf.avg * 0.95 + perf.last * 0.05 : perf.last;
      perf.frames++;
      governor(perf.last, busy);
      dirty = false;
      if (waiters.length && !walking()) resolveWalkers();
      if (moving || animating() || !reduced) frameRequest = requestAnimationFrame(frame);
    }

    // Adapt detail to the machine: sustained slow ambient frames drop a quality step.
    function governor(ms, busy) {
      if (busy) return;
      if (ms > 22) { slowFrames++; fastFrames = 0; } else if (ms < 7) { fastFrames++; slowFrames = 0; }
      if (slowFrames > 20 && quality > 0) { quality--; slowFrames = 0; }
      if (fastFrames > 240 && quality < 2) { quality++; fastFrames = 0; }
    }

    function invalidate() {
      dirty = true;
      if (!frameRequest && active) frameRequest = requestAnimationFrame(frame);
    }

    // The canvas spans the window; `safe` is the part of it not under the panels, where the
    // board is framed. During a show the panels slide away and the safe area eases out to
    // the whole window, so the scene widens without a resize or a cut.
    const safeGoal = { x: 0, y: 0, w: 320, h: 200 };
    let safeMode = 'panel';
    function measureSafe(snap) {
      const rect = canvas.parentElement.getBoundingClientRect();
      const inner = safeEl?.getBoundingClientRect();
      const k = view.k;
      if (safeMode === 'full' || !inner || !inner.width) {
        const top = safeMode === 'full' ? Math.min(96, rect.height * 0.1) : 0;
        Object.assign(safeGoal, { x: 0, y: top * k, w: view.w, h: view.h - top * 2 * k });
      } else {
        Object.assign(safeGoal, { x: (inner.left - rect.left) * k, y: (inner.top - rect.top) * k, w: inner.width * k, h: inner.height * k });
      }
      if (snap || reduced) Object.assign(view.safe, safeGoal);
      invalidate();
    }

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const cssWidth = Math.max(200, Math.round(rect.width));
      const cssHeight = Math.max(160, Math.round(rect.height));
      const k = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
      view.k = k;
      view.w = Math.round(cssWidth * k);
      view.h = Math.round(cssHeight * k);
      for (const c of [canvas, groundCanvas, solidCanvas, shadowCanvas]) {
        c.width = view.w;
        c.height = view.h;
      }
      canvas.style.width = cssWidth + 'px';
      canvas.style.height = cssHeight + 'px';
      labels.forEach(label => { label.width = 0; });
      districtLabels.forEach(label => { label.width = 0; });
      labelKey = '';
      groundKey = solidKey = '';
      measureSafe(true);
      invalidate();
    }

    // ---- camera control ----------------------------------------------------------------------
    function shortestYaw(value) {
      let delta = value - goal.yaw;
      delta = ((delta + Math.PI) % TAU + TAU) % TAU - Math.PI;
      return goal.yaw + delta;
    }
    const clampPitch = value => clamp(value, 0.38, 1.42);
    const clampZoom = value => clamp(value, 0.85, 4.6);
    function clampTarget() {
      const r = Math.hypot(goal.tx, goal.ty), max = layout.outer + 10;
      if (r > max) { goal.tx *= max / r; goal.ty *= max / r; }
    }
    const inwardYaw = f => Math.atan2(f.ix, f.iy);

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
      const yaw = shortestYaw(inwardYaw(f));
      const target = at(f, 0, 0.9);
      goal.yaw = yaw;
      goal.pitch = landed ? 0.89 : 0.94;
      goal.zoom = landed ? 4.1 : 3.25;
      goal.tx = target[0];
      goal.ty = target[1];
      goal.tz = 0;
      if (!landed && turnRoute?.to === index) {
        const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
        const horizontal = turnRoute.points.map(([x, y]) => x * cos - y * sin);
        const vertical = turnRoute.points.map(([x, y]) => x * sin + y * cos);
        const x0 = Math.min(...horizontal), x1 = Math.max(...horizontal);
        const y0 = Math.min(...vertical), y1 = Math.max(...vertical);
        const x = (x0 + x1) / 2;
        const y = (y0 + y1) / 2;
        const S = safeGoal;
        const units = Math.min(S.w / (layout.outer * 2.2), S.h / (layout.outer * 1.64));
        goal.zoom = clamp(Math.min(S.w * 0.86 / (units * (x1 - x0 + 24)), S.h * 0.76 / (units * (y1 - y0 + 22))), 1.35, goal.zoom);
        goal.tx = mix(x * cos + y * sin, target[0], 0.16);
        goal.ty = mix(-x * sin + y * cos, target[1], 0.16);
      }
      clampTarget();
    }

    function focusOn(index, zoom, pitch) {
      const f = layout.frames[index];
      if (!f) return false;
      const p = at(f, 0, 0.5);
      goal.tx = p[0]; goal.ty = p[1]; goal.tz = 0;
      goal.yaw = shortestYaw(inwardYaw(f));
      goal.zoom = Math.max(goal.zoom, zoom);
      if (pitch !== undefined) goal.pitch = pitch;
      clampTarget();
      return true;
    }

    function focusSide(side) {
      const index = Math.min(layout.count - 1, side * layout.per + Math.floor(layout.per / 2));
      const f = layout.frames[index];
      const mid = sideFrame(layout, side, layout.apo - 1);
      leaveDirection();
      goal.tx = mid.cx; goal.ty = mid.cy; goal.tz = 0;
      goal.yaw = shortestYaw(inwardYaw(f));
      goal.zoom = Math.max(1.9, Math.min(goal.zoom, 2.2));
      goal.pitch = clamp(goal.pitch, 0.55, 0.85);
      invalidate();
    }

    function followTarget() {
      if (!state) return;
      const id = tracked || (follow ? state.current : null);
      if (!id) return;
      const piece = pieces.get(id);
      const player = state.players.find(item => item.id === id);
      if (!piece || !player) return;
      goal.tx = piece.pos[0];
      goal.ty = piece.pos[1];
      goal.tz = 0;
      const f = layout.frames[player.position];
      if (f) goal.yaw = shortestYaw(inwardYaw(f));
    }

    // ---- input ---------------------------------------------------------------------------------
    let drag = null;
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('pointerdown', event => {
      const rect = canvas.getBoundingClientRect();
      const sx = (event.clientX - rect.left) * view.k, sy = (event.clientY - rect.top) * view.k;
      const pan = event.button === 2 || event.shiftKey || event.button === 1;
      drag = {
        x: event.clientX, y: event.clientY, yaw: goal.yaw, pitch: goal.pitch, moved: false, id: event.pointerId, pan,
        anchor: pan ? unproject(sx, sy) : null, tx: goal.tx, ty: goal.ty,
      };
    });
    canvas.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 5) {
        drag.moved = true;
        canvas.setPointerCapture?.(event.pointerId);
        leaveDirection();
      }
      if (!drag.moved) return;
      if (drag.pan && drag.anchor) {
        const rect = canvas.getBoundingClientRect();
        const here = unproject((event.clientX - rect.left) * view.k, (event.clientY - rect.top) * view.k);
        if (here) {
          goal.tx -= here[0] - drag.anchor[0];
          goal.ty -= here[1] - drag.anchor[1];
          clampTarget();
          cam.tx = goal.tx; cam.ty = goal.ty;
        }
      } else {
        goal.yaw = drag.yaw - dx * 0.008;
        if (event.pointerType === 'mouse') goal.pitch = clampPitch(drag.pitch + dy * 0.005);
      }
      invalidate();
    });
    const endDrag = event => {
      if (!drag || drag.id !== event.pointerId) return;
      const wasClick = !drag.moved;
      drag = null;
      if (wasClick && event.type === 'pointerup' && event.button === 0) pick(event);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('dblclick', event => {
      const index = pickIndex(event);
      if (index !== null) { leaveDirection(); focusOn(index, 3.15, 0.84); pulse(index); invalidate(); }
    });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = (event.clientX - rect.left) * view.k, sy = (event.clientY - rect.top) * view.k;
      const before = goal.zoom;
      const step = Math.sign(event.deltaY) * -Math.min(0.5, Math.abs(event.deltaY) / 300) * Math.max(1, before * 0.6);
      const after = clampZoom(before + step);
      if (after === before) return;
      leaveDirection();
      const point = unproject(sx, sy);
      if (point && after > before) {
        const k = 1 - before / after;
        goal.tx += (point[0] - goal.tx) * k;
        goal.ty += (point[1] - goal.ty) * k;
      } else if (after <= 1.05) {
        goal.tx *= 0.5; goal.ty *= 0.5;
      }
      goal.zoom = after;
      clampTarget();
      invalidate();
    }, { passive: false });

    function pickIndex(event) {
      const rect = canvas.getBoundingClientRect();
      const sx = (event.clientX - rect.left) * view.k, sy = (event.clientY - rect.top) * view.k;
      const point = unproject(sx, sy);
      if (point) {
        for (const f of layout.frames) {
          const dx = point[0] - f.cx, dy = point[1] - f.cy;
          const u = dx * f.tx + dy * f.ty, v = dx * f.ix + dy * f.iy;
          if (Math.abs(u) <= TW / 2 && v >= -DEPTH && v <= LANE + 1) return f.index;
        }
      }
      // Clicked a facade above the ground: nearest building face in screen space.
      let best = null;
      for (const f of layout.frames) {
        const p = project(at(f, 0, -2, (tileTop[f.index] || 5) * 0.5));
        const d = Math.hypot(p[0] - sx, p[1] - sy);
        const limit = TW * p[3] * 0.6;
        if (d < limit && (!best || p[2] < best.depth)) best = { index: f.index, depth: p[2] };
      }
      return best ? best.index : null;
    }

    function pick(event) {
      const index = pickIndex(event);
      if (index !== null) onSelect(index);
    }

    function pulse(index) {
      effects.push({ type: 'focus', tile: index, start: performance.now(), duration: 1600 });
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement);
    if (safeEl) new ResizeObserver(() => measureSafe(false)).observe(safeEl);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) snapWalks();
      else invalidate();
    });
    resize();

    return {
      update(game, fresh = [], options = {}) {
        const fresh0 = state === null || options.reset;
        state = game;
        if (game.tiles.length !== layout.count) {
          layout = buildLayout(game.tiles.length);
          styleCache.clear();
          buildLabels();
          pieces.clear();
          groundKey = solidKey = '';
        }
        speed = options.speed || speed;
        if (options.reset) {
          pieces.clear();
          resolveWalkers();
          effects.length = 0;
          popLayer.replaceChildren();
          tracked = null;
          turnRoute = null;
          directingRoute = false;
        }
        const roll = !options.silent && fresh.find(event => event.type === 'roll');
        if (roll) {
          turnRoute = readRoute(roll);
          directingRoute = false;
        }
        syncPieces(fresh0 || !active || document.hidden);
        tilesSig = game.tiles.map(tile => (tile.owner || '') + (tile.level || '')).join(',');
        const kind = game.weather?.kind;
        env.rainGoal = kind === 'rain' || kind === 'monsoon' || kind === 'storm' ? 1 : 0;
        env.nightGoal = kind === 'lantern' || kind === 'night' ? 1 : 0;
        if (fresh0) {
          env.rain = env.rainGoal;
          env.night = env.nightGoal;
        }
        const amounts = new Map();
        for (const event of fresh) {
          const data = event.data || {};
          const tile = data.tile ?? game.players.find(player => player.id === event.player)?.position;
          if (event.type === 'delivery') {
            effects.push({
              type: 'delivery', tile: tile ?? 0, start: performance.now(),
              duration: reduced ? 600 : Math.max(1400, 3600 / Math.sqrt(speed)),
              goods: Object.entries(data.needs || {}).flatMap(([key, count]) => Array(count).fill(key)),
            });
          }
          if (event.type === 'lantern') effects.push({ type: 'lantern', start: performance.now(), duration: 1800 });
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
        setupView();
        const delay = fresh0 ? 0 : (reduced ? 0 : Math.min(900, 140 * 8 / Math.sqrt(speed)));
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
        invalidate();
      },
      select(index) {
        selected = index;
        invalidate();
      },
      // Play an event on the board (see SHOTS); null ends it and returns the camera to where
      // it was before the first staged event of this turn.
      stage(spec) {
        if (spec && layout.frames[spec.tile]) {
          if (!stage) savedGoal = { ...goal };
          stage = { ...spec, start: performance.now(), manual: false };
          clock = performance.now();
        } else if (stage) {
          stage = null;
          cameraLag = 105;
          anchorsWorld = {};
          anchors = {};
          if (savedGoal) Object.assign(goal, savedGoal, { yaw: shortestYaw(savedGoal.yaw) });
          savedGoal = null;
          shadeCache.clear();
        }
        groundKey = solidKey = labelKey = '';
        layer.classList.toggle('is-staging', Boolean(stage));
        invalidate();
      },
      onStage(hook) {
        stageHook = hook;
      },
      setSafeMode(mode) {
        safeMode = mode === 'full' ? 'full' : 'panel';
        measureSafe(false);
      },
      get anchors() {
        return anchors;
      },
      get staging() {
        return stage ? { type: stage.type, tile: stage.tile, t: stageT() } : null;
      },
      setActive(value) {
        active = value;
        if (value) resize();
        else snapWalks();
      },
      setReduced(value) {
        reduced = value;
        if (value) snapWalks();
        invalidate();
      },
      rotate(step) {
        leaveDirection();
        goal.yaw += step;
        invalidate();
      },
      tilt() {
        leaveDirection();
        const presets = [0.45, 0.76, 0.99, 1.37];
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
      resetCamera() {
        leaveDirection();
        Object.assign(goal, HOME, { yaw: shortestYaw(HOME.yaw) });
        invalidate();
      },
      setFollow(value) {
        directingRoute = false;
        follow = Boolean(value);
        if (follow) {
          tracked = null;
          goal.zoom = Math.max(goal.zoom, 2.1);
          goal.pitch = clamp(goal.pitch, 0.5, 0.8);
        }
        invalidate();
      },
      get follow() {
        return follow;
      },
      directTurn(index) {
        follow = false;
        tracked = null;
        if (index === null) {
          // Opening shot: low three-quarter view down the first street, from the ferry
          // terminal towards 骑楼咖啡街, the rest of the ring receding across the bay.
          directingRoute = false;
          const a = layout.frames[0], b = layout.frames[Math.min(layout.count - 1, 5)];
          const p = a && b ? at(a, 0, 0.6) : [0, 0];
          const q = a && b ? at(b, 0, 0.6) : [0, 0];
          Object.assign(goal, {
            yaw: shortestYaw((a ? inwardYaw(layout.frames[2]) : HOME.yaw) - 0.62),
            pitch: 0.56, zoom: 2.7, tx: mix(p[0], q[0], 0.42), ty: mix(p[1], q[1], 0.42), tz: 0
          });
          clampTarget();
        } else {
          if (!layout.frames[index]) return false;
          directingRoute = true;
          frameTurn(index, !turnRoute || turnRoute.to !== index || turnRoute.arrived || reduced);
        }
        invalidate();
        return true;
      },
      // Centre the camera on a tile, facing its shopfront from the bay.
      focusTile(index, options = {}) {
        if (!Number.isInteger(index) || !layout.frames[index]) return false;
        directingRoute = false;
        follow = false;
        if (!options.keepTrack) tracked = null;
        focusOn(index, options.zoom ?? 3.25, options.pitch ?? 0.86);
        pulse(index);
        invalidate();
        return true;
      },
      // Focus a merchant and keep the camera on their piece as it moves (null to stop).
      focusPlayer(id) {
        if (!state || !id) { tracked = null; invalidate(); return false; }
        const player = state.players.find(item => item.id === id);
        if (!player) return false;
        directingRoute = false;
        tracked = id;
        follow = false;
        focusOn(player.position, 3.35, 0.86);
        pulse(player.position);
        invalidate();
        return true;
      },
      track(id) {
        tracked = id || null;
        invalidate();
      },
      get tracked() {
        return tracked;
      },
      camera() {
        return { yaw: goal.yaw, pitch: goal.pitch, zoom: goal.zoom, x: goal.tx, y: goal.ty };
      },
      setCamera(spec) {
        Object.assign(goal, spec);
        invalidate();
      },
      // Resolves once every piece has finished walking.
      settle() {
        if (!walking() || !active || document.hidden) return Promise.resolve();
        return new Promise(resolve => {
          waiters.push(resolve);
          invalidate();
        });
      },
      // CSS-pixel position of a tile's street spot inside the canvas.
      projectTile(index) {
        if (!layout.frames[index]) return [0, 0];
        const [x, y] = project(lanePoint(index));
        return [x / view.k, y / view.k];
      },
      stats() {
        return { quality, tiles: layout.count, width: view.w, height: view.h, zoom: cam.zoom, ms: +perf.last.toFixed(2), groundMs: +(perf.ground || 0).toFixed(2), solidMs: +(perf.solid || 0).toFixed(2), labelMs: +(perf.labels || 0).toFixed(2), avgMs: +perf.avg.toFixed(2), rebuilds: perf.rebuilds, frames: perf.frames };
      },
    };
  }

  globalThis.CityHarbour = {
    mount,
    injectStyle, // shared label CSS (.hb-district, .hb-shop, .hb-owner …), also used by the WebGL harbour
    layout: buildLayout,
    get frames() { return buildLayout(world.tiles.length).frames; },
  };
})();
