let viewDistrict = -1,
  tourHandle = null;
function vistaShot(m, t) {
  const d = viewDistrict,
    yaw = sin(t * 0.22),
    wide = d === 2;
  if (m === 'clock')
    return [
      1.7 + yaw * 1.3,
      wide ? 8.65 : 5.61,
      wide ? 21.1 : 17.6,
      0,
      wide ? 8 : 4.26,
      wide ? -7 : -4.26,
      wide ? 39.35 : 34,
    ];
  if (m === 'street') return [-1.4 + 1.11 * yaw, 6.5, 21.4, 8.8, 2.6, 0.85, 34.2];
  if (m === 'cruise') return [10 + 2.48 * yaw, 4.55, 18.7, -4.51, 2.165, 3.11, 35.4];
  // The opening angle follows each street's silhouette. Leave room for the brass
  // stops below and the cable, wheel and tower spires above.
  const [x, y, z, targetX, targetY, targetZ, fov] = [
    [6.24, 14.84, 35.64, 1.13, 2.71, 1.02, 35.06],
    [-8.85, 14.78, 35.87, -1.44, 2.692, 1.03, 35.48],
    [-4.28, 13.57, 38.25, -0.792, 4.384, 1.16, 36.57],
    [],
    [-9.25, 15.46, 35.79, -1.536, 2.767, 1.325, 35.06],
    [9.82, 15.69, 35.28, 1.23, 2.77, 1.216, 35.16],
    [-6.753, 15.312, 35.79, -1.174, 2.505, 1.15, 35.4],
    [5.9, 13.53, 36.414, 1.06, 2.782, 1.25, 34.55],
  ][d];
  return [x + 0.91 * yaw, y, z, targetX, targetY, targetZ, fov];
}
function stagePeople() {
  let actingDistrict = -1;
  if (acting) {
    const elapsed = (performance.now() - acting.start) * acting.speed;
    const s = acting.parts.find((a) => a.end >= elapsed) || acting.parts.at(-1);
    const current = elapsed < (s.start + s.end) * 0.5 ? s.i : s.j;
    actingDistrict = districtOf(current);
    const lockedOther = isTrackedLocked() && acting.p.seat !== battle.tracked;
    if (!lockedOther && actingDistrict !== viewDistrict) enterDistrict(actingDistrict, true);
  }
  for (const [i, p] of agentModels.entries()) {
    const player = battle.game.players[i];
    const visibleNow = p === acting?.p ? actingDistrict === viewDistrict : districtOf(p.at) === viewDistrict;
    p.root.visible = !!player && !player.bankrupt && visibleNow;
  }
}
function stageLife(t, dt) {
  if (viewDistrict === 3) return;
  beca.visible = viewDistrict !== 2 && viewDistrict !== 0 && viewDistrict !== 4;
  beca.position.set(9.14 * sin(0.18 * t), 0.035, viewDistrict === 6 ? 3.71 : 2.63);
  beca.rotation.y = cos(0.18 * t) > 0 ? 0 : PI;
  for (const cb of motionByDistrict[viewDistrict]) cb(t);
  tourists.forEach(({ body, pose }, i) => {
    const u = (t * 0.024 + i * 0.349) % 1;
    const x = (i === 1 ? 1 - u : u) * 27 - 13.5;
    body.position.set(x, 0.012, viewDistrict === 6 ? 3.11 : 1.43 + 0.439 * i);
    body.rotation.y = i === 1 ? -PI / 2 : PI / 2;
    pose(t, t * 8, true, false, 0.11, null, 0);
  });
}
function enterDistrict(d, transitioning = true) {
  if (!Number.isInteger(d) || d < 0 || d > 7 || viewDistrict === d) return;
  clearShopTip();
  buildDistrict(d);
  blocks.forEach((block, i) => (block.visible = i === d));
  viewDistrict = d;
  document.body.dataset.district = String(d);
  sea.geometry = d === 3 ? canalGeometry : bay;
  sea.visible = d === 3 || coastal.includes(d);
  launch.visible = d === 3;
  if (d !== 3) boatPos.set(80, 0, 80);
  beca.visible = true;
  burstStart = -12;
  renderer.shadowMap.needsUpdate = true;
  mirrorAge = 100;
  pausedDirty = true;
  const title = document.querySelector('.title p');
  title.textContent = places[d].title;
  $('clock').title = places[d].title + ' · 2';
  $('street').title = '沿街商铺 · 3';
  $('cruise').title = '街景 · 4';
  if (transitioning) {
    const wipe = $('pageWipe');
    wipe.getAnimations().forEach((animation) => animation.cancel());
    wipe.animate(
      [
        { opacity: 0.92, transform: 'translateX(-70%) skewX(-18deg)' },
        { opacity: 0.65, offset: 0.36 },
        { opacity: 0, transform: 'translateX(74%) skewX(-18deg)' },
      ],
      { duration: 410 },
    );
    if (mode !== 'follow') choose('wide');
  }
  refreshAtlas();
}
function browse(d) {
  if (acting || battle.busy || battle.pending) {
    if (battle.running) stopPlay();
    return tip('等本手结束，就能自由看街景');
  }
  stopTour();
  stopPlay();
  $('sheet').close();
  const tp = trackedPlayer();
  if (battle.trackLock && tp && districtOf(tp.position) !== d) {
    battle.trackLock = false;
    tip('已自由浏览街区，点顶部「回到它」可恢复锁定');
  }
  if (viewDistrict === d) choose('wide');
  else enterDistrict(d);
  if (paused) pause();
  const site = places[d];
  report(site.latin + '　·　' + (d + 1) + ' / 8', site.title, site.mark);
  $('callout').hidden = true;
  renderTrackBar();
}
function stopTour() {
  clearInterval(tourHandle);
  tourHandle = null;
  $('replay').textContent = '巡游八景';
  $('replay').setAttribute('aria-pressed', 'false');
}
function tourToggle() {
  if (tourHandle) return stopTour();
  if (battle.busy || acting) return tip('请在本手结束后开始巡游');
  stopPlay();
  if (paused) pause();
  choose('wide');
  $('replay').textContent = '停止巡游';
  $('replay').setAttribute('aria-pressed', 'true');
  const visit = () => {
    if ($('sheet').open || document.hidden || battle.busy || acting) return;
    enterDistrict((viewDistrict + 1) % 8);
    const site = places[viewDistrict];
    report(site.latin + '　·　' + (viewDistrict + 1) + ' / 8', site.title, site.mark);
  };
  visit();
  tourHandle = setInterval(visit, 5600);
}
function refreshAtlas() {
  const game = battle.game;
  if (!game || !$('routeBar')) return;
  const tp = trackedPlayer(),
    trackedDistrict = tp && !tp.bankrupt ? districtOf(tp.position) : -1;
  for (let j = 0; j < 8; j++) {
    const b = $('route' + j),
      here = game.players.filter((p) => !p.bankrupt && districtOf(p.position) === j),
      hasTracked = j === trackedDistrict;
    b.setAttribute('aria-pressed', String(viewDistrict === j));
    b.classList.toggle('has-tracked', hasTracked);
    b.title =
      places[j].title +
      ' · ' +
      (here.length ? here.map((p) => (p.id === battle.tracked ? '★' : '') + displayName(p.id)).join('、') : '暂无商号');
    b.querySelector('small').textContent = (hasTracked ? '★' : '') + (here.length ? here.length : '');
  }
  if ($('sheet').open && $('districtGrid')) renderGrid();
}
function renderGrid() {
  const g = battle.game;
  $('districtGrid').innerHTML = places
    .map((site, d) => {
      const cells = g.tiles
        .slice(d * stopsPerDistrict, (d + 1) * stopsPerDistrict)
        .map((t, k) => {
          const n = stopsPerDistrict * d + k,
            pIndex = g.players.findIndex((p) => p.id === t.owner),
            hasTracked = Boolean(battle.tracked && g.players.some((p) => !p.bankrupt && p.id === battle.tracked && p.position === n)),
            ownedTracked = Boolean(battle.tracked && t.owner === battle.tracked);
          const icons = g.players
            .map((p, i) =>
              !p.bankrupt && p.position === n
                ? '<i class="' +
                  (p.id === battle.tracked ? 'tracked-dot' : '') +
                  '" title="' +
                  esc(fullLabel(p.id)) +
                  '" style="background:' +
                  palette[i] +
                  '"></i>'
                : '',
            )
            .join('');
          const note = t.owner
            ? displayName(t.owner) + ' · ' + t.level + '级'
            : t.type === 'property'
              ? t.price + ' 元'
              : CityGame.arcades[t.arcade] ||
                { start: '起点', dock: '交货', fee: '收费', event: '事件' }[t.type] ||
                '歇脚';
          return (
            '<button class="mapTile' +
            (hasTracked ? ' has-tracked' : '') +
            (ownedTracked ? ' owned-tracked' : '') +
            '" data-cell="' +
            n +
            '" title="' +
            esc(t.name + ' · ' + note) +
            '" style="--tile:' +
            (pIndex >= 0 ? palette[pIndex] : '#e7c47525') +
            '"><span><b>' +
            String(n).padStart(2, '0') +
            '</b>' +
            esc(t.name) +
            '</span><small>' +
            esc(note) +
            '</small><div>' +
            icons +
            '</div></button>'
          );
        })
        .join('');
      return (
        '<div class="regionRow"><button class="regionName" data-visit="' +
        d +
        '" style="--tile:' +
        site.hue +
        '">' +
        site.name +
        '<small>' +
        site.title +
        '</small></button>' +
        cells +
        '</div>'
      );
    })
    .join('');
}
function showAtlas() {
  stopTour();
  sheet(
    '南洋商路 · 全图',
    '<div class="atlasIntro"><small>每行从左向右走，到行末转入下个街区。彩点代表商号，彩边表示店主。点地名看街景，点商铺看租金。</small></div><div id="districtGrid"></div>',
    '8 个街区　 /　80 格　 /　54 间商铺',
  );
  renderGrid();
  $('districtGrid').onclick = (e) => {
    const cell = e.target.closest('[data-cell]'),
      row = e.target.closest('[data-visit]');
    if (!cell && !row) return;
    if (acting || battle.busy || battle.pending) {
      $('sheet').close();
      return tip('当前一手结束后可以自由切换');
    }
    if (row) return browse(+row.dataset.visit);
    const index = +cell.dataset.cell;
    browse(districtOf(index));
    if (shops.has(index)) inspectShop(index);
    else {
      const t = battle.game.tiles[index];
      report('第 ' + index + ' 格　·　' + places[districtOf(index)].name, t.name, t.description || '在此停留');
    }
  };
}
function installAtlas() {
  document.body.classList.add('voyage');
  const bar = document.createElement('nav');
  bar.id = 'routeBar';
  bar.className = 'ui';
  bar.setAttribute('aria-label', '切换街区');
  bar.innerHTML = places
    .map((p, d) => '<button id="route' + d + '" data-index="' + d + '">' + p.name + '<small></small></button>')
    .join('');
  document.body.append(bar);
  const wipe = document.createElement('div');
  wipe.id = 'pageWipe';
  document.body.append(wipe);
  bar.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) browse(+b.dataset.index);
  };
}
function bindAtlas() {
  installShopTip();
  $('atlas').onclick = showAtlas;
  $('replay').onclick = tourToggle;
  $('follow').addEventListener('click', () => {
    const p = battle.game.players.find((q) => q.id === followTargetSeat());
    if (p && !acting) enterDistrict(districtOf(p.position));
  });
  for (const id of ['new', 'setup', 'journal', 'ledger', 'lobby', 'views'])
    $(id).addEventListener('click', stopTour, { capture: true });
  const district = Number(location.hash.replace('#district-', ''));
  if (district > 0 && district < 9 && !location.search.includes('room=')) browse(district - 1);
}
let shopTip;
function clearShopTip() {
  if (!shopTip) return;
  shopTip.hidden = true;
  stage.style.cursor = '';
}
function installShopTip() {
  shopTip = document.createElement('div');
  shopTip.id = 'shopTip';
  shopTip.className = 'ui';
  shopTip.hidden = true;
  document.body.append(shopTip);
  for (const name of ['pointerleave', 'pointerdown', 'wheel']) stage.addEventListener(name, clearShopTip);
  stage.addEventListener('pointermove', (e) => {
    if (
      hidden ||
      tourHandle ||
      e.buttons ||
      acting ||
      battle.running ||
      battle.busy ||
      battle.pending ||
      mode === 'director'
    )
      return clearShopTip();
    const hit = pickShop(e);
    if (!hit) return clearShopTip();
    const n = hit.object.userData.slot,
      t = battle.game.tiles[n];
    const who = t.owner ? seatName(t.owner) + ' · ' + t.level + '级' : '待售 ' + t.price + ' 元';
    shopTip.innerHTML =
      '<b>' + esc(t.name) + '</b><span>' + esc(who) + '　租金 ' + CityGame.rentFor(battle.game, t) + ' 元</span>';
    shopTip.hidden = false;
    shopTip.style.left = Math.min(innerWidth - shopTip.offsetWidth - 14, e.clientX + 18) + 'px';
    shopTip.style.top = Math.max(16, e.clientY - shopTip.offsetHeight - 12) + 'px';
    stage.style.cursor = 'pointer';
  });
}

// A quote is informational until a named action is chosen. Selecting a shop
// merely previews the cash balance, it never sells anything by itself.
function tradeChoice(offer) {
  const g = battle.game,
    cash = g.players[0].cash,
    t = g.tiles[offer.tile],
    box = $('decision');
  const can = (action) => offer.choices.includes(action);
  const purchase = offer.kind === 'buy',
    manage = offer.kind === 'manage';
  const label = manage ? '保留店铺' : purchase ? '买下' : '扩建';
  const title = manage
    ? '要卖掉一间铺子吗？'
    : t.name + '　' + (purchase ? '买下' : '扩建') + '要 ' + offer.cost + ' 元';
  const terms = manage
    ? '本手已结算。可以留着收租，也可以卖一间换现金。'
    : (purchase
        ? '每次收租 ' + offer.rentNow + ' 元'
        : '租金从 ' + offer.rentNow + ' 涨到 ' + offer.rentAfter + ' 元') +
      (offer.shortfall
        ? '，现金还差 ' +
          offer.shortfall +
          ' 元。' +
          (offer.fundingTiles.length ? '可以卖掉其他铺子补足。' : '卖一间也不够，本手只能保留或卖铺。')
        : '，成交后剩 ' + (cash - offer.cost) + ' 元。');
  function choice(action, text, primary = false) {
    return (
      '<button type="button" data-choice="' +
      action +
      '" class="' +
      (primary ? 'primary' : '') +
      '">' +
      esc(text) +
      '</button>'
    );
  }
  if (hidden) hide();
  $('callout').hidden = true;
  battle.pending = true;
  box.innerHTML =
    '<section class="quote"><header><span>第 ' +
    g.round +
    ' 轮　·　' +
    esc(places[districtOf(offer.tile)].name) +
    '</span><b>现金 ' +
    cash +
    ' 元</b></header>' +
    '<h2>' +
    esc(title) +
    '</h2><p>' +
    esc(terms) +
    '</p><div class="actions">' +
    (can(offer.kind) ? choice(offer.kind, label + ' · −' + offer.cost + ' 元', true) : '') +
    choice('pass', manage ? '全部保留' : purchase ? '不买' : '暂不扩建') +
    (can('sell')
      ? '<button type="button" id="saleList" aria-expanded="false">选铺出售 · ' +
        offer.portfolio.length +
        ' 间</button>'
      : '') +
    '</div><div id="salePreview" hidden></div></section>';
  box.hidden = false;
  const panel = $('salePreview');
  if (can('sell')) {
    const toggle = $('saleList');
    panel.innerHTML =
      '<label>要卖的铺子<select id="saleShop">' +
      offer.portfolio
        .map(
          (o) =>
            '<option value="' +
            o.tile +
            '">' +
            esc(o.name) +
            ' · ' +
            o.level +
            ' 级　可收回 ' +
            o.salePrice +
            ' 元</option>',
        )
        .join('') +
      '</select></label><p id="saleTerms"></p><div class="actions" id="saleActions"></div>';
    function preview() {
      const o = offer.portfolio.find((a) => a.tile === Number($('saleShop').value));
      const total = cash + o.salePrice;
      const combined = offer.fundingTiles.includes(o.tile);
      $('saleTerms').textContent =
        '按投入的八折收回 ' +
        o.salePrice +
        ' 元，净资产减少 ' +
        (o.bookValue - o.salePrice) +
        ' 元。卖后不再收取每次 ' +
        o.rent +
        ' 元的租金。';
      $('saleActions').innerHTML =
        choice('sell', '只卖这间 · 剩 ' + total + ' 元') +
        (combined
          ? choice(
              'sell_' + offer.kind,
              '卖后' + (purchase ? '买入' : '扩建') + ' · 剩 ' + (total - offer.cost) + ' 元',
              true,
            )
          : '');
    }
    $('saleShop').onchange = preview;
    toggle.onclick = () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      toggle.textContent = panel.hidden ? '选铺出售 · ' + offer.portfolio.length + ' 间' : '收起卖铺';
      if (!panel.hidden) preview();
    };
  }
  return new Promise((resolve) => {
    box.onclick = (e) => {
      const action = e.target.dataset.choice;
      if (!action || !can(action)) return;
      const selling = action.startsWith('sell');
      const sellTile = selling ? Number($('saleShop').value) : undefined;
      const reason = selling
        ? '玩家选择卖出' + g.tiles[sellTile].name + (action === 'sell' ? '。' : '，再' + label + t.name + '。')
        : '玩家选择' + (action === 'pass' ? '保留现金。' : label + t.name + '。');
      box.hidden = true;
      box.onclick = null;
      battle.pending = false;
      resolve({ action, sellTile, source: 'manual', reason });
    };
  });
}
