(() => {
  'use strict';

  // Major events combine the harbour camera, shop animation, and a manga cut-in.
  // All layers share the same skip, speed and cancellation lifecycle.
  // Each show is keyed by the log sequence number, so an event plays once per game.
  const world = globalThis.CityWorld;
  const Sprites = globalThis.CitySprites;
  const audio = () => globalThis.CityAudio;
  const traders = Object.fromEntries(world.participants.map(item => [item.id, item]));
  const money = new Intl.NumberFormat('zh-CN');
  // base: 1× duration in ms. cues: [moment 0–1, sound]. Moments match the props in harbour.js.
  const kinds = {
    encounter: { priority: 4, base: 3900, icon: 'lantern', kicker: '街头奇遇', cues: [[.02, 'swoosh']] },
    boat: { priority: 5, base: 5400, icon: 'ship', kicker: '龙舟竞渡', cues: [[.04, 'swoosh']] },
    tea: { priority: 5, base: 5400, icon: 'lantern', kicker: '拉茶擂台', cues: [[.04, 'swoosh']] },
    drum: { priority: 5, base: 4900, icon: 'lantern', kicker: '南洋鼓王', cues: [[.04, 'swoosh']] },
    monsoon: { priority: 5, base: 4200, icon: 'monsoon', kicker: '季风压港', cues: [[0.02, 'wind'], [0.12, 'rain'], [0.2, 'thunder']] },
    lantern: { priority: 5, base: 4000, icon: 'lantern', kicker: '雨停 · 夜市开灯', cues: [[0.1, 'lantern'], [0.3, 'lantern'], [0.5, 'coins']] },
    delivery: { priority: 4, base: 3900, icon: 'ship', kicker: '货船交单', cues: [[0.14, 'crate'], [0.5, 'horn'], [0.62, 'coins']] },
    finish: { priority: 3, base: 2600, icon: 'ledger', kicker: '本季收官', cues: [[0.05, 'finale']] },
    buy: { priority: 3, base: 4000, icon: 'ledger', kicker: '铺位成交', cues: [[0.04, 'swoosh'], [0.29, 'lever'], [0.44, 'gavel'], [0.47, 'lights'], [0.57, 'coins']] },
    upgrade: { priority: 3, base: 3800, icon: 'ledger', kicker: '铺面升级', cues: [[0.2, 'coins'], [0.32, 'build'], [0.6, 'lights']] },
    rent: { priority: 2, base: 3200, icon: 'ledger', kicker: '租金结算', cues: [[0.28, 'coins'], [0.5, 'chime']] },
    fee: { priority: 3, base: 3400, icon: 'broken', kicker: '港务收费', cues: [[0.12, 'gate'], [0.47, 'paper'], [0.62, 'stamp'], [0.68, 'coinsOut']] },
    penalty: { priority: 4, base: 3700, icon: 'broken', kicker: '市讯扣款', cues: [[0.47, 'paper'], [0.62, 'stamp'], [0.68, 'coinsOut']] },
    restock: { priority: 4, base: 3000, icon: 'ship', kicker: '码头补货', cues: [[0.14, 'crate'], [0.44, 'thud'], [0.5, 'coinsOut']] },
    bonus: { priority: 2, base: 3200, icon: 'lantern', kicker: '市讯奖励', cues: [[0.47, 'paper'], [0.44, 'coins'], [0.56, 'chime']] },
    bankruptcy: { priority: 6, base: 3600, icon: 'broken', kicker: '破产退市', cues: [[0.18, 'shutter'], [0.55, 'fall']] },
  };
  const awningCues = [[0.12, 'wind'], [0.19, 'flap'], [0.32, 'slipHook'], [0.4, 'tear'], [0.49, 'paper'], [0.62, 'stamp'], [0.71, 'coinsOut']];
  const speedScale = { 1: 1, 2: 0.72, 4: 0.55, 8: 0.42 };
  // When the caption elements come in, as moments of the show.
  const beats = {
    buy: { title: 0.12, who: 0.16, amount: 0.44 },
    upgrade: { title: 0.1, who: 0.14, amount: 0.3 },
    rent: { title: 0.08, who: 0.12, amount: 0.46 },
    penalty: { title: 0.1, who: 0.14, amount: 0.62 },
    fee: { title: 0.08, who: 0.12, amount: 0.62 },
    bonus: { title: 0.1, who: 0.14, amount: 0.5 },
    restock: { title: 0.08, who: 0.12, amount: 0.46 },
    delivery: { title: 0.08, who: 0.12, amount: 0.62 },
    bankruptcy: { title: 0.1, who: 0.1, amount: 0.5 },
    monsoon: { title: 0.06, who: 0.1, amount: 0.3 },
    lantern: { title: 0.06, who: 0.1, amount: 0.4 },
    finish: { title: 0, who: 0, amount: 0 },
  };
  const amountLabels = {
    buy: '成交价', upgrade: '扩建支出', restock: '补货支出', rent: '实付租金',
    fee: '港务实收', penalty: '已扣款', delivery: '交单奖励', bonus: '奖励入账',
  };

  // Which anchor each caption sits beside, and on which side of it.
  const layouts = {
    buy: { title: ['roof', 'left'], amount: ['signL', 'left'], who: ['piece', 'left'] },
    upgrade: { title: ['roof', 'left'], amount: ['signL', 'left'], who: ['piece', 'left'] },
    rent: { title: ['sign', 'above'], amount: ['sign', 'right'], who: ['piece', 'right'] },
    penalty: { title: ['awning', 'above'], amount: ['slip', 'left'], who: ['piece', 'left'] },
    fee: { title: ['slip', 'above'], amount: ['slip', 'right'], who: ['piece', 'left'] },
    bonus: { title: ['slip', 'above'], amount: ['piece', 'right'], who: ['piece', 'left'] },
    restock: { title: ['dock', 'above'], amount: ['dock', 'right'], who: ['piece', 'left'] },
    delivery: { title: ['dock', 'above'], amount: ['dock', 'right'], who: ['piece', 'left'] },
    bankruptcy: { title: ['roof', 'left'], amount: ['signL', 'left'], who: ['piece', 'right'] },
    monsoon: { title: ['corner', 'left'], amount: ['corner', 'left'], who: ['corner', 'left'] },
    lantern: { title: ['corner', 'left'], amount: ['corner', 'left'], who: ['corner', 'left'] },
  };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function crest(id) {
    const colors = Sprites.traderColors[id];
    const node = element('span', 'crest', traders[id]?.mark || '·');
    if (colors) {
      node.style.setProperty('--guild', colors.G);
      node.style.setProperty('--tint', colors.T);
    }
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function create({ root, live, harbour, onChange }) {
    const top = element('div', 'show-letter show-top');
    const kicker = element('p', 'show-kicker');
    const icon = element('span', 'show-icon');
    const round = element('span', 'show-round');
    top.append(icon, kicker, round);
    const bottom = element('div', 'show-letter show-bottom');
    const text = element('p', 'show-text');
    const list = element('ol', 'show-list');
    const skipButton = element('button', 'show-skip', '跳过 · Esc');
    skipButton.type = 'button';
    const bar = element('div', 'show-bar');
    const fill = element('i');
    bar.append(fill);
    bottom.append(text, list, skipButton, bar);
    const title = element('h2', 'show-tag show-title');
    title.id = 'show-title';
    const amount = element('p', 'show-tag show-amount');
    const who = element('p', 'show-tag show-who');
    const ledger = element('ol', 'show-ledger');
    root.replaceChildren(top, title, amount, who, ledger, bottom);
    root.setAttribute('aria-labelledby', 'show-title');
    const toast = element('div', 'show-toast');
    toast.setAttribute('role', 'status');
    document.body.append(toast);

    const seen = new Set();
    const history = [];
    let queue = [];
    let current = null;
    let clearComic = null;
    let frameRequest = 0;
    let timer = 0;
    let cueTimers = [];
    let cueTrack = null;
    let reduced = false;
    let speed = 1;
    let shownFull = 0;
    let lastFullRound = -1;
    let waiters = [];
    let toastTimer = 0;
    let lastFocus = null;

    function eventKind(event) {
      if (event.type === 'event') {
        if (typeof event.data?.paid === 'number') return 'penalty';
        if (event.data?.amount >= 90) return 'bonus';
      }
      return kinds[event.type] ? event.type : null;
    }

    const nightMarket = () => {
      const first = world.tiles.findIndex(tile => tile.district === 7);
      return first < 0 ? 0 : first + 3;
    };

    function describe(event, game, type) {
      const data = event.data || {};
      const player = event.player && traders[event.player] ? event.player : null;
      const place = Number.isInteger(data.tile) ? game.tiles[data.tile] : null;
      const shop = place?.name;
      const name = traders[player]?.name || '';
      const show = {
        type, sequence: event.sequence, player, round: event.round, goods: [], creditor: data.creditor, card: data.card,
        tile: Number.isInteger(data.tile) ? data.tile : game.players.find(item => item.id === player)?.position ?? 0,
        where: shop || '',
      };
      if (type === 'encounter') {
        show.encounter = data;
        show.title = data.title;
        show.who = name;
        show.amount = data.effect;
        show.amountValue = data.delta;
        show.text = data.story;
      } else if (globalThis.CityGame.arcades[event.type]) {
        show.title = globalThis.CityGame.arcades[event.type] + ' · ' + data.label;
        show.who = name;
        show.arcade = data;
        show.amount = (data.delta > 0 ? '+' : data.delta < 0 ? '−' : '') + money.format(Math.abs(data.delta)) + ' 元';
        show.amountValue = data.delta;
        show.text = event.text;
      } else if (event.type === 'monsoon') {
        show.tile = nightMarket();
        show.title = '季风压港';
        show.subtitle = '摊主拉下帆布';
        show.amount = data.total ? '雨棚修缮 −' + money.format(data.total) + ' 元' : '暂无摊位要修';
        show.amountValue = -(data.total || 0);
        show.text = `${world.tiles[data.tile]?.name || '市讯'}传来消息：雨下到第 ${data.until} 轮末。夜市区租金减半，雨沟维修站清沟加收 ${world.weather.drainSurcharge} 元。`;
        show.items = (data.repairs || []).map(item => ({ id: item.id, text: `${(traders[item.id]?.name || item.id)} 修 ${item.stalls} 处雨棚`, value: '−' + money.format(item.paid) }));
        show.who = player ? (traders[player]?.name || player) + ' · 在' + (world.tiles[data.tile]?.name || '') + '听到消息' : '';
      } else if (event.type === 'lantern') {
        show.tile = nightMarket();
        show.title = '雨停，夜市开灯';
        show.amount = data.total ? '摊主进账 +' + money.format(data.total) + ' 元' : '摊位暂无东家';
        show.amountValue = data.total || 0;
        show.text = `一船客人上岸逛 Pasar Malam。每处摊位按等级进账，第 ${data.until} 轮内夜市区租金加五成。`;
        show.items = (data.payouts || []).map(item => ({ id: item.id, text: `${(traders[item.id]?.name || item.id)} · ${item.stalls} 处摊位`, value: '+' + money.format(item.amount) }));
        show.who = player ? (traders[player]?.name || player) + ' · 摊位客最多' : '无人领灯';
      } else if (event.type === 'delivery') {
        show.title = `「${data.title}」装船`;
        show.amount = '+' + money.format(data.amount) + ' 元';
        show.amountValue = data.amount;
        show.goods = Object.entries(data.needs || {}).flatMap(([key, count]) => Array(count).fill(key));
        show.text = `${name}在${shop || '码头'}把 ${Object.entries(data.needs || {}).map(([key, count]) => (world.goods[key]?.name || key) + '×' + count).join('、')} 装上船，交付本季第 ${data.count} 张货单，领奖 ${money.format(data.amount)} 元。`;
        show.who = name;
      } else if (event.type === 'finish') {
        const winner = player ? (traders[player]?.name || player) : '';
        const entrants = new Map(game.events.filter(e => e.type === 'agent_joined').map(e => [e.player, e.data.agentName]));
        show.champion = entrants.get(player);
        show.title = winner + '夺冠';
        const top = data.ranking?.[0];
        show.amount = top ? '净资产 ' + money.format(top.netWorth) + ' 元' : '';
        show.amountValue = 0;
        show.text = `${data.reason || '本季结束'}，${winner}以净资产 ${money.format(top?.netWorth ?? 0)} 元胜出，共交付 ${top?.deliveries ?? 0} 张货单。`;
        show.ranking = data.standings || data.ranking || [];
        show.items = show.ranking.map((item, i) => ({
          id: item.id, text: `${i + 1}. ${(traders[item.id]?.name || item.id)}${entrants.has(item.id) ? ' / ' + entrants.get(item.id) : ''}${item.bankrupt ? '（已退市）' : ''} · 交单 ${item.deliveries} 张`,
          value: item.bankrupt ? '—' : money.format(item.netWorth) + ' 元',
        }));
        show.who = winner;
        show.sticky = true;
      } else if (event.type === 'bankruptcy') {
        show.title = name + '退市';
        show.amount = '尚欠 ' + money.format(data.unpaid || 0) + ' 元';
        show.text = event.text;
        show.who = name;
        show.amountValue = -(data.unpaid || 0);
      } else {
        const cost = data.paid ?? data.cost ?? 0;
        const payee = traders[data.creditor]?.name;
        const goodsName = world.goods[data.good]?.name;
        show.who = name;
        show.amount = '−' + money.format(cost) + ' 元';
        show.amountValue = -cost;
        if (type === 'buy') {
          show.title = '买下' + shop;
          show.text = `${name}支付 ${money.format(cost)} 元，成为${shop}的新东家，店牌盖上「${traders[player]?.mark || ''}」字印。`;
        } else if (type === 'upgrade') {
          show.title = shop + ' 升到 ' + (place?.level ?? 1) + ' 级';
          const rent = place && globalThis.CityGame.rentFor(game, place);
          show.text = `${name}花 ${money.format(cost)} 元加盖一层。` + (Number.isFinite(rent) ? `现在的租金是 ${money.format(rent)} 元。` : '');
        } else if (type === 'rent') {
          show.title = '付租 · ' + shop;
          show.who = payee ? name + ' → ' + payee : name;
          show.text = `${name}停在${shop}，按 ${money.format(data.amount)} 元租金实付 ${money.format(cost)} 元给${payee || '东家'}。`;
        } else if (type === 'fee') {
          show.title = shop + '收费';
          show.text = `${name}经过${shop}，交 ${money.format(cost)} 元。`;
        } else if (type === 'penalty' || type === 'bonus') {
          const notice = world.events.find(card => card.id === data.card)?.title;
          show.title = notice || (type === 'penalty' ? '市讯扣款' : '市讯奖励');
          if (type === 'bonus') {
            show.amount = '+' + money.format(data.amount) + ' 元';
            show.amountValue = data.amount;
            show.text = `${name}在${shop || '告示栏'}领到「${notice}」${money.format(data.amount)} 元。`;
          } else {
            if (data.card === 'awning') show.title = '雨棚被吹坏';
            show.text = `${name}在${shop || '告示栏'}收到港务单：「${notice}」，应付 ${money.format(data.amount)} 元，实付 ${money.format(cost)} 元。`;
          }
        } else if (type === 'restock') {
          show.title = '码头补货 · ' + (goodsName || '货物');
          show.text = `${name}经过${shop || '码头'}，花 ${money.format(cost)} 元向货摊补齐一份${goodsName || '货物'}，凑齐船期货单。`;
          if (data.good) show.goods.push(data.good);
        }
        if (place?.good && !show.goods.length) show.goods.push(place.good);
      }
      show.text ||= event.text;
      show.icon = kinds[type].icon;
      return show;
    }

    function duration(show, chained) {
      const scale = speedScale[speed] || 1;
      const base = show.card === 'awning' ? 4300 : kinds[show.type].base;
      // Reduced motion keeps every caption up long enough to read in full.
      if (reduced) return Math.max(3200, base * 0.85 * scale);
      return Math.max(1500, base * scale * (chained ? 0.86 : 1));
    }

    // ---- captions ------------------------------------------------------------------
    const tagState = new Map();
    function place(node, anchor, side, safe, taken) {
      if (!node.classList.contains('is-in') || !anchor) return;
      const w = node.offsetWidth, h = node.offsetHeight;
      const gap = Math.max(18, (anchor.s || 10) * 1.2);
      const margin = 18;
      const sides = { left: [-w - gap, -h / 2], right: [gap, -h / 2], above: [-w / 2, -h - gap], below: [-w / 2, gap] };
      const order = [side, ...Object.keys(sides).filter(item => item !== side)];
      let best = null;
      const fit = (x, y) => {
        x = Math.max(safe.x + margin, Math.min(safe.x + safe.w - w - margin, x));
        y = Math.max(safe.y + margin, Math.min(safe.y + safe.h - h - margin, y));
        return [x, y, x + w, y + h];
      };
      const free = box => !taken.some(o => box[0] < o[2] + 8 && box[2] > o[0] - 8 && box[1] < o[3] + 8 && box[3] > o[1] - 8);
      for (const option of order) {
        const [dx, dy] = sides[option];
        const box = fit(anchor.x + dx, anchor.y + dy);
        if (free(box)) { best = box; break; }
        if (!best) best = box;
      }
      // Wide shots can push every anchor to the frame edge, where all four sides clamp onto
      // the same spot: slide down, then up, in caption-height steps until the box is clear.
      for (let k = 1; k < 10 && !free(best); k++) {
        const down = fit(best[0], best[1] + k * (h + 10));
        const up = fit(best[0], best[1] - k * (h + 10));
        if (free(down)) best = down;
        else if (free(up)) best = up;
      }
      taken.push(best);
      const prev = tagState.get(node);
      // Ease towards the new spot so captions glide with the camera instead of jittering;
      // time-based, so a slow frame rate never leaves a caption parked over another.
      const now = performance.now();
      const k = prev ? 1 - Math.exp(-Math.max(0, now - prev[2]) / 70) : 1;
      const x = prev && !reduced ? prev[0] + (best[0] - prev[0]) * k : best[0];
      const y = prev && !reduced ? prev[1] + (best[1] - prev[1]) * k : best[1];
      tagState.set(node, [x, y, now]);
      node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }

    function cornerAnchor(safe) {
      return { x: safe.x + safe.w * 0.06 + 380, y: safe.y + safe.h * 0.32, s: 0 };
    }

    function layoutTags(anchors) {
      if (!current || current.sticky) return;
      const now = performance.now();
      const t = reduced ? 1 : Math.min(1, (now - current.start) / current.duration);
      const beat = beats[current.type] || beats.buy;
      title.classList.toggle('is-in', t >= beat.title);
      who.classList.toggle('is-in', t >= beat.who && Boolean(current.who));
      const amountIn = t >= beat.amount && Boolean(current.amount);
      if (amountIn && !amount.classList.contains('is-in')) {
        amount.classList.add('is-in', 'is-stamp');
        finishCopy(current);
      }
      amount.classList.toggle('is-in', amountIn);
      const safe = anchors?.safe || { x: 0, y: 60, w: innerWidth, h: innerHeight - 160 };
      const plan = layouts[current.type] || layouts.buy;
      const pick = name => (name === 'corner' ? cornerAnchor(safe) : anchors?.[name]) || anchors?.piece || anchors?.sign || cornerAnchor(safe);
      const taken = [];
      // Keep the objects themselves clear: the whole signboard, the piece and the event's prop.
      if (anchors?.signL && anchors?.signR) {
        const { signL: a, signR: b } = anchors;
        taken.push([Math.min(a.x, b.x) - 6, Math.min(a.y, b.y) - a.s * 0.9, Math.max(a.x, b.x) + 6, Math.max(a.y, b.y) + a.s * 0.9]);
      }
      for (const [key, rx, ry] of [['piece', 1.2, 1.6], ['awning', 2.6, 2.2], ['slip', 1.4, 1.6], ['dock', 2, 1.6]]) {
        const a = anchors?.[key];
        if (a) taken.push([a.x - a.s * rx, a.y - a.s * ry, a.x + a.s * rx, a.y + a.s * ry]);
      }
      const objects = taken.length;
      place(title, pick(plan.title[0]), plan.title[1], safe, taken);
      place(amount, pick(plan.amount[0]), plan.amount[1], safe, taken);
      place(who, pick(plan.who[0]), plan.who[1], safe, taken);
      taken.splice(0, objects);
      fill.style.transform = `scaleX(${Math.min(1, (now - current.start) / current.duration)})`;
    }

    // The harbour calls layoutTags every frame it draws; if it is not drawing (俯视 table,
    // hidden tab) captions fall back to a fixed column on the left.
    let hookAt = 0;
    function tick(now) {
      frameRequest = 0;
      if (!current) return;
      if (current.sticky) return;
      if (now - hookAt > 120) layoutTags(null);
      frameRequest = requestAnimationFrame(tick);
    }

    function finishCopy(show) {
      text.textContent = show.text;
      root.dataset.resolved = 'true';
    }

    function schedule(show) {
      cueTimers.forEach(clearTimeout);
      cueTimers = [];
      const sound = audio();
      if (!sound) return;
      cueTrack = sound.scene();
      // Full-screen harbour shots without a printed frame get their own arrangement.
      const harbourTheme = { delivery: 'boat', restock: 'tea', rent: 'trade' }[show.type];
      if (harbourTheme) cueTrack.cue('arcadeScore', {
        theme: harbourTheme, seconds: show.duration / 1000, variation: show.sequence % 2,
      });
      const list = show.card === 'awning' ? awningCues : kinds[show.type].cues || [];
      for (const [moment, cue] of list) {
        const at = reduced ? Math.min(1, moment) * 600 : moment * show.duration;
        const track = cueTrack;
        cueTimers.push(setTimeout(() => track.cue(cue, { type: show.type, amount: show.amountValue, speed }), at));
      }
    }

    function open(show, chained) {
      current = show;
      tagState.clear();
      root.className = 'show show-' + show.type + (reduced ? ' is-reduced' : '') + (show.sticky ? ' is-sticky' : '') + (show.card ? ' card-' + show.card : '');
      root.dataset.eventType = show.type;
      root.dataset.resolved = 'false';
      root.hidden = false;
      root.setAttribute('role', show.sticky ? 'dialog' : 'region');
      if (show.sticky) root.setAttribute('aria-modal', 'true');
      else root.removeAttribute('aria-modal');
      kicker.textContent = kinds[show.type].kicker + (show.where && !show.sticky ? ' · ' + show.where : '');
      round.textContent = '第 ' + show.round + ' 轮';
      icon.replaceChildren(...(Sprites.art?.[show.icon] ? [Sprites.icon(show.icon, {}, '', 2)] : []));
      title.textContent = show.title;
      if (show.subtitle) title.append(element('small', '', show.subtitle));
      who.replaceChildren();
      if (show.player) who.append(crest(show.player));
      who.append(element('span', '', show.champion ? 'Agent · ' + show.champion : show.who || ''));
      amount.textContent = show.amount || '';
      amount.dataset.label = amountLabels[show.type] || '';
      amount.className = 'show-tag show-amount' + (show.amountValue < 0 ? ' is-loss' : show.amountValue > 0 ? ' is-gain' : '');
      const prelude = show.type === 'buy'
        ? show.who + '在' + show.where + '办理交割。'
        : show.type === 'penalty'
          ? show.who + '收到' + (show.where || '埠务署') + '的港务单。'
          : '';
      if (!reduced && prelude) text.textContent = prelude;
      else finishCopy(show);
      list.replaceChildren(...(show.items || []).slice(0, show.sticky ? 0 : 8).map(item => {
        const li = element('li');
        if (item.id) li.append(crest(item.id));
        li.append(element('span', '', item.text), element('b', /^[−-]/.test(item.value) ? 'is-loss' : '', item.value));
        return li;
      }));
      list.hidden = !list.childElementCount;
      ledger.replaceChildren(...(show.sticky ? (show.items || []).map(item => {
        const li = element('li');
        if (item.id) li.append(crest(item.id));
        li.append(element('span', '', item.text), element('b', '', item.value));
        return li;
      }) : []));
      ledger.hidden = !show.sticky;
      skipButton.textContent = show.sticky ? '查看棋盘 · Esc' : queue.length ? '跳过 · 下一件 · Esc' : '跳过 · Esc';
      bar.hidden = Boolean(show.sticky);
      fill.style.transform = 'scaleX(0)';
      for (const tag of [title, amount, who]) {
        tag.classList.remove('is-in', 'is-stamp');
        tagState.delete(tag);
      }
      show.start = performance.now();
      show.duration = duration(show, chained);
      shownFull += 1;
      lastFullRound = show.round;
      if (live) live.textContent = show.title + '。' + (show.amount || '') + '。' + show.text;
      document.body.classList.add('show-open');
      document.body.dataset.show = show.type;
      if (show.sticky) {
        harbour?.stage(null);
        harbour?.setSafeMode('panel');
        title.classList.add('is-in');
        amount.classList.add('is-in');
        who.classList.toggle('is-in', Boolean(show.who));
      } else {
        harbour?.setSafeMode('full');
        if (show.arcade || show.encounter) harbour?.stage(null);
        else harbour?.stage({
          type: show.type, tile: show.tile, player: show.player, creditor: show.creditor, card: show.card,
          goods: show.goods, duration: show.duration, reduced,
        });
      }
      clearComic = globalThis.CityComic?.cutIn(root, show, skipCurrent);
      schedule(show);
      cancelAnimationFrame(frameRequest);
      frameRequest = requestAnimationFrame(tick);
      clearTimeout(timer);
      if (show.sticky) {
        lastFocus = document.activeElement;
        skipButton.focus({ preventScroll: true });
      } else {
        timer = setTimeout(() => next(true), show.duration);
      }
      onChange?.(true);
    }

    function skipCurrent() {
      if (current?.sticky && root.querySelector('.comic')) {
        clearComic?.();
        clearComic = null;
        skipButton.focus({ preventScroll: true });
      } else next(false);
    }

    function close() {
      clearComic?.();
      clearComic = null;
      clearTimeout(timer);
      cueTimers.forEach(clearTimeout);
      cueTimers = [];
      cueTrack?.stop();
      cueTrack = null;
      cancelAnimationFrame(frameRequest);
      frameRequest = 0;
      const wasSticky = current?.sticky;
      current = null;
      root.hidden = true;
      for (const tag of [title, amount, who]) tag.classList.remove('is-in', 'is-stamp');
      if (wasSticky && lastFocus?.focus) lastFocus.focus({ preventScroll: true });
      lastFocus = null;
    }

    function finishAll() {
      harbour?.stage(null);
      harbour?.setSafeMode('panel');
      document.body.classList.remove('show-open');
      delete document.body.dataset.show;
    }

    function next(natural) {
      const wasCurrent = Boolean(current);
      close();
      const show = queue.shift();
      if (show) open(show, wasCurrent && natural);
      else {
        finishAll();
        onChange?.(false);
      }
      if (show && !show.sticky) return;
      const done = waiters;
      waiters = [];
      done.forEach(resolve => resolve());
    }

    function hideToast() {
      clearTimeout(toastTimer);
      toast.classList.remove('is-on');
      toast.replaceChildren();
    }

    function labelFor(item) {
      return item.title + (item.who ? ' · ' + item.who : '');
    }

    // Fast play: a compact stack of what happened, no camera move. One soft sound per batch.
    function showToast(items) {
      if (!items.length) return;
      toast.replaceChildren(...items.slice(-4).map(item => {
        const row = element('p');
        if (Sprites.art?.[kinds[item.type].icon]) row.append(Sprites.icon(kinds[item.type].icon, {}, '', 1));
        if (item.player) row.append(crest(item.player));
        row.append(element('span', '', labelFor(item)), element('b', item.amountValue < 0 ? 'is-loss' : item.amountValue > 0 ? 'is-gain' : '', item.amount || ''));
        return row;
      }));
      toast.classList.add('is-on');
      audio()?.cue('tick', { batch: items.length, speed });
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, reduced ? 3200 : 2400);
    }

    skipButton.addEventListener('click', event => {
      event.stopPropagation();
      skipCurrent();
    });
    harbour?.onStage(anchors => {
      hookAt = performance.now();
      if (current && !current.sticky) layoutTags(anchors);
    });

    return {
      // Takes newly logged engine events (with sequence numbers) and queues their shows.
      push(events, game) {
        const shows = [];
        for (const event of events) {
          const type = eventKind(event);
          if (!type || seen.has(event.sequence)) continue;
          seen.add(event.sequence);
          shows.push(describe(event, game, type));
        }
        if (!shows.length) return;

        const final = shows.find(item => item.type === 'finish');
        const candidates = shows.filter(item => item !== final);
        const first = !shownFull && !queue.length && !current;
        const major = candidates.find(item => kinds[item.type].priority >= 5 && lastFullRound !== item.round);
        // 1× and 2× play the turn's events in the order they happened (at most three, then
        // the rest are listed under the last one); faster speeds only stage the first show
        // of the game and the weather turns.
        const limit = speed <= 1 ? 3 : speed <= 2 ? 2 : 1;
        let full = [];
        if (speed <= 2) {
          full = candidates.slice(0, limit);
          const street = candidates.find(item => item.encounter);
          if (street && !full.includes(street)) full[limit - 1] = street;
        }
        else if (first || major) full = [major || candidates[0]];
        // The arcade scores and weather affect a spectator's understanding even at 8×.
        for (const entry of candidates) {
          if (['drum', 'boat', 'tea', 'monsoon', 'lantern'].includes(entry.type) && !full.includes(entry)) full.push(entry);
        }
        if (full.length && candidates.length > full.length) {
          const last = full[full.length - 1];
          last.items = [...(last.items || []), ...candidates.filter(item => !full.includes(item)).map(item => ({
            id: item.player, text: labelFor(item), value: item.amount || '',
          }))];
        }
        if (final) full.push(final);
        const toasts = candidates.filter(item => !full.includes(item) && !(full.length && speed <= 2));
        for (const show of shows) {
          history.push({ sequence: show.sequence, type: show.type, mode: full.includes(show) ? 'full' : full.length && speed <= 2 ? 'grouped' : 'toast' });
        }
        showToast(toasts);
        queue.push(...full);
        if (!current && queue.length) next(false);
      },
      skip() {
        if (!current) return false;
        skipCurrent();
        return true;
      },
      clear() {
        queue = [];
        seen.clear();
        history.length = 0;
        shownFull = 0;
        lastFullRound = -1;
        close();
        finishAll();
        hideToast();
        onChange?.(false);
        const done = waiters;
        waiters = [];
        done.forEach(resolve => resolve());
      },
      // Resolves when no timed show is on screen or queued. A sticky finale does not block.
      settle() {
        if (!current || (current.sticky && !queue.length)) return Promise.resolve();
        return new Promise(resolve => waiters.push(resolve));
      },
      setReduced(value) {
        reduced = value;
        root.classList.toggle('is-reduced', value);
      },
      setSpeed(value) {
        speed = value;
      },
      get playing() {
        return current ? current.type : null;
      },
      get history() {
        return history.map(item => ({ ...item }));
      },
      get queued() {
        return queue.length;
      },
    };
  }

  globalThis.CityShow = { create, kinds };
})();
