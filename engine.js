(() => {
  'use strict';

  const world = typeof module !== 'undefined' && module.exports ? require('./world.js') : globalThis.CityWorld;
  function createEngine(world) {
  const openingCash = 550;
  const circuitIncome = 110;
  const maintenanceFee = 85;
  const cargoCap = 2;
  const orderWindow = 7;
  const averageStep = 7;
  const orderSlack = 2;
  const dockRestock = 70;
  const minRounds = 8;
  const maxRounds = world.defaultMaxRounds ?? 16;
  const maxRoundsLimit = 1024;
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
  // then reach the next dock. Equal-sized districts keep orders on the player's route.
  function orderSpan(state, position, needs) {
    if (world.orderSpan) return world.orderSpan(state.tiles, position, needs);
    const size = state.tiles.length;
    const width = size / world.districts.length;
    let reach = 0;
    for (const [key, count] of Object.entries(needs)) {
      const district = world.goods[key].district;
      const first = district * width;
      const inside = Math.floor(position / width) === district;
      // Already standing in the district: what is left of it now, plus a full lap if a second mark is needed.
      const end = inside ? (first + width - position) : ((first - position + size) % size) + width;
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

  function create(seed = 1, playerCount = defaultPlayers, options = {}) {
    if (!Number.isInteger(playerCount) || playerCount < minPlayers || playerCount > maxPlayers) {
      throw new RangeError(`席位数须为 ${minPlayers} 至 ${maxPlayers} 的整数。`);
    }
    const rounds = options?.maxRounds ?? maxRounds;
    if (!Number.isInteger(rounds) || rounds < minRounds || rounds > maxRoundsLimit) {
      throw new RangeError(`轮数须为 ${minRounds} 至 ${maxRoundsLimit} 的整数。`);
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
      seed, rng: rng >>> 0, round: 1, maxRounds: rounds, turn: 0, current: players[0].id,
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

  function salePrice(tile) {
    return world.market && tile.type === 'property' ? Math.floor(bookValue(tile) * world.market.salePct / 100) : 0;
  }
  const pricing = { bookValue, rentFor, salePrice };
  function releaseShop(tile) {
    tile.owner = null;
    tile.level = 0;
    tile.rent = tile.baseRent;
  }

  // Repay mandatory debts from cash, then sell whole properties back to the bank
  // in board order at half their book value. Creditors receive the actual proceeds.
  function collect(state, player, amount, creditor, type, purpose, extra) {
    for (const [index, tile] of state.tiles.entries()) {
      if (player.cash >= amount) break;
      if (tile.owner !== player.id) continue;
      const proceeds = Math.floor(bookValue(tile) / 2);
      player.cash += proceeds;
      releaseShop(tile);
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

  // Only ordinary shops roll for a street encounter. Each offer, including
  // the two story endings, is settled here before the model sees its choices.
  const encounterPct = 15;
  const encounters = [
    { id: 'coins', title: '路拾金币', label: 'REZEKI', art: 'fortune-top', weight: 15, cash: 25,
      story: '五脚基的石缝里闪着金光，竟是一把旧金币！' },
    { id: 'thief', title: '小偷出没', label: 'PENYELUK SAKU', art: 'fortune-bottom', weight: 13, cash: -35,
      story: '挤过夜市才发现钱袋没了！下次停在商铺，街坊有三分之一的机会帮你追回。' },
    { id: 'monkey', title: '猴王截货', label: 'MONYET', art: 'marketday-top', weight: 9, cargo: -1,
      story: '树上一只长尾猴荡了下来，顺手从货篮里捞了一份吃的！' },
    { id: 'wok', title: '夜市爆单', label: 'CHAR KUEY TEOW', art: 'marketday-bottom', weight: 8, cash: 36,
      story: '炒粿条香飘半条街，码头工人加订了两大锅宵夜。' },
    { id: 'wallet', title: '拾金不昧', label: 'AMANAH', art: 'market-top', weight: 6,
      story: '捡到钱包交给了茶室老板。下次停在商铺，失主会送来谢礼。' },
    { id: 'supply', title: '街坊送货', label: 'JIRAN BAIK', art: 'market-top', weight: 7, cargo: 1,
      story: '隔壁店主看了看你的船期货单，替你补上一份缺货。' },
    { id: 'rain', title: '骤雨漏棚', label: 'HUJAN LEBAT', art: 'festival-bottom', weight: 8, cash: -24,
      story: '一场急雨打穿了旧雨棚，只好请师傅赶来补漏。' },
    { id: 'float', title: '花车巡游', label: 'PERARAKAN', art: 'festival-top', weight: 5, cash: 12,
      story: '巡游队伍带来了客人。每间自家店多赚 8 元，最多算三间。' },
    { id: 'taxi', title: '三轮绕路', label: 'BECA', art: 'market-bottom', weight: 7, cash: -18,
      story: '庙会封街，载货三轮车绕了半个老城，多收一程车费。' },
    { id: 'ice', title: '刨冰晒化', label: 'AIS KACANG', art: 'market-bottom', weight: 6, cash: -22,
      story: '烈日晒化了摊上一桶刨冰，得再买一大块冰。' },
    { id: 'kopi', title: '咖啡飘香', label: 'KOPI PUTIH', art: 'tea-top', weight: 5, cash: 20,
      story: '怡保白咖啡刚出炉，早班船客把最后一袋也买走了。' },
    { id: 'break', title: '茶杯落地', label: 'PECAH', art: 'tea-bottom', weight: 7, cash: -20,
      story: '拉茶师傅转身太快，整盘杯子摔碎了。赶紧补买一套。' },
    { id: 'basket', title: '藤篮散架', label: 'BAKUL ROTAN', art: 'market-bottom', weight: 7, cash: -28,
      story: '搬货时篮底突然脱线，幸好巷口有位编藤师傅还没收摊。' },
    { id: 'show', title: '鼓队捧场', label: 'GENDANG', art: 'drum', weight: 4, cash: 28,
      story: '鼓队在门口加演了一曲，围观的人顺道买光了娘惹糕。' },
    { id: 'lantern', title: '花灯头彩', label: 'PESTA TANGLUNG', art: 'honors-bottom', weight: 2, cash: 66, rare: true,
      story: '店里用旧藤篮改造的花灯，拿下了海峡灯会头奖！' },
    { id: 'treasure', title: '沉船遗金', label: 'HARTA KARUN', art: 'fortune-top', weight: 1, cash: 98, rare: true,
      story: '老船匠认出你淘来的铜盒，里面竟藏着一卷海峡古币！' },
    { id: 'thanks', title: '失主登门', label: 'TERIMA KASIH', art: 'honors-bottom', cash: 55, follow: true,
      story: '钱包的主人沿街找到了你，亲手送来一封谢礼。' },
    { id: 'recover', title: '钱袋归来', label: 'DIJUMPAI', art: 'fortune-top', follow: true,
      story: '街坊在巴刹出口追回了钱袋，点了点，分文不少！' },
  ];

  function streetEncounter(state, player, tile) {
    // Deriving a separate stream per seat and round keeps dice, arcade puzzles and orders independent.
    const stream = { rng: 2166136261 };
    for (const c of ['street', state.seed, state.round, player.id, player.position].join('/')) {
      stream.rng = Math.imul(stream.rng ^ c.charCodeAt(0), 16777619) >>> 0;
    }
    const pending = player.streetStory;
    delete player.streetStory;
    const follow = pending?.id === 'wallet' ? 'thanks' :
      pending?.id === 'thief' && draw(stream, 3) === 0 ? 'recover' : null;
    if (!follow && draw(stream, 100) >= encounterPct) return;
    // Spare rent already owed. No random loss can force liquidation.
    const rent = tile.owner && tile.owner !== player.id ? rentFor(state, tile) : 0;
    const spendable = Math.max(0, player.cash - rent);
    const edible = ['kopi', 'kuih', 'food'].filter(k => player.cargo[k] > 0);
    const short = Object.keys(orderStatus(state, player.id)?.missing || {}).filter(k => player.cargo[k] < cargoCap);
    let card = encounters.find(c => c.id === follow);
    if (!card) {
      const pool = encounters.filter(c => c.weight && ((c.cash ?? 0) >= 0 || spendable > 0)
        && (c.id !== 'wallet' || state.round < state.maxRounds)
        && (c.cargo !== 1 || short.length) && (c.cargo !== -1 || edible.length));
      let ticket = draw(stream, pool.reduce((sum,c) => sum + c.weight, 0));
      card = pool.find(c => (ticket -= c.weight) < 0);
    }
    let value = card.cash || 0;
    if (card.id === 'coins') value = 10 + 5 * draw(stream, 8);
    if (card.id === 'float') value += Math.min(3, state.tiles.filter(t => t.owner === player.id).length) * 8;
    if (card.id === 'recover') value = pending.lost;
    const before = player.cash;
    const delta = Math.max(-spendable, value) || 0;
    player.cash += delta;
    const data = { id: card.id, title: card.title, tile: player.position, before, delta, balance: player.cash,
      source: 'engine', story: card.story, ...(follow ? { previousTurn: pending.turn } : {}) };
    if (delta > 0) data.amount = delta;
    if (delta < 0) data.paid = -delta;
    if (card.cargo) {
      const options = card.cargo > 0 ? short : edible;
      const good = options[draw(stream, options.length)];
      player.cargo[good] += card.cargo;
      data.cargo = { good, delta: card.cargo, held: player.cargo[good] };
      data.effect = world.goods[good].name + (card.cargo > 0 ? ' +1' : ' −1');
    } else if (card.id === 'wallet') {
      data.effect = '等候谢礼';
      player.streetStory = { id: card.id, turn: state.turn };
    } else {
      data.effect = (delta > 0 ? '+' : '−') + Math.abs(delta) + ' 元';
      if (card.id === 'thief') {
        if (state.round < state.maxRounds) player.streetStory = { id: card.id, turn: state.turn, lost: -delta };
        else data.story = '夜市人潮散去，小偷带着钱袋消失在巷口。';
      }
    }
    record(state, 'encounter', player.id, player.name + '遇到「' + card.title + '」' + data.effect +
      '。' + data.story + ' 余额 ' + data.balance + ' 元。', data);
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
    // The atlas builds one combined offer after landing, including possible sales.
    if (world.market) return;
    const kind = tile.owner ? 'upgrade' : 'buy';
    const cost = tile.owner ? tile.upgradeCost : tile.price;
    const label = tile.owner ? '升级' : '购置';
    if (player.cash < cost) {
      record(state, 'visit', player.id, `${label}${tile.name}需 ${cost} 元，现款不足。`, { tile: player.position });
      return;
    }
    const id = `shop-${state.turn}-${player.id}`;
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
        streetEncounter(state, player, tile);
        resolveProperty(state, player, tile);
        break;
      case 'fee': {
        const surcharge = tile.drain && state.weather.kind === 'rain' ? world.weather.drainSurcharge : 0;
        collect(state, player, maintenanceFee + surcharge, null, 'fee',
          `向${tile.name}缴费${surcharge ? '（落雨清沟加收）' : ''}`);
        break;
      }
      case 'rest':
        // Only the landing tile can open a challenge. Old room saves predate tile.arcade.
        offerArcade(state, player, world.tiles[player.position].arcade);
        break;
      case 'event':
        noticeCard(state, player, tile);
        break;
    }
    if (world.market && state.phase === 'roll' && !player.bankrupt) {
      const offer = world.market.menu(state, player, pricing);
      if (offer) {
        state.pending = offer;
        state.phase = 'decision';
        const label = offer.kind === 'buy' ? '买下' : '扩建';
        const sale = offer.choices.includes('sell') ? '也可以主动出售一间自有店铺。' : '';
        const text = offer.kind === 'manage' ? '可以保留或出售自有店铺。' :
          `可考虑花 ${offer.cost} 元${label}${tile.name}，也可跳过。${sale}`;
        record(state, 'offer', player.id, player.name + text, { tile: offer.tile, kind: offer.kind, cost: offer.cost }, offer.id);
      } else if (tile.type === 'property' && tile.owner === null && player.cash < tile.price) {
        record(state, 'visit', player.id, `${player.name}现款不足，未购买${tile.name}。`, { tile: player.position });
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
    if (meta.sellTile !== undefined && !(world.market && !arcades[offer.kind])) return false;
    if (arcades[offer.kind]) return resolveArcade(state, player, offer, action, meta);
    const tile = state.tiles[offer.tile];
    const plan = world.market
      ? world.market.plan(state, player, offer, action, meta.sellTile, pricing)
      : { trade: action, sale: null };
    if (!plan) return false;
    const { trade, sale } = plan;
    const investing = trade === 'buy' || trade === 'upgrade';
    if (investing) {
      if (trade !== offer.kind || player.cash + (sale?.salePrice ?? 0) < offer.cost) return false;
      if (trade === 'buy' && tile.owner !== null) return false;
      if (trade === 'upgrade' && (tile.owner !== player.id || tile.level >= 2)) return false;
    }
    let text = player.name;
    if (sale) {
      releaseShop(state.tiles[sale.tile]);
      player.cash += sale.salePrice;
      text += `卖出${sale.name}，收回 ${sale.salePrice} 元。`;
    }
    if (trade === 'pass') {
      text += offer.kind === 'manage' ? '保留现有店铺。' :
        `放弃本次${offer.kind === 'buy' ? '购铺' : '升级'}。`;
    } else if (investing) {
      player.cash -= offer.cost;
      tile.owner = player.id;
      if (trade === 'upgrade') {
        tile.level += 1;
        tile.rent = tile.baseRent * (1 + tile.level);
        text += `支付 ${offer.cost} 元，将${tile.name}升至 ${tile.level} 级。`;
      } else {
        text += `支付 ${offer.cost} 元购入${tile.name}。`;
      }
    }
    const paid = investing ? offer.cost : 0;
    record(state, trade, player.id, text, {
      tile: trade === 'sell' ? sale.tile : offer.tile, kind: offer.kind, cost: trade === 'sell' ? 0 : offer.cost, paid,
      ...(world.market ? { action, balance: player.cash, delta: (sale?.salePrice ?? 0) - paid,
        ...(sale ? { sale, proceeds: sale.salePrice, sellTile: sale.tile } : {}) } : {}),
      source: meta?.source ?? 'local', model: meta?.model ?? null,
      reason: meta?.reason ?? '', requestId: meta?.requestId ?? null,
      ...(meta?.thought ? { thought: meta.thought } : {}),
      ...(meta?.nextPlan ? { nextPlan: meta.nextPlan } : {}),
    }, offer.id);
    if (investing) gainCargo(state, player, tile.good, tile.name + '进货契约');
    endTurn(state);
    return true;
  }

  const arcades = Object.freeze({ drum: '南洋鼓王', boat: '龙舟竞渡', tea: '拉茶擂台' });
  const routes = { boat_start: [3, 2, 1], boat_even: [2, 2, 2], boat_finish: [1, 2, 3], boat_middle: [1, 4, 1] };
  // A private deterministic stream keeps all arcade choices independent of dice and freight.
  function arcadeStream(state) {
    return { rng: (state.rng ^ Math.imul(state.turn + 1, 0x9e3779b1)) >>> 0 };
  }

  function arcadePuzzle(kind, stream, weather) {
    if (kind === 'drum') {
      const rain = weather === 'rain';
      const lights = weather === 'lantern';
      return {
        plans: {
          drum_steady: { label: '稳打', hitPct: rain ? [80, 70, 60] : [85, 75, 65], payouts: [-15, -15, 20, 40] },
          drum_rush: { label: '强攻', hitPct: rain ? [60, 45, 30] : lights ? [80, 70, 55] : [70, 55, 40], payouts: [-30, -30, 60, 100] },
        },
        rules: '三鼓独立判定。hitPct 为每鼓命中率（%），payouts 依次为中 0、1、2、3 鼓的净收益。',
      };
    }
    if (kind === 'boat') {
      // The three legs share six strokes. Surplus effort cannot be carried to the next leg.
      const current = Object.values(routes)[draw(stream, 4)].slice();
      return {
        challenge: { current },
        plans: {
          boat_start: { label: '抢先', strokes: routes.boat_start },
          boat_even: { label: '匀速', strokes: routes.boat_even },
          boat_finish: { label: '冲刺', strokes: routes.boat_finish },
          boat_middle: { label: '破浪', strokes: routes.boat_middle },
        },
        rules: '三段水流各需 current 指定的桨数，选一套 strokes。每段单算，富余不抵缺口。总缺桨 0、1、2 及以上分别得 +65、+10、−25 元。',
      };
    }
    if (kind === 'tea') {
      // Ratios are represented by integer parts, so the recipe test is exact.
      const recipes = [3, 2, 1];
      const popular = draw(stream, 3);
      const ratios = [recipes[popular], recipes[popular], recipes[(popular + 1 + draw(stream, 2)) % 3]];
      const index = draw(stream, 3);
      [ratios[index], ratios[2]] = [ratios[2], ratios[index]];
      const orders = ratios.map(ratio => {
        const milk = draw(stream, 3) + 1;
        return [ratio * milk, milk];
      });
      return {
        challenge: { orders },
        plans: {
          tea_bold: { label: '浓茶', mix: [3, 1] },
          tea_classic: { label: '经典', mix: [2, 1] },
          tea_milky: { label: '奶香', mix: [1, 1] },
        },
        rules: '三张订单 orders 每张为 [茶份数, 奶份数]。选一壶 mix 匹配最多人的茶奶比例。至少两人满意赢 50 元，否则亏 20 元。',
      };
    }
    return null;
  }

  function offerArcade(state, player, kind) {
    if (!arcades[kind]) return;
    const puzzle = arcadePuzzle(kind, arcadeStream(state), state.weather.kind);
    const id = kind + '-' + state.turn + '-' + player.id;
    const choices = [...Object.keys(puzzle.plans), 'pass'];
    state.pending = { ...puzzle, id, player: player.id, tile: player.position, kind, cost: 0, choices,
      rules: puzzle.rules + ' pass 免费跳过。损失以当前现金为限。' };
    state.phase = 'decision';
    const options = Object.values(puzzle.plans).map(plan => plan.label).join('、');
    record(state, 'offer', player.id, player.name + '遇到「' + arcades[kind] + '」，可选' + options + '或跳过。',
      { tile: player.position, kind, plans: puzzle.plans, challenge: puzzle.challenge }, id);
  }

  function scoreArcade(offer, action, stream) {
    const plan = offer.plans[action];
    if (action === 'pass') return { beats: [], hits: 0, delta: 0, summary: '跳过' };
    if (offer.kind === 'boat') {
      const gaps = offer.challenge.current.map((need, i) => Math.max(0, need - plan.strokes[i]));
      const shortage = gaps.reduce((a, b) => a + b, 0);
      const beats = gaps.map(gap => gap === 0);
      return { beats, hits: beats.filter(Boolean).length, shortage, delta: [65, 10][shortage] ?? -25,
        summary: shortage ? '少划 ' + shortage + ' 桨' : '三段全速' };
    }
    const tea = offer.kind === 'tea';
    const beats = tea ? offer.challenge.orders.map(([a, b]) => a * plan.mix[1] === b * plan.mix[0])
      : plan.hitPct.map(pct => draw(stream, 100) < pct);
    const hits = beats.filter(Boolean).length;
    const delta = tea ? (hits >= 2 ? 50 : -20) : plan.payouts[hits];
    return { beats, hits, delta, summary: tea ? hits + ' 位客人满意' : '命中 ' + hits + ' / 3 鼓' };
  }

  function resolveArcade(state, player, offer, action, meta) {
    const plan = offer.plans[action];
    const skipped = action === 'pass';
    const score = scoreArcade(offer, action, arcadeStream(state));
    const delta = Math.max(-player.cash, score.delta);
    player.cash += delta;
    const title = arcades[offer.kind];
    const text = skipped ? player.name + '跳过「' + title + '」，余额不变。'
      : `${player.name}在「${title}」选择${plan.label}，${score.summary}，${delta > 0 ? '赢得' : '扣除'} ${Math.abs(delta)} 元，余额 ${player.cash} 元。`;
    record(state, skipped ? 'pass' : offer.kind, player.id, text, {
      kind: offer.kind, tile: offer.tile, action, label: plan?.label || '跳过', challenge: offer.challenge,
      ...score, delta, balance: player.cash, amount: Math.abs(delta),
      ...(delta < 0 ? { paid: -delta } : {}), source: meta?.source ?? 'local',
      model: meta?.model ?? null, requestId: meta?.requestId ?? null, reason: meta?.reason ?? '',
      ...(meta?.thought ? { thought: meta.thought } : {}),
      ...(meta?.nextPlan ? { nextPlan: meta.nextPlan } : {}),
    }, offer.id);
    endTurn(state);
    return true;
  }

  function localDecision(state, strategy = 'steady') {
    const offer = state.pending;
    if (state.phase !== 'decision' || !offer) return { action: 'pass', reason: '当前没有待决策地块。' };
    const player = playerById(state, offer.player);
    if (offer.kind === 'boat' || offer.kind === 'tea') {
      const entries = Object.keys(offer.plans);
      const action = entries.sort((a, b) => scoreArcade(offer, b).delta - scoreArcade(offer, a).delta)[0];
      const chosen = offer.plans[action];
      const isBoat = offer.kind === 'boat';
      const thought = isBoat
        ? `当前现金 ${player.cash} 元，三段水流需要 ${offer.challenge.current.join('/')} 桨。逐套比对六桨分配后，「${chosen.label}」(${chosen.strokes.join('/')}) 缺口最小、期望收益最高。`
        : `当前现金 ${player.cash} 元，三位客人的茶奶订单为 ${offer.challenge.orders.map((o) => o.join('∶')).join('、')}。核对比例后，「${chosen.label}」(${chosen.mix.join('∶')}) 能满足最多客人。`;
      return {
        action,
        reason: isBoat ? '把六桨分给三段水流，尽量不缺桨。' : '选出能满足最多客人的茶奶比例。',
        thought,
        nextPlan: `准备在「${arcades[offer.kind]}」选择「${chosen.label}」`,
      };
    }
    if (offer.kind === 'drum') {
      const cash = player.cash;
      const weatherLabel = { rain: '季风暴雨', clear: '晴朗', lantern: '夜市灯会' }[state.weather.kind] || state.weather.kind;
      if (cash < 80 || (strategy === 'cash' && cash < 280)) {
        return {
          action: 'pass',
          reason: '留钱周转，跳过鼓赛。',
          thought: `当前现金仅 ${cash} 元（天气：${weatherLabel}），优先防范后续租金与港务支出，不冒鼓赛扣款风险。`,
          nextPlan: '准备跳过「南洋鼓王」，保住现金流',
        };
      }
      if (state.weather.kind !== 'rain' && (strategy === 'expand' || state.weather.kind === 'lantern')) {
        return {
          action: 'drum_rush',
          reason: '趁天气好，强攻争取三连击。',
          thought: `当前现金 ${cash} 元，天气为「${weatherLabel}」，强攻命中率与上限收益（最高 +100 元）占优，承受 30 元回撤毫无压力。`,
          nextPlan: '准备选择「强攻」，搏取高额奖金',
        };
      }
      return {
        action: 'drum_steady',
        reason: '稳打提高命中率，最多损失 15 元。',
        thought: `当前现金 ${cash} 元，天气为「${weatherLabel}」。对比强攻与稳打，稳打三鼓命中率更稳健且最大回撤仅 15 元。`,
        nextPlan: '准备选择「稳打」，稳健赚取鼓赛收益',
      };
    }
    if (world.market) {
      const tile = state.tiles[offer.tile];
      return world.market.decide(
        { ...offer, good: tile.good, name: tile.name },
        player,
        state.players,
        strategy,
        state.tiles.length,
      );
    }
    const tile = state.tiles[offer.tile];
    const reserve = strategy === 'expand' ? 0 : strategy === 'cash' ? 280 : 120;
    const remaining = player.cash - offer.cost;
    if (remaining < reserve) {
      return {
        action: 'pass',
        reason: `保留 ${reserve} 元周转金。`,
        thought: `评估「${tile.name}」需投入 ${offer.cost} 元，当前现金 ${player.cash} 元，成交后仅剩 ${remaining} 元，低于安全储备线 ${reserve} 元。`,
        nextPlan: `准备跳过「${tile.name}」，保住周转现金`,
      };
    }
    const actText = offer.kind === 'upgrade' ? '扩建' : '买下';
    return {
      action: offer.kind,
      reason: `成交后仍有 ${remaining} 元现金，可承担本次投入。`,
      thought: `评估「${tile.name}」需投入 ${offer.cost} 元，当前现金 ${player.cash} 元，成交后仍留有 ${remaining} 元（高于储备线 ${reserve} 元），可扩大租金收入。`,
      nextPlan: `准备花 ${offer.cost} 元${actText}「${tile.name}」`,
    };
  }

  const rules = {
    encounterPct, openingCash, circuitIncome, maintenanceFee, cargoCap, orderWindow, dockRestock,
    maxRounds, minRounds, maxRoundsLimit,
    minPlayers, defaultPlayers, maxPlayers, nightMarket, docks: docks.slice(),
    tiles: world.tiles.length, districts: world.districts.length,
    ...(world.market ? { salePct: world.market.salePct } : {}),
  };
  return { encounters, arcades, arcadePuzzle, scoreArcade, create, roll, applyDecision, localDecision, netWorth, rentFor, salePrice, orderStatus, goodsText, rules };
  }
  const api = Object.assign(createEngine(world), { forWorld: createEngine });
  globalThis.CityGame = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
