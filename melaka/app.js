const icons = {
  theme:
    '<path d="M20.6 14.3A9 9 0 0 1 9.7 3.4 9 9 0 1 0 20.6 14.3Z"/><path d="m17 3 .7 2.3L20 6l-2.3.7L17 9l-.7-2.3L14 6l2.3-.7Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  motion: '<path stroke-width="3.3" d="M8 5v14M16 5v14"/>',
  resume: '<path d="M7 4v16l13-8Z"/>',
  show: '<path d="M1 12C7 2 17 2 23 12 17 22 7 22 1 12Z"/><circle cx="12" cy="12" r="3"/>',
  clean: '<path d="m3 3 18 18M9 5c5-1 10 2 14 7l-3.5 4M6 7.3 1 12c4 6 9 8 15 6M10 10a3 3 0 0 0 4 4"/>',
  full: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  wide: '<path d="m2 6 6-2 8 2 6-2v14l-6 2-8-2-6 2ZM8 4v14m8-12v14"/>',
  clock:
    '<path d="M5 21h14M7 21V7h10v14M5 7l7-5 7 5ZM12 18v3"/><circle cx="12" cy="12" r="3"/><path d="M12 10v2h1.5"/>',
  street:
    '<path d="M4 11v10h16V11M2 9l2-6h16l2 6c0 4-5 4-5 0 0 4-5 4-5 0 0 4-5 4-5 0 0 4-5 4-5 0ZM7 9l1-6m4 0v6m5 0-1-6M9 21v-6h6v6"/>',
  cruise: '<path d="M6 11V6h12v5M12 6V2M3 20q2 2 5 0 4 2 8 0 2 2 5 0M5 17l-3-5 10-3 10 3-3 5M12 9v8"/>',
  director: '<circle cx="12" cy="12" r="9.6"/><path d="m9 7 8 5-8 5Z"/>',
  play: '<g transform="rotate(-11 12 12)"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7.5 7.5h.1m8.9 0h.1m-4.7 4.5h.1m-4.5 4.5h.1m8.9 0h.1" stroke-width="2.5"/></g>',
};
function icon(id, k = id, txt = '') {
  $(id).innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[k] + '</svg>' + txt;
}
for (let key of Object.keys(icons)) if ($(key)) icon(key, key, $(key).textContent);
const agentModels = [];
const trackRingGeo = new T.RingGeometry(0.68, 0.94, 40);
function makeTrackTagTexture(label, accent) {
  return tex(448, 116, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const padX = 16,
      pillH = 68,
      pillY = 12,
      r = 34;
    const text = '★ ' + String(label || '商号').slice(0, 14);
    g.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    const textW = Math.min(w - 96, g.measureText(text).width);
    const pillW = Math.max(180, Math.min(w - padX * 2, textW + 84));
    const x = (w - pillW) / 2;
    g.save();
    g.shadowColor = 'rgba(12, 6, 2, 0.72)';
    g.shadowBlur = 12;
    g.shadowOffsetY = 4;
    g.beginPath();
    g.roundRect(x, pillY, pillW, pillH, r);
    const bg = g.createLinearGradient(0, pillY, 0, pillY + pillH);
    bg.addColorStop(0, '#1e3832f5');
    bg.addColorStop(1, '#0d1f1df5');
    g.fillStyle = bg;
    g.fill();
    g.restore();
    g.lineWidth = 4;
    g.strokeStyle = '#ffe197';
    g.beginPath();
    g.roundRect(x, pillY, pillW, pillH, r);
    g.stroke();
    // Small downward pointer triangle
    g.fillStyle = '#ffe197';
    g.beginPath();
    g.moveTo(w / 2 - 12, pillY + pillH + 1);
    g.lineTo(w / 2 + 12, pillY + pillH + 1);
    g.lineTo(w / 2, pillY + pillH + 19);
    g.closePath();
    g.fill();
    // Accent dot inside left edge
    g.fillStyle = accent || '#ffd978';
    g.beginPath();
    g.arc(x + 28, pillY + pillH / 2, 8, 0, TAU);
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#fff4d4';
    g.stroke();
    // Crisp text with comfortable side padding
    g.fillStyle = '#fff5dc';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, x + 48, pillY + pillH / 2 + 1, pillW - 68);
  });
}
function refreshTrackVisuals() {
  for (const [i, p] of agentModels.entries()) {
    const tracked = Boolean(battle.tracked && p.seat === battle.tracked);
    if (p.trackRing) p.trackRing.visible = tracked;
    if (p.trackTag) {
      p.trackTag.visible = tracked;
      if (tracked) {
        const label = typeof displayName === 'function' ? displayName(p.seat) : p.name;
        if (p.trackLabel !== label) {
          p.trackTag.material.map?.dispose();
          p.trackTag.material.map = makeTrackTagTexture(label, palette[i]);
          p.trackTag.material.needsUpdate = true;
          p.trackLabel = label;
        }
      }
    }
  }
}
function syncPeople(game) {
  for (const [i, seat] of game.players.entries()) {
    if (!agentModels[i]) {
      const p = { id: [3, 2, 0, 1][i] ?? i, col: parseInt(palette[i].slice(1), 16) };
      agentModels.push(p);
      const root = (p.root = new T.Group());
      scene.add(root);
      const stand = new T.Group();
      post(stand, 0, 0.109, 0, 0.509, 0.556, 0.211, p.col, 40);
      for (let [y, r] of [
        [0.026, 0.552],
        [0.204, 0.514],
      ])
        post(stand, 0, y, 0, r, r, 0.041, gold, 40, metals);
      post(stand, 0, 0.244, 0, 0.46, 0.474, 0.055, p.col, 40);
      finish(root);
      const trackRing = new T.Mesh(
        trackRingGeo,
        new T.MeshBasicMaterial({
          color: 0xffdf7a,
          transparent: true,
          opacity: 0.9,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      );
      trackRing.rotation.x = -PI / 2;
      trackRing.position.y = 0.036;
      trackRing.visible = false;
      root.add(trackRing);
      p.trackRing = trackRing;
      const trackTag = new T.Sprite(
        new T.SpriteMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      );
      trackTag.scale.set(3.45, 0.89, 1);
      trackTag.position.y = 2.62;
      trackTag.renderOrder = 60;
      trackTag.visible = false;
      root.add(trackTag);
      p.trackTag = trackTag;
      p.trackLabel = '';
      let s = new T.Mesh(planeG, new T.MeshBasicMaterial({ transparent: true, map: shade.map, depthWrite: false }));
      s.scale.set(1.79, 1.65, 1);
      s.rotation.x = -PI / 2;
      s.position.y = 0.011;
      root.add(s);
      const sunShade = new T.Mesh(
        planeG,
        new T.MeshBasicMaterial({ transparent: true, map: shade.map, depthWrite: false, opacity: 0.65 }),
      );
      sunShade.scale.set(3.87, 1.52, 1);
      sunShade.rotation.x = -PI / 2;
      sunShade.position.set(-0.894, 0.012, 0.16);
      root.add(sunShade);
      p.sunShade = sunShade;
      const rig = obj(root, 0, 0.259, 0, -0.283);
      p.rig = rig;
      p.model = CityHarbourMerchants.create(p.id, { G: p.col, T: 0xffd995 });
      p.model.body.scale.setScalar(0.956);
      rig.add(p.model.body);
      root.traverse((m) => {
        if (m.isMesh) m.castShadow = false;
      });
      p.dir = 1;
    }

    const p = agentModels[i];
    p.seat = seat.id;
    p.name = seat.name;
    p.at = seat.position;
  }
  agentModels.forEach((p, i) => (p.root.visible = !!game.players[i] && !game.players[i].bankrupt));
  refreshTrackVisuals();
}
let clock = 0,
  acting = null,
  tourT = 0,
  paused = false,
  dusk = false,
  mode = 'wide',
  focusRoad = null,
  shopIndex = 6;
let tipTimer, keyFrameTimer;
function tip(txt, dur = 2250) {
  clearTimeout(tipTimer);
  $('toast').textContent = txt;
  $('toast').classList.add('on');
  tipTimer = setTimeout(() => $('toast').classList.remove('on'), dur);
}

// River crossing uses a separate crossingBoat. Steps on the bridge track the curved deck.
const crossingBoat = obj(scene),
  boatBatch = new T.Group();
oval(boatBatch, 0, 0.018, 0, 1.58, 0.336, 0.753, 0x70291e);
oval(boatBatch, 0, 0.118, 0, 1.57, 0.235, 0.747, 0xffae3a);
oval(boatBatch, 0, 0.169, 0, 1.485, 0.196, 0.67, 0x523025);
for (let i = -4; i <= 4; i++) cube(boatBatch, i * 0.245, 0.35, 0, 0.219, 0.059, 1.05 - 0.037 * i * i, 0xb87945);
for (let side of [-1, 1]) rod(boatBatch, [side * 1.04, 0.11, 0], [side * 1.786, 0.68, 0], 0.104, brass);
finish(crossingBoat);
crossingBoat.visible = false;
function animatePeople(t) {
  crossingBoat.visible = false;
  if (voyage) stagePeople();
  const live = agentModels.filter((p) => p.root.visible);
  for (const p of live) {
    let [x, z, base = 0] = road[p.at],
      lift = 0,
      moving = false,
      step = 0,
      heading = -0.32,
      action = '',
      progress = 0;
    let size = 0.94;
    if (acting?.p === p) {
      const elapsed = (performance.now() - acting.start) * acting.speed;
      const seg = acting.parts.find((k) => k.end >= elapsed) || acting.parts.at(-1);
      const f = sat((elapsed - seg.start) / (seg.end - seg.start)),
        ease = smooth(f);
      const [a, b, h = 0] = road[seg.i],
        [A, B, H = 0] = road[seg.j];
      x = mix(a, A, ease);
      z = mix(b, B, ease);
      base = mix(h, H, ease);
      moving = elapsed < acting.duration;
      step = elapsed * 0.021;
      lift = 0.263 * sin(PI * f);
      heading = Math.atan2(A - a, B - b);
      if (h || H) base = max(base, br(x - bg.position.x) + 0.07);
      if (voyage && !(seg.j % stopsPerDistrict)) {
        if (f < 0.5) {
          x = a + f * 1.45;
          z = b;
          base = h;
          size = 0.94 * (1 - smooth(f * 2));
        } else {
          x = A - (1 - f) * 1.45;
          z = B;
          base = H;
          size = 0.94 * smooth((f - 0.5) * 2);
        }
        heading = 1.57;
      }
      if (!voyage && seg.j === 0) {
        moving = false;
        heading = 0.76;
        z += 1.85 * sin(PI * f);
        lift = 0.23 * sin(PI * f);
        crossingBoat.visible = f > 0.012 && f < 0.985;
        crossingBoat.position.set(x, base + lift - 0.314, z);
        crossingBoat.rotation.z = 0.044 * sin(PI * 6 * f);
        crossingBoat.scale.setScalar(min(1, f * 8, (1 - f) * 8));
      }
    } else {
      const group = live.filter((q) => q.at === p.at && q !== acting?.p),
        n = group.length;
      if (n > 1) {
        const j = group.indexOf(p),
          cols = min(n, Math.ceil(sqrt(n * 1.8))),
          rows = Math.ceil(n / cols);
        size = min(0.83, 2.79 / cols, 2.1 / rows);
        const lateral = ((j % cols) - (min(cols, n - cols * Math.floor(j / cols)) - 1) * 0.5) * size * 1.18;
        const depth = (Math.floor(j / cols) - (rows - 1) * 0.5) * size * 1.07;
        x += lateral;
        z += depth;
        if (base) base = br(x - bg.position.x) + 0.12;
      }
      if (p.bonus != null && t - p.bonus < 0.9) {
        action = 'bonus';
        progress = sat((t - p.bonus) / 0.9);
      }
    }
    p.sunShade.material.opacity = 0.67 - night.value * 0.43;
    const isTracked = Boolean(battle.tracked && p.seat === battle.tracked);
    if (isTracked) size = max(size, 0.9);
    p.root.scale.setScalar(size);
    p.root.position.set(x, base + 0.069 + lift, z);
    if (p.trackRing?.visible) {
      const pulse = 1 + 0.11 * sin(t * 4.2);
      p.trackRing.scale.setScalar(pulse);
      p.trackRing.material.opacity = 0.66 + 0.28 * (0.5 + 0.5 * sin(t * 4.2));
    }
    if (p.trackTag?.visible) p.trackTag.position.y = 2.66 + 0.09 * sin(t * 3.1);
    if (!paused)
      p.rig.rotation.y += Math.atan2(sin(heading - p.rig.rotation.y), cos(heading - p.rig.rotation.y)) * 0.32;
    p.model.pose(t, step, moving, false, sin(t * 0.6 + p.id) * 0.13, action, progress);
  }
}
const modes = ['wide', 'clock', 'street', 'cruise', 'director', 'follow'];
let navYaw = 0,
  navTilt = 0,
  zoom = 1,
  lastCam = null,
  transition = 1,
  startCam,
  freeze = null,
  hidden = false;
function choose(m) {
  startCam = lastCam?.slice();
  if (startCam && freeze) startCam.splice(0, 3, ...camera.position.toArray());
  mode = m;
  document.body.classList.toggle('detail', m === 'purchase');
  freeze = null;
  navYaw = navTilt = 0;
  zoom = 1;
  transition = startCam ? 0 : 1;
  tourT = 0;
  modes.forEach((i) => $(i).setAttribute('aria-pressed', i === m ? 'true' : 'false'));
  if (m === 'follow') {
    const targetSeat = typeof followTargetSeat === 'function' ? followTargetSeat() : battle.focus;
    focusRoad = agentModels.find((p) => p.seat === targetSeat) || agentModels[0];
  }
  if (typeof renderTrackBar === 'function') renderTrackBar();
}
function shot(m, t) {
  let f = sin(t * 0.19);
  if (m === 'purchase') return shopShot(shopIndex);
  if (voyage && viewDistrict !== 3 && !['director', 'follow'].includes(m)) return vistaShot(m, t);
  if (m === 'clock') return [2.31 + f * 1.18, 7.1, 19.31, -8.76, 4.84, 0.96, 33.6];
  if (m === 'street') return [-6.2 + f * 0.91, 6.36, 16.3, 9.21, 2.86, 0.61, 34.4];
  if (m === 'cruise')
    return [
      -3.3 + 1.21 * f,
      4.62 + 0.474 * cos(t * 0.17),
      19.72,
      -0.58 + boatPos.x * 0.17,
      1.97,
      -2.25 + boatPos.z * 0.29,
      37.4,
    ];
  if (m === 'follow') {
    if (!focusRoad) return shot('wide', t);
    const { x, y, z } = focusRoad.root.position;
    return [x - 2.72, 7.54 + y, z + 10.45, x, 1.38 + y, z - 0.67, 36];
  }
  if (m === 'director') {
    const seq = ['wide', 'clock', 'cruise', 'street', 'wide'],
      i = Math.floor(t / 6) % 4;
    let k = smooth(((t % 6) - 2.12) / 3.88);
    let to = shot(seq[i + 1], t);
    return shot(seq[i], t).map((q, j) => mix(q, to[j], k) + (j === 1 ? sin(k * PI) * 1.14 : 0));
  }
  return [0.45 + 0.55 * sin(t * 0.086), 13.12 + 0.147 * sin(t * 0.19), 35.92, 0, 1.83, 0.37, 32.4];
}
function place(dt) {
  transition = min(1, transition + dt / (mode === 'follow' ? 0.776 : 1.32));
  let target = freeze || shot(mode, tourT);
  const a = target.map((u, i) => (startCam && transition < 1 ? mix(startCam[i], u, smooth(transition)) : u));
  if (mode === 'follow' && transition >= 1 && lastCam)
    for (let i = 0; i < 6; i++) a[i] = mix(lastCam[i], a[i], 1 - Math.exp(-dt * 6));
  lastCam = a;
  const aim = v(a[3], a[4], a[5]),
    offset = v(a[0], a[1], a[2]).sub(aim),
    sphere = new T.Spherical().setFromVector3(offset);
  sphere.radius *= zoom;
  sphere.theta += navYaw;
  sphere.phi = min(1.511, max(0.414, sphere.phi + navTilt));
  camera.position.copy(aim).add(offset.setFromSpherical(sphere));
  camera.lookAt(aim);
  camera.updateMatrixWorld();
  camera.fov = (2 * Math.atan(Math.tan((a[6] * PI) / 360) * max(1, min(1.23, 1.7 / camera.aspect))) * 180) / PI;
  camera.updateProjectionMatrix();
  postMat.uniforms.focus.value = sphere.radius * 0.964;
}
function manual() {
  if (freeze || !lastCam) return;
  freeze = lastCam.slice();
  startCam = null;
  transition = 1;
  mode = 'free';
  document.body.classList.remove('detail');
  for (let m of modes) $(m).setAttribute('aria-pressed', 'false');
  if (typeof renderTrackBar === 'function') renderTrackBar();
}
let grip = null;
const stage = $('stage');
stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  grip = [e.clientX, e.clientY];
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (!grip || Math.hypot(e.clientX - grip[0], e.clientY - grip[1]) < 2) return;
  manual();
  navYaw = T.MathUtils.clamp(navYaw - (e.clientX - grip[0]) * 0.0038, -0.692, 0.692);
  navTilt = T.MathUtils.clamp(navTilt - (e.clientY - grip[1]) * 0.0039, -0.887, 0.187);
  grip = [e.clientX, e.clientY];
});
stage.onpointercancel =
  stage.onlostpointercapture =
  stage.onpointerup =
    () => {
      grip = null;
    };
stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    manual();
    zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.00125), 0.46, 1.31);
  },
  { passive: false },
);
stage.ondblclick = () => choose('wide');
function pause() {
  paused = !paused;
  pausedDirty = true;
  icon('motion', paused ? 'resume' : 'motion');
  $('motion').title = paused ? '继续动画' : '暂停动画';
  $('motion').setAttribute('aria-pressed', paused);
  $('motion').setAttribute('aria-label', paused ? '继续动画' : '暂停动画');
}
function lights() {
  dusk = !dusk;
  $('theme').setAttribute('aria-pressed', dusk);
  $('theme').title = (dusk ? '回到黄昏' : '入夜') + '  ·  L';
  icon('theme', dusk ? 'sun' : 'theme');
}
const lampPools = [];
for (const [x, y, z] of [
  [-9.4, 1, 3],
  [6.28, 1, -0.368],
  [11.8, 1.43, 3.36],
  [0.14, 3.32, -2.7],
  [2.55, 2.12, 7.26],
  [-9.7, 1.06, 7.41],
]) {
  const l = new T.PointLight(0xffad4c, 0, 6.7, 1.65);
  l.position.set(x, y, z);
  scene.add(l);
  lampPools.push(l);
}
function themeValue(n) {
  for (let p of lampPools) p.intensity = 0.09 + n * 6.46;
  night.value = n;
  key.color.set(0xffd69d).lerp(c(0x8baaf8), n);
  key.intensity = 4.33 - 3.14 * n;
  rim.color.set(0xffad56).lerp(c(0x779dff), n);
  rim.intensity = 2.12 - 1.18 * n;
  skyLight.color.set(0xffe7d8).lerp(c(0x6c8bed), n);
  skyLight.intensity = 0.98 - n * 0.27;
  scene.environmentIntensity = 0.25 - n * 0.181;
  scene.fog.color.set(0xffce8b).lerp(c(0x182443), n);
  ambientMat.emissiveIntensity = 0.19 + n * 1.82;
  lamps.emissiveIntensity = 2.5 + 3.72 * n;
  glowMat.opacity = 0.57 + n * 0.53;
  dial.emissiveIntensity = 0.66 + n * 2.67;
  dust.material.opacity = 0.35 + n * 0.436;
}
function wake() {
  clearTimeout(keyFrameTimer);
  document.body.classList.add('awake');
  keyFrameTimer = setTimeout(() => document.body.classList.remove('awake'), 2200);
}
function hide() {
  hidden = !hidden;
  document.body.classList.toggle('hidden', hidden);
  if (hidden) {
    $('clean').blur();
    wake();
  }
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (e) {
    tip('请使用浏览器的全屏模式');
  }
}
window.addEventListener('pointermove', () => {
  if (hidden) wake();
});
let last = 0,
  count = 0,
  total = 0,
  checks = 0,
  pausedDirty = true;
const bubbleWorldPos = new T.Vector3();
function updateThoughtBubblePos() {
  const el = $('thoughtBubble');
  if (!el) return;
  const b = battle?.bubble;
  if (!b || hidden || $('sheet')?.open || $('arcade')?.open) {
    el.hidden = true;
    return;
  }
  const p = agentModels.find((m) => m.seat === b.seatId);
  if (!p || !p.root.visible) {
    el.hidden = true;
    return;
  }
  const headY = p.trackTag?.visible ? 3.55 : 2.85;
  bubbleWorldPos.set(p.root.position.x, p.root.position.y + headY * p.root.scale.y, p.root.position.z);
  bubbleWorldPos.project(camera);
  if (bubbleWorldPos.z > 1) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let px = (bubbleWorldPos.x * 0.5 + 0.5) * vw;
  let py = (-bubbleWorldPos.y * 0.5 + 0.5) * vh - 16;
  const panel = $('thoughtPanel');
  const panelRightReserve = panel && !panel.hidden ? panel.offsetWidth + 28 : 20;
  const halfW = Math.max(125, (el.offsetWidth || 260) / 2);
  const bh = Math.max(110, el.offsetHeight || 130);
  px = Math.max(halfW + 14, Math.min(vw - panelRightReserve - halfW, px));
  py = Math.max(bh + 96, Math.min(vh - 148, py));
  el.style.transform = 'translate3d(' + Math.round(px) + 'px,' + Math.round(py) + 'px,0) translate(-50%,-100%)';
}
function update(dt) {
  let delta = paused ? 0 : dt;
  clock += delta;
  tourT += delta;
  timestamp.value = clock;
  const targetNight = dusk
    ? 1
    : battle.game.weather.kind === 'rain'
      ? 0.61
      : battle.game.weather.kind === 'lantern'
        ? 0.89
        : voyage
          ? places[viewDistrict].light
          : 0;
  const n = night.value + (targetNight - night.value) * min(1, dt * 2.23);
  themeValue(abs(n - targetNight) < 0.002 ? targetNight : n);
  animatePeople(clock);
  riverTraffic(clock);
  decorate(clock, delta);
  if (voyage) stageLife(clock, delta);
  place(dt);
  updateThoughtBubblePos();
  mirrorAge += dt;
  paint(clock, paused || !!grip || transition < 1 || mode === 'follow' || mode === 'director');
}
function loop(now) {
  const d = Math.max(0, (now - last) / 1000);
  last = now;
  if (document.hidden) {
    requestAnimationFrame(loop);
    return;
  }
  if (count > 18 && d < 0.42 && !paused && checks < 2) {
    total += d;
    if (count % 56 === 0) {
      if (total / (checks ? 56 : 37) > 0.049) {
        scale *= 0.78;
        resize();
      }
      total = 0;
      checks++;
    }
  }
  count++;
  if (!paused || pausedDirty || transition < 1 || Math.abs(Number(dusk) - night.value) > 0.0001) {
    update(min(0.1, d));
    pausedDirty = false;
  }
  requestAnimationFrame(loop);
}
for (let event of ['wheel', 'pointermove', 'keydown', 'click', 'resize'])
  window.addEventListener(
    event,
    () => {
      pausedDirty = true;
    },
    { passive: true },
  );
window.addEventListener('resize', resize);
for (const a of tourists)
  a.body.traverse((m) => {
    if (m.isMesh) m.castShadow = false;
  });
launch.traverse((m) => {
  if (m.isMesh) m.castShadow = false;
});
