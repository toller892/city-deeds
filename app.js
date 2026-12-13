(() => {
  'use strict';

  const { CityGame, CityView, CityWorld } = globalThis;
  const localChoices = [
    { value: 'steady', label: '本地 · 稳健经营' },
    { value: 'expand', label: '本地 · 优先扩张' },
    { value: 'cash', label: '本地 · 保留现金' },
  ];
  const cliChoices = [
    { value: 'codex-default', provider: 'codex', model: 'default', label: 'Codex · 当前默认' },
    { value: 'codex-sol', provider: 'codex', model: 'gpt-6.2-sol', label: 'Codex · GPT-6.2 Sol' },
    { value: 'codex-astra', provider: 'codex', model: 'gpt-6.2-astra', label: 'Codex · GPT-6.2 Astra' },
    { value: 'claude-default', provider: 'claude', model: 'default', label: 'Claude Code · 当前默认' },
    { value: 'claude-sonnet', provider: 'claude', model: 'sonnet', label: 'Claude Code · Sonnet' },
    { value: 'claude-opus', provider: 'claude', model: 'opus', label: 'Claude Code · Opus' },
    { value: 'claude-haiku', provider: 'claude', model: 'haiku', label: 'Claude Code · Haiku' },
  ];
  const defaults = Object.fromEntries(CityWorld.participants.map(({ id }, index) =>
    [id, localChoices[index % localChoices.length].value]));
  const params = new URLSearchParams(location.search);
  const startSeed = /^\d{1,9}$/.test(params.get('seed') || '') ? Number(params.get('seed')) : 4026;
  const startPlayers = Number(params.get('players'));
  const maxSeats = CityWorld.participants.length;
  const defaultSeats = Math.min(12, maxSeats);
  let watchRoom = params.get('room');
  let roomState = null;
  let queuedRoomState = null;
  let roomPresenting = false;
  let settings = { ...defaults };
  let online = { connected: false, count: 0 };
  let providers = {};
  let slots = {};
  let playerCount = Number.isInteger(startPlayers) && startPlayers >= 2 && startPlayers <= maxSeats ? startPlayers : defaultSeats;
  let game = CityGame.create(startSeed, playerCount);
  let logs = [];
  let eventCursor = 0;
  let interruption = new AbortController();
  let running = false;
  let busy = false;
  let speed = [1, 2, 4, 8].includes(Number(params.get('speed'))) ? Number(params.get('speed')) : 1;
  let timer;
  let scheduleToken = 0;
  const practice = document.getElementById('arcade-open');
  practice.onclick = () => {
    if (watchRoom !== null || busy || view.showing) return;
    if (running) start();
    void CityComic.play({ signal: interruption.signal });
  };

  function choiceList(id) {
    const account = slots[id];
    return [
      ...localChoices,
      {
        value: 'api',
        label: account?.available ? `API · ${account.label || account.model}` : 'API · 待配置',
        disabled: !account?.available,
      },
      ...cliChoices.map(choice => ({ ...choice, disabled: !providers[choice.provider] })),
    ];
  }

  function draw() {
    practice.disabled = busy;
    practice.hidden = watchRoom !== null;
    view.render({
      game, playerCount, settings, speed, running, busy: busy || watchRoom !== null, online, logs,
      commanders: watchRoom === null ? Object.fromEntries(game.players.map(player => [player.id, choiceList(player.id)])) : {},
    });
    if (watchRoom !== null) {
      const phase = document.getElementById('phase');
      phase.textContent = roomState?.status === 'closed' ? '房间已关闭'
        : roomState?.status === 'finished' ? '已结算'
          : roomState?.status === 'running' ? (roomState.waiting ? '等待 Agent 决策' : '联机观战')
            : roomState ? '等待开局' : '连接房间';
      if (game.seed === null) document.getElementById('seed-label').textContent = '联机';
    }
  }

  function append(event) {
    const data = event.data;
    const agent = watchRoom !== null && data?.source === 'external-agent' && data.model;
    const note = agent ? [agent, data.reason].filter(Boolean).join(' · ') : '';
    logs.push({ ...event, text: note ? event.text + ' · ' + note : event.text, sequence: logs.length + 1 });
  }

  // Copy new engine events into the log and hand them to the view exactly once.
  function collectEvents(options = {}) {
    const fresh = [];
    while (eventCursor < game.events.length) {
      append(game.events[eventCursor]);
      fresh.push(logs[logs.length - 1]);
      eventCursor += 1;
    }
    if (fresh.length || options.reset || options.refresh) {
      view.events(options.skipVisuals ? [] : fresh, game, { speed, ...options });
    }
    return fresh;
  }

  function enterRoom(matchId) {
    watchRoom = matchId;
    interruption.abort();
    interruption = new AbortController();
    clearTimeout(timer);
    scheduleToken += 1;
    running = busy = false;
    speed = 4;
    logs = [];
    eventCursor = 0;
    document.body.classList.add('room-watch-mode');
    view.events([], game, { speed, reset: true, silent: true });
    draw();
  }

  function receiveRoom(data) {
    if (data.matchId !== watchRoom || (roomState && data.revision <= roomState.revision)) return;
    // Keep polling while a scene is playing. Retain only the newest snapshot and do not queue
    // a long replay when the server has already moved ahead of this screen.
    queuedRoomState = data;
    if (!roomPresenting) showRoomSnapshot();
  }

  function showRoomSnapshot() {
    const data = queuedRoomState;
    if (!data) return;
    queuedRoomState = null;
    const incoming = data.game;
    const reset = !roomState || incoming.turn < game.turn || incoming.events.length < eventCursor;
    const catchUp = reset || document.hidden || incoming.turn - game.turn > 1 || incoming.events.length - eventCursor > 28;
    const firstFresh = eventCursor;
    // Fast MCP seats can finish several turns between polls. Keep the latest
    // arcade result ahead of an ordinary purchase, then show the season finale.
    const visible = !reset && !document.hidden;
    const batch = incoming.events.slice(firstFresh);
    const arcade = visible ? batch.findLastIndex(event => CityGame.arcades[event.type]) : -1;
    const highlight = !visible || arcade >= 0 ? arcade : batch.findLastIndex(event => event.type === 'encounter');
    const featured = !visible || highlight >= 0 ? highlight : batch.findLastIndex(event =>
      ['buy', 'upgrade'].includes(event.type) && event.data?.source === 'external-agent' &&
      incoming.players.some(player => player.id === event.player && player.position === event.data.tile));
    if (reset) {
      logs = [];
      eventCursor = 0;
    }
    roomState = data;
    game = incoming;
    playerCount = game.players.length;
    running = data.status === 'running';
    speed = featured >= 0 ? 2 : 4;
    const fresh = collectEvents({ reset, refresh: true, silent: catchUp, skipVisuals: catchUp });
    draw();
    const replay = catchUp ? fresh.filter((event, index) =>
      index === featured || (visible && ['finish', 'monsoon'].includes(event.type))) : fresh;
    if (!replay.length || data.status === 'lobby') return;
    roomPresenting = true;
    void view.present(replay, game, interruption.signal)
      .catch(error => console.warn('联机演出未完成', error))
      .finally(() => {
        roomPresenting = false;
        showRoomSnapshot();
      });
  }

  function audit(type, pending, text, data) {
    append({
      type, round: pending.round, turn: pending.turn, player: pending.player,
      decisionId: pending.id, text, data,
    });
  }

  function commander(id) {
    if (settings[id] === 'api' && slots[id]?.available) {
      const { model, label } = slots[id];
      return { provider: 'api', model: 'default', modelId: model, label: label || model };
    }
    return cliChoices.find(choice => choice.value === settings[id] && providers[choice.provider]);
  }

  const districtOf = (tile, index) => CityView.districtOf(tile, index, game.tiles.length);
  const heldCargo = cargo => Object.fromEntries(Object.entries(cargo).filter(([, count]) => count > 0));

  // A compact table for the model: full detail for the deciding seat and the landed
  // district, one short row per rival. With 20 seats and 64 tiles it stays near 3 KB,
  // well under the bridge's 32 KB request limit.
  function snapshot(pending) {
    const tile = game.tiles[pending.tile];
    const me = game.players.find(player => player.id === pending.player);
    const district = districtOf(tile, pending.tile);
    const status = CityGame.orderStatus(game, me.id);
    const neighbours = game.tiles.flatMap((item, index) => item.type === 'property' && districtOf(item, index) === district
      ? [[index, item.owner || null, item.level || 0, item.price]] : []);
    const mine = game.tiles.flatMap((item, index) => item.owner === me.id ? [[index, item.level, districtOf(item, index)]] : []);
    const ownedCount = new Map();
    for (const item of game.tiles) if (item.owner) ownedCount.set(item.owner, (ownedCount.get(item.owner) || 0) + 1);
    return {
      round: game.round,
      maxRounds: game.maxRounds,
      seats: game.players.length,
      pending: { id: pending.id, player: pending.player, kind: pending.kind, cost: pending.cost, choices: pending.choices, plans: pending.plans, challenge: pending.challenge, rules: pending.rules },
      landed: {
        index: pending.tile, name: tile.name, district, districtName: CityView.districtName(district),
        price: tile.price, level: tile.level, rent: tile.rent, currentRent: CityGame.rentFor(game, tile),
        upgradeCost: tile.upgradeCost, good: tile.good, owner: tile.owner || null,
      },
      districtTiles: { columns: ['index', 'owner', 'level', 'price'], rows: neighbours },
      weather: { kind: game.weather.kind, until: game.weather.until },
      me: {
        id: me.id, cash: me.cash, netWorth: CityGame.netWorth(game, me.id), position: me.position,
        deliveries: me.deliveries, cargo: heldCargo(me.cargo),
        order: me.order ? { title: me.order.title, needs: me.order.needs, reward: me.order.reward, due: me.order.due, ready: Boolean(status?.ready) } : null,
        properties: { columns: ['index', 'level', 'district'], rows: mine },
      },
      rivals: {
        columns: ['id', 'cash', 'netWorth', 'position', 'properties', 'bankrupt'],
        rows: game.players.filter(player => player.id !== me.id).map(player => [
          player.id, player.cash, player.bankrupt ? 0 : CityGame.netWorth(game, player.id), player.position,
          ownedCount.get(player.id) || 0, player.bankrupt ? 1 : 0,
        ]),
      },
    };
  }

  async function resolveDecision(signal) {
    const pending = { ...game.pending, round: game.round, turn: game.turn };
    const model = commander(pending.player);
    if (!model) {
      const local = CityGame.localDecision(game, settings[pending.player]);
      CityGame.applyDecision(game, local.action, { source: 'local', reason: local.reason });
      return;
    }

    audit('model_request', pending, `向 ${model.label} 请求经营决定`, {
      provider: model.provider, model: model.modelId || model.model, choices: pending.choices,
    });
    draw();
    let responseStatus;
    try {
      const response = await fetch('/api/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: model.provider, model: model.model, faction: pending.player, snapshot: snapshot(pending),
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(56000)]),
      });
      responseStatus = response.status;
      const reply = await response.json();
      if (signal.aborted) return;
      if (!response.ok) throw new Error(typeof reply.error === 'string' ? reply.error : '模型服务返回错误');
      const reason = typeof reply.order?.reason === 'string' ? reply.order.reason : '';
      const action = reply.order?.action;
      const meta = { source: reply.source || 'api', model: reply.model, reason, requestId: reply.requestId };
      audit('model_received', pending, `${model.label} 返回 ${action || '空动作'}${reason ? ` · ${reason}` : ''}`, {
        action, ...meta,
      });
      if (CityGame.applyDecision(game, action, meta)) {
        audit('model_accepted', pending, `${model.label} 的决定已采纳`, { action, ...meta });
        return;
      }
      audit('model_rejected', pending, '模型决定超出该地块当前允许的动作', { action });
      throw new Error('模型决定不合法');
    } catch (error) {
      if (signal.aborted) return;
      const timedOut = responseStatus === 504 || error.name === 'TimeoutError';
      const reason = timedOut ? '等待模型超时' : '模型服务未返回有效决定';
      const local = CityGame.localDecision(game, defaults[pending.player]);
      audit('fallback', pending, `${reason}，采用本地策略`, {
        action: local.action, cause: String(error.message || '').slice(0, 180),
      });
      CityGame.applyDecision(game, local.action, { source: 'fallback', reason: local.reason });
    }
  }

  // Wait for walking pieces and any timed show before the next automatic turn.
  async function schedule() {
    clearTimeout(timer);
    const token = ++scheduleToken;
    if (watchRoom !== null || !running || busy || game.phase === 'finished') return;
    await view.settle();
    if (token !== scheduleToken || !running || busy || game.phase === 'finished') return;
    timer = setTimeout(() => void step(), 850 / speed);
  }

  async function step() {
    if (watchRoom !== null || busy || game.phase === 'finished') return;
    clearTimeout(timer);
    busy = true;
    const { signal } = interruption;
    let turnEvents = [];
    try {
      if (game.phase === 'roll') CityGame.roll(game);
      turnEvents = collectEvents();
      draw();
      if (game.phase === 'decision') await resolveDecision(signal);
    } finally {
      if (!signal.aborted) {
        turnEvents.push(...collectEvents());
        if (game.phase === 'finished') running = false;
        draw();
        try {
          await view.present(turnEvents, game, signal);
        } finally {
          if (!signal.aborted) {
            busy = false;
            draw();
            void schedule();
          }
        }
      }
    }
  }

  function start() {
    if (watchRoom !== null || game.phase === 'finished') return;
    running = !running;
    if (!running) {
      scheduleToken += 1;
      clearTimeout(timer);
    }
    draw();
    void schedule();
  }

  function openGame(seed) {
    interruption.abort();
    interruption = new AbortController();
    clearTimeout(timer);
    scheduleToken += 1;
    running = false;
    busy = false;
    game = CityGame.create(seed, playerCount);
    logs = [];
    eventCursor = 0;
    collectEvents({ reset: true });
    draw();
  }

  // Advance quietly with local strategies, e.g. to land just before a reproducible event.
  function fastForward(turns) {
    const strategies = new Set(localChoices.map(choice => choice.value));
    while (game.phase !== 'finished' && game.turn < turns) {
      if (game.phase === 'roll') CityGame.roll(game);
      else {
        const local = CityGame.localDecision(game, strategies.has(settings[game.pending.player]) ? settings[game.pending.player] : defaults[game.pending.player]);
        CityGame.applyDecision(game, local.action, { source: 'local', reason: local.reason });
      }
    }
    collectEvents({ reset: true, silent: true });
    draw();
  }

  function reset() {
    if (watchRoom !== null) return;
    openGame(Number(game.seed) + 1);
  }

  function setPlayerCount(value) {
    if (watchRoom !== null) return;
    if (!Number.isInteger(value) || value < 2 || value > maxSeats) return;
    if (value === playerCount || game.turn > 0 || running || busy) return;
    playerCount = value;
    openGame(game.seed);
  }

  function setSpeed(value) {
    if (watchRoom !== null) return;
    if (![1, 2, 4, 8].includes(value)) return;
    speed = value;
    draw();
    void schedule();
  }

  function setCommander(id, value) {
    if (watchRoom !== null) return;
    if (!game.players.some(player => player.id === id) || game.turn > 0 || running || busy) return;
    if (!choiceList(id).some(choice => choice.value === value && !choice.disabled)) return;
    settings = { ...settings, [id]: value };
    draw();
  }

  function exportLog() {
    collectEvents();
    const count = type => logs.filter(log => log.type === type).length;
    const report = {
      formatVersion: 3,
      exportedAt: new Date().toISOString(),
      game: CityWorld.title,
      seed: game.seed,
      playerCount,
      round: game.round,
      turn: game.turn,
      phase: game.phase,
      winner: game.winner,
      settings: Object.fromEntries(game.players.map(({ id }) => [id, settings[id]])),
      models: Object.fromEntries(game.players.map(player => {
        const model = commander(player.id);
        return [player.id, model?.modelId || model?.model || null];
      })),
      // Whether any online model really answered during this game.
      modelUsage: {
        bridgeOnline: online.connected,
        requests: count('model_request'), received: count('model_received'), accepted: count('model_accepted'),
        rejected: count('model_rejected'), fallback: count('fallback'),
      },
      districts: Array.from({ length: Math.max(1, CityWorld.districts?.length || 1) }, (_, index) => CityView.districtName(index)),
      standings: [...game.players].sort((a, b) => CityGame.netWorth(game, b.id) - CityGame.netWorth(game, a.id))
        .map((player, index) => ({ rank: index + 1, id: player.id, name: player.name, netWorth: CityGame.netWorth(game, player.id), bankrupt: player.bankrupt })),
      players: game.players.map(player => ({ ...player, netWorth: CityGame.netWorth(game, player.id), orderStatus: CityGame.orderStatus(game, player.id) })),
      weather: game.weather,
      rules: CityGame.rules,
      tiles: game.tiles,
      events: logs,
    };
    if (roomState) {
      report.room = { matchId: roomState.matchId, status: roomState.status, entrants: roomState.entrants };
      report.externalAgentUsage = {
        requests: count('agent_turn'),
        accepted: logs.filter(log => log.data?.source === 'external-agent' && ['buy', 'upgrade', 'pass', ...Object.keys(CityGame.arcades)].includes(log.type)).length,
        fallback: count('fallback'),
      };
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${CityWorld.title}-战报-${watchRoom ?? game.seed}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function discover() {
    if (!['http:', 'https:'].includes(location.protocol)) return;
    try {
      const result = await fetch('/api/health', { signal: AbortSignal.timeout(4500) });
      if (!result.ok) return;
      const status = await result.json();
      if (watchRoom !== null || !status.providers || !status.slots) return;
      providers = status.providers;
      slots = status.slots;
      online = { connected: true, count: Object.values(slots).filter(slot => slot.available).length };
      draw();
    } catch {
      // The single-file game remains playable without its loopback server.
    }
  }

  const view = CityView.mount({ start, step, reset, exportLog, setCommander, setSpeed, setPlayerCount });
  if (watchRoom === null) {
    collectEvents({ reset: true });
    draw();
    const skipTurns = Number(params.get('turns'));
    if (Number.isInteger(skipTurns) && skipTurns > 0) fastForward(Math.min(skipTurns, 4000));
    if (params.get('autoplay') === '1') start();
    void discover();
  } else enterRoom(watchRoom);
  globalThis.CityRoomUI.mount({
    roomId: watchRoom, maxSeats, defaults: () => ({ players: playerCount }),
    onEnter: enterRoom, onSnapshot: receiveRoom,
  });

  // Read-only hooks for the self-test page and browser console checks.
  globalThis.CityApp = {
    get game() { return game; },
    get logs() { return logs; },
    get running() { return running; },
    get busy() { return busy; },
    get speed() { return speed; },
    get showing() { return view.showing; },
    get showHistory() { return view.showHistory; },
    get view() { return view; },
    snapshot: () => (game.pending ? snapshot({ ...game.pending }) : null),
    report: () => JSON.parse(JSON.stringify({ seed: game.seed, events: logs, players: game.players })),
  };
})();
