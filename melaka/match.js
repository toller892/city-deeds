// Local hands, recorded MCP decisions and spectator snapshots share the same renderer.
const battle = {
  game: null,
  kind: 'auto',
  speed: 1,
  focus: 'human',
  tracked: null,
  trackLock: false,
  running: false,
  pending: false,
  busy: false,
  room: null,
  replayData: null,
  bubble: null,
  thoughtCollapsed: false,
  thoughtFilter: 'all',
  highlightDecisionId: null,
  thoughtRenderKey: '',
  epoch: 0,
};
const waitFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => '&#' + ch.charCodeAt(0) + ';');
const seatName = (id) => battle.game?.players.find((p) => p.id === id)?.name || '商会';
const externalEntrant = (id) =>
  (battle.room?.entrants || battle.replayData?.entrants || []).find((p) => p.seatId === id) || null;
const externalName = (id) => externalEntrant(id)?.agentName || '';
const displayName = (id) => externalName(id) || seatName(id);
const fullLabel = (id) => {
  const agent = externalName(id),
    house = seatName(id);
  return agent && agent !== house ? agent + ' · ' + house : house;
};
const modelName = (id) =>
  externalName(id) ||
  (id === 'human' ? { manual: '你', replay: 'Codex 回放' }[battle.kind] || '规则人机' : '规则人机');
const trackedPlayer = () => (battle.tracked ? battle.game?.players.find((p) => p.id === battle.tracked) || null : null);
const isTrackedLocked = () => Boolean(battle.trackLock && trackedPlayer() && !trackedPlayer().bankrupt);
const followTargetSeat = () => (trackedPlayer() && !trackedPlayer().bankrupt ? battle.tracked : battle.focus);
const chip = (i) => '<i class="chip" style="background:' + palette[i] + '"></i>';
let skipScene, runTimer, headlineTimer;
function syncTrackUrl() {
  if (!battle.room || location.protocol === 'file:') return;
  const url = new URL(battle.room.watchPath, location.origin);
  if (battle.tracked) url.searchParams.set('track', battle.tracked);
  history.replaceState(null, '', url.pathname + url.search);
}
function saveTrackPref(id) {
  if (!battle.room) return;
  const key = 'melaka-track-' + battle.room.matchId;
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch { /* ignore storage restrictions */ }
}
function locateTracked(lock = true) {
  const p = trackedPlayer();
  if (!p) return;
  if (lock) battle.trackLock = true;
  if (voyage) {
    stopTour();
    enterDistrict(districtOf(p.position), true);
  }
  if (mode === 'follow') focusRoad = agentModels.find((m) => m.seat === p.id) || focusRoad;
  if (battle.room) roomNote(battle.room);
  else {
    const tile = battle.game.tiles[p.position],
      place = voyage ? places[districtOf(p.position)].title : '马六甲河畔';
    report('★ 正在追踪 · ' + place, fullLabel(p.id), '当前停在' + tile.name + '，现金 ' + p.cash + ' 元。');
  }
  pausedDirty = true;
  refresh();
}
function setTracked(id, { toggle = false, closeSheet = false, silent = false, lock = true } = {}) {
  if (!id || (toggle && battle.tracked === id)) {
    const had = Boolean(battle.tracked);
    battle.tracked = null;
    battle.trackLock = false;
    saveTrackPref(null);
    syncTrackUrl();
    if (typeof refreshTrackVisuals === 'function') refreshTrackVisuals();
    if (mode === 'follow') focusRoad = agentModels.find((m) => m.seat === battle.focus) || agentModels[0];
    pausedDirty = true;
    refresh();
    if (had && !silent) tip('已取消追踪，恢复全局观战');
    return;
  }
  const p = battle.game?.players.find((x) => x.id === id);
  if (!p) return;
  battle.tracked = p.id;
  battle.trackLock = Boolean(lock);
  saveTrackPref(p.id);
  syncTrackUrl();
  if (typeof refreshTrackVisuals === 'function') refreshTrackVisuals();
  if (closeSheet && $('sheet').open) $('sheet').close();
  if (voyage) {
    stopTour();
    enterDistrict(districtOf(p.position), !silent);
  }
  if (mode === 'follow') focusRoad = agentModels.find((m) => m.seat === p.id) || focusRoad;
  pausedDirty = true;
  refresh();
  if (!silent) tip('已追踪 ' + displayName(p.id) + (battle.trackLock ? ' · 视角已锁定' : ''));
}
function renderTrackBar() {
  const bar = $('trackBar');
  if (!bar) return;
  const p = trackedPlayer();
  document.body.classList.toggle('has-track', !!p);
  if (!p) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  const g = battle.game,
    i = g.players.indexOf(p),
    tile = g.tiles[p.position],
    district = voyage ? places[districtOf(p.position)].name + ' · ' : '',
    waiting = battle.room?.waiting?.seatId === p.id,
    worth = CityGame.netWorth(g, p.id);
  bar.hidden = false;
  bar.innerHTML =
    '<div class="track-info">' +
    chip(i) +
    '<span class="track-name">' +
    esc(fullLabel(p.id)) +
    '</span>' +
    (waiting ? '<span class="track-turn">思考中</span>' : '') +
    '<span class="track-meta">' +
    esc(district + tile.name) +
    ' · ' +
    (p.bankrupt ? '已退市' : '现金 ' + p.cash + ' / 净值 ' + worth) +
    '</span></div>' +
    '<button type="button" class="track-btn" data-track-act="lock" aria-pressed="' +
    String(battle.trackLock) +
    '" title="' +
    (battle.trackLock ? '当前已锁定视角，点击定位到所在街区' : '点击回到目标所在街区并锁定视角') +
    '">' +
    (battle.trackLock ? '已锁定' : '回到它') +
    '</button>' +
    '<button type="button" class="track-btn" data-track-act="follow" aria-pressed="' +
    String(mode === 'follow') +
    '" title="近景跟拍此商号">跟拍</button>' +
    '<button type="button" class="track-btn track-close" data-track-act="clear" title="取消追踪" aria-label="取消追踪">×</button>';
}
function report(label, title, detail) {
  $('context').textContent = label;
  $('newsline').textContent = title;
  $('subtitle').textContent = detail;
}
function announce(title, detail, ms = 2360) {
  clearTimeout(headlineTimer);
  $('callout').innerHTML =
    '<strong>' + esc(title) + '</strong>' + (detail ? '<small>' + esc(detail) + '</small>' : '');
  $('callout').hidden = false;
  headlineTimer = setTimeout(() => ($('callout').hidden = true), ms);
}
const DECISION_TYPES = new Set(['buy', 'upgrade', 'sell', 'pass', 'drum', 'boat', 'tea']);
function decisionEventsOf(g) {
  return (g?.events || []).filter((e) => DECISION_TYPES.has(e.type) && e.data?.source);
}
function offerContextLine(g, offer) {
  if (!g || !offer) return '';
  const tile = g.tiles?.[offer.tile];
  const tileName = offer.name || tile?.name || '当前地点';
  if (CityGame.arcades[offer.kind]) return '遭遇「' + CityGame.arcades[offer.kind] + '」· ' + tileName;
  if (offer.kind === 'manage') {
    const ownedCount = Array.isArray(offer.portfolio)
      ? offer.portfolio.length
      : offer.ownedCount ?? (offer.player ? (g.tiles || []).filter((t) => t.owner === offer.player).length : 0);
    return '检视持仓 · ' + tileName + '（现有 ' + ownedCount + ' 间店）';
  }
  const act = offer.kind === 'upgrade' ? '扩建' : '买下';
  const rent = offer.rentAfter ?? (tile ? CityGame.rentFor(g, tile) : null);
  return '评估' + act + '「' + tileName + '」· ' + (offer.cost ?? 0) + ' 元' + (rent ? ' / 租金 ' + rent : '');
}
function actionSummaryLabel(g, ev) {
  if (!ev) return '';
  const d = ev.data || {};
  const tileName = g?.tiles?.[d.tile]?.name || '铺位';
  if (d.source === 'fallback') return '超时代走 · ' + (ev.type === 'pass' ? '跳过' : d.label || ev.type);
  if (ev.type === 'buy') return (d.sale ? '卖旧买下' : '买下') + '「' + tileName + '」';
  if (ev.type === 'upgrade') return (d.sale ? '卖旧扩建' : '扩建') + '「' + tileName + '」';
  if (ev.type === 'sell') return '卖出「' + tileName + '」+' + (d.proceeds ?? d.sale?.salePrice ?? 0) + ' 元';
  if (CityGame.arcades[ev.type]) {
    const sign = d.delta > 0 ? '+' + d.delta : String(d.delta ?? 0);
    return CityGame.arcades[ev.type] + ' · ' + (d.label || d.action || '') + ' (' + sign + ' 元)';
  }
  if (ev.type === 'pass') {
    if (d.kind === 'manage') return '保留现有商铺';
    if (CityGame.arcades[d.kind]) return '跳过「' + CityGame.arcades[d.kind] + '」';
    return '放弃' + (d.kind === 'upgrade' ? '扩建' : '购铺') + '「' + tileName + '」';
  }
  return ev.type;
}
function inferNextPlan(g, ev) {
  const d = ev?.data || {};
  if (d.nextPlan) return d.nextPlan;
  const tileName = g?.tiles?.[d.tile]?.name || '当前铺位';
  if (ev.type === 'buy') return (d.sale ? '准备卖出「' + d.sale.name + '」并买下' : '准备买下') + '「' + tileName + '」';
  if (ev.type === 'upgrade') return (d.sale ? '准备卖出「' + d.sale.name + '」并扩建' : '准备扩建') + '「' + tileName + '」';
  if (ev.type === 'sell') return '准备主动卖出「' + tileName + '」回笼现金';
  if (CityGame.arcades[ev.type]) return '准备在「' + CityGame.arcades[ev.type] + '」选择「' + (d.label || d.action) + '」';
  if (ev.type === 'pass') {
    if (d.kind === 'manage') return '准备保留现有商铺，继续收租';
    if (CityGame.arcades[d.kind]) return '准备跳过「' + CityGame.arcades[d.kind] + '」';
    return '准备暂不投入「' + tileName + '」，保留现金';
  }
  return '';
}
function bubbleRemainingText(deadlineAt) {
  if (!deadlineAt) return '';
  const sec = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
  return sec + 's';
}
function renderThoughtBubble() {
  const el = $('thoughtBubble');
  if (!el) return;
  const b = battle.bubble;
  if (!b || !battle.game) {
    el.hidden = true;
    return;
  }
  const idx = battle.game.players.findIndex((p) => p.id === b.seatId);
  const stageMeta = {
    thinking: { label: '💭 思考中', dots: true, planPrefix: '下一步准备：' },
    planning: { label: '🎯 准备决策', dots: true, planPrefix: '准备决策：' },
    decided: { label: '✅ 决策完毕', dots: false, planPrefix: '最终决策：' },
  }[b.stage] || { label: '💭 思考中', dots: true, planPrefix: '下一步准备：' };
  const timer = b.stage !== 'decided' && b.deadlineAt ? bubbleRemainingText(b.deadlineAt) : '';
  el.dataset.stage = b.stage || 'thinking';
  el.innerHTML =
    '<div class="tb-head">' +
    (idx >= 0 ? chip(idx) : '') +
    '<span class="tb-name">' +
    esc(displayName(b.seatId)) +
    '</span><span class="tb-stage">' +
    stageMeta.label +
    (stageMeta.dots ? '<span class="tb-dots"><span></span><span></span><span></span></span>' : '') +
    '</span>' +
    (timer ? '<span class="tb-timer">' + esc(timer) + '</span>' : '') +
    '</div>' +
    (b.topic ? '<div class="tb-topic">' + esc(b.topic) + '</div>' : '') +
    (b.thought ? '<div class="tb-body">' + esc(b.thought) + '</div>' : '') +
    (b.nextPlan
      ? '<div class="tb-plan"><b>' + stageMeta.planPrefix + '</b>' + esc(b.nextPlan) + '</div>'
      : '') +
    '<div class="tb-foot">点击展开完整思考 ›</div>' +
    '<div class="tb-tail" aria-hidden="true"><i></i><i></i></div>';
  if (typeof updateThoughtBubblePos === 'function') updateThoughtBubblePos();
}
function setThoughtBubble(data) {
  battle.bubble = data ? { ...data, updatedAt: Date.now() } : null;
  renderThoughtBubble();
  renderThoughtPanel();
  pausedDirty = true;
}
function clearThoughtBubble() {
  battle.bubble = null;
  const el = $('thoughtBubble');
  if (el) el.hidden = true;
  renderThoughtPanel();
}
function renderThoughtPanel(force = false) {
  const panel = $('thoughtPanel'),
    toggle = $('thoughtToggle'),
    liveBox = $('thoughtLive'),
    feed = $('thoughtFeed');
  if (!panel || !toggle || !liveBox || !feed || !battle.game) return;
  const g = battle.game;
  const b = battle.bubble;
  const pendingLiveId = b && (b.stage === 'thinking' || b.stage === 'planning') && b.decisionId ? b.decisionId : '';
  const all = decisionEventsOf(g);
  const settled = pendingLiveId ? all.filter((e) => e.decisionId !== pendingLiveId) : all;
  const countEl = $('thoughtCount'),
    badgeEl = $('thoughtToggleBadge');
  if (countEl) countEl.textContent = String(settled.length);
  if (badgeEl) badgeEl.textContent = String(settled.length);
  panel.hidden = battle.thoughtCollapsed;
  toggle.hidden = !battle.thoughtCollapsed;
  if (b && (b.stage === 'thinking' || b.stage === 'planning')) {
    const idx = g.players.findIndex((p) => p.id === b.seatId);
    const stageText = b.stage === 'planning' ? '🎯 准备决策' : '💭 正在思考';
    const timer = b.deadlineAt ? ' · 剩余 ' + bubbleRemainingText(b.deadlineAt) : '';
    liveBox.hidden = false;
    liveBox.dataset.stage = b.stage;
    liveBox.innerHTML =
      '<div class="tp-live-head">' +
      (idx >= 0 ? chip(idx) : '') +
      '<b>' +
      esc(fullLabel(b.seatId)) +
      '</b><span class="tp-live-badge">' +
      stageText +
      '<span class="tp-live-timer">' +
      esc(timer) +
      '</span></span></div>' +
      (b.topic ? '<div class="tp-live-topic">' + esc(b.topic) + '</div>' : '') +
      '<div class="tp-live-text">' +
      esc(b.thought || '正在权衡现金、租金回报与对手站位…') +
      '</div>' +
      (b.nextPlan ? '<div class="tp-live-plan"><span class="tp-label">下一步准备</span>' + esc(b.nextPlan) + '</div>' : '');
  } else {
    liveBox.hidden = true;
    liveBox.innerHTML = '';
  }
  const key = [
    settled.length,
    settled.at(-1)?.decisionId || '',
    pendingLiveId,
    battle.thoughtFilter,
    battle.tracked || '',
    battle.highlightDecisionId || '',
    battle.room?.matchId || battle.kind,
  ].join('|');
  if (!force && key === battle.thoughtRenderKey) return;
  battle.thoughtRenderKey = key;
  for (const btnEl of panel.querySelectorAll('[data-tf]')) {
    btnEl.setAttribute('aria-pressed', String(btnEl.dataset.tf === battle.thoughtFilter));
  }
  const filtered = settled.filter((e) => {
    if (battle.thoughtFilter === 'ai') return e.data?.source === 'external-agent' || e.data?.source === 'fallback';
    if (battle.thoughtFilter === 'focus') return battle.tracked ? e.player === battle.tracked : e.player === battle.focus;
    return true;
  });
  if (!filtered.length) {
    feed.innerHTML =
      '<div class="tp-empty">' +
      (battle.thoughtFilter === 'ai'
        ? '暂无外部 Agent 决策记录，轮到 Agent 时会在此实时展示完整思考过程。'
        : battle.thoughtFilter === 'focus'
          ? '当前追踪对象尚无决策记录（点左下角 ☆ 可锁定任意商号）。'
          : '对局开始后，每一手的完整思考过程、拟定计划与最终决策都会实时记录在这里。') +
      '</div>';
    return;
  }
  const visibleThoughts = filtered.slice(-80).reverse();
  const truncatedNote =
    filtered.length > visibleThoughts.length
      ? '<div class="tp-empty">仅展示最近 ' +
        visibleThoughts.length +
        ' / 共 ' +
        filtered.length +
        ' 条思考，完整长局记录可在「战报」导出 JSON。</div>'
      : '';
  feed.innerHTML =
    visibleThoughts
      .map((e) => {
        const idx = g.players.findIndex((p) => p.id === e.player);
        const d = e.data || {};
        const isAI = d.source === 'external-agent';
        const isFallback = d.source === 'fallback';
        const srcTag = isAI
          ? '<em class="agent-tag">AI</em>'
          : isFallback
            ? '<em class="agent-tag open">超时</em>'
            : '';
        const actCls = isFallback ? 'fallback' : e.type === 'pass' ? 'pass' : '';
        const fullThought = d.thought || d.reason || '本手未附带文字思考。';
        const plan = d.nextPlan || '';
        const selected = battle.highlightDecisionId && e.decisionId === battle.highlightDecisionId;
        return (
          '<article class="tp-card' +
          (isAI ? ' ai' : '') +
          (selected ? ' selected' : '') +
          '" data-dec="' +
          esc(e.decisionId || '') +
          '">' +
          '<div class="tp-card-head">' +
          (idx >= 0 ? chip(idx) : '') +
          srcTag +
          '<b>' +
          esc(displayName(e.player)) +
          '</b><span>第 ' +
          e.round +
          ' 轮</span><span class="tp-act ' +
          actCls +
          '">' +
          esc(actionSummaryLabel(g, e)) +
          '</span></div>' +
          '<div class="tp-thought"><span class="tp-label">思考过程</span>' +
          esc(fullThought) +
          '</div>' +
          (plan ? '<div class="tp-plan"><span class="tp-label">拟定决策</span>' + esc(plan) + '</div>' : '') +
          '<div class="tp-result"><span class="tp-label">决策完毕</span>' +
          esc(e.text) +
          (d.reason && d.thought && d.thought !== d.reason ? '（摘要：' + esc(d.reason) + '）' : '') +
          '</div></article>'
        );
      })
      .join('') + truncatedNote;
}
function focusThoughtPanel(decisionId) {
  battle.thoughtCollapsed = false;
  battle.highlightDecisionId = decisionId || null;
  renderThoughtPanel(true);
  if (decisionId) {
    const card = $('thoughtFeed')?.querySelector('[data-dec="' + CSS.escape(decisionId) + '"]');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    else if ($('thoughtLive') && !$('thoughtLive').hidden) $('thoughtLive').scrollTop = 0;
  }
}
setInterval(() => {
  const b = battle.bubble;
  if (!b || b.stage === 'decided' || !b.deadlineAt) return;
  const txt = bubbleRemainingText(b.deadlineAt);
  const t1 = $('thoughtBubble')?.querySelector('.tb-timer');
  if (t1) t1.textContent = txt;
  const t2 = $('thoughtLive')?.querySelector('.tp-live-timer');
  if (t2) t2.textContent = ' · 剩余 ' + txt;
}, 1000);
function refresh() {
  if (voyage) clearShopTip();
  const g = battle.game,
    live = !!battle.room,
    replaying = battle.kind === 'room-replay',
    final = g.phase === 'finished';
  $('setup').textContent = {
    auto: '规则人机',
    manual: '亲自经营',
    replay: 'Codex 回放',
    'room-replay': '对局回放',
    room: '联机观战',
  }[battle.kind];
  $('round').innerHTML = '第 <b>' + g.round + '</b> / ' + g.maxRounds + ' 轮';
  $('weather').textContent = { rain: '季风暴雨', clear: '晴朗', lantern: '夜市灯会' }[g.weather.kind];
  if (voyage) refreshAtlas();
  $('roster').innerHTML = g.players
    .map((p, i) => {
      const entrant = externalEntrant(p.id),
        agent = entrant?.agentName || '',
        tracked = p.id === battle.tracked,
        active = p.id === battle.focus;
      const badge = entrant
        ? '<em class="agent-tag' + (agent ? '' : ' open') + '">' + (agent ? 'AI' : '席') + '</em>'
        : '';
      const tipText =
        fullLabel(p.id) +
        ' · ' +
        (agent ? '外部 Agent' : entrant ? '等待 Agent 入席' : modelName(p.id)) +
        ' · ' +
        g.tiles[p.position].name;
      return (
        '<div class="rank-row' +
        (active ? ' active' : '') +
        (tracked ? ' tracked' : '') +
        '"><button type="button" data-i="' +
        i +
        '" class="rank" title="' +
        esc(tipText) +
        '">' +
        chip(i) +
        badge +
        '<span>' +
        esc(agent || p.name) +
        '</span><b>' +
        (p.bankrupt ? '退市' : p.cash) +
        '</b></button><button type="button" class="track-pin" data-track="' +
        esc(p.id) +
        '" aria-pressed="' +
        String(tracked) +
        '" title="' +
        (tracked ? '取消追踪' : '追踪 ' + esc(agent || p.name)) +
        '" aria-label="' +
        (tracked ? '取消追踪 ' : '追踪 ') +
        esc(agent || p.name) +
        '">' +
        (tracked ? '★' : '☆') +
        '</button></div>'
      );
    })
    .join('');
  const active = $('roster').querySelector('.rank-row.active');
  if (battle.tracked) $('roster').scrollTop = 0;
  else if (active && g.players.length > 5) $('roster').scrollTop = active.offsetTop - $('roster').offsetTop - 62;
  renderTrackBar();
  renderThoughtPanel();
  $('ledger').innerHTML = '商号账本 <span>现金 · 元 ›</span>';
  $('speed').textContent = battle.speed + '×';
  $('speed').disabled = live;
  $('step').disabled = live || final || battle.busy || battle.running;
  $('motion').disabled = live || battle.running || battle.busy;
  $('motion').title = paused ? '继续环境动画' : '暂停环境动画';
  $('play').classList.toggle('running', battle.running);
  icon(
    'play',
    battle.running ? 'motion' : 'play',
    live
      ? final
        ? '回放 / 详情'
        : '房间详情'
      : final
        ? '查看结算'
        : battle.running
          ? replaying
            ? '暂停回放'
            : '暂停对局'
          : battle.busy
            ? '自动连走'
            : g.turn
              ? replaying
                ? '继续回放'
                : '继续对局'
              : battle.kind === 'replay' || replaying
                ? '播放回放'
                : '开始对局',
  );
}
function settle(game, celebrate) {
  syncPeople(game);
  syncShops(game, celebrate);
  if (mode === 'follow') focusRoad = agentModels.find((p) => p.seat === followTargetSeat()) || agentModels[0];
  CityAudio.setWeather(game.weather.kind);
  pausedDirty = true;
  refresh();
}
function resetBoard(g, kind, room = null, { preserveUrl = false, replayData = null } = {}) {
  clearTimeout(runTimer);
  clearTimeout(headlineTimer);
  skipScene?.();
  $('callout').hidden = true;
  $('decision').hidden = true;
  battle.epoch++;
  acting = null;
  burstStart = -10;
  Object.assign(battle, {
    game: g,
    kind,
    room,
    replayData,
    focus: g.current || g.winner,
    tracked: null,
    trackLock: false,
    running: false,
    busy: false,
    pending: false,
    bubble: null,
    highlightDecisionId: null,
    thoughtRenderKey: '',
  });
  if ($('thoughtBubble')) $('thoughtBubble').hidden = true;
  if (!room && !preserveUrl && location.protocol !== 'file:' && location.search)
    history.replaceState(null, '', location.pathname);
  if (paused) pause();
  if (hidden) hide();
  if (mode !== 'wide') choose('wide');
  $('sheet').close();
  if (voyage) enterDistrict(districtOf(g.players.find((p) => p.id === battle.focus)?.position ?? 0), false);
  settle(g, false);
  report(
    voyage ? '南洋八景　·　80 格环线' : '街区试玩　·　22 格环线',
    kind === 'room-replay'
      ? (replayData?.roomName || '联机对局') + ' · 全程回放'
      : kind === 'replay'
        ? 'Codex 的 16 轮实战'
        : kind === 'manual'
          ? '你经营南风船行'
          : '从海峡渡口出发',
    kind === 'room-replay'
      ? '按原局种子与真实 Agent 决策逐手重播。可调 1×–8× 倍速、单步、或点 ☆ 锁定追踪。'
      : kind === 'replay'
        ? '按原局重放 11 次 MCP 决策。点战报看原始理由。'
        : kind === 'manual'
          ? '骰子自动掷，遇到买铺、扩建或彩蛋由你决定。'
          : '点「开始对局」看商号自动经营，或点「单步」一手一手看。',
  );
}
function newMatch(kind = 'auto', players = 3, seedValue = 842, options = {}) {
  if (battle.busy) return tip('这手结束后就能开新局');
  if (voyage && kind === 'replay') return tourToggle();
  if (kind === 'replay') {
    seedValue = codexRun.seed;
    players = codexRun.players;
  }
  const rounds = options.maxRounds ?? (voyage ? 24 : undefined);
  resetBoard(CityGame.create(seedValue, players, rounds ? { maxRounds: rounds } : {}), kind, null, options);
}
function extractReplayActions(events) {
  const actions = new Map();
  for (const e of events || []) {
    if (!e.decisionId || !e.data?.source) continue;
    const action = e.data.action || (['buy', 'upgrade', 'sell', 'pass'].includes(e.type) ? e.type : null);
    if (!action) continue;
    actions.set(e.decisionId, {
      action,
      sellTile: e.data.sellTile ?? e.data.sale?.tile ?? (e.type === 'sell' ? e.data.tile : undefined),
      source: e.data.source,
      model: e.data.model || null,
      reason: e.data.reason || '',
      thought: e.data.thought || '',
      nextPlan: e.data.nextPlan || '',
    });
  }
  return actions;
}
function startRoomReplay(snapshot, { autoPlay = true } = {}) {
  const g = snapshot?.game;
  if (!g || g.seed == null) return tip('仅已结束的房间包含完整种子，可支持全程回放');
  if (battle.busy) {
    stopPlay();
    return tip('等本手结束后再开始回放');
  }
  const actions = extractReplayActions(g.events);
  const replayData = {
    matchId: snapshot.matchId,
    roomName: snapshot.roomName,
    entrants: snapshot.entrants || [],
    actions,
    standings: g.events.findLast((e) => e.type === 'finish')?.data?.standings || null,
    snapshot,
  };
  const prevTracked = battle.tracked;
  const fresh = CityGame.create(g.seed, g.players.length, { maxRounds: g.maxRounds });
  setSpeed(Math.max(2, battle.speed));
  resetBoard(fresh, 'room-replay', null, { preserveUrl: true, replayData });
  if (prevTracked && fresh.players.some((p) => p.id === prevTracked)) {
    setTracked(prevTracked, { silent: true, lock: true });
  }
  if (autoPlay) togglePlay();
}
async function travel(ev, speed) {
  const p = agentModels.find((q) => q.seat === ev.player);
  if (!p) return;
  const lockedOther = isTrackedLocked() && ev.player !== battle.tracked;
  const isTrackedTurn = Boolean(battle.tracked && ev.player === battle.tracked);
  battle.focus = ev.player;
  const { from, to, dice } = ev.data;
  const n = dice[0] + dice[1],
    tile = battle.game.tiles[to];
  const controller = modelName(ev.player),
    actorLabel = displayName(ev.player);
  if (lockedOther && voyage && districtOf(from) !== viewDistrict && districtOf(to) !== viewDistrict) {
    p.at = to;
    refresh();
    report(
      '第 ' + ev.round + ' 轮　·　' + controller,
      actorLabel + '　→　' + tile.name,
      '掷出 ' + dice.join(' + ') + '，前进 ' + n + ' 格。当前视角已锁定 ' + displayName(battle.tracked) + '。',
    );
    if (!battle.room) await waitFor(Math.max(120, Math.round(280 / speed)));
    return;
  }
  if (!lockedOther) {
    if (mode === 'follow' && focusRoad !== p) choose('follow');
    else if (mode === 'purchase') choose('wide');
    if (voyage) {
      stopTour();
      enterDistrict(districtOf(from), true);
    }
  }
  let duration = 0,
    parts = [];
  for (let k = 0; k < n; k++) {
    const i = (from + k) % road.length,
      j = (i + 1) % road.length,
      start = duration;
    duration += voyage ? (j % stopsPerDistrict === 0 ? 760 : 325) : j === 0 ? 1160 : i >= 11 && i <= 14 ? 365 : 244;
    parts.push({ i, j, start, end: duration });
  }
  p.at = from;
  acting = { p, parts, duration, speed, start: performance.now() };
  if (!lockedOther) CityAudio.cue('dice');
  refresh();
  report(
    '第 ' + ev.round + ' 轮　·　' + (isTrackedTurn ? '★ ' : '') + controller,
    actorLabel + '　→　' + tile.name,
    '掷出 ' + dice.join(' + ') + '，前进 ' + n + ' 格。' + (ev.data.passed ? '越过渡口，领取 110 元。' : ''),
  );
  if (!lockedOther && speed <= 2)
    announce(
      (isTrackedTurn ? '★ ' : '') + actorLabel + '　' + dice.join(' + ') + ' 点',
      '前往' + tile.name,
      Math.round(duration / speed) + 80,
    );
  await waitFor(duration / speed);
  if (acting?.p === p) {
    if (!lockedOther && voyage) enterDistrict(districtOf(to), true);
    p.at = to;
    acting = null;
    p.bonus = clock;
  }
}
const highlight = [
  'finish',
  'bankruptcy',
  'sell',
  'upgrade',
  'buy',
  'tea',
  'boat',
  'drum',
  'monsoon',
  'lantern',
  'encounter',
  'rent',
  'delivery',
  'fee',
  'pass',
  'event',
  'income',
  'cargo',
  'dock',
  'roll',
];
function feature(events) {
  // Holding an existing portfolio must not hide the underlying landing event.
  const visible = events.filter((e) => !(e.type === 'pass' && e.data?.kind === 'manage'));
  return highlight.map((type) => visible.find((e) => e.type === type)).find(Boolean) || events.at(-1);
}
function playScene(ev, speed) {
  if (
    speed > 2 ||
    !ev ||
    hidden ||
    document.hidden ||
    $('sheet').open ||
    (isTrackedLocked() && ev.player !== battle.tracked && !['monsoon', 'lantern', 'finish'].includes(ev.type)) ||
    ![
      'buy',
      'sell',
      'upgrade',
      'drum',
      'tea',
      'boat',
      'monsoon',
      'lantern',
      'encounter',
      'fee',
      'bankruptcy',
      'finish',
    ].includes(ev.type)
  )
    return;
  const data = ev.data || {},
    arcade = !!CityGame.arcades[ev.type],
    who = displayName(ev.player);
  const duration = Math.round((arcade ? 4400 : ev.type === 'encounter' ? 3300 : 2830) / speed);
  const amount = data.delta ?? data.paid ?? data.cost;
  const show = {
    type: ev.type,
    round: ev.round,
    who,
    where: battle.game.tiles[data.tile]?.name || (voyage ? places[viewDistrict].name : '马六甲河畔'),
    duration,
    text: ev.text,
    amount:
      ev.type === 'monsoon'
        ? '夜市租金减半'
        : ev.type === 'lantern'
          ? '夜市租金加五成'
          : amount == null
            ? ''
            : (amount > 0 && arcade ? '+' : '') + amount + ' 元',
  };
  if (arcade) show.arcade = data;
  if (ev.type === 'encounter') show.encounter = data;
  return new Promise((resolve) => {
    let timer, cleanup;
    skipScene = () => {
      clearTimeout(timer);
      cleanup?.();
      skipScene = null;
      resolve();
    };
    cleanup = CityComic.cutIn($('comicHost'), show, skipScene);
    timer = setTimeout(skipScene, duration);
  });
}
async function present(events, speed) {
  const g = battle.game,
    ev = feature(events);
  const lockedOther = Boolean(ev && isTrackedLocked() && ev.player !== battle.tracked);
  const surprise = events.find((e) => e.type === 'encounter');
  if (surprise && surprise !== ev && speed <= 2 && !battle.room && !lockedOther) {
    report('街头奇遇', surprise.data.title, surprise.text);
    await playScene(surprise, speed);
  }
  if (!ev) {
    if (voyage && !isTrackedLocked())
      enterDistrict(districtOf(g.players.find((p) => p.id === battle.focus)?.position ?? 0), false);
    settle(g, false);
    return;
  }
  const d = ev.data || {},
    tile = g.tiles[d.tile],
    who = displayName(ev.player),
    where = tile?.name || '河畔';
  const active = agentModels.find((q) => q.seat === ev.player);
  const labels = {
    buy: d.sale ? '卖出' + d.sale.name + '，买下' + where : '买下' + where,
    sell: '卖出' + where + '　+' + d.proceeds + ' 元',
    upgrade: (d.sale ? '卖出' + d.sale.name + '，' : '') + where + '升至 ' + tile?.level + ' 级',
    rent: '付给' + displayName(d.creditor) + ' ' + d.paid + ' 元',
    monsoon: '季风压港',
    lantern: '夜市开灯',
    fee: '港务支出 ' + d.paid + ' 元',
    delivery: '成功交货',
    finish: who + '夺冠',
    pass: d.kind === 'buy' ? '放弃购买' + where : d.kind === 'manage' ? '保留现有店铺' : '暂时观望',
    encounter: d.title,
  };
  const head = labels[ev.type] || CityGame.arcades[ev.type] || where;
  report('第 ' + ev.round + ' 轮　·　' + fullLabel(ev.player), head, ev.text + (d.reason ? ' ' + d.reason : ''));
  const sale = ['buy', 'upgrade'].includes(ev.type),
    selling = ev.type === 'sell',
    focusShop = !lockedOther && sale && shops.has(d.tile) && mode === 'wide' && speed === 1 && !hidden;
  if (focusShop) {
    shopIndex = d.tile;
    choose('purchase');
    await waitFor(700);
  }
  settle(g, !lockedOther);
  const paidTracked = ev.type === 'rent' && battle.tracked && d.creditor === battle.tracked;
  if (!lockedOther) {
    if (active && sale) coinBurst(shops.get(d.tile).root.localToWorld(v(0, 3, 0.85)));
    else if (active && ev.type === 'rent') {
      coinBurst(active.root.position, agentModels.find((p) => p.seat === d.creditor)?.root.position);
      CityAudio.cue('coins');
    } else if (active && (selling || d.delta > 0)) coinBurst(active.root.position);
    if (speed <= 2) announce(head, d.reason || ev.text, Math.round(2650 / speed));
    if (sale) await waitFor(1030 / speed);
  } else if (paidTracked) {
    CityAudio.cue('coins');
    announce('★ ' + displayName(battle.tracked) + ' 收租 +' + d.paid + ' 元', who + ' 停在' + where, 2400);
  }
  await playScene(ev, speed);
  if (focusShop && mode === 'purchase') choose('wide');
  if (g.phase === 'finished') {
    battle.running = false;
    if (
      battle.kind === 'replay' &&
      JSON.stringify(g.events.at(-1).data.standings) !== JSON.stringify(codexRun.standings)
    )
      throw Error('实战回放与原局不一致');
    if (!$('sheet').open && !hidden) ledger(true);
  }
}
function personalChoice(offer) {
  if (voyage && offer.portfolio) return tradeChoice(offer);
  const g = battle.game,
    p = g.players[0],
    tile = g.tiles[offer.tile],
    box = $('decision');
  const title = CityGame.arcades[offer.kind] || (offer.kind === 'buy' ? '买下' : '扩建') + tile.name;
  let desc = '现金 ' + p.cash + ' 元，投入 ' + offer.cost + ' 元。当前租金 ' + CityGame.rentFor(g, tile) + ' 元。';
  if (offer.kind === 'boat')
    desc = '水流需要 ' + offer.challenge.current.join(' / ') + ' 桨。分好六桨，全对赚 65 元，缺两桨以上亏 25 元。';
  if (offer.kind === 'tea')
    desc =
      '客人要的茶奶比为 ' +
      offer.challenge.orders.map((a) => a.join('∶')).join('、') +
      '。满足两位赚 50 元，否则亏 20 元。';
  if (offer.kind === 'drum') desc = '选一种鼓点，连续打三拍。稳打风险低，强攻奖金高。';
  function label(k) {
    const a = offer.plans?.[k];
    return a
      ? a.label + ' ' + (a.strokes?.join('/') || a.mix?.join('∶') || a.hitPct.join('% / ') + '%')
      : { buy: '买铺', upgrade: '升级', pass: '跳过' }[k];
  }
  if (hidden) hide();
  battle.pending = true;
  box.innerHTML =
    '<h2>' +
    esc(title) +
    '</h2><p>' +
    esc(desc) +
    '</p><div class="actions">' +
    offer.choices
      .map(
        (k) =>
          '<button class="' +
          (k === 'pass' ? '' : 'primary') +
          '" data-choice="' +
          esc(k) +
          '">' +
          esc(label(k)) +
          '</button>',
      )
      .join('') +
    '</div>';
  box.hidden = false;
  return new Promise(
    (resolve) =>
      (box.onclick = (e) => {
        const action = e.target.dataset.choice;
        if (!action) return;
        box.hidden = true;
        box.onclick = null;
        battle.pending = false;
        resolve({ action, source: 'manual', reason: '玩家选择了' + label(action) + '。' });
      }),
  );
}
async function decide(g) {
  const o = g.pending,
    idx = g.players.findIndex((p) => p.id === o.player);
  if (battle.kind === 'room-replay') {
    const rec = battle.replayData?.actions?.get(o.id);
    if (rec) return rec;
    return { ...CityGame.localDecision(g, ['steady', 'expand', 'cash'][idx % 3]), source: 'local' };
  }
  if (!idx && battle.kind === 'manual') return personalChoice(o);
  if (!idx && battle.kind === 'replay') {
    const record = codexRun.actions.find((a) => a.id === o.id);
    if (!record) throw Error('缺少实战指令 ' + o.id);
    return { ...record, source: 'external-agent', model: 'Codex' };
  }
  return { ...CityGame.localDecision(g, ['steady', 'expand', 'cash'][idx % 3]), source: 'local' };
}
function stopPlay() {
  battle.running = false;
  clearTimeout(runTimer);
  refresh();
}
async function oneHand() {
  if (battle.busy || battle.room || $('sheet').open || $('arcade').open) return;
  const g = battle.game;
  if (g.phase === 'finished') return ledger(true);
  if (paused) pause();
  battle.busy = true;
  refresh();
  try {
    const mark = g.events.length;
    CityGame.roll(g);
    const roll = g.events.slice(mark).find((e) => e.type === 'roll');
    if (roll) {
      clearThoughtBubble();
      await travel(roll, battle.speed);
    }
    if (g.pending) {
      const pendingOffer = { ...g.pending };
      const topic = offerContextLine(g, pendingOffer);
      const isManual = battle.kind === 'manual' && g.players[0]?.id === pendingOffer.player;
      if (!isManual && !document.hidden && !$('sheet').open) {
        setThoughtBubble({
          seatId: pendingOffer.player,
          stage: 'thinking',
          topic,
          thought: '正在分析当前现金、铺位租金回报、货单进度与对手站位…',
          decisionId: pendingOffer.id,
        });
      }
      const choice = await decide(g);
      if (!isManual && battle.speed <= 2 && !document.hidden && !$('sheet').open) {
        await waitFor(Math.round(900 / battle.speed));
        setThoughtBubble({
          seatId: pendingOffer.player,
          stage: 'planning',
          topic,
          thought: choice.thought || choice.reason || '已权衡风险与收益，准备落子。',
          nextPlan: choice.nextPlan || '',
          decisionId: pendingOffer.id,
        });
        await waitFor(Math.round(1150 / battle.speed));
      }
      if (!CityGame.applyDecision(g, choice.action, choice)) throw Error('无效指令 ' + choice.action);
      const decEv = g.events.slice(mark).findLast((e) => DECISION_TYPES.has(e.type) && e.data?.source);
      if (decEv && !document.hidden && !$('sheet').open) {
        setThoughtBubble({
          seatId: decEv.player,
          stage: 'decided',
          topic,
          thought: decEv.data.reason || decEv.data.thought || decEv.text,
          nextPlan: actionSummaryLabel(g, decEv),
          decisionId: decEv.decisionId,
        });
      }
    }
    await present(g.events.slice(mark), battle.speed);
  } catch (error) {
    battle.running = false;
    console.error(error);
    tip(error.message);
  } finally {
    battle.busy = false;
    refresh();
    if (battle.running) runTimer = setTimeout(oneHand, Math.round(1130 / battle.speed));
  }
}
function togglePlay() {
  if (battle.room) return showRoom(battle.room.matchId);
  if (battle.game.phase === 'finished') return ledger(true);
  if (battle.running) {
    stopPlay();
    if (battle.busy) tip('本手结束后暂停');
    return;
  }
  battle.running = true;
  refresh();
  oneHand();
}

function sheet(title, body, label = 'MELAKA   /   SEASON  01') {
  stopPlay();
  $('cameraPanel').hidden = true;
  $('label').textContent = label;
  $('sheetTitle').textContent = title;
  $('sheetMain').innerHTML = body;
  $('sheetMain').scrollTop = 0;
  if (!$('sheet').open) $('sheet').showModal();
}
const btn = (id, label, primary = false) =>
  '<button id="' + id + '" class="' + (primary ? 'primary' : '') + '">' + esc(label) + '</button>';
function formMatch() {
  if (battle.pending) return tip('先选好这一手，再切换对局');
  if (battle.busy) {
    stopPlay();
    return tip('已暂停连走，等这手结束就能换局');
  }
  sheet(
    voyage ? '南洋八景 · 开新局' : '马六甲河畔 · 街区试玩',
    (voyage
      ? '<p>八个街区共 80 格、54 间商铺。买铺和扩建都可跳过。普通回合落地结算后，可按总投入的八折卖一间自有店铺，也能卖旧买新。小游戏回合只玩挑战。无力还债时仍会按五折强制清算。</p>'
      : '<p>这条独立环线共 22 格、9 间商铺。点「原版全图」可另开 64 格原版，两边进度独立。</p>') +
      '<p>每家带 550 元出发，走满设定轮数后比净资产。路过渡口领 110 元，落在空铺可以买下，别人经过并停在店前就付租金。回到自家店最多扩建两次。</p>' +
      '<div class="field"><label>商号数量<select id="seats">' +
      Array.from(
        { length: 19 },
        (_, i) => '<option ' + (i === 1 ? 'selected' : '') + '>' + (i + 2) + '</option>',
      ).join('') +
      '</select></label>' +
      '<label>由谁来经营<select id="pilot"><option value="auto">规则人机自动对局</option><option value="manual">我来经营南风船行</option></select></label>' +
      '<label>总轮数（8–1024）<input class="input" id="localRounds" type="number" min="8" max="1024" value="' +
      (voyage ? 24 : 16) +
      '"></label>' +
      '<label>开局编号<input class="input" id="mapSeed" type="number" min="0" max="999999999" value="842"></label><label>演出速度<select id="pace">' +
      [1, 2, 4, 8]
        .map(
          (k) =>
            '<option ' +
            (k === battle.speed ? 'selected' : '') +
            ' value="' +
            k +
            '">' +
            k +
            '×　' +
            (k <= 2 ? '完整演出' : '快速结算') +
            '</option>',
        )
        .join('') +
      '</select></label></div>' +
      '<div class="actions" style="margin-top:8px">' +
      [24, 128, 256, 512, 1024]
        .map((n) => '<button type="button" data-local-rounds="' + n + '">' + n + ' 轮</button>')
        .join('') +
      '</div>' +
      '<div class="actions">' +
      btn('go', '开始新局', true) +
      btn('shuffle', '随机编号') +
      btn('historyRun', voyage ? '看全图' : 'Codex 实战回放') +
      btn('connect', '联机房间') +
      '</div>' +
      '<h3>沿途有什么机会？</h3><p>到店收货，货单集齐后经过码头就能交货领钱。遇到「鼓」「茶」「舟」时可参加挑战，也能跳过。夜市食铺雨天租金减半，灯会加收五成。点左下角商号查看货单。</p>' +
      '<small>' +
      (voyage ? '可选 2 至 20 家商号。' : '推荐 3 家商号和编号 842。前三手能看到买铺、收租、暴雨。') +
      '开新局会替换当前本地进度，联机房间继续运行。</small>',
    voyage ? 'MALAYSIA   /   80 站' : 'SUNGAI MELAKA   /   22 站',
  );
  $('shuffle').onclick = () => ($('mapSeed').value = Math.floor(Math.random() * 1e9));
  for (const el of document.querySelectorAll('[data-local-rounds]')) {
    el.onclick = () => ($('localRounds').value = el.dataset.localRounds);
  }
  $('go').onclick = () => {
    if (!$('mapSeed').value || !$('mapSeed').reportValidity() || !$('localRounds').reportValidity()) return;
    setSpeed(+$('pace').value);
    newMatch($('pilot').value, +$('seats').value, +$('mapSeed').value, { maxRounds: +$('localRounds').value });
    togglePlay();
  };
  $('historyRun').onclick = voyage ? showAtlas : startRecording;
  $('connect').onclick = lobbyList;
}
function startRecording() {
  if (battle.busy) {
    stopPlay();
    return tip('等本手结束再开始回放');
  }
  newMatch('replay');
  togglePlay();
}
function ledger(final = false) {
  const g = battle.game,
    standings = g.players
      .map((p, i) => ({ p, i, worth: CityGame.netWorth(g, p.id) }))
      .sort((a, b) => b.worth - a.worth);
  const title = final ? displayName(g.winner) + '夺冠' : '商号账本';
  sheet(
    title,
    '<p>净资产按现金和铺面投入合计。点商号查看店铺、货单和行动记录，点「追踪」锁定视角跟踪它。</p><div class="standings">' +
      standings
        .map(
          ({ p, i, worth }, n) =>
            '<div class="line"><span>' +
            chip(i) +
            (n + 1) +
            '　' +
            esc(fullLabel(p.id)) +
            '</span><b>' +
            worth +
            ' 元</b><span class="line-actions"><button class="' +
            (p.id === battle.tracked ? 'track-active' : '') +
            '" data-track-seat="' +
            esc(p.id) +
            '">' +
            (p.id === battle.tracked ? '★ 已追踪' : '追踪') +
            '</button><button data-player="' +
            i +
            '">查看</button></span></div>',
        )
        .join('') +
      '</div>' +
      '<h3>沿途商铺</h3><div class="standings">' +
      g.tiles
        .map((q, i) =>
          q.type === 'property'
            ? '<div class="line"><span>' +
              esc(q.name) +
              '　' +
              (q.owner ? esc(displayName(q.owner)) + ' · ' + q.level + '级' : '待售') +
              '</span><button data-shop="' +
              i +
              '">看铺</button></div>'
            : '',
        )
        .join('') +
      '</div>' +
      '<div class="actions">' +
      (battle.room?.status === 'finished' && battle.room?.game?.seed != null
        ? btn('replayRoom', '▶ 全程回放此局', true)
        : battle.kind === 'room-replay' && battle.replayData?.snapshot
          ? btn('replayRoom', '↺ 重新回放此局', true)
          : '') +
      btn('logs', '查看战报', !(battle.room?.status === 'finished' || battle.kind === 'room-replay')) +
      btn('another', '开新局') +
      '</div>',
    (final ? '最终排名' : '净资产排行') + '   /   第 ' + g.round + ' / ' + g.maxRounds + ' 轮',
  );
  if ($('replayRoom'))
    $('replayRoom').onclick = () => startRoomReplay(battle.room || battle.replayData?.snapshot, { autoPlay: true });
  $('logs').onclick = () => journal();
  $('another').onclick = formMatch;
  for (const el of document.querySelectorAll('[data-track-seat]'))
    el.onclick = () => {
      const same = el.dataset.trackSeat === battle.tracked;
      setTracked(el.dataset.trackSeat, { toggle: true, closeSheet: !same });
      if (same && $('sheet').open) ledger(final);
    };
  for (const el of document.querySelectorAll('[data-player]')) el.onclick = () => inspectPlayer(+el.dataset.player);
  for (const el of document.querySelectorAll('[data-shop]'))
    el.onclick = () => {
      $('sheet').close();
      inspectShop(+el.dataset.shop);
    };
}
function inspectShop(i) {
  const g = battle.game,
    t = g.tiles[i];
  if (!shops.has(i)) return;
  if (voyage) {
    stopTour();
    enterDistrict(districtOf(i), true);
  }
  stopPlay();
  shopIndex = i;
  choose('purchase');
  const rent = CityGame.rentFor(g, t),
    owner = t.owner ? seatName(t.owner) + '　·　' + t.level + ' 级' : '待售　·　' + t.price + ' 元';
  report(
    '第 ' + i + ' 格　·　' + owner,
    t.name + '　租金 ' + rent + ' 元',
    CityWorld.goods[t.good].name +
      '印记。' +
      (t.level < 2 ? '扩建费 ' + t.upgradeCost + ' 元。' : '已升至最高级。') +
      (voyage && t.owner ? '卖回商会可得 ' + CityGame.salePrice(t) + ' 元。' : '') +
      '双击画面回到全景。',
  );
  announce(t.name, owner + '　·　租金 ' + rent + ' 元', 3300);
}
function inspectPlayer(i) {
  const g = battle.game,
    p = g.players[i],
    o = CityGame.orderStatus(g, p.id);
  const properties = g.tiles.filter((t) => t.owner === p.id);
  sheet(
    p.name + '　·　' + modelName(p.id),
    '<div class="line"><span>现金 ' +
      p.cash +
      ' 元　·　净资产 ' +
      CityGame.netWorth(g, p.id) +
      ' 元</span><b>' +
      esc(g.tiles[p.position].name) +
      '</b></div>' +
      '<h3>船期货单　·　已交 ' +
      p.deliveries +
      ' 单</h3><p>' +
      (o
        ? esc(o.title) +
          '　' +
          o.reward +
          ' 元　·　第 ' +
          o.due +
          ' 轮末到期<br>' +
          (o.ready ? '货已齐，过码头就能收款。' : '还缺 ' + esc(CityGame.goodsText(o.missing)))
        : '暂无货单') +
      '</p>' +
      '<h3>持有店铺　·　' +
      properties.length +
      ' 间</h3>' +
      properties
        .map(
          (t) =>
            '<div class="line"><span>' +
            esc(t.name) +
            '　' +
            t.level +
            ' 级</span><b>租金 ' +
            CityGame.rentFor(g, t) +
            ' 元' +
            (voyage ? '　可卖 ' + CityGame.salePrice(t) + ' 元' : '') +
            '</b></div>',
        )
        .join('') +
      '<div class="actions">' +
      btn('trackThis', p.id === battle.tracked ? '取消追踪' : '★ 追踪此商号', p.id !== battle.tracked) +
      btn('personal', '查看行动', p.id === battle.tracked) +
      btn('rankings', '全部商号') +
      '</div>',
    '商号详情   /   ' + (i + 1),
  );
  $('trackThis').onclick = () => setTracked(p.id, { toggle: true, closeSheet: true });
  $('personal').onclick = () => journal(p.id);
  $('rankings').onclick = () => ledger();
}
function journal(id = null, onlyAI = false, showAll = false) {
  const g = battle.game,
    events = g.events.filter((e) => (!id || e.player === id) && (!onlyAI || e.data?.source === 'external-agent'));
  const maxShown = showAll ? events.length : 300;
  const shown = events.slice(-maxShown).reverse();
  const hasMore = events.length > shown.length;
  const ai = g.events.filter((e) => e.data?.source === 'external-agent').length,
    fb = g.events.filter((e) => e.data?.source === 'fallback').length;
  const source = (e) =>
    e.data?.source === 'external-agent'
      ? e.data.model || '外部 Agent'
      : { local: '规则人机', manual: '手动', fallback: '超时代走' }[e.data?.source] || '';
  const header =
    (battle.kind === 'replay'
      ? 'Codex 通过本地 MCP 完成的对局回放。'
      : battle.kind === 'room-replay'
        ? (battle.replayData?.roomName || '联机对局') + ' 的全程回放。'
        : '') +
    '外部 Agent 已决策 ' +
    ai +
    ' 手，超时代走 ' +
    fb +
    ' 手。';
  sheet(
    id ? seatName(id) + '的行动' : '商路战报',
    '<p>' +
      esc(header) +
      '</p><div class="actions">' +
      btn('all', onlyAI || id ? '全部记录' : '只看外部 Agent', true) +
      btn('export', '导出 JSON') +
      btn('practice', '试玩三款彩蛋') +
      btn('balances', '查账') +
      (hasMore ? btn('showAllLogs', '展开全部 ' + events.length + ' 条') : '') +
      '</div><h3>' +
      (hasMore ? '最近 ' + shown.length + ' 条行动（共 ' + events.length + ' 条，导出 JSON 含全部）' : '最近的行动') +
      '</h3>' +
      (shown
        .map(
          (e) =>
            '<div class="entry"><small>第 ' +
            e.round +
            ' 轮　·　' +
            esc(seatName(e.player)) +
            '　' +
            esc(source(e)) +
            '</small><p>' +
            esc(e.text) +
            '</p>' +
            (e.data?.thought
              ? '<em style="white-space:pre-wrap">' + esc(e.data.thought) + '</em>'
              : e.data?.source && e.data.reason
                ? '<em>' + esc(e.data.reason) + '</em>'
                : '') +
            '</div>',
        )
        .join('') || '<p>目前没有这类记录。</p>'),
    'MATCH LOG   /   ' + (g.seed ?? '联机观战') + '   /   ' + events.length + ' 条',
  );
  $('all').onclick = () => journal(null, !id && !onlyAI);
  if ($('showAllLogs')) $('showAllLogs').onclick = () => journal(id, onlyAI, true);
  $('balances').onclick = () => ledger(g.phase === 'finished');
  $('export').onclick = () => {
    const a = document.createElement('a');
    const snapshot = {
      edition: voyage ? 'atlas' : 'melaka',
      mode: battle.kind,
      seed: g.seed,
      maxRounds: g.maxRounds,
      players: g.players,
      turn: g.turn,
      events: g.events,
    };
    a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
    a.download = 'melaka-' + (g.seed ?? 'live') + '-' + g.turn + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('practice').onclick = () => {
    $('sheet').close();
    CityComic.play();
  };
}
