(() => {
  'use strict';

  const merchants = [
    ['human', '青港商会'], ['dwarf', '金谷商会'], ['elf', '紫桥商会'],
  ];
  const harborIncome = 110;
  const harborFee = 85;

  function plot(name, group, price, rent) {
    return {
      name, type: 'property', group, price, baseRent: rent, rent,
      upgradeCost: Math.ceil(price / 2), owner: null, level: 0,
    };
  }

  function board() {
    return [
      { name: '引潮港', type: 'start' }, plot('苇帆巷', 0, 120, 32),
      plot('潮尺工坊', 0, 140, 38), { name: '来帆电报', type: 'event' },
      plot('靛布埠', 0, 150, 42), { name: '听汐亭', type: 'rest' },
      plot('铜铃栈', 1, 160, 46), plot('白釉窑场', 1, 180, 52),
      { name: '闸务署', type: 'fee' }, plot('金穗粮行', 1, 190, 58),
      { name: '山集快讯', type: 'event' }, plot('篾灯坡', 2, 195, 60),
      plot('杉纸里', 2, 210, 64), { name: '书舟台', type: 'rest' },
      plot('云梯集', 2, 220, 70), { name: '桥市来函', type: 'event' },
      plot('紫藤栈桥', 3, 230, 74), { name: '桥梁养护所', type: 'fee' },
      plot('月纱街', 3, 240, 78), plot('回澜会馆', 3, 260, 84),
    ];
  }

  function record(state, type, player, text, data, decisionId) {
    const event = { type, round: state.round, turn: state.turn, player, text };
    if (data) event.data = data;
    if (decisionId) event.decisionId = decisionId;
    state.events.push(event);
  }

  function create(seed = 1) {
    // Store the generator cursor with the board so a JSON snapshot can resume exactly.
    let rng = 2166136261;
    for (const c of String(seed)) rng = Math.imul(rng ^ c.codePointAt(0), 16777619);
    const state = {
      seed, rng: rng >>> 0, round: 1, maxRounds: 16, turn: 0, current: 'human',
      phase: 'roll', pending: null, winner: null, dice: null, events: [],
      tiles: board(),
      players: merchants.map(([id, name]) => ({ id, name, cash: 550, position: 0, bankrupt: false })),
    };
    record(state, 'start', state.current, '三方商会在引潮港开市，各领 550 元周转金。');
    return state;
  }

  function draw(state, count) {
    state.rng = (state.rng + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state.rng ^ (state.rng >>> 15), state.rng | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return Math.floor(((x ^ (x >>> 14)) >>> 0) / 4294967296 * count);
  }

  function playerById(state, id) {
    return state.players.find(player => player.id === id);
  }

  function bookValue(tile) {
    return tile.price + tile.level * tile.upgradeCost;
  }

  function netWorth(state, id) {
    const player = playerById(state, id);
    if (!player) return 0;
    return state.tiles.reduce((sum, tile) => tile.owner === id ? sum + bookValue(tile) : sum, player.cash);
  }

  // Repay mandatory debts from cash, then sell whole properties back to the bank
  // in board order at half their book value. Creditors receive the actual proceeds.
  function collect(state, player, amount, creditor, type, purpose) {
    for (const [index, tile] of state.tiles.entries()) {
      if (player.cash >= amount) break;
      if (tile.owner !== player.id) continue;
      const proceeds = Math.floor(bookValue(tile) / 2);
      player.cash += proceeds;
      tile.owner = null;
      tile.level = 0;
      tile.rent = tile.baseRent;
      record(state, 'liquidation', player.id, `${player.name}清算${tile.name}，收回 ${proceeds} 元。`,
        { tile: index, amount: proceeds });
    }
    const paid = Math.min(amount, player.cash);
    player.cash -= paid;
    if (creditor) creditor.cash += paid;
    record(state, type, player.id, `${player.name}${purpose}，应付 ${amount} 元，实付 ${paid} 元。`,
      { tile: player.position, amount, paid, creditor: creditor?.id ?? null });
    if (paid < amount) {
      player.bankrupt = true;
      record(state, 'bankruptcy', player.id, `${player.name}尚欠 ${amount - paid} 元，破产退市。`,
        { unpaid: amount - paid });
    }
  }

  function endTurn(state) {
    state.pending = null;
    state.turn += 1;
    const active = state.players.filter(player => !player.bankrupt);
    const index = state.players.findIndex(player => player.id === state.current);
    const next = state.players.slice(index + 1).find(player => !player.bankrupt);
    if (active.length === 1 || (!next && state.round === state.maxRounds)) {
      // Original seating order breaks net-worth ties.
      const ranking = active.map(player => ({ id: player.id, netWorth: netWorth(state, player.id) }))
        .sort((a, b) => b.netWorth - a.netWorth);
      const winner = playerById(state, ranking[0].id);
      state.winner = winner.id;
      state.phase = 'finished';
      const reason = active.length === 1 ? '仅余一家商会' : '十六轮届满';
      record(state, 'finish', winner.id, `${reason}，${winner.name}以净资产 ${ranking[0].netWorth} 元胜出。`,
        { ranking });
      return;
    }
    if (!next) state.round += 1;
    state.current = (next || active[0]).id;
    state.phase = 'roll';
  }

  const notices = [
    ['船材合单节省开支', 90], ['商会收到工艺展分红', 130],
    ['堆场防潮加固', -70], ['渡口补修雨棚', -100],
  ];

  function resolveProperty(state, player, tile) {
    if (tile.owner && tile.owner !== player.id) {
      const owner = playerById(state, tile.owner);
      collect(state, player, tile.rent, owner, 'rent', `向${owner.name}缴纳${tile.name}租金`);
      return;
    }
    if (tile.level === 2) {
      record(state, 'visit', player.id, `${tile.name}已升至二级。`);
      return;
    }
    const kind = tile.owner ? 'upgrade' : 'buy';
    const cost = tile.owner ? tile.upgradeCost : tile.price;
    const label = tile.owner ? '升级' : '购置';
    if (player.cash < cost) {
      record(state, 'visit', player.id, `${label}${tile.name}需 ${cost} 元，现款不足。`);
      return;
    }
    const id = `${state.seed}-${state.turn}-${player.id}`;
    state.pending = { id, player: player.id, tile: player.position, kind, cost, choices: [kind, 'pass'] };
    state.phase = 'decision';
    record(state, 'offer', player.id, `${player.name}可支付 ${cost} 元${label}${tile.name}。`,
      { tile: player.position, kind, cost }, id);
  }

  function roll(state) {
    if (state?.phase !== 'roll') return false;
    const player = playerById(state, state.current);
    state.dice = [draw(state, 6) + 1, draw(state, 6) + 1];
    const [a, b] = state.dice;
    const origin = player.position;
    const distance = origin + a + b;
    player.position = distance % state.tiles.length;
    const tile = state.tiles[player.position];
    record(state, 'roll', player.id, `${player.name}掷出 ${a}、${b}，抵达${tile.name}。`,
      { dice: state.dice.slice(), from: origin, to: player.position });
    if (distance >= state.tiles.length) {
      player.cash += harborIncome;
      record(state, 'income', player.id, `${player.name}过港入账 ${harborIncome} 元。`, { amount: harborIncome });
    }
    switch (tile.type) {
      case 'property':
        resolveProperty(state, player, tile);
        break;
      case 'fee':
        collect(state, player, harborFee, null, 'fee', `向${tile.name}缴费`);
        break;
      case 'event': {
        const [notice, amount] = notices[draw(state, notices.length)];
        if (amount < 0) {
          collect(state, player, -amount, null, 'event', `承担${notice}费用`);
        } else {
          player.cash += amount;
          record(state, 'event', player.id, `${player.name}因${notice}入账 ${amount} 元。`, { amount });
        }
        break;
      }
    }
    if (state.phase !== 'decision') endTurn(state);
    return true;
  }

  function applyDecision(state, action, meta = {}) {
    if (state?.phase !== 'decision') return false;
    const offer = state.pending;
    if (!offer || offer.player !== state.current || !offer.choices.includes(action)) return false;
    const player = playerById(state, offer.player);
    const tile = state.tiles[offer.tile];
    let text;
    if (action === 'pass') {
      text = `${player.name}放弃本次${offer.kind === 'buy' ? '购地' : '升级'}。`;
    } else {
      if (action !== offer.kind || player.cash < offer.cost) return false;
      if (action === 'buy' && tile.owner !== null) return false;
      if (action === 'upgrade' && (tile.owner !== player.id || tile.level >= 2)) return false;
      player.cash -= offer.cost;
      tile.owner = player.id;
      if (action === 'upgrade') {
        tile.level += 1;
        tile.rent = tile.baseRent * (1 + tile.level);
        text = `${player.name}支付 ${offer.cost} 元，将${tile.name}升至 ${tile.level} 级。`;
      } else {
        text = `${player.name}支付 ${offer.cost} 元购入${tile.name}。`;
      }
    }
    record(state, action, player.id, text, {
      tile: offer.tile, kind: offer.kind, cost: offer.cost, paid: action === 'pass' ? 0 : offer.cost,
      source: meta?.source ?? 'local', model: meta?.model ?? null,
      reason: meta?.reason ?? '', requestId: meta?.requestId ?? null,
    }, offer.id);
    endTurn(state);
    return true;
  }

  function localDecision(state, strategy = 'steady') {
    const offer = state.pending;
    if (state.phase !== 'decision' || !offer) return { action: 'pass', reason: '当前没有待决策地块。' };
    const reserve = strategy === 'expand' ? 0 : strategy === 'cash' ? 280 : 120;
    const remaining = playerById(state, offer.player).cash - offer.cost;
    if (remaining < reserve) return { action: 'pass', reason: `保留 ${reserve} 元周转金。` };
    return { action: offer.kind, reason: `成交后仍有 ${remaining} 元现金，可承担本次投入。` };
  }

  const api = { create, roll, applyDecision, localDecision, netWorth };
  globalThis.CityGame = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
