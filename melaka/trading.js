// The eight-district edition offers a single optional trade after settlement.
// Both the MCP server and local match engine call the same pure rules.
(() => {
  'use strict';
  const salePct = 80;
  const combines = { sell_buy: 'buy', sell_upgrade: 'upgrade' };
  function portfolio(state, id, { bookValue, rentFor, salePrice }) {
    const result = [];
    state.tiles.forEach((t, tile) => {
      if (t.type !== 'property' || t.owner !== id) return;
      const value = bookValue(t);
      result.push({
        tile,
        name: t.name,
        level: t.level,
        good: t.good,
        rent: rentFor(state, t),
        bookValue: value,
        salePrice: salePrice(t),
      });
    });
    return result;
  }
  function menu(state, player, pricing) {
    if (player.bankrupt) return null;
    const owned = portfolio(state, player.id, pricing);
    const index = player.position,
      t = state.tiles[index];
    const buy = t.type === 'property' && t.owner === null;
    const upgrade = t.type === 'property' && t.owner === player.id && t.level < 2;
    const kind = buy ? 'buy' : upgrade ? 'upgrade' : 'manage',
      cost = buy ? t.price : upgrade ? t.upgradeCost : 0;
    const shortfall = Math.max(0, cost - player.cash);
    const choices = [],
      fundingTiles = [];
    if (kind !== 'manage' && !shortfall) choices.push(kind);
    choices.push('pass');
    if (owned.length) {
      choices.push('sell');
      if (kind !== 'manage') {
        for (const o of owned) if (o.tile !== index && o.salePrice >= shortfall) fundingTiles.push(o.tile);
        if (fundingTiles.length) choices.push('sell_' + kind);
      }
    }
    if (choices.length === 1) return null;
    const rentNow = pricing.rentFor(state, t);
    const rentAfter = upgrade ? pricing.rentFor(state, { ...t, rent: t.baseRent * (t.level + 2) }) : rentNow;
    return {
      id: 'shop-' + state.turn + '-' + player.id,
      player: player.id,
      tile: index,
      kind,
      cost,
      choices,
      shortfall,
      salePct,
      portfolio: owned,
      fundingTiles,
      rentNow,
      rentAfter,
      roundsLeft: state.maxRounds - state.round,
    };
  }
  // Quote again before taking payment. Never release the old shop if the new
  // purchase, upgrade, ownership check or funding amount is invalid.
  function plan(state, player, offer, action, sellTile, pricing) {
    const current = menu(state, player, pricing);
    if (
      !current ||
      current.id !== offer.id ||
      current.tile !== offer.tile ||
      current.kind !== offer.kind ||
      current.cost !== offer.cost ||
      !current.choices.includes(action)
    )
      return null;
    const trade = combines[action] || action;
    let sale = null;
    if (action === 'sell' || combines[action]) {
      sale = current.portfolio.find((o) => o.tile === sellTile);
      if (!sale || (trade !== 'sell' && !current.fundingTiles.includes(sellTile))) return null;
    } else if (sellTile !== undefined) return null;
    return { trade, sale };
  }
  // Local opponents consider liquidity, the next roll of each rival, open orders
  // and the cost of giving up future rent. An external player chooses independently.
  function decide(offer, player, rivals, strategy = 'steady', size = 80) {
    const cash = player.cash,
      owned = offer.portfolio || [];
    const reserve = strategy === 'expand' ? 50 : strategy === 'cash' ? 185 : 110;
    const traffic = (tile) =>
      rivals.reduce((total, p) => {
        if (p.bankrupt || p.id === player.id) return total;
        const steps = (tile - p.position + size) % size;
        return total + (steps >= 2 && steps <= 12 ? (6 - Math.abs(7 - steps)) / 36 : 0);
      }, 0);
    const cheapest = (options) =>
      options
        .slice()
        .sort(
          (a, b) =>
            (a.rent * (1 + traffic(a.tile) * 5)) / a.salePrice -
              (b.rent * (1 + traffic(b.tile) * 5)) / b.salePrice || a.tile - b.tile,
        )[0];
    const weak = cheapest(owned);
    const incoming = traffic(offer.tile);
    const incomingPct = Math.round(incoming * 100);
    const left = offer.roundsLeft ?? 10;
    const target = offer.kind;
    const shopName = offer.name || '当前铺位';
    const actWord = target === 'upgrade' ? '扩建' : '买下';
    if (target === 'buy' || target === 'upgrade') {
      const extra = target === 'buy' ? offer.rentAfter : offer.rentAfter - offer.rentNow;
      const need = player.order?.needs?.[offer.good] || 0;
      const wants = need > (player.cargo?.[offer.good] || 0);
      const floor = Math.max(20, reserve - (wants ? 45 : 0) - (incoming > 0.18 ? 35 : 0));
      const after = cash - offer.cost;
      if (offer.choices.includes(target) && after >= floor && (left > 0 || incoming > 0)) {
        return {
          action: target,
          reason:
            (wants ? '补足货单。' : incoming > 0 ? '有对手可能在下一手到店。' : '增加租金收入。') +
            '成交后还剩 ' +
            after +
            ' 元。',
          thought:
            `当前现金 ${cash} 元，剩余 ${left} 轮，评估「${shopName}」需投入 ${offer.cost} 元（预期新增租金 +${extra} 元/次，后方对手下轮踏入概率约 ${incomingPct}%）。` +
            (wants ? '此外该铺货物正好可补足当前船期货单。' : '') +
            `成交后剩余 ${after} 元，高于安全储备线 ${floor} 元，值得出手。`,
          nextPlan: `准备花 ${offer.cost} 元${actWord}「${shopName}」`,
        };
      }
      const swap = cheapest(
        owned.filter((o) => offer.fundingTiles?.includes(o.tile) && after + o.salePrice >= floor),
      );
      if (
        swap &&
        left >= 3 &&
        incoming > 0.08 &&
        extra * (1 + incoming) > swap.rent * (1 + traffic(swap.tile)) * 1.33
      ) {
        return {
          action: 'sell_' + target,
          sellTile: swap.tile,
          reason: '卖掉' + swap.name + '，把钱转到下一手更可能收到租金的店。',
          thought:
            `当前现金 ${cash} 元不足以直接${actWord}「${shopName}」（需 ${offer.cost} 元），但后方对手踏入概率约 ${incomingPct}%、新增租金 +${extra} 元/次；对比手上低效铺位「${swap.name}」（可回笼 ${swap.salePrice} 元，当前租金 ${swap.rent} 元），置换后收益效率更高。`,
          nextPlan: `准备卖掉「${swap.name}」置换并${actWord}「${shopName}」`,
        };
      }
    }
    if (weak && left > 0 && cash < reserve * 0.58 && traffic(weak.tile) < 0.12) {
      return {
        action: 'sell',
        sellTile: weak.tile,
        reason:
          '手上只剩 ' + cash + ' 元，先卖掉' + weak.name + '回笼 ' + weak.salePrice + ' 元，以防被迫半价清算。',
        thought:
          `目前现金仅剩 ${cash} 元，低于警戒线（${Math.round(reserve * 0.58)} 元），一旦踩到高租铺位可能触发 5 折强制清算。趁现在主动按 8 折卖出冷门铺「${weak.name}」可回笼 ${weak.salePrice} 元，守住流动性。`,
        nextPlan: `准备主动卖出「${weak.name}」回笼 ${weak.salePrice} 元`,
      };
    }
    return {
      action: 'pass',
      reason:
        target === 'manage'
          ? '保留现有商铺，继续收租。'
          : left === 0
            ? '最后一轮，保留现金。'
            : '保留周转金，暂不投入这间店。',
      thought:
        target === 'manage'
          ? `当前现金 ${cash} 元，持有 ${owned.length} 间商铺，资金链稳健，没有必要折价抛售现有资产。`
          : left === 0
            ? `已进入最后决胜轮，此时投入 ${offer.cost} 元难以收回租金成本，保持现金净值最稳妥。`
            : `当前现金 ${cash} 元，${actWord}「${shopName}」需 ${offer.cost} 元，成交后余款 ${cash - offer.cost} 元偏紧（后方客流概率约 ${incomingPct}%），先留现金防付租。`,
      nextPlan: target === 'manage' ? '准备保留现有商铺，继续收租' : `准备跳过「${shopName}」，留足周转现金`,
    };
  }
  const market = { menu, plan, decide, portfolio, salePct };
  if (typeof module !== 'undefined' && module.exports) module.exports = market;
  else globalThis.AtlasTrading = market;
})();
