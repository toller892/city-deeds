(() => {
  'use strict';

  const amount = new Intl.NumberFormat('zh-CN');
  const outcomes = {
    encounter: ['街头奇遇', 5, 1],
    buy: ['买下店铺', 3, -1], upgrade: ['升级店铺', 3, -1],
    rent: ['支付租金', 3, -1], fee: ['缴费', 3, -1],
    delivery: ['货单交付', 4, 1], bankruptcy: ['退市', 5, 0],
    boat: ['龙舟竞渡', 5, 1], tea: ['拉茶擂台', 5, 1], drum: ['南洋鼓王', 5, 1], event: ['市讯', 3, 1], monsoon: ['季风压港', 4, 0],
    pass: ['放弃交易', 2, 0], income: ['巡埠进账', 2, 1],
    restock: ['码头补货', 2, -1], cargo: ['取得货物', 1, 0],
  };

  function action(event) {
    const [baseLabel, priority, direction] = outcomes[event.type];
    const data = event.data || {};
    const value = direction ? data.paid ?? data.amount : null;
    const signed = Number.isFinite(value) ? (data.paid !== undefined ? -1 : direction) * Math.abs(value) : null;
    let label = event.type === 'event' && signed < 0 ? '市讯支出' : baseLabel;
    if (event.type === 'encounter') label = data.title + (data.cargo ? ' · ' + data.effect : '');
    if (event.type === 'pass' && globalThis.CityGame.arcades[data.kind]) label = '跳过彩蛋';
    if (['buy', 'upgrade', 'pass', 'drum', 'boat', 'tea'].includes(event.type)) {
      if (data.source === 'fallback') label = '超时代走 · ' + label;
      else if (data.source === 'external-agent') label = 'Agent · ' + label;
    }
    return { label, priority, signed, source: data.source || '' };
  }

  function mount({ root, actor, route, status, detail, delta, summary, history, onLocate, afterWalk, onLanding }) {
    let turn = null;
    let recent = [];
    let posted = '';
    let holdUntil = 0;
    let awaiting = Promise.resolve();

    function render() {
      root.hidden = !turn;
      if (!turn) return;
      actor.textContent = turn.actor;
      route.textContent = turn.route;
      const ordered = turn.results.slice().sort((a, b) => b.priority - a.priority);
      const primary = turn.landed ? ordered[0] : null;
      const other = primary && ordered.slice(1).find(item => item.priority >= 2);
      summary.hidden = !other;
      summary.textContent = other?.event.text ?? '';
      status.textContent = primary?.label ?? (turn.landed ? (turn.pending ? '等待经营决定' : '抵达') : '正在走格');
      root.dataset.phase = primary?.event.type ?? (turn.landed ? 'arrive' : 'walk');
      root.dataset.source = primary?.source || '';
      detail.textContent = primary ? primary.event.text : turn.landed && turn.pending ? turn.pending : turn.destination;
      delta.hidden = primary?.signed == null;
      if (!delta.hidden) {
        delta.textContent = (primary.signed > 0 ? '+' : primary.signed < 0 ? '−' : '') + amount.format(Math.abs(primary.signed)) + ' 元';
        delta.dataset.direction = primary.signed < 0 ? 'out' : 'in';
      }
      const a = recent.filter(item => item.sequence !== turn.sequence);
      const key = a.map(item => item.sequence + ':' + item.event.sequence).join(',');
      if (key !== posted) {
        posted = key;
        history.replaceChildren(...a.map(item => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = item.actor + ' · ' + item.label;
          button.title = item.event.text + ' · 定位到此处';
          button.onclick = () => onLocate(item.event.data?.tile ?? item.to);
          return button;
        }));
      }
    }

    function remember() {
      const primary = turn.results.slice().sort((a, b) => b.priority - a.priority)[0];
      if (!primary || primary.priority < 2) return;
      recent = [{ actor: turn.actor, to: turn.to, sequence: turn.sequence, ...primary },
        ...recent.filter(item => item.sequence !== turn.sequence)].slice(0, 4);
    }

    function update(events, game, { reset = false, silent = false, speed = 1 } = {}) {
      if (reset) {
        turn = null;
        holdUntil = 0;
        awaiting = Promise.resolve();
        recent = [];
        posted = '';
        history.replaceChildren();
        render();
      }
      if (silent) return null;
      const roll = events.find(event => event.type === 'roll');
      if (roll) {
        const toName = game.tiles[roll.data.to].name;
        const fromName = game.tiles[roll.data.from].name;
        const [first, second] = roll.data.dice;
        turn = {
          actor: game.players.find(player => player.id === roll.player).name,
          player: roll.player, number: roll.turn, sequence: roll.sequence, to: roll.data.to,
          destination: toName, route: fromName + ' → ' + toName + '　' + (first + second) + ' 格',
          pending: '', landed: false, results: [],
        };
      }
      if (!turn) return null;

      for (const event of events) {
        if (event.player !== turn.player || event.turn !== turn.number) continue;
        if (event.type === 'offer') turn.pending = event.text;
        if (outcomes[event.type]) {
          const result = action(event);
          if (event.data?.tile === turn.to && ['buy', 'rent', 'upgrade', 'fee'].includes(event.type)) result.priority += 2;
          turn.results.push({ ...result, event });
        }
      }
      if (game.phase !== 'decision') turn.pending = '';
      if (roll) {
        const thisTurn = turn;
        awaiting = afterWalk().then(() => {
          if (turn !== thisTurn) return;
          turn.landed = true;
          remember();
          holdUntil = turn.results.length && speed <= 2 ? performance.now() + 520 : 0;
          onLanding(turn.to);
          render();
        });
      } else if (turn.landed) {
        remember();
      }
      render();
      return roll?.data.to ?? null;
    }

    async function settle() {
      await awaiting;
      const delay = holdUntil - performance.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    }

    return { update, settle, get tile() { return turn?.to ?? null; }, get player() { return turn?.player ?? null; } };
  }

  globalThis.CityObserver = { mount };
})();
