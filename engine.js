(() => {
  'use strict';

  const world = typeof module !== 'undefined' && module.exports ? require('./world.js') : globalThis.CityWorld;
  const openingCash = 550;
  const circuitIncome = 110;
  const maintenanceFee = 85;
  const cargoCap = 2;
  const orderWindow = 7;
  const averageStep = 7;
  const orderSlack = 2;
  const dockRestock = 70;
  const maxRounds = 16;
  const minPlayers = 2;
  const defaultPlayers = 12;
  const maxPlayers = world.participants.length;
  // The night-market district: canvas comes down in the rain, lamps go up afterwards.
  const nightMarket = world.tiles.find(tile => tile.type === 'property' && tile.good === 'food')?.group ?? 7;
  const goodKeys = Object.keys(world.goods);
  const docks = world.tiles.flatMap((tile, index) => tile.dock ? [index] : []);

  function dockNames(state) {
    return docks.map(index => state.tiles[index].name).join('、');
  }

  function record(state, type, player, text, data, decisionId) {
    const event = { type, round: state.round, turn: state.turn, player, text };
    if (data) event.data = data;
    if (decisionId) event.decisionId = decisionId;
    state.events.push(event);
    return event;
  }

  function emptyCargo() {
    return Object.fromEntries(goodKeys.map(key => [key, 0]));
  }

  function goodsText(needs) {
    return Object.entries(needs).map(([key, count]) => world.goods[key].name + '×' + count).join('、');
  }

  // Deal the next ship order to a player. The deck position comes from the shared RNG,
  // so a seed always deals the same orders in the same sequence.
  // Tiles a player must walk from `position` to cover every district an order draws on,
  // then reach the next dock. On a 64-tile board this keeps orders on the player's route.
  function orderSpan(state, position, needs) {
    const size = state.tiles.length;
    let reach = 0;
    for (const [key, count] of Object.entries(needs)) {
      const district = world.goods[key].district;
      const first = district * 8;
      const inside = Math.floor(position / 8) === district;
      // Already standing in the district: what is left of it now, plus a full lap if a second mark is needed.
      const end = inside ? (first + 8 - position) : ((first - position + size) % size) + 8;
      reach = Math.max(reach, end + (count > 1 && inside ? size : 0));
    }
    let toDock = 0;
    while (!state.tiles[(position + reach + toDock) % size].dock) toDock += 1;
    return reach + toDock;
  }

  function dealOrder(state, player, reason) {
    const left = state.maxRounds - state.round + 1;
    const options = world.orders.map(template => ({
      template, span: orderSpan(state, player.position, template.needs),
    })).filter(({ template }) => template.key !== player.lastOrder);
    // Prefer orders whose goods lie ahead within the ship's usual window (about 7 tiles per turn).
    const near = options.filter(item => Math.ceil(item.span / averageStep) <= Math.min(left, item.template.window ?? orderWindow));
    const pool = near.length ? near : options;
    const { template, span } = pool[draw(state, pool.length)];
    state.orderSerial += 1;
    // The due round is inclusive: the order can still be delivered during that round.
    const need = Math.ceil(span / averageStep) + orderSlack;
    const due = Math.min(state.maxRounds, state.round + Math.max(need, Math.min(template.window ?? orderWindow, need + 2)));
    player.order = {
      id: 'o' + state.orderSerial, key: template.key, title: template.title,
      needs: { ...template.needs }, reward: template.reward, due, dealt: state.round,
    };
    player.lastOrder = template.key;
    record(state, 'order', player.id,
      `${player.name}${reason}「${template.title}」：需 ${goodsText(template.needs)}，第 ${due} 轮结束前（含第 ${due} 轮）经过任一码头交货，奖金 ${template.reward} 元。`,
      { order: { ...player.order, needs: { ...player.order.needs } }, docks: docks.slice() });
  }

  function create(seed = 1, playerCount = defaultPlayers) {
    if (!Number.isInteger(playerCount) || playerCount < minPlayers || playerCount > maxPlayers) {
      throw new RangeError(`席位数须为 ${minPlayers} 至 ${maxPlayers} 的整数。`);
    }
    // Store the generator cursor with the board so a JSON snapshot can resume exactly.
    let rng = 2166136261;
    for (const c of String(seed)) rng = Math.imul(rng ^ c.codePointAt(0), 16777619);
    const players = world.participants.slice(0, playerCount).map(({ id, name }) => ({
      id, name, cash: openingCash, position: 0, bankrupt: false,
      cargo: emptyCargo(), order: null, lastOrder: null, deliveries: 0, bonus: 0,
    }));
    const tiles = world.tiles.map(tile => {
      if (tile.type !== 'property') return { ...tile };
      return {
        ...tile, baseRent: tile.rent, upgradeCost: Math.ceil(tile.price / 2), owner: null, level: 0,
      };
    });
    const state = {
      seed, rng: rng >>> 0, round: 1, maxRounds, turn: 0, current: players[0].id,
      phase: 'roll', pending: null, winner: null, dice: null, events: [], tiles, players,
      weather: { kind: 'clear', until: 0 }, orderSerial: 0,
    };
    record(state, 'start', state.current, `${playerCount} 家商号在${tiles[0].name}开市，各领 ${openingCash} 元周转金。货单可在${dockNames(state)}交付。`,
      { players: playerCount, docks: docks.slice() });
    for (const player of players) dealOrder(state, player, '在渡口接下首张船期货单');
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

  // Night-market stalls pull their canvas down in the rain and fill up once the lamps return.
  function rentFor(state, tile) {
    if (tile.type !== 'property') return 0;
    if (tile.group === nightMarket && state.weather.kind === 'rain') return Math.ceil(tile.rent / 2);
    if (tile.group === nightMarket && state.weather.kind === 'lantern') return Math.ceil(tile.rent * 1.5);
    return tile.rent;
  }

  function orderStatus(state, id) {
    const player = playerById(state, id);
    if (!player?.order) return null;
    const missing = {};
    for (const [key, count] of Object.entries(player.order.needs)) {
      const short = count - (player.cargo[key] || 0);
      if (short > 0) missing[key] = short;
    }
    return {
      id: player.order.id, title: player.order.title, needs: { ...player.order.needs },
      reward: player.order.reward, due: player.order.due, missing, ready: !Object.keys(missing).length,
    };
  }

  // Repay mandatory debts from cash, then sell whole properties back to the bank
  // in board order at half their book value. Creditors receive the actual proceeds.
  function collect(state, player, amount, creditor, type, purpose, extra) {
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
      { tile: player.position, amount, paid, creditor: creditor?.id ?? null, ...extra });
    if (paid < amount) {
      player.bankrupt = true;
      const voided = player.order?.title;
      player.cargo = emptyCargo();
      player.order = null;
      record(state, 'bankruptcy', player.id,
        `${player.name}尚欠 ${amount - paid} 元，破产退市${voided ? `，「${voided}」作废` : ''}。`,
        { unpaid: amount - paid, tile: player.position });
    }
    return paid;
  }

  function weatherTick(state) {
    const weather = state.weather;
    if (weather.kind === 'rain' && state.round > weather.until) {
      state.weather = { kind: 'lantern', until: state.round };
      const bonus = world.weather.lanternBonus;
      const payouts = [];
      for (const player of state.players) {
        if (player.bankrupt) continue;
        const stalls = state.tiles.filter(tile => tile.owner === player.id && tile.group === nightMarket);
        if (!stalls.length) continue;
        const amount = stalls.reduce((sum, tile) => sum + bonus * (1 + tile.level), 0);
        player.cash += amount;
        payouts.push({ id: player.id, stalls: stalls.length, amount });
      }
      payouts.sort((a, b) => b.amount - a.amount);
      const total = payouts.reduce((sum, item) => sum + item.amount, 0);
      const lead = payouts[0] ? playerById(state, payouts[0].id) : null;
      record(state, 'lantern', lead?.id ?? null, total
        ? `雨停，夜市开灯。一船客人上岸，摊主共进账 ${total} 元；本轮夜市区租金加五成。`
        : '雨停，夜市开灯。一船客人上岸，可夜市摊位还没有东家；本轮夜市区租金加五成。',
        { payouts, total, until: state.round });
    } else if (weather.kind === 'lantern' && state.round > weather.until) {
      state.weather = { kind: 'clear', until: 0 };
      record(state, 'weather', null, '夜市灯会散场，摊位恢复常价。', { kind: 'clear' });
    }
  }

  function endTurn(state) {
    state.pending = null;
    state.turn += 1;
    const active = state.players.filter(player => !player.bankrupt);
    const index = state.players.findIndex(player => player.id === state.current);
    const next = state.players.slice(index + 1).find(player => !player.bankrupt);
    if (active.length <= 1 || (!next && state.round === state.maxRounds)) {
      // Original seating order breaks net-worth ties; Array#sort is stable.
      const ranking = active.map(player => ({
        id: player.id, netWorth: netWorth(state, player.id), cash: player.cash,
        deliveries: player.deliveries, bonus: player.bonus,
      })).sort((a, b) => b.netWorth - a.netWorth);
      const standings = [...ranking, ...state.players.filter(player => player.bankrupt).map(player => ({
        id: player.id, netWorth: 0, cash: player.cash, deliveries: player.deliveries, bonus: player.bonus, bankrupt: true,
      }))];
      const voided = active.filter(player => player.order).map(player => ({ id: player.id, order: player.order.title }));
      for (const player of active) player.order = null;
      const winner = playerById(state, ranking[0]?.id ?? state.current);
      state.winner = winner.id;
      state.phase = 'finished';
      const reason = active.length <= 1 ? '仅余一家商号' : `${state.maxRounds} 轮届满`;
      record(state, 'finish', winner.id,
        `${reason}，${winner.name}以净资产 ${ranking[0]?.netWorth ?? netWorth(state, winner.id)} 元胜出，本季交单 ${winner.deliveries} 张。`,
        { ranking, standings, voided, reason });
      return;
    }
    if (!next) {
      state.round += 1;
      weatherTick(state);
    }
    state.current = (next || active[0]).id;
    state.phase = 'roll';
  }

  function gainCargo(state, player, good, source) {
    const name = world.goods[good].name;
    if (player.cargo[good] >= cargoCap) {
      record(state, 'cargo_full', player.id, `${player.name}的${name}已满 ${cargoCap} 份，这次没有再进货。`,
        { good, held: player.cargo[good], source });
      return false;
    }
    player.cargo[good] += 1;
    const status = orderStatus(state, player.id);
    const useful = Boolean(player.order?.needs[good]);
    record(state, 'cargo', player.id,
      `${player.name}在${source}取得${name}印记（持有 ${player.cargo[good]}）${status?.ready ? '，货单已齐，过任一码头即可交货' : useful ? '，货单用得上' : ''}。`,
      { good, held: player.cargo[good], source, tile: player.position, ready: Boolean(status?.ready) });
    return true;
  }

  // At most one order is delivered per dock pass. Goods picked up on the tile where this
  // move ends are counted on the next pass, because docks are resolved before landing.
  function visitDock(state, player, index) {
    let status = orderStatus(state, player.id);
    if (!status) return;
    const dock = state.tiles[index];
    const short = Object.entries(status.missing);
    // Dock stalls top up a single missing mark for cash, so a nearly complete order can still sail.
    if (short.length === 1 && short[0][1] === 1 && player.cash >= dockRestock) {
      const [good] = short[0];
      player.cash -= dockRestock;
      player.cargo[good] += 1;
      record(state, 'restock', player.id,
        `${player.name}在${dock.name}货摊花 ${dockRestock} 元补齐一份${world.goods[good].name}。`,
        { good, amount: dockRestock, paid: dockRestock, tile: index, order: status.id });
      status = orderStatus(state, player.id);
    }
    if (!status.ready) {
      const held = Object.keys(status.needs).some(key => player.cargo[key] > 0);
      if (held) {
        record(state, 'dock', player.id, `${player.name}经过${dock.name}，「${status.title}」还差 ${goodsText(status.missing)}。`,
          { order: status.id, missing: status.missing, tile: index });
      }
      return;
    }
    for (const [key, count] of Object.entries(player.order.needs)) player.cargo[key] -= count;
    player.cash += status.reward;
    player.deliveries += 1;
    player.bonus += status.reward;
    record(state, 'delivery', player.id,
      `${player.name}在${dock.name}把 ${goodsText(status.needs)} 装上船，交付「${status.title}」，领奖 ${status.reward} 元。`,
      { amount: status.reward, order: status.id, title: status.title, needs: status.needs, tile: index, count: player.deliveries });
    dealOrder(state, player, '接下新货单');
  }

  function resolveProperty(state, player, tile) {
    if (tile.owner && tile.owner !== player.id) {
      const owner = playerById(state, tile.owner);
      const rent = rentFor(state, tile);
      const note = rent === tile.rent ? '' : state.weather.kind === 'rain' ? '（雨中摊位半开，租金减半）' : '（夜市开灯，租金加五成）';
      collect(state, player, rent, owner, 'rent', `向${owner.name}缴纳${tile.name}租金${note}`);
      return;
    }
    if (tile.level === 2) {
      record(state, 'visit', player.id, `${tile.name}已升至二级。`, { tile: player.position });
      return;
    }
    const kind = tile.owner ? 'upgrade' : 'buy';
    const cost = tile.owner ? tile.upgradeCost : tile.price;
    const label = tile.owner ? '升级' : '购置';
    if (player.cash < cost) {
      record(state, 'visit', player.id, `${label}${tile.name}需 ${cost} 元，现款不足。`, { tile: player.position });
      return;
    }
    const id = `${state.seed}-${state.turn}-${player.id}`;
    state.pending = { id, player: player.id, tile: player.position, kind, cost, choices: [kind, 'pass'] };
    state.phase = 'decision';
    record(state, 'offer', player.id, `${player.name}可支付 ${cost} 元${label}${tile.name}。`,
      { tile: player.position, kind, cost }, id);
  }

  function noticeCard(state, player, tile) {
    const card = world.events[draw(state, world.events.length)];
    const index = player.position;
    if (card.kind === 'monsoon') {
      // Rain never outlasts the season, and a single spell is extended at most `maxExtension` times.
      const cap = Math.min(state.maxRounds, state.round + world.weather.rainRounds - 1 + (world.weather.maxExtension ?? 1));
      if (state.weather.kind === 'rain') {
        if (state.weather.until < cap) {
          state.weather.until += 1;
          record(state, 'weather', player.id, `${tile.name}：雨势未歇，雨期延到第 ${state.weather.until} 轮末。`,
            { kind: 'rain', until: state.weather.until, extended: true, tile: index });
        } else {
          record(state, 'weather', player.id, `${tile.name}：雨势未歇，仍按原定下到第 ${state.weather.until} 轮末。`,
            { kind: 'rain', until: state.weather.until, extended: false, tile: index });
        }
        return;
      }
      const until = Math.min(state.maxRounds, state.round + world.weather.rainRounds - 1);
      state.weather = { kind: 'rain', until };
      const span = until === state.round ? '本轮末' : `第 ${until} 轮末`;
      const event = record(state, 'monsoon', player.id,
        `${tile.name}：${card.title}！雨下到${span}，夜市摊主拉下帆布，摊位租金减半，雨棚每处修缮 ${card.repair} 元。`,
        { until, repairs: [], total: 0, tile: index, card: card.id });
      for (const owner of state.players) {
        if (owner.bankrupt) continue;
        // Record the stalls actually being repaired, not where the owner happens to stand.
        const stallTiles = state.tiles.flatMap((item, at) => item.owner === owner.id && item.group === nightMarket ? [at] : []);
        if (!stallTiles.length) continue;
        const stalls = stallTiles.length;
        const amount = stalls * card.repair;
        const names = stallTiles.map(at => state.tiles[at].name).join('、');
        const paid = collect(state, owner, amount, null, 'repair', `修补${names}的雨棚（${stalls} 处）`,
          { stalls, tile: stallTiles[0], tiles: stallTiles });
        event.data.repairs.push({ id: owner.id, stalls, tiles: stallTiles, amount, paid });
        event.data.total += paid;
      }
      return;
    }
    if (card.kind === 'cargo') {
      const rain = state.weather.kind === 'rain';
      const amount = rain ? Math.floor(card.amount / 2) : card.amount;
      player.cash += amount;
      record(state, 'event', player.id, rain
        ? `${player.name}收到消息：${card.title}，但冒雨卸货慢了，只入账 ${amount} 元。`
        : `${player.name}收到消息：${card.title}，入账 ${amount} 元。`, { amount, card: card.id, tile: index, good: card.good });
      gainCargo(state, player, card.good, tile.name);
      return;
    }
    if (card.amount < 0) {
      collect(state, player, -card.amount, null, 'event', `因「${card.title}」承担费用`, { card: card.id });
    } else {
      player.cash += card.amount;
      record(state, 'event', player.id, `${player.name}因${card.title}入账 ${card.amount} 元。`,
        { amount: card.amount, card: card.id, tile: index });
    }
  }

  function roll(state) {
    if (state?.phase !== 'roll') return false;
    const player = playerById(state, state.current);
    if (player.order && state.round > player.order.due) {
      record(state, 'order_expired', player.id, `${player.name}的「${player.order.title}」没赶上第 ${player.order.due} 轮的船，货单作废，手上的货保留。`,
        { order: player.order.id, due: player.order.due });
      dealOrder(state, player, '改接');
    }
    state.dice = [draw(state, 6) + 1, draw(state, 6) + 1];
    const [a, b] = state.dice;
    const origin = player.position;
    const distance = origin + a + b;
    player.position = distance % state.tiles.length;
    const tile = state.tiles[player.position];
    const passed = distance >= state.tiles.length;
    const route = [];
    for (let step = 1; step <= a + b; step += 1) {
      const at = (origin + step) % state.tiles.length;
      if (state.tiles[at].dock) route.push(at);
    }
    record(state, 'roll', player.id, `${player.name}掷出 ${a}、${b}，抵达${tile.name}。`,
      { dice: state.dice.slice(), from: origin, to: player.position, passed, docks: route });
    for (const at of route) {
      if (at === 0 && passed) {
        player.cash += circuitIncome;
        record(state, 'income', player.id, `${player.name}巡埠一圈，入账 ${circuitIncome} 元。`, { amount: circuitIncome, tile: 0 });
      }
      visitDock(state, player, at);
    }
    switch (tile.type) {
      case 'property':
        gainCargo(state, player, tile.good, tile.name);
        resolveProperty(state, player, tile);
        break;
      case 'fee': {
        const surcharge = tile.drain && state.weather.kind === 'rain' ? world.weather.drainSurcharge : 0;
        collect(state, player, maintenanceFee + surcharge, null, 'fee',
          `向${tile.name}缴费${surcharge ? '（落雨清沟加收）' : ''}`);
        break;
      }
      case 'event':
        noticeCard(state, player, tile);
        break;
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
      text = `${player.name}放弃本次${offer.kind === 'buy' ? '购铺' : '升级'}。`;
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
    // A purchase or upgrade comes with a supply contract: one more mark of the shop's goods.
    if (action !== 'pass') gainCargo(state, player, tile.good, tile.name + '进货契约');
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

  const rules = {
    openingCash, circuitIncome, maintenanceFee, cargoCap, orderWindow, dockRestock, maxRounds,
    minPlayers, defaultPlayers, maxPlayers, nightMarket, docks: docks.slice(),
    tiles: world.tiles.length, districts: world.districts.length,
  };
  const api = { create, roll, applyDecision, localDecision, netWorth, rentFor, orderStatus, goodsText, rules };
  globalThis.CityGame = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
