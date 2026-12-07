(() => {
  'use strict';

  const { CityGame, CityView } = globalThis;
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
  const defaults = { human: 'steady', dwarf: 'expand', elf: 'cash' };
  let settings = { ...defaults };
  let online = { connected: false, count: 0 };
  let providers = {};
  let slots = {};
  let game = CityGame.create(4026);
  let logs = [];
  let eventCursor = 0;
  let interruption = new AbortController();
  let running = false;
  let busy = false;
  let speed = 1;
  let timer;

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
    view.render({
      game, settings, speed, running, busy, online, logs,
      commanders: Object.fromEntries(game.players.map(player => [player.id, choiceList(player.id)])),
    });
  }

  function append(event) {
    logs.push({ ...event, sequence: logs.length + 1 });
  }

  function collectEvents() {
    while (eventCursor < game.events.length) {
      append(game.events[eventCursor]);
      eventCursor += 1;
    }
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

  function snapshot(pending) {
    return {
      round: game.round,
      maxRounds: game.maxRounds,
      pending: { id: pending.id, kind: pending.kind, cost: pending.cost, choices: pending.choices },
      landed: game.tiles[pending.tile],
      players: game.players.map(player => ({
        id: player.id, cash: player.cash, netWorth: CityGame.netWorth(game, player.id),
        position: player.position, bankrupt: player.bankrupt,
      })),
      properties: game.tiles.flatMap((tile, index) => tile.type === 'property' && tile.owner
        ? [{ index, owner: tile.owner, level: tile.level, group: tile.group, rent: tile.rent }]
        : []),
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

  function schedule() {
    clearTimeout(timer);
    if (running && !busy && game.phase !== 'finished') {
      timer = setTimeout(() => void step(), 850 / speed);
    }
  }

  async function step() {
    if (busy || game.phase === 'finished') return;
    clearTimeout(timer);
    busy = true;
    const { signal } = interruption;
    try {
      if (game.phase === 'roll') CityGame.roll(game);
      collectEvents();
      draw();
      if (game.phase === 'decision') await resolveDecision(signal);
    } finally {
      if (!signal.aborted) {
        collectEvents();
        if (game.phase === 'finished') running = false;
        busy = false;
        draw();
        schedule();
      }
    }
  }

  function start() {
    if (game.phase === 'finished') return;
    running = !running;
    draw();
    schedule();
  }

  function reset() {
    interruption.abort();
    interruption = new AbortController();
    clearTimeout(timer);
    running = false;
    busy = false;
    game = CityGame.create(Number(game.seed) + 1);
    logs = [];
    eventCursor = 0;
    collectEvents();
    draw();
  }

  function setSpeed(value) {
    if (![1, 2, 4, 8].includes(value)) return;
    speed = value;
    draw();
    schedule();
  }

  function setCommander(id, value) {
    if (!Object.hasOwn(settings, id) || game.turn > 0 || running || busy) return;
    if (!choiceList(id).some(choice => choice.value === value && !choice.disabled)) return;
    settings = { ...settings, [id]: value };
    draw();
  }

  function exportLog() {
    collectEvents();
    const report = {
      formatVersion: 1,
      game: '城契 · 三方商会',
      seed: game.seed,
      round: game.round,
      turn: game.turn,
      phase: game.phase,
      winner: game.winner,
      settings,
      models: Object.fromEntries(game.players.map(player => {
        const model = commander(player.id);
        return [player.id, model?.modelId || model?.model || null];
      })),
      players: game.players.map(player => ({ ...player, netWorth: CityGame.netWorth(game, player.id) })),
      tiles: game.tiles,
      events: logs,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `城契-战报-${game.seed}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function discover() {
    if (!['http:', 'https:'].includes(location.protocol)) return;
    try {
      const result = await fetch('/api/health', { signal: AbortSignal.timeout(4500) });
      if (!result.ok) return;
      const status = await result.json();
      if (!status.providers || !status.slots) return;
      providers = status.providers;
      slots = status.slots;
      online = { connected: true, count: Object.values(slots).filter(slot => slot.available).length };
      draw();
    } catch {
      // The single-file game remains playable without its loopback server.
    }
  }

  const view = CityView.mount({ start, step, reset, exportLog, setCommander, setSpeed });
  collectEvents();
  draw();
  void discover();
})();
