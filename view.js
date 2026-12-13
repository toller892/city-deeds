(() => {
  'use strict';

  // Desktop full-screen client: harbour stage, 8-district overview, compact roster for up
  // to 20 merchants, a ledger drawer and an incremental journal. Every render is diffed so
  // a long game (hundreds of events, 20 seats, 64 tiles) never rebuilds the whole DOM.
  const world = globalThis.CityWorld;
  const Sprites = globalThis.CitySprites;
  const traders = Object.fromEntries(world.participants.map((trader, seat) => [trader.id, { ...trader, seat }]));
  const types = { start: '渡口', event: '市讯', fee: '缴费', rest: '歇脚' };
  const typeInfo = { start: '过埠进账 · 交船期货单', event: '抽取市讯', fee: '支付费用', rest: '廊下歇脚' };
  const weatherNames = { clear: '晴', rain: '季风雨', lantern: '夜市灯会' };
  const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  // Same order as the harbour scene's district bands so colours match across views.
  const districtPalette = ['#2f9a96', '#3a5fa8', '#d0533f', '#8a5a32', '#4f8a4a', '#c08a1e', '#8e3b6b', '#5f7480'];
  const arcadeName = index => globalThis.CityGame.arcades[world.tiles[index]?.arcade];
  const majorTypes = new Set(['drum', 'tea', 'boat', 'monsoon', 'lantern', 'delivery', 'bankruptcy', 'finish', 'buy', 'upgrade', 'order_expired']);
  const quietTypes = new Set(['model_request', 'model_received', 'model_accepted', 'model_rejected', 'fallback']);
  const LOG_KEEP = 160;
  const money = new Intl.NumberFormat('zh-CN');
  const byId = id => document.getElementById(id);
  const number = n => String(n).padStart(2, '0');
  const goodKeys = Object.keys(world.goods);
  const svgNS = 'http://www.w3.org/2000/svg';

  const districtTotal = Math.max(1, world.districts?.length || 1);
  function districtName(index) {
    const entry = world.districts?.[index];
    if (typeof entry === 'string') return entry;
    return entry?.name || entry?.title || '第 ' + (index + 1) + ' 区';
  }
  // Tiles carry `district` (0..7) in the 64-tile city; older data only gives property `group`.
  function districtOf(tile, index, count) {
    if (Number.isInteger(tile?.district)) return tile.district;
    if (Number.isInteger(tile?.group)) return tile.group;
    return Math.min(districtTotal - 1, Math.floor(index * districtTotal / Math.max(1, count)));
  }
  const districtColor = index => districtPalette[index % districtPalette.length];

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svg(tag, attrs) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, value);
    return node;
  }

  function setText(node, value) {
    const text = String(value);
    if (node.textContent !== text) node.textContent = text;
  }

  function setAttr(node, name, value) {
    const text = String(value);
    if (node.getAttribute(name) !== text) node.setAttribute(name, text);
  }

  // New seats may arrive before their sprite colours: derive a stable fallback from the seat.
  function palette(id) {
    const known = Sprites.traderColors?.[id];
    if (known) return known;
    const hue = Math.round(((traders[id]?.seat ?? 0) * 137.5) % 360);
    return { G: `hsl(${hue} 55% 34%)`, T: `hsl(${hue} 75% 86%)` };
  }

  function colors(node, id) {
    if (!id) return node;
    const value = palette(id);
    node.style.setProperty('--guild', value.G);
    node.style.setProperty('--tint', value.T);
    return node;
  }

  function sprite(name, tint, scale) {
    if (!Sprites.art?.[name]) return null;
    try { return Sprites.icon(name, tint || {}, '', scale); } catch { return null; }
  }

  function crest(id, withSprite = false) {
    const node = colors(element('span', 'crest'), id);
    const image = withSprite ? sprite(id, palette(id), 1) : null;
    if (image) node.append(image);
    else node.textContent = traders[id]?.mark || '·';
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  // Without sprite art for a good, `named` callers already print the name, others get a short label.
  function goodIcon(key, scale = 2, named = false) {
    const name = world.goods[key]?.name || key;
    if (Sprites.art?.[key]) return Sprites.icon(key, {}, named ? '' : name, scale);
    return named ? document.createTextNode('') : element('span', 'good-text', name.slice(0, 2));
  }

  function renderArchive() {
    byId('world-title').textContent = world.title;
    byId('world-subtitle').textContent = world.subtitle;
    document.title = world.title + ' · ' + world.subtitle;
    byId('world-intro').textContent = world.intro;
    byId('world-timeline').replaceChildren(...(world.timeline || []).map(({ year, title, text }) => {
      const event = element('li');
      event.append(element('span', 'archive-year', year), element('h3', '', title), element('p', '', text));
      return event;
    }));
    byId('world-merchants').replaceChildren(...world.participants.map(trader => {
      const entry = colors(element('li'), trader.id);
      const title = element('h3');
      title.append(crest(trader.id, true), document.createTextNode(trader.name));
      entry.append(title, element('p', '', trader.story || ''));
      return entry;
    }));
    const rules = world.rulesText || [
      '停在商铺（含付租）取得该铺货物印记；买下或升级时再随进货契约多得一份。每种货最多持有 2 份，多的不收。',
      '经过或停在海峡渡口时，先结巡埠周转金，再看货单：货已齐就当场装船领奖，换一张新货单。每次过渡口最多交一单。',
      '同一步里先过渡口、后落地：落点新拿的货要等下一次过渡口才算。',
      '货单写着截止轮次：该轮结束前仍未交货，下次轮到该商号时作废并改接新单，手上的货保留。',
      '季风压港：夜市摊主修雨棚、雨中摊位租金减半、雨沟维修站加收清沟费；雨停那一轮夜市开灯，摊主进账、租金加五成。',
      '破产退市时货物与货单一并作废；最后一轮结束或只剩一家时收官，按现金加铺位账面价值排名，未交货单不计价。',
    ];
    byId('world-rules').replaceChildren(...rules.map(text => element('li', '', text)));
    byId('world-culture').replaceChildren(...(world.culture || []).map(item => {
      const li = element('li');
      const link = element('a', '', item.source);
      link.href = item.link;
      link.rel = 'noreferrer';
      link.target = '_blank';
      li.append(element('h3', '', item.title), element('p', '', item.text), link);
      return li;
    }), ...goodKeys.map(key => {
      const li = element('li', 'good-note');
      const title = element('h3');
      title.append(goodIcon(key, 2, true), document.createTextNode(world.goods[key].name + ' · ' + (world.goods[key].malay || '')));
      li.append(title, element('p', '', world.goods[key].note || ''));
      return li;
    }));
  }

  // Ring placement on a (side × side) grid; side = n/4 + 1, index 0 at the top-left corner.
  function placeTile(index, side) {
    const edge = side - 1;
    if (index < edge) return [index + 1, 1];
    if (index < 2 * edge) return [side, index - edge + 1];
    if (index < 3 * edge) return [side - (index - edge * 2), side];
    return [1, side - (index - edge * 3)];
  }

  function rentText(game, tile) {
    const rent = globalThis.CityGame.rentFor(game, tile);
    if (rent === tile.rent) return '租金 ' + money.format(rent) + ' 元';
    return '租金 ' + money.format(rent) + ' 元（' + (game.weather.kind === 'rain' ? '雨中减半' : '灯会加成') + '，平时 ' + tile.rent + '）';
  }

  function updateChoices(select, choices, current) {
    // Keep the control and its options in place while the user is navigating it.
    choices.forEach((item, index) => {
      const option = select.options[index] || select.appendChild(element('option'));
      if (option.value !== item.value) option.value = item.value;
      if (option.text !== item.label) option.text = item.label;
      if (option.disabled !== Boolean(item.disabled)) option.disabled = Boolean(item.disabled);
    });
    while (select.options.length > choices.length) select.remove(select.options.length - 1);
    if (select.value !== current) select.value = current;
  }

  function mount(handlers) {
    const params = new URLSearchParams(location.search);
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
    const stored = (() => { try { return localStorage.getItem('monsoon-motion'); } catch { return null; } })();
    let reduced = params.get('motion') === 'reduce' || (params.get('motion') !== 'full' && (stored ? stored === 'reduce' : motionQuery.matches));
    let mode = params.get('view') === 'board' ? 'board' : 'harbour';
    let selected = null;          // pinned tile index
    let openId = null;            // merchant whose ledger is open
    let trackedId = null;         // merchant the camera tracks
    let trackedTile = null;
    let lastModel = null;
    let scenic = false;
    let directing = params.get('camera') !== 'free';
    const filter = { text: '', district: -1, here: false, rank: false };
    // Roster density: null = automatic (compact from 16 seats), otherwise the viewer's choice.
    let rosterExpanded = (() => { try { const v = localStorage.getItem('monsoon-roster'); return v === null ? null : v === 'full'; } catch { return null; } })();
    const journal = { open: false, major: false, tracked: false };
    const rows = new Map();
    const boardCells = [];
    const mmTiles = [];
    const districtRows = [];
    let mmTileCount = 0;
    let logState = { first: null, count: 0, key: '' };
    let ledgerKey = '';
    let infoKey = '';
    let diceKey = '';
    let orderKey = '';
    let crowdOpen = false;
    let rankedAtFinish = false;

    renderArchive();

    const harbour = globalThis.CityHarbour.mount({
      canvas: byId('harbour'), layer: byId('stage-layer'), safeEl: byId('stage-safe'),
      onSelect: index => select(index, { toggle: true }),
      onManualCamera: () => setDirector(false),
    });
    const shows = globalThis.CityShow.create({
      root: byId('show'), live: byId('show-live'), harbour,
      onChange: playing => document.body.classList.toggle('show-open', playing),
    });

    const observer = globalThis.CityObserver.mount({
      root: byId('watch-turn'), actor: byId('watch-actor'), route: byId('watch-route'),
      status: byId('watch-status'), detail: byId('watch-detail'), delta: byId('watch-delta'),
      summary: byId('watch-summary'), history: byId('watch-history'), onLocate: index => select(index, { focus: true }),
      afterWalk: () => harbour.settle(),
      onLanding: () => { if (lastModel) renderTileInfo(lastModel.game); },
    });

    function setDirector(enabled) {
      if (directing === enabled && !enabled) return;
      directing = enabled;
      setAttr(byId('cam-follow'), 'aria-pressed', enabled);
      setText(byId('cam-follow'), enabled ? '导播开启' : '自由镜头');
      if (enabled) {
        trackedId = null;
        trackedTile = null;
        selected = null;
        harbour.select(null);
        harbour.track?.(null);
        if (mode === 'harbour' && observer.tile !== null) directScene(observer.tile);
        if (lastModel) render(lastModel);
      }
    }

    function directScene(index) {
      if (typeof harbour.directTurn === 'function') harbour.directTurn(index);
      else harbour.focusTile(index, { zoom: 2.15, pitch: 0.81 });
    }

    function manualCamera(action) {
      setDirector(false);
      action();
      if (lastModel) render(lastModel);
    }

    const announce = text => { byId('ui-live').textContent = text; };

    // ---- selection, focus and tracking --------------------------------------------
    function focusScene(index) {
      if (index === null || index === undefined) return;
      if (typeof harbour.focusTile === 'function') harbour.focusTile(index);
    }

    // Locating another tile moves the camera away, which ends any tracking.
    function select(index, options = {}) {
      if (index !== null) setDirector(false);
      selected = options.toggle && index === selected ? null : index;
      harbour.select(selected);
      if (selected !== null && options.focus) {
        if (trackedId && playerOf(trackedId)?.position !== selected) trackedId = null;
        if (trackedId && typeof harbour.focusPlayer === 'function') harbour.focusPlayer(trackedId);
        else focusScene(selected);
      }
      if (lastModel) render(lastModel);
    }

    function playerOf(id) {
      return lastModel?.game.players.find(player => player.id === id);
    }

    function openLedger(id, options = {}) {
      const player = playerOf(id);
      if (!player) return;
      openId = id;
      ledgerKey = '';
      if (options.focus !== false) select(player.position, { focus: true });
      else if (lastModel) render(lastModel);
      if (options.announce !== false) announce(player.name + '，位于 ' + (lastModel.game.tiles[player.position]?.name || ''));
    }

    function closeLedger() {
      if (!openId) return false;
      const id = openId;
      openId = null;
      if (lastModel) render(lastModel);
      rows.get(id)?.button.focus({ preventScroll: true });
      return true;
    }

    // The camera keeps following the tracked merchant's piece (harbour.focusPlayer).
    function setTracked(id) {
      trackedId = id === trackedId ? null : id;
      trackedTile = null;
      if (trackedId) {
        setDirector(false);
        const player = playerOf(trackedId);
        if (player) {
          trackedTile = player.position;
          select(player.position, { focus: true });
          announce('镜头追踪 ' + player.name);
        }
      } else {
        harbour.track?.(null);
        announce('取消追踪');
      }
      if (lastModel) render(lastModel);
    }

    function stepMerchant(delta) {
      const ids = visibleIds();
      if (!ids.length) return;
      const at = ids.indexOf(openId);
      const next = ids[(at + delta + ids.length) % ids.length] ?? ids[0];
      openLedger(next);
      rows.get(next)?.li.scrollIntoView({ block: 'nearest' });
    }

    // ---- motion, mode, fullscreen, scenic ------------------------------------------
    function setReduced(value, persist) {
      reduced = value;
      harbour.setReduced(value);
      shows.setReduced(value);
      document.documentElement.classList.toggle('reduce-motion', value);
      setAttr(byId('motion'), 'aria-pressed', value);
      byId('motion').textContent = value ? '动效已减' : '减动效';
      if (persist) {
        try { localStorage.setItem('monsoon-motion', value ? 'reduce' : 'full'); } catch { /* storage may be unavailable */ }
      }
    }
    motionQuery.addEventListener?.('change', event => {
      let saved = null;
      try { saved = localStorage.getItem('monsoon-motion'); } catch { /* ignore */ }
      if (!saved) setReduced(event.matches, false);
    });

    function setMode(value) {
      mode = value;
      const is3d = mode === 'harbour';
      byId('board').hidden = is3d;
      byId('stage-hint').hidden = !is3d;
      document.querySelector('.stage-wrap').classList.toggle('is-board', !is3d);
      byId('camera-tools').hidden = !is3d;
      setAttr(byId('view-3d'), 'aria-pressed', is3d);
      setAttr(byId('view-board'), 'aria-pressed', !is3d);
      harbour.setActive(is3d);
      if (is3d && directing && observer.tile !== null) directScene(observer.tile);
      if (lastModel) render(lastModel);
    }

    function setScenic(value) {
      scenic = value;
      document.body.classList.toggle('is-scenic', value);
      setAttr(byId('scenic'), 'aria-pressed', value);
      byId('scenic-exit').hidden = !value;
      if (value) byId('scenic-exit').focus({ preventScroll: true });
    }

    function toggleFullscreen() {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        const request = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
        if (!request) announce('此浏览器不支持全屏');
        else request.catch(() => announce('浏览器拒绝了全屏请求'));
      }
    }
    function syncFullscreen() {
      const on = Boolean(document.fullscreenElement);
      setAttr(byId('fullscreen'), 'aria-pressed', on);
      byId('fullscreen').textContent = on ? '退出全屏' : '全屏';
      document.body.classList.toggle('is-fullscreen', on);
      document.dispatchEvent(new CustomEvent('monsoon:fullscreen', { detail: { fullscreen: on } }));
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('fullscreenerror', () => announce('无法进入全屏'));

    function setJournal(open) {
      journal.open = open;
      byId('journal-body').hidden = !open;
      setAttr(byId('journal-toggle'), 'aria-expanded', open);
      if (open && lastModel) renderLog(lastModel.logs || [], true);
    }

    // ---- wiring ---------------------------------------------------------------------
    byId('start').onclick = () => handlers.start();
    byId('step').onclick = () => handlers.step();
    byId('reset').onclick = () => handlers.reset();
    byId('export').onclick = () => handlers.exportLog();
    byId('speed').onchange = event => handlers.setSpeed(Number(event.target.value));
    byId('motion').onclick = () => setReduced(!reduced, true);
    const sound = globalThis.CityAudio;
    function syncSound() {
      const on = sound && !sound.muted;
      setAttr(byId('sound'), 'aria-pressed', !on);
      byId('sound').textContent = on ? '声音 开' : '已静音';
      byId('sound').title = (on ? '关闭声音' : '打开声音') + ' (M)' + (sound && !sound.unlocked && on ? ' · 第一次点击后开始发声' : '');
    }
    function toggleSound() {
      sound?.unlock();
      sound?.setMuted(!sound.muted);
      syncSound();
      announce(sound?.muted ? '已静音' : '声音已打开');
    }
    byId('sound').onclick = toggleSound;
    syncSound();
    byId('scenic').onclick = () => setScenic(!scenic);
    byId('scenic-exit').onclick = () => setScenic(false);
    byId('fullscreen').onclick = toggleFullscreen;
    byId('view-3d').onclick = () => setMode('harbour');
    byId('view-board').onclick = () => setMode('board');
    byId('cam-left').onclick = () => manualCamera(() => harbour.rotate(-Math.PI / 4));
    byId('cam-right').onclick = () => manualCamera(() => harbour.rotate(Math.PI / 4));
    byId('cam-tilt').onclick = () => manualCamera(() => harbour.tilt());
    byId('cam-in').onclick = () => manualCamera(() => harbour.zoom(0.35));
    byId('cam-out').onclick = () => manualCamera(() => harbour.zoom(-0.35));
    byId('cam-reset').onclick = () => manualCamera(() => {
      harbour.resetCamera();
      trackedId = null;
    });
    byId('cam-follow').onclick = () => setDirector(!directing);
    setAttr(byId('cam-follow'), 'aria-pressed', directing);
    setText(byId('cam-follow'), directing ? '导播开启' : '自由镜头');
    byId('archive-open').onclick = () => byId('archive').showModal?.();
    byId('archive-close').onclick = () => byId('archive').close();
    byId('journal-toggle').onclick = () => setJournal(!journal.open);
    byId('log-major').onclick = () => {
      journal.major = !journal.major;
      setAttr(byId('log-major'), 'aria-pressed', journal.major);
      renderLog(lastModel?.logs || [], true);
    };
    byId('log-tracked').onclick = () => {
      journal.tracked = !journal.tracked;
      setAttr(byId('log-tracked'), 'aria-pressed', journal.tracked);
      renderLog(lastModel?.logs || [], true);
    };
    byId('ledger-close').onclick = closeLedger;
    byId('ledger-focus').onclick = () => { const player = playerOf(openId); if (player) select(player.position, { focus: true }); };
    byId('ledger-track').onclick = () => openId && setTracked(openId);
    byId('ledger-prev').onclick = () => stepMerchant(-1);
    byId('ledger-next').onclick = () => stepMerchant(1);

    const seats = byId('player-count');
    for (let count = 2; count <= world.participants.length; count++) seats.append(new Option(count + ' 家', String(count)));
    seats.onchange = event => handlers.setPlayerCount(Number(event.target.value));
    document.querySelectorAll('.quick button').forEach(button => {
      const count = Number(button.dataset.seats);
      button.title = '快捷开局：' + count + ' 家商号';
      button.onclick = () => handlers.setPlayerCount(count);
    });

    const districtSelect = byId('roster-district');
    districtSelect.append(new Option('全部商区', '-1'));
    for (let d = 0; d < districtTotal; d++) districtSelect.append(new Option(districtName(d), String(d)));
    districtSelect.onchange = () => setDistrictFilter(Number(districtSelect.value), false);
    byId('roster-search').addEventListener('input', event => {
      filter.text = event.target.value.trim().toLowerCase();
      if (lastModel) renderRoster(lastModel);
    });
    byId('roster-here').onclick = () => {
      filter.here = !filter.here;
      if (lastModel) render(lastModel);
    };
    function toggleRoster() {
      const count = lastModel?.game.players.length || 0;
      rosterExpanded = !(rosterExpanded ?? count < 16);
      try { localStorage.setItem('monsoon-roster', rosterExpanded ? 'full' : 'compact'); } catch { /* ignore */ }
      if (lastModel) renderRoster(lastModel);
      announce(rosterExpanded ? '名册已展开全部明细' : '名册收起：只展开当前商号');
    }
    byId('roster-expand').onclick = toggleRoster;
    byId('roster-sort').onclick = () => {
      filter.rank = !filter.rank;
      orderKey = '';
      if (lastModel) renderRoster(lastModel);
    };

    // ---- desktop layout: dock height drives the ledger's bottom edge; narrow desktops fold the
    // roster rail into a drawer and the secondary top-bar tools into a 更多 menu. ---------------
    const rootStyle = document.documentElement.style;
    const dockEl = document.querySelector('.dock');
    const syncDock = () => {
      const rect = dockEl?.getBoundingClientRect();
      if (rect && rect.height) rootStyle.setProperty('--dock-h', Math.ceil(rect.height) + 'px');
    };
    if (dockEl && 'ResizeObserver' in globalThis) new ResizeObserver(syncDock).observe(dockEl);
    addEventListener('resize', syncDock);
    syncDock();
    const narrowQuery = matchMedia('(max-width: 1180px)');
    const railToggle = byId('rail-toggle');
    const moreToggle = byId('mast-more');
    const moreMenu = byId('mast-secondary');
    function setRail(open, focus = open) {
      const on = Boolean(open) && narrowQuery.matches;
      document.body.classList.toggle('rail-open', on);
      setAttr(railToggle, 'aria-expanded', on);
      if (on && focus) byId('roster-search').focus({ preventScroll: true });
      return on;
    }
    function setMore(open) {
      const on = Boolean(open) && narrowQuery.matches;
      moreMenu.classList.toggle('is-open', on);
      setAttr(moreToggle, 'aria-expanded', on);
      if (on) moreMenu.querySelector('button')?.focus({ preventScroll: true });
    }
    railToggle.onclick = () => setRail(!document.body.classList.contains('rail-open'));
    moreToggle.onclick = () => setMore(!moreMenu.classList.contains('is-open'));
    moreMenu.addEventListener('click', event => { if (event.target.closest('button')) setMore(false); });
    document.addEventListener('pointerdown', event => {
      if (moreMenu.classList.contains('is-open') && !event.target.closest('#mast-secondary, #mast-more')) setMore(false);
    });
    const closeNarrow = () => {
      if (moreMenu.classList.contains('is-open')) { setMore(false); moreToggle.focus({ preventScroll: true }); return true; }
      if (document.body.classList.contains('rail-open') && !openId) { setRail(false); railToggle.focus({ preventScroll: true }); return true; }
      return false;
    };
    narrowQuery.addEventListener('change', () => { setRail(false, false); setMore(false); });

    function setDistrictFilter(index, focus) {
      filter.district = index === filter.district && focus ? -1 : index;
      districtSelect.value = String(filter.district);
      if (focus && filter.district >= 0 && lastModel) {
        const { tiles } = lastModel.game;
        const first = tiles.findIndex((tile, i) => districtOf(tile, i, tiles.length) === filter.district);
        if (first >= 0) select(first, { focus: true });
        announce('名册筛选：' + districtName(filter.district));
      }
      if (lastModel) render(lastModel);
    }

    // ---- keyboard ------------------------------------------------------------------
    document.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));
      if (event.key === 'Escape') {
        if (byId('archive').open) return;
        if (shows.skip()) event.preventDefault();
        else if (scenic) setScenic(false);
        else if (closeLedger()) event.preventDefault();
        else if (closeNarrow()) event.preventDefault();
        return;
      }
      if (typing) return;
      const key = event.key.toLowerCase();
      if (shows.playing && !(event.shiftKey && key === 'f') && key !== 'm') return;
      if (event.shiftKey && key === 'f') {
        event.preventDefault();
        toggleFullscreen();
      } else if (key === ' ' || key === 'p') {
        if (key === ' ' && target instanceof HTMLButtonElement) return;
        event.preventDefault();
        handlers.start();
      } else if (key === 'n') {
        handlers.step();
      } else if (key === 'm') {
        toggleSound();
      } else if (key === 'v') {
        setMode(mode === 'harbour' ? 'board' : 'harbour');
      } else if (key === 'h') {
        setScenic(!scenic);
      } else if (key === 'l') {
        setJournal(!journal.open);
      } else if (key === 'r') {
        // Narrow desktop: R first reveals the roster drawer, then toggles its detail rows.
        if (narrowQuery.matches && !document.body.classList.contains('rail-open')) setRail(true, false);
        else toggleRoster();
      } else if (key === '[' || key === ']') {
        stepMerchant(key === ']' ? 1 : -1);
      } else if (/^[0-9]$/.test(key)) {
        const index = Number(key) - 1;
        if (key === '0') setDistrictFilter(-1, false);
        else if (index < districtTotal) setDistrictFilter(index, true);
      } else if (mode === 'harbour' && (key === 'q' || key === 'arrowleft' && target === byId('harbour'))) {
        byId('cam-left').click();
      } else if (mode === 'harbour' && (key === 'e' || key === 'arrowright' && target === byId('harbour'))) {
        byId('cam-right').click();
      } else if (mode === 'harbour' && key === 't') {
        byId('cam-tilt').click();
      } else if (mode === 'harbour' && key === 'f') {
        byId('cam-follow').click();
      } else if (mode === 'harbour' && (key === '+' || key === '=')) {
        byId('cam-in').click();
      } else if (mode === 'harbour' && key === '-') {
        byId('cam-out').click();
      }
    });

    // ---- roster --------------------------------------------------------------------
    function makeRow(player) {
      const li = colors(element('li'), player.id);
      const button = element('button', 'roster-row');
      button.type = 'button';
      const rank = element('span', 'r-rank');
      const name = element('span', 'r-name');
      const title = element('b', '', player.name);
      const sub = element('small');
      name.append(title, sub);
      const loc = element('span', 'r-loc');
      const cash = element('span', 'r-cash');
      const order = element('span', 'r-order');
      button.append(rank, crest(player.id, true), name, loc, cash, order);
      button.addEventListener('click', () => (openId === player.id ? closeLedger() : openLedger(player.id)));
      const pin = element('button', 'r-pin', '◎');
      pin.type = 'button';
      pin.setAttribute('aria-pressed', 'false');
      pin.setAttribute('aria-label', '镜头追踪' + player.name);
      pin.title = '追踪此商号';
      pin.addEventListener('click', () => setTracked(player.id));
      li.append(button, pin);
      return { li, button, rank, title, sub, loc, cash, order, pin, key: '' };
    }

    function visibleIds() {
      return [...byId('roster-list').children].filter(li => !li.hidden && li.dataset.id).map(li => li.dataset.id);
    }

    function focusTileIndex(game) {
      const current = game.players.find(player => player.id === game.current);
      return selected ?? (directing ? observer.tile : null) ?? game.pending?.tile ?? current?.position ?? 0;
    }

    function renderRoster(model) {
      const { game, commanders, settings } = model;
      const list = byId('roster-list');
      const finished = game.phase === 'finished';
      // At the close of the season the roster becomes the final standings once.
      if (finished && !rankedAtFinish) { rankedAtFinish = true; filter.rank = true; }
      if (!finished) rankedAtFinish = false;
      const tiles = game.tiles;
      const worth = new Map(game.players.map(player => [player.id, player.bankrupt ? -Infinity : globalThis.CityGame.netWorth(game, player.id)]));
      const ranking = [...game.players].sort((a, b) => worth.get(b.id) - worth.get(a.id) || traders[a.id].seat - traders[b.id].seat);
      const rankOf = new Map(ranking.map((player, i) => [player.id, i + 1]));
      const here = focusTileIndex(game);
      const expanded = rosterExpanded ?? game.players.length < 16;
      list.closest('.roster').classList.toggle('is-compact', !expanded);
      setAttr(byId('roster-expand'), 'aria-pressed', expanded);
      setText(byId('roster-expand'), expanded ? '收起' : '展开');
      for (const [id, row] of rows) {
        if (game.players.some(player => player.id === id)) continue;
        row.li.remove();
        rows.delete(id);
      }
      let shown = 0;
      for (const player of game.players) {
        let row = rows.get(player.id);
        if (!row) {
          row = makeRow(player);
          row.li.dataset.id = player.id;
          rows.set(player.id, row);
          orderKey = '';
        }
        const tile = tiles[player.position];
        const district = districtOf(tile, player.position, tiles.length);
        const status = globalThis.CityGame.orderStatus(game, player.id);
        const choice = (commanders[player.id] || []).find(item => item.value === settings[player.id]);
        const isCurrent = player.id === (observer.player ?? game.current) && !finished;
        const rank = rankOf.get(player.id);
        const key = [player.cash, player.position, player.bankrupt, rank, isCurrent, openId === player.id, trackedId === player.id,
          status?.ready, player.order?.id, JSON.stringify(player.cargo), choice?.label, game.round].join('|');
        if (row.key !== key) {
          row.key = key;
          setText(row.rank, player.bankrupt ? '—' : number(rank));
          row.rank.classList.toggle('top', rank <= 3 && !player.bankrupt);
          setText(row.sub, (choice?.label || '本地') + (player.deliveries ? ' · 交单 ' + player.deliveries : ''));
          const badge = element('i', '', number(player.position));
          badge.style.setProperty('--district', districtColor(district));
          row.loc.replaceChildren(badge);
          row.loc.title = tile?.name + ' · ' + districtName(district);
          setText(row.cash, money.format(player.cash));
          row.cash.classList.toggle('low', player.cash < 150 && !player.bankrupt);
          let orderText = '—', orderClass = 'r-order';
          if (player.order && status && !player.bankrupt) {
            const needs = Object.entries(player.order.needs);
            const need = needs.reduce((sum, [, count]) => sum + count, 0);
            const have = needs.reduce((sum, [good, count]) => sum + Math.min(count, player.cargo[good] || 0), 0);
            orderText = status.ready ? '✓齐' : have + '/' + need;
            if (status.ready) orderClass += ' ready';
            else if (game.round >= player.order.due) orderClass += ' late';
            row.order.title = '「' + player.order.title + '」第 ' + player.order.due + ' 轮截止';
          }
          setText(row.order, orderText);
          row.order.className = orderClass;
          row.li.classList.toggle('is-current', isCurrent);
          row.li.classList.toggle('is-open', openId === player.id);
          row.li.classList.toggle('is-tracked', trackedId === player.id);
          row.button.title = player.name + ' · ' + money.format(player.cash) + ' · ' + number(player.position) + ' ' + (tile?.name || '');
          row.li.classList.toggle('is-out', player.bankrupt);
          setAttr(row.pin, 'aria-pressed', trackedId === player.id);
          setAttr(row.button, 'aria-label', [number(rank), player.name, isCurrent ? '当前执棋' : '', player.bankrupt ? '已退市' : '',
            '现金 ' + player.cash + ' 元', '位于 ' + number(player.position) + ' ' + (tile?.name || ''), '货单 ' + orderText].filter(Boolean).join('，'));
          setAttr(row.button, 'aria-expanded', openId === player.id);
        }
        const text = filter.text;
        const hidden = (text && !(player.name.toLowerCase().includes(text) || (traders[player.id].mark || '').includes(text) || player.id.includes(text))) ||
          (filter.district >= 0 && district !== filter.district) ||
          (filter.here && player.position !== here);
        if (row.li.hidden !== hidden) row.li.hidden = hidden;
        if (!hidden) shown += 1;
      }
      // Reorder only when the order itself changes.
      const ordered = filter.rank ? ranking : game.players;
      const nextKey = ordered.map(player => player.id).join(',');
      if (nextKey !== orderKey) {
        orderKey = nextKey;
        list.replaceChildren(...ordered.map(player => rows.get(player.id).li));
      }
      setAttr(byId('roster-sort'), 'aria-pressed', filter.rank);
      setAttr(byId('roster-here'), 'aria-pressed', filter.here);
      const parts = ['显示 ' + shown + ' / ' + game.players.length];
      if (filter.district >= 0) parts.push(districtName(filter.district));
      if (filter.here) parts.push('同格 ' + number(here));
      const tracked = playerOf(trackedId);
      parts.push(tracked ? '追踪：' + tracked.name : harbour.follow ? '镜头跟随执棋' : '点 ◎ 追踪');
      setText(byId('roster-foot'), parts.join(' · '));
      list.style.setProperty('--rows', Math.max(10, shown));
    }

    // ---- overview: minimap ring + 8 districts ----------------------------------------
    // The overview follows the harbour's own octagon (8 districts × n tiles) when available.
    function buildMinimap(count) {
      const map = byId('minimap');
      map.replaceChildren();
      mmTiles.length = 0;
      const layout = globalThis.CityHarbour?.layout?.(count);
      const shapes = [];
      if (layout?.frames?.length === count) {
        const half = (layout.per ? 10 : 10) / 2 - 0.5;
        const R = layout.apo + 14;
        map.setAttribute('viewBox', [-R, -R, 2 * R, 2 * R].join(' '));
        const pt = (f, u, v) => [f.cx + f.tx * u + f.ix * v, f.cy + f.ty * u + f.iy * v].map(n => n.toFixed(2)).join(',');
        const poly = (f, u0, u1, v0, v1) => [pt(f, u0, v0), pt(f, u1, v0), pt(f, u1, v1), pt(f, u0, v1)].join(' ');
        const water = svg('polygon', { class: 'mm-water', points: Array.from({ length: 8 }, (_, k) => {
          const a = (k + 0.5) * Math.PI / 4, r = (layout.apo - 3) / Math.cos(Math.PI / 8);
          return (Math.cos(a) * r).toFixed(1) + ',' + (Math.sin(a) * r).toFixed(1);
        }).join(' ') });
        map.append(water);
        for (let d = 0; d < Math.min(8, districtTotal); d++) {
          const a = d * Math.PI / 4, r = layout.apo - 20;
          const label = svg('text', { class: 'mm-label', x: (Math.cos(a) * r).toFixed(1), y: (Math.sin(a) * r + 4).toFixed(1) });
          label.textContent = String(d + 1);
          label.style.fill = districtColor(d);
          map.append(label);
        }
        for (const f of layout.frames) {
          const [cx, cy] = pt(f, 0, -4.5).split(',').map(Number);
          const [mx, my] = pt(f, 0, 7).split(',').map(Number);
          shapes.push({ base: ['polygon', { points: poly(f, -half, half, -9, 0) }], owner: ['polygon', { points: poly(f, -2.6, 2.6, -7, -2) }],
            ring: ['polygon', { points: poly(f, -half - 0.6, half + 0.6, -9.6, 0.6) }], text: [mx, my + 0.4], dot: [cx, cy] });
        }
      } else {
        const side = Math.ceil(count / 4) + 1;
        const size = side * 10;
        map.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
        map.append(svg('rect', { class: 'mm-water', x: 11, y: 11, width: size - 22, height: size - 22 }));
        for (let index = 0; index < count; index++) {
          const [col, row] = placeTile(index, side);
          const x = (col - 1) * 10, y = (row - 1) * 10;
          shapes.push({ base: ['rect', { x: x + 0.5, y: y + 0.5, width: 9, height: 9 }], owner: ['rect', { x: x + 2.6, y: y + 2.6, width: 4.8, height: 4.8 }],
            ring: ['rect', { x: x + 0.3, y: y + 0.3, width: 9.4, height: 9.4 }], text: [x + 5, y + 5.2] });
        }
      }
      shapes.forEach((shape, index) => {
        const g = svg('g');
        const base = svg(shape.base[0], { ...shape.base[1], class: 'mm-tile' });
        const title = svg('title');
        base.append(title);
        const owner = svg(shape.owner[0], { ...shape.owner[1], class: 'mm-owner', visibility: 'hidden' });
        const ring = svg(shape.ring[0], { ...shape.ring[1], class: 'mm-ring', visibility: 'hidden' });
        const countText = svg('text', { class: 'mm-count', x: shape.text[0], y: shape.text[1], visibility: 'hidden' });
        base.addEventListener('click', () => select(index, { focus: true }));
        g.append(base, owner, ring, countText);
        map.append(g);
        mmTiles.push({ base, title, owner, ring, countText, key: '' });
      });
      mmTileCount = count;
    }

    function renderOverview(game) {
      const { tiles, players } = game;
      if (mmTileCount !== tiles.length) buildMinimap(tiles.length);
      const visitors = new Map();
      for (const player of players) {
        if (player.bankrupt) continue;
        if (!visitors.has(player.position)) visitors.set(player.position, []);
        visitors.get(player.position).push(player);
      }
      const current = players.find(player => player.id === game.current);
      const tracked = players.find(player => player.id === trackedId);
      const stats = Array.from({ length: districtTotal }, () => ({ total: 0, owned: 0, owners: new Map(), people: 0 }));
      tiles.forEach((tile, index) => {
        const d = districtOf(tile, index, tiles.length);
        const stat = stats[d] || (stats[d] = { total: 0, owned: 0, owners: new Map(), people: 0 });
        if (tile.type === 'property') {
          stat.total += 1;
          if (tile.owner) {
            stat.owned += 1;
            stat.owners.set(tile.owner, (stat.owners.get(tile.owner) || 0) + 1);
          }
        }
        stat.people += visitors.get(index)?.length || 0;
        const here = visitors.get(index) || [];
        const observed = observer.tile ?? current?.position;
        const ring = selected === index ? 'selected' : tracked?.position === index ? 'tracked' : observed === index && game.phase !== 'finished' ? 'current' : '';
        const key = [d, tile.owner, tile.level, here.map(player => player.id).join(','), ring].join('|');
        const cell = mmTiles[index];
        if (!cell || cell.key === key) return;
        cell.key = key;
        const property = tile.type === 'property';
        cell.base.style.fill = property ? districtColor(d) : arcadeName(index) ? '#ffd33c' : '#e8dcc0';
        if (arcadeName(index)) {
          cell.base.style.stroke = '#ff6233';
          cell.base.style.strokeWidth = '1.6';
        }
        cell.base.style.fillOpacity = property ? (tile.owner ? 1 : 0.55) : 0.85;
        if (tile.owner) {
          cell.owner.style.fill = palette(tile.owner).T;
          cell.owner.style.stroke = palette(tile.owner).G;
          cell.owner.style.strokeWidth = '1.2';
          cell.owner.setAttribute('visibility', 'visible');
        } else cell.owner.setAttribute('visibility', 'hidden');
        cell.ring.setAttribute('class', 'mm-ring ' + ring);
        cell.ring.setAttribute('visibility', ring ? 'visible' : 'hidden');
        cell.countText.textContent = here.length > 1 ? String(here.length) : here.length ? traders[here[0].id]?.mark || '·' : '';
        cell.countText.setAttribute('visibility', here.length ? 'visible' : 'hidden');
        cell.title.textContent = [number(index) + ' ' + tile.name, arcadeName(index) || (property ? districtName(d) : types[tile.type]),
          tile.owner ? '东家 ' + traders[tile.owner]?.name + ' ' + tile.level + ' 级' : property ? '空铺' : '',
          here.length ? '停驻 ' + here.map(player => player.name).join('、') : ''].filter(Boolean).join(' · ');
      });
      const list = byId('districts');
      if (districtRows.length !== districtTotal) {
        list.replaceChildren();
        districtRows.length = 0;
        for (let d = 0; d < districtTotal; d++) {
          const li = element('li');
          const button = element('button', 'district');
          button.type = 'button';
          button.style.setProperty('--district', districtColor(d));
          const swatch = element('i', '', String(d + 1));
          const name = element('span', '', districtName(d));
          const owned = element('small');
          const people = element('em');
          button.append(swatch, name, owned, people);
          button.addEventListener('click', () => setDistrictFilter(d, true));
          button.title = '按 ' + (d + 1) + ' 筛选此区，再按一次取消';
          li.append(button);
          list.append(li);
          districtRows.push({ button, owned, people, key: '' });
        }
      }
      stats.slice(0, districtTotal).forEach((stat, d) => {
        const row = districtRows[d];
        let leader = null;
        for (const [id, count] of stat.owners) if (!leader || count > leader[1]) leader = [id, count];
        const key = [stat.owned, stat.total, stat.people, leader?.join(':'), filter.district === d].join('|');
        if (row.key === key) return;
        row.key = key;
        setText(row.owned, stat.owned + '/' + stat.total);
        setText(row.people, stat.people ? stat.people + '家' : '');
        setAttr(row.button, 'aria-pressed', filter.district === d);
        setAttr(row.button, 'aria-label', districtName(d) + '：已购 ' + stat.owned + ' / ' + stat.total + ' 铺，' + stat.people + ' 家停驻' +
          (leader ? '，' + traders[leader[0]]?.name + ' 领先 ' + leader[1] + ' 铺' : ''));
        row.button.title = districtName(d) + ' · 已购 ' + stat.owned + '/' + stat.total + (leader ? ' · 领先 ' + traders[leader[0]]?.name + ' ' + leader[1] + ' 铺' : '') + ' · 按 ' + (d + 1) + ' 筛选';
      });
      const owned = tiles.filter(tile => tile.type === 'property' && tile.owner).length;
      setText(byId('owned-count'), number(owned));
      setText(byId('property-count'), '/' + tiles.filter(tile => tile.type === 'property').length);
    }

    // ---- focused tile strip --------------------------------------------------------
    function chipFor(player, game) {
      const chip = colors(element('button', 'who-chip'), player.id);
      chip.type = 'button';
      chip.classList.toggle('is-current', player.id === (observer.player ?? game.current) && game.phase !== 'finished');
      chip.classList.toggle('is-open', player.id === openId);
      chip.append(crest(player.id, true), element('span', '', player.name));
      chip.title = player.name + ' · 打开账本';
      chip.setAttribute('aria-label', player.name + '，打开账本');
      chip.addEventListener('click', () => openLedger(player.id, { focus: false }));
      return chip;
    }

    function renderTileInfo(game) {
      const index = focusTileIndex(game);
      const tile = game.tiles[index];
      const root = byId('tile-info');
      if (!tile) return;
      const visitors = game.players.filter(player => !player.bankrupt && player.position === index);
      const key = [index, tile.owner, tile.level, game.weather?.kind, visitors.map(player => player.id).join(','), selected !== null, openId, observer.player ?? game.current, game.phase].join('|');
      if (key === infoKey) return;
      infoKey = key;
      const property = tile.type === 'property';
      const d = districtOf(tile, index, game.tiles.length);
      const owner = game.players.find(player => player.id === tile.owner);
      const head = element('div', 'info-head');
      const zone = element('span', 'info-zone', property ? districtName(d) : types[tile.type] + ' · ' + districtName(d));
      zone.style.setProperty('--district', districtColor(d));
      head.append(element('span', 'info-num', number(index)), element('strong', '', tile.name), zone);
      if (selected !== null) {
        const back = element('button', 'info-back', '回到执棋格');
        back.type = 'button';
        back.addEventListener('click', () => select(null));
        head.append(back);
      }
      const facts = element('div', 'info-facts');
      if (property) {
        const ownerFact = element('span', 'fact');
        if (owner) ownerFact.append(crest(owner.id), document.createTextNode(owner.name + ' · ' + tile.level + ' 级'));
        else ownerFact.append(document.createTextNode('空铺 · 售价 ' + money.format(tile.price) + ' 元'));
        const good = element('span', 'fact');
        if (world.goods[tile.good]) good.append(goodIcon(tile.good, 1, true), document.createTextNode(world.goods[tile.good].name));
        facts.append(ownerFact, element('span', 'fact', rentText(game, tile)), good);
      } else {
        facts.append(element('span', 'fact', (arcadeName(index) ? '★ 停靠挑战 · ' + arcadeName(index) : typeInfo[tile.type] || tile.type) + (tile.drain && game.weather.kind === 'rain' ? ' · 落雨加收 ' + world.weather.drainSurcharge + ' 元' : '')));
      }
      const who = element('div', 'info-who');
      if (visitors.length) {
        who.append(element('span', '', visitors.length + ' 家停驻'));
        for (const player of visitors) who.append(chipFor(player, game));
        if (visitors.length > 6) {
          who.classList.add('is-crowd');
          who.classList.toggle('is-expanded', crowdOpen);
          const more = element('button', 'who-more', crowdOpen ? '收起名字' : '展开名字');
          more.type = 'button';
          more.setAttribute('aria-expanded', String(crowdOpen));
          more.addEventListener('click', () => { crowdOpen = !crowdOpen; infoKey = ''; render(lastModel); });
          who.append(more);
        }
      } else who.append(element('span', '', '无人停驻'));
      const nodes = [head, facts, who];
      if (tile.description) nodes.splice(2, 0, element('p', 'info-desc', tile.description));
      root.replaceChildren(...nodes);
    }

    // ---- ledger drawer -------------------------------------------------------------
    function renderLedger(model) {
      const drawer = byId('ledger');
      const { game, commanders, settings, busy, running, logs } = model;
      const player = game.players.find(item => item.id === openId);
      if (!player) {
        if (openId) openId = null;
        drawer.hidden = true;
        return;
      }
      const finished = game.phase === 'finished';
      const locked = Boolean(game.turn || busy || running || finished);
      const status = globalThis.CityGame.orderStatus(game, player.id);
      const key = JSON.stringify([player, game.round, game.phase, game.current, trackedId, locked, settings[player.id], (commanders[player.id] || []).map(item => item.label + item.disabled), logs.length]);
      drawer.hidden = false;
      colors(drawer, player.id);
      setText(byId('ledger-title'), player.name);
      setAttr(byId('ledger-track'), 'aria-pressed', trackedId === player.id);
      setText(byId('ledger-track'), trackedId === player.id ? '追踪中' : '追踪');
      if (ledgerKey === key) return;
      ledgerKey = key;
      const badge = byId('ledger-crest');
      colors(badge, player.id);
      badge.replaceChildren(sprite(player.id, palette(player.id), 2) || document.createTextNode(traders[player.id]?.mark || ''));
      const body = byId('ledger-body');
      const statusLine = element('p', 'ledger-status', player.bankrupt ? '已清算退市' : finished ? (player.id === game.winner ? '本季胜出' : '本季已收官') :
        player.id === game.current ? '当前执棋' : '第 ' + (traders[player.id].seat + 1) + ' 席');
      const tile = game.tiles[player.position];
      const stats = element('div', 'ledger-stats');
      const owned = game.tiles.map((item, index) => [item, index]).filter(([item]) => item.owner === player.id);
      for (const [label, value] of [
        ['现金', money.format(player.cash)], ['净资产', money.format(globalThis.CityGame.netWorth(game, player.id))], ['铺位', owned.length + ' 处'],
        ['交单', player.deliveries + ' 张'], ['奖金', money.format(player.bonus || 0)], ['位置', number(player.position)],
      ]) {
        const stat = element('div');
        stat.append(element('span', 'stat-label', label), element('strong', '', value));
        stats.append(stat);
      }
      stats.lastChild.title = tile?.name || '';
      const order = element('div', 'order');
      if (!player.order || !status) {
        order.className = 'order is-empty';
        order.append(element('span', '', player.bankrupt ? '已退市，货单作废' : finished ? '本季已收官' : '暂无货单'));
      } else {
        const late = game.round >= player.order.due;
        order.className = 'order' + (status.ready ? ' is-ready' : '') + (late && !status.ready ? ' is-late' : '');
        const head = element('div', 'order-head');
        head.append(element('b', '', '「' + player.order.title + '」'), element('span', 'order-reward', '+' + money.format(player.order.reward) + ' 元'));
        const needs = element('ul', 'order-needs');
        for (const [good, count] of Object.entries(player.order.needs)) {
          const have = Math.min(count, player.cargo[good] || 0);
          const li = element('li', have >= count ? 'done' : '');
          li.append(goodIcon(good, 1, true), element('span', '', world.goods[good]?.name || good), element('b', '', have + '/' + count));
          needs.append(li);
        }
        const left = player.order.due - game.round;
        const foot = element('p', 'order-foot', status.ready ? '货已齐 · 下次经过渡口即交货' :
          '截止第 ' + player.order.due + ' 轮' + (left <= 0 ? ' · 本轮是最后机会' : ' · 含本轮还剩 ' + (left + 1) + ' 轮'));
        order.append(head, needs, foot);
      }
      const cargo = element('div', 'cargo');
      cargo.setAttribute('aria-label', '货舱');
      for (const good of goodKeys) {
        const count = player.cargo[good] || 0;
        const chip = element('span', 'cargo-chip' + (count ? '' : ' empty'));
        chip.title = world.goods[good].name + ' ' + count + ' 份';
        chip.append(goodIcon(good, 1), element('b', '', String(count)));
        cargo.append(chip);
      }
      const commander = element('label', 'commander', locked ? '指挥（开局前可改）' : '指挥方式');
      const choose = element('select');
      choose.setAttribute('aria-label', player.name + '指挥方式');
      updateChoices(choose, commanders[player.id] || [], settings[player.id]);
      choose.disabled = locked;
      choose.addEventListener('change', () => handlers.setCommander(player.id, choose.value));
      commander.append(choose);
      const holdings = element('div', 'holdings');
      for (const [item, index] of owned) {
        const button = element('button', '', number(index) + ' ' + item.name + (item.level ? ' ·' + item.level : ''));
        button.type = 'button';
        button.style.setProperty('--district', districtColor(districtOf(item, index, game.tiles.length)));
        button.addEventListener('click', () => select(index, { focus: true }));
        holdings.append(button);
      }
      if (!owned.length) holdings.append(element('span', 'stat-label', '尚无铺位'));
      let agentHits = 0;
      let fallbackHits = 0;
      for (const entry of logs) {
        if (entry.player !== player.id) continue;
        if (entry.data?.source === 'external-agent') agentHits += 1;
        else if (entry.data?.source === 'fallback') fallbackHits += 1;
      }
      const agentSummary = (agentHits + fallbackHits > 0)
        ? element('p', 'ledger-agent-stats' + (fallbackHits ? ' has-fallback' : ''),
          '外部 Agent 决策：主动 ' + agentHits + ' 次 · 超时代走 ' + fallbackHits + ' 次')
        : null;
      const recent = element('ol', 'recent');
      let found = 0;
      for (let i = logs.length - 1; i >= 0 && found < 6 && i >= logs.length - 600; i--) {
        const log = logs[i];
        if (log.player !== player.id || quietTypes.has(log.type) && log.type !== 'fallback') continue;
        const li = element('li');
        const tag = log.data?.source === 'fallback' || log.type === 'fallback' ? '[超时代走] '
          : log.data?.source === 'external-agent' ? '[Agent] ' : '';
        li.append(element('small', '', '轮' + number(log.round)), element('span', '', tag + log.text));
        recent.append(li);
        found += 1;
      }
      if (!found) recent.append(element('li', '', '尚无行动'));
      body.replaceChildren(statusLine, ...(agentSummary ? [agentSummary] : []), stats, element('h3', '', '船期货单'), order, element('h3', '', '货舱'), cargo, commander,
        element('h3', '', '名下铺位'), holdings, element('h3', '', '最近几手'), recent);
    }

    // ---- top-down board: one row per district, tiles in walking order ----------------
    let boardShape = '';
    const boardHeads = [];
    function renderBoard(game) {
      const grid = byId('board-grid');
      const count = game.tiles.length;
      const places = [];
      const fill = new Array(districtTotal).fill(0);
      game.tiles.forEach((tile, index) => {
        const d = Math.min(districtTotal - 1, districtOf(tile, index, count));
        places.push([d, fill[d]++]);
      });
      const cols = Math.max(1, ...fill);
      const shape = count + '|' + cols;
      if (shape !== boardShape) {
        boardShape = shape;
        grid.replaceChildren();
        boardCells.length = 0;
        boardHeads.length = 0;
        grid.style.setProperty('--cols', cols);
        grid.style.setProperty('--rows', districtTotal);
        for (let d = 0; d < districtTotal; d++) {
          const head = element('button', 'board-head');
          head.type = 'button';
          head.style.gridArea = (d + 1) + ' / 1';
          head.style.setProperty('--district', districtColor(d));
          const name = element('b', '', districtName(d));
          const stat = element('small');
          head.append(element('i', '', String(d + 1)), name, stat);
          head.addEventListener('click', () => setDistrictFilter(d, true));
          grid.append(head);
          boardHeads.push({ head, stat, key: '' });
        }
        game.tiles.forEach((tile, index) => {
          const node = element('button', 'tile');
          node.type = 'button';
          node.style.gridArea = (places[index][0] + 1) + ' / ' + (places[index][1] + 2);
          node.addEventListener('click', () => select(index, { toggle: true, focus: false }));
          node.addEventListener('dblclick', () => { setMode('harbour'); select(index, { focus: true }); });
          grid.append(node);
          boardCells.push({ node, key: '' });
        });
      }
      const tracked = game.players.find(player => player.id === trackedId);
      const observed = observer.tile ?? game.players.find(player => player.id === game.current)?.position;
      const districtOwned = new Array(districtTotal).fill(0), districtTotalProps = new Array(districtTotal).fill(0);
      game.tiles.forEach((tile, index) => {
        const cell = boardCells[index];
        const d = places[index][0];
        const property = tile.type === 'property';
        if (property) { districtTotalProps[d] += 1; if (tile.owner) districtOwned[d] += 1; }
        const visitors = game.players.filter(player => !player.bankrupt && player.position === index);
        const active = observed === index && game.phase !== 'finished';
        const key = [tile.owner, tile.level, visitors.map(player => player.id).join(','), active, selected === index, tracked?.position === index].join('|');
        if (cell.key === key) return;
        cell.key = key;
        cell.node.style.setProperty('--district', districtColor(d));
        cell.node.className = 'tile' + (property ? '' : ' special ' + tile.type) + (active ? ' occupied' : '') +
          (tracked?.position === index ? ' tracked' : '') + (selected === index ? ' selected' : '');
        const top = element('div', 'tile-top');
        top.append(element('span', 'tile-num', number(index)), element('span', 'zone', property ? money.format(tile.price) + '元' : arcadeName(index) || types[tile.type] || ''));
        cell.node.classList.toggle('arcade-site', Boolean(arcadeName(index)));
        const bottom = element('div', 'tile-bottom');
        if (tile.owner) bottom.append(colors(element('span', 'tile-owner', (traders[tile.owner]?.mark || '') + (tile.level ? ' ' + tile.level + '级' : '')), tile.owner));
        else bottom.append(property && world.goods[tile.good] ? element('span', 'tile-good', world.goods[tile.good].name) : element('span'));
        if (visitors.length) {
          const badge = colors(element('span', 'tile-count', visitors.length > 1 ? visitors.length + '家' : traders[visitors[0].id]?.mark), visitors[0].id);
          bottom.append(badge);
        }
        cell.node.replaceChildren(top, element('strong', 'tile-name', tile.name), bottom);
        cell.node.title = number(index) + ' ' + tile.name + (arcadeName(index) ? ' · ' + arcadeName(index) : '') + (visitors.length ? ' · ' + visitors.map(player => player.name).join('、') : '') + ' · 双击在港景中定位';
        setAttr(cell.node, 'aria-label', [number(index), tile.name, districtName(d), property ? '' : types[tile.type],
          tile.owner ? traders[tile.owner]?.name + tile.level + '级' : property ? '售价 ' + tile.price + ' 元' : arcadeName(index) || typeInfo[tile.type],
          visitors.length ? visitors.length + ' 家停驻：' + visitors.map(player => player.name).join('、') : ''].filter(Boolean).join('，'));
      });
      boardHeads.forEach((row, d) => {
        const key = districtOwned[d] + '/' + districtTotalProps[d] + '|' + (filter.district === d);
        if (row.key === key) return;
        row.key = key;
        setText(row.stat, districtOwned[d] + '/' + districtTotalProps[d] + ' 铺');
        row.head.classList.toggle('is-on', filter.district === d);
      });
    }

    // ---- journal: append only the new entries ----------------------------------------
    function logVisible(log) {
      if (journal.major && !majorTypes.has(log.type)) return false;
      if (journal.tracked && trackedId && log.player !== trackedId) return false;
      return true;
    }

    function logItem(log) {
      const isFallback = log.type === 'fallback' || log.data?.source === 'fallback';
      const isAgent = log.data?.source === 'external-agent';
      const li = colors(element('li', 'log-' + log.type + (quietTypes.has(log.type) ? ' log-model' : '') + (majorTypes.has(log.type) ? ' is-major' : '') + (isFallback ? ' is-fallback' : '') + (isAgent ? ' is-agent' : '')), traders[log.player] ? log.player : null);
      const prefix = isFallback && log.type !== 'fallback' ? '[超时代走] ' : isAgent ? '[Agent] ' : '';
      li.append(element('small', '', '轮' + number(log.round) + ' #' + log.sequence), element('span', 'log-text', prefix + log.text));
      return li;
    }

    function renderLog(logs, force) {
      let latest = logs[logs.length - 1];
      for (let i = logs.length - 1; i >= Math.max(0, logs.length - 40); i--) {
        if (!quietTypes.has(logs[i].type)) { latest = logs[i]; break; }
      }
      setText(byId('journal-latest'), latest ? latest.text : '开局后记录每次行动');
      setText(byId('log-count'), logs.length + ' 条');
      if (!journal.open) return;
      const list = byId('logs');
      const filterKey = journal.major + '|' + journal.tracked + '|' + (journal.tracked ? trackedId : '');
      const reset = force || logState.first !== logs[0] || logs.length < logState.count || filterKey !== logState.key;
      if (reset) {
        const fragment = document.createDocumentFragment();
        let added = 0;
        for (let i = logs.length - 1; i >= 0 && added < LOG_KEEP; i--) {
          if (!logVisible(logs[i])) continue;
          fragment.append(logItem(logs[i]));
          added += 1;
        }
        if (!added) fragment.append(element('li', 'empty-log', logs.length ? '没有符合筛选的记录。' : '开局后记录每次行动。'));
        list.replaceChildren(fragment);
      } else if (logs.length > logState.count) {
        list.querySelector('.empty-log')?.remove();
        const fragment = document.createDocumentFragment();
        for (let i = logs.length - 1; i >= logState.count; i--) if (logVisible(logs[i])) fragment.append(logItem(logs[i]));
        list.prepend(fragment);
        while (list.childElementCount > LOG_KEEP) list.lastElementChild.remove();
      }
      logState = { first: logs[0], count: logs.length, key: filterKey };
    }

    function renderDice(values) {
      const key = values ? values.join(',') : '';
      if (key === diceKey) return;
      diceKey = key;
      const dice = byId('dice');
      dice.setAttribute('aria-label', values ? '骰子点数 ' + values.join('、') : '尚未掷骰');
      dice.replaceChildren(...(values || [0, 0]).map(value => {
        const die = element('span', 'die' + (value ? '' : ' unrolled'));
        if (!value) die.textContent = '–';
        for (const at of pips[value] || []) {
          const pip = element('i');
          pip.style.gridArea = (1 + Math.floor(at / 3)) + ' / ' + (1 + at % 3);
          die.append(pip);
        }
        return die;
      }));
    }

    // ---- main render ---------------------------------------------------------------
    function render(model) {
      lastModel = model;
      const { game, speed, running, busy, online, logs, playerCount } = model;
      const finished = game.phase === 'finished';
      const current = game.players.find(player => player.id === game.current);
      const winner = game.players.find(player => player.id === game.winner);
      const pending = game.pending;
      setText(byId('round'), '第 ' + game.round + ' / ' + game.maxRounds + ' 轮');
      setText(byId('phase'), finished ? '已结算' : pending ? '等待经营决定' : running ? '自动巡市' : game.turn ? '对局已暂停' : '准备开局');
      const weather = game.weather?.kind || 'clear';
      const chip = byId('weather');
      setText(chip, weatherNames[weather] + (weather === 'rain' ? ' · 至第 ' + game.weather.until + ' 轮' : ''));
      chip.dataset.weather = weather;
      if (document.body.dataset.weather !== weather) document.body.dataset.weather = weather;
      setText(byId('board-weather'), weather === 'rain' ? '季风压港：夜市摊位拉下帆布，租金减半。' :
        weather === 'lantern' ? '雨停开灯：夜市租金上浮。' : '海峡渡口收船期货单，经过即可交货。');
      setText(byId('turn-name'), finished ? (winner?.name || '对局') + '胜出' :
        game.turn || busy || running ? (pending ? '本手 · ' : '待掷骰 · ') + (current?.name || '') : '雨歇，瓜拉湾开市');
      const tileName = pending ? game.tiles[pending.tile]?.name : game.tiles[current?.position]?.name;
      setText(byId('instruction'), finished ? '本季结算 · 可导出完整战报' : pending ?
        globalThis.CityGame.arcades[pending.kind] ? tileName + ' · ' + globalThis.CityGame.arcades[pending.kind] + '，等待出招' :
        tileName + ' · 待决定是否' + (pending.kind === 'upgrade' ? '升级' : '买铺') + '（' + money.format(pending.cost) + ' 元）' :
        game.turn || busy || running ? (tileName || '瓜拉湾') + ' · 等待掷骰' :
          game.players.length + ' 家商号从' + (game.tiles[0]?.name || '渡口') + '出发 · 点名册看账本');
      renderDice(game.dice);

      // Tracking: when the tracked merchant moves, the camera follows it to the new tile.
      // A camera reset or drag inside the scene can end tracking there; mirror it here.
      if (trackedId && 'tracked' in harbour && harbour.tracked !== trackedId && typeof harbour.focusPlayer === 'function') trackedId = null;
      const tracked = game.players.find(player => player.id === trackedId);
      if (trackedId && !tracked) trackedId = null;
      if (tracked && tracked.position !== trackedTile) {
        trackedTile = tracked.position;
        selected = tracked.position;
        harbour.select(selected);
        if (typeof harbour.focusPlayer !== 'function') focusScene(selected);
      }

      renderTileInfo(game);
      renderOverview(game);
      renderRoster(model);
      renderLedger(model);
      if (mode === 'board') renderBoard(game);

      const seatCount = playerCount ?? game.players.length;
      const locked = Boolean(game.turn || busy || running);
      seats.value = String(seatCount);
      seats.disabled = locked;
      document.querySelectorAll('.quick button').forEach(button => {
        const count = Number(button.dataset.seats);
        button.disabled = locked || count > world.participants.length;
        button.classList.toggle('is-on', count === seatCount);
      });
      setText(byId('ledger-count'), seatCount + ' 家');
      byId('speed').value = String(speed || 1);
      byId('start').disabled = finished;
      byId('start').classList.toggle('is-running', running);
      setText(byId('start').querySelector('span'), running ? '暂停对局' : finished ? '已收官' : '启动对局');
      byId('step').disabled = busy || running || finished;
      setText(byId('connection'), online?.connected ? '模型桥在线 · ' + online.count + ' 槽' : '离线本地');
      setText(byId('seed-label'), String(game.seed));
      renderLog(logs || [], false);
    }

    // Feed newly logged events to the scene and the show queue exactly once.
    function events(fresh, game, options = {}) {
      shows.setSpeed(options.speed || 1);
      globalThis.CityAudio?.setSpeed(options.speed || 1);
      if (!options.silent && fresh.some(event => event.type === 'roll')) globalThis.CityAudio?.cue('dice');
      globalThis.CityAudio?.setWeather(game.weather?.kind || 'clear');
      harbour.update(game, fresh, options);
      if (options.reset) {
        shows.clear();
        selected = null;
        trackedTile = null;
        if (openId && !game.players.some(player => player.id === openId)) openId = null;
        if (trackedId && !game.players.some(player => player.id === trackedId)) trackedId = null;
        harbour.select(null);
      }
      const destination = observer.update(fresh, game, options);
      if (directing && mode === 'harbour') {
        if (destination !== null) directScene(destination);
        else if (options.reset) harbour.directTurn?.(null);
      }
    }

    async function present(events, game, signal) {
      if (!events.length) return;
      await harbour.settle();
      if (signal.aborted) return;
      shows.setSpeed(lastModel.speed);
      shows.push(events, game);
      await shows.settle();
    }

    setReduced(reduced, false);
    setMode(mode);
    syncFullscreen();
    if (params.get('journal') === 'open') setJournal(true);
    return {
      render,
      events,
      present,
      settle: () => Promise.all([harbour.settle(), shows.settle(), observer.settle()]),
      skipShow: () => shows.skip(),
      openLedger,
      track: setTracked,
      focusTile: index => select(index, { focus: true }),
      setDistrictFilter: index => setDistrictFilter(index, true),
      setMode,
      setScenic,
      get showing() { return shows.playing; },
      get showHistory() { return shows.history; },
      get showQueue() { return shows.queued; },
      get state() { return { mode, directing, selected, openId, trackedId, filter: { ...filter }, journal: { ...journal }, scenic, reduced }; },
      harbour,
    };
  }

  globalThis.CityView = { mount, districtOf, districtName };
})();
