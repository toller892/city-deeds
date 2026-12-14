(() => {
  'use strict';
  const reduced = () => document.documentElement.classList.contains('reduce-motion');
  const sound = (name, options) => globalThis.CityAudio?.cue(name, options);
  const scenes = {
    monsoon: ['storm', '季风', '压港', 'AMARAN RIBUT', 'thunder'],
    lantern: ['drum', '夜市', '开灯', 'PASAR MALAM', 'lantern'],
    sell: ['trade', '卖铺', '回款', 'KEDAI DIJUAL', 'coins'],
    buy: ['trade', '旺铺', '到手', 'KEDAI BARU', 'coins'],
    upgrade: ['trade', '扩建', '完工', 'NAIK TARAF', 'lights'],
    penalty: ['fine', '罚单', '突袭', 'DENDA', 'stamp'],
    fee: ['fine', '港务', '收费', 'FI PELABUHAN', 'stamp'],
    bonus: ['trade', '喜从', '天降', 'REZEKI', 'coins'],
    bankruptcy: ['fine', '破产', '退市', 'BANKRAP', 'shutter'],
    finish: ['finale', '海峡', '霸主', 'JUARA', 'finale'],
    boat: ['boat', '龙舟', '竞渡', 'PERAHU NAGA', 'paddle'],
    tea: ['tea', '拉茶', '擂台', 'TEH TARIK', 'pour'],
    drum: ['drum', '南洋', '鼓王', 'PESTA GENDANG', 'festivalDrum'],
  };
  // Each sheet has two independently drawn panels. Cycle by event, not by
  // game RNG, so previews and camera changes cannot affect the match.
  const panels = {
    drum: [null, 'festival-top'], boat: ['boat-top', 'boat-bottom'], tea: ['tea-top', 'tea-bottom'],
    monsoon: [null, 'festival-bottom'], lantern: ['honors-bottom', null],
    sell: ['market-top', 'market-bottom'], buy: [null, 'market-top'], upgrade: ['market-top', null], bonus: [null, 'market-top'],
    penalty: [null, 'market-bottom'], fee: ['market-bottom', null], bankruptcy: [null, 'market-bottom'],
    finish: [null, 'honors-top'],
  };
  const deck = globalThis.CityGame.encounters;
  const takes = new Map();
  const themes = { monsoon: 'storm', penalty: 'storm', fee: 'storm', bankruptcy: 'storm',
    lantern: 'tea', drum: 'drum', boat: 'boat', tea: 'tea', finish: 'finale' };
  function score(track, root, seconds) {
    track?.cue('arcadeScore', { theme: root.dataset.theme || themes[root.dataset.scene] || 'trade',
      seconds, variation: Number(root.dataset.take) });
  }
  const previews = {
    finish: ['冠军加冕', '南风船行夺冠', '本季结束，商号按净资产排名。'],
    monsoon: ['季风压港', '夜市租金减半', '暴雨持续两轮，夜市每处雨棚需修缮 30 元。'],
    buy: ['旺铺到手', '成交价  140 元', '蓝蜡布坊买下白咖啡焙房，下一位过客要付租了！'],
    penalty: ['罚单突袭', '扣款  −100 元', '季风吹坏雨棚，五脚基商社收到修缮账单。'],
  };
  const make = (tag, name, text) => {
    const node = document.createElement(tag);
    node.className = name;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function button(name, text, handler) {
    const el = make('button', name, text);
    el.type = 'button';
    el.onclick = handler;
    return el;
  }

  // These ink strokes fly independently of the printed background.
  function burst(parent, hit = true) {
    if (reduced()) return;
    const flash = make('div', 'ink-burst' + (hit ? '' : ' offbeat'));
    flash.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 26; i++) {
      const fleck = make('i', '');
      fleck.style.setProperty('--angle', (i * 137.5) + 'deg');
      fleck.style.setProperty('--length', (7 + i % 7 * 3) + 'vmin');
      flash.append(fleck);
    }
    flash.addEventListener('animationend', e => { if (e.target === flash) flash.remove(); });
    parent.append(flash);
  }

  function panel(kind, badge, preview = false, card) {
    const [art, first, second, label] = card
      ? ['encounter', card.title.slice(0, 2), card.title.slice(2), card.label] : scenes[kind];
    const root = make('section', 'comic comic-' + art);
    root.dataset.scene = kind;
    const series = (preview ? 'practice/' : 'match/') + (card?.id || kind);
    const take = takes.get(series) || 0;
    takes.set(series, 1 - take);
    root.dataset.take = take;
    const sheet = card ? card.art : panels[kind][take];
    if (sheet?.includes('-')) root.dataset.sheet = sheet;
    else if (sheet) root.classList.add('comic-' + sheet);
    if (card) {
      const loss = card.cash < 0 || card.cargo < 0;
      root.dataset.card = card.id;
      root.dataset.theme = card.rare ? 'finale' : loss ? 'storm' : card.follow ? 'tea' : 'trade';
      root.classList.add(loss ? 'street-loss' : card.rare ? 'street-rare' : 'street-luck');
      const sparks = make('div', 'street-sparks');
      sparks.setAttribute('aria-hidden', 'true');
      if (!reduced()) for (let i = 0; i < 16; i++) {
        const coin = make('i', '');
        coin.style.cssText = '--x:' + (3 + (i * 37) % 96) + '%;--lag:' + (i * 17 % 11) * .083 +
          's;--size:' + (1.1 + i % 5 * .34) + 'vmin;--drift:' + ((i % 2 ? 1 : -1) * (4 + i % 8)) + 'vw';
        sparks.append(coin);
      }
      root.append(sparks);
    }
    const sweep = make('div', 'ink-sweep');
    sweep.setAttribute('aria-hidden', 'true');
    sweep.append(make('i', ''), make('i', ''), make('i', ''));
    root.append(sweep);
    const motion = make('div', 'ink-motion');
    motion.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 62; i++) {
      const line = make('i', '');
      line.style.cssText = '--i:' + i + ';--angle:' + i * 137.5 + 'deg;--lag:-' + i % 17 * .08 + 's';
      motion.append(line);
    }
    const title = make('h2', 'ink-title');
    title.setAttribute('aria-label', first + second);
    for (const word of [first, second]) {
      const row = make('b', '', word);
      row.dataset.ink = word;
      row.setAttribute('aria-hidden', 'true');
      title.append(row);
    }
    const flag = make('p', 'ink-flag', badge);
    flag.append(make('span', '', label));
    root.append(make('div', 'ink-plate'), motion, flag, title);
    if (art === 'storm' || card?.id === 'rain') root.append(make('div', 'ink-rain'));
    return root;
  }

  function headline(root, impact, description, detail) {
    const note = make('div', 'ink-story');
    note.append(make('strong', '', impact), make('p', '', description));
    if (detail) note.append(make('small', '', detail));
    root.append(note);
  }

  // Retain the first part of each shop animation, then cut to the printed impact frame.
  function cutIn(host, show, skip) {
    const card = show.encounter && deck.find(item => item.id === show.encounter.id);
    if (!scenes[show.type] && !card) return () => {};
    const early = card || show.arcade || ['monsoon', 'lantern', 'finish'].includes(show.type) || reduced();
    const wait = early ? 0 : Math.min(1450, show.duration * .32);
    const duration = show.sticky ? 3500 : show.duration;
    const timers = [];
    const later = (fn, at) => timers.push(setTimeout(fn, at));
    const track = globalThis.CityAudio?.scene();
    let root;

    function showArcade() {
      const { beats, hits, label, delta, balance, source, model, reason, challenge, summary } = show.arcade;
      const kind = show.type;
      const boat = kind === 'boat';
      const tea = kind === 'tea';
      const agent = source === 'external-agent' ? 'Agent · ' + model :
        source === 'fallback' ? '超时代走' : source === 'local' ? '本地策略' : model || '模型';
      const stage = make('div', 'drum-watch');
      const name = make('p', '', agent + '   /   ' + label);
      const face = make('div', 'drum-combo');
      const caption = make('strong', '', boat ? '六桨抢滩' : tea ? '三客试茶' : '三鼓定胜负');
      const clue = boat ? '水流需桨  ' + challenge.current.join(' / ') :
        tea ? '茶奶订单  ' + challenge.orders.map(order => order.join('∶')).join('   ') : '';
      const note = make('small', '', clue || reason || '命中两鼓即获胜');
      stage.append(name, face, note);
      root.append(stage);
      for (const [index, hit] of beats.entries()) {
        const disc = make('i', '', index + 1);
        face.append(disc);
        later(() => {
          disc.textContent = hit ? (boat ? '快' : tea ? '赞' : '中') : (boat ? '慢' : tea ? '差' : '失');
          disc.classList.add(hit ? 'good' : 'miss');
          track?.cue(scenes[kind][4], { hit });
          burst(root, hit);
        }, reduced() ? 0 : duration * (.18 + index * .155));
      }
      face.append(caption);
      later(() => {
        caption.textContent = (boat ? summary : hits + ' / 3') + '  ·  ' + show.amount;
        caption.className = delta > 0 ? 'good' : 'miss';
        note.textContent = show.who + '  ·  余额 ' + balance + ' 元';
        root.classList.toggle('drum-lose', delta < 0);
        track?.cue(delta > 0 ? 'coins' : 'coinsOut');
        burst(root, delta > 0);
      }, reduced() ? 0 : duration * .61);
    }

    function reveal() {
      const where = show.arcade || card ? show.who + ' · ' + show.where : show.where || '瓜拉湾';
      root = panel(show.type, '第 ' + show.round + ' 轮  /  ' + where, false, card);
      const length = duration - wait;
      if (length < 2000) root.classList.add('ink-fast');
      host.classList.add('has-comic');
      score(track, root, length / 1000);
      if (card) {
        const data = show.encounter;
        const detail = data.cargo ? '现有 ' + data.cargo.held + ' 份 · 现金 ' + data.balance + ' 元'
          : '当时现金  ' + data.before + ' → ' + data.balance + ' 元';
        headline(root, data.effect, data.story, streetLabel(card) + '  /  ' + detail);
        later(() => {
          track?.cue(streetCue(card));
          burst(root, !root.classList.contains('street-loss'));
        }, reduced() ? 0 : Math.min(650, length * .3));
      } else if (show.arcade) showArcade();
      else {
        const storm = show.type === 'monsoon';
        const plus = show.type === 'lantern';
        const amount = storm ? '夜市租金减半' : plus ? '夜市租金涨五成' :
          show.type === 'finish' ? show.who + '夺冠' :
          (show.type === 'sell' ? '收回  +' : show.type === 'buy' ? '成交价  ' : show.type === 'upgrade' ? '扩建费  ' : '') + show.amount;
        headline(root, amount, show.text, storm || plus ? show.amount : show.champion ? 'Agent · ' + show.champion : '');
      }
      const bar = make('div', 'ink-time');
      bar.style.animationDuration = (duration - wait) + 'ms';
      root.append(button('ink-exit', show.sticky ? '查看排名   Esc' : '跳过   Esc', skip), bar);
      host.append(root);
      if (!reduced()) later(() => {
        root.classList.add('ink-out');
        track?.cue('swoosh');
      }, length - (length < 2000 ? 230 : 470));
      if (show.sticky) later(skip, duration);
    }
    if (wait) later(reveal, wait);
    else reveal();
    return () => {
      timers.forEach(clearTimeout);
      track?.stop();
      host.classList.remove('has-comic');
      if (root && !reduced() && !root.classList.contains('ink-out')) {
        // An early skip also wipes away, without keeping the decision queue locked.
        root.inert = true;
        root.setAttribute('aria-hidden', 'true');
        root.classList.add('ink-fast', 'ink-out', 'ink-skip-out');
        document.body.append(root);
        setTimeout(() => root.remove(), 260);
      } else root?.remove();
    };
  }

  const dialog = document.getElementById('arcade');
  const prices = [-30, -30, 60, 100];
  const zones = [[.50, .30, 1350], [.67, .245, 1140], [.40, .21, 980]];
  const previewKinds = ['drum', 'boat', 'tea', 'encounter', ...Object.keys(previews)];
  const streetLabel = card => card.rare ? '稀有奇遇' : card.follow ? '奇遇后续' : '街头奇遇';
  const streetCue = card => card.cargo ? 'crate' : card.cash < 0 ? 'coinsOut' : card.id === 'wallet' ? 'paper' : 'coins';
  function previewEffect(card) {
    const special = {
      coins: '+10 ～ 45 元', thief: '最多丢 35 元', recover: '追回原款', float: '+12 ～ 36 元',
      monkey: '损失 1 份货', supply: '补齐 1 份货', wallet: '等候谢礼',
    };
    return special[card.id] || (card.cash > 0 ? '+' : '−') + Math.abs(card.cash) + ' 元';
  }
  const practiceSeed = { rng: 1499 };
  const stationList = kind => globalThis.CityWorld.tiles.flatMap((tile, i) =>
    tile.arcade === kind ? [String(i).padStart(2, '0') + ' ' + tile.name] : []).join('  /  ');

  // A separate human practice mode. It has no game, seat or settlement callback.
  function play({ signal } = {}) {
    if (signal?.aborted || dialog.open) return Promise.resolve();
    return new Promise(resolve => {
      let root, exit, strike, marks, meter, prompt, step, countdown, music;
      let phase, frame, beatTimer, target, position, deadline;
      const beats = [];
      function stopTimers() {
        clearTimeout(beatTimer);
        cancelAnimationFrame(frame);
      }
      function close() {
        stopTimers();
        music?.stop();
        window.removeEventListener('keydown', keys, true);
        signal?.removeEventListener('abort', close);
        dialog.oncancel = null;
        if (root && !reduced()) {
          root.inert = true;
          root.classList.add('ink-fast', 'ink-out', 'ink-skip-out');
          document.body.append(root);
          setTimeout(() => root.remove(), 260);
        }
        dialog.close();
        dialog.replaceChildren();
        resolve();
      }
      function keys(e) {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        e.stopImmediatePropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          if (!e.repeat) close();
        } else if ((phase === 'invite' || phase === 'playing') && (e.code === 'Space' || e.key === ' ')) {
          e.preventDefault();
          if (e.repeat) return;
          if (phase === 'invite') begin();
          else if (phase === 'playing') hit();
        }
      }
      let cardIndex = 0;
      function gallery(card) {
        headline(root, previewEffect(card), card.story,
          streetLabel(card) + '  /  普通商铺落地有 ' + CityGame.rules.encounterPct + '% 机会 · 预览不结算');
        const controls = make('div', 'street-controls');
        const pick = make('select', '');
        pick.setAttribute('aria-label', '选择奇遇');
        for (const [index, entry] of deck.entries()) {
          const option = make('option', '', String(index + 1).padStart(2, '0') + '  ' + entry.title);
          option.value = String(index);
          pick.append(option);
        }
        pick.selectedIndex = cardIndex;
        function showCard(n) {
          cardIndex = (n + deck.length) % deck.length;
          scene('encounter');
        }
        pick.onchange = () => showCard(pick.selectedIndex);
        controls.append(button('', '‹ 上一张', () => showCard(cardIndex - 1)), pick,
          button('', '下一张 ›', () => showCard(cardIndex + 1)));
        root.append(controls);
        music?.cue(streetCue(card));
        controls.lastChild.focus({ preventScroll: true });
      }
      function scene(kind, keepQuestion = false) {
        // A camera change should preserve the displayed problem, choice and score.
        const saved = keepQuestion && root?.querySelector('.puzzle-area');
        if (saved && !reduced()) saved.replaceWith(saved.cloneNode(true));
        stopTimers();
        phase = kind === 'drum' ? 'invite' : 'preview';
        beats.length = 0;
        music?.stop();
        music = globalThis.CityAudio?.scene();
        const location = stationList(kind);
        const card = kind === 'encounter' ? deck[cardIndex] : null;
        const badge = card ? '奇遇图鉴   /   ' + String(cardIndex + 1).padStart(2, '0') + '  ·  ' + deck.length :
          location || '漫画预览  /  不计入对局';
        root = panel(kind, badge, true, card);
        const last = dialog.querySelector('.comic:not(.old-take)');
        if (last && !reduced()) {
          last.inert = true;
          last.classList.add('old-take');
          setTimeout(() => last.remove(), 570);
        } else last?.remove();
        dialog.append(root);
        score(music, root, 6.4);
        exit = button('ink-exit', '返回棋盘   Esc', close);
        const nav = make('nav', 'ink-nav');
        nav.setAttribute('aria-label', '选择练习或预览');
        for (const key of previewKinds) {
          const title = key === 'encounter' ? '奇遇图鉴' : globalThis.CityGame.arcades[key] || previews[key][0];
          const item = button('', title, () => scene(key));
          item.setAttribute('aria-pressed', String(key === kind));
          nav.append(item);
        }
        root.append(nav, exit);
        if (card) return gallery(card);
        root.append(button('ink-change', '换个分镜  ↻', () => scene(kind, true)));
        if (saved) {
          root.append(saved);
          root.querySelector('.ink-change').focus({ preventScroll: true });
          return;
        }
        if (kind === 'boat' || kind === 'tea') {
          practicePuzzle(kind);
          return;
        }
        sound(scenes[kind][4], { hit: true });
        if (kind !== 'drum') {
          const [, amount, copy] = previews[kind];
          headline(root, amount, copy, '漫画预览 · 示例金额');
          exit.focus({ preventScroll: true });
          return;
        }
        const intro = make('div', 'drum-intro');
        const info = make('p', '', '白针进入金色区时，按空格或点「击鼓」');
        const prizes = make('div', 'drum-prizes');
        for (const [i, label] of [[3, '全中'], [2, '中两次'], [0, '不足两次']]) {
          const prize = make('span', '', label);
          prize.append(make('b', '', (prices[i] > 0 ? '+' : '−') + Math.abs(prices[i]) + ' 元'));
          prizes.append(prize);
        }
        const start = button('ink-action', '开始练习', begin);
        start.append(make('kbd', '', '空格'));
        countdown = make('small', '', '练习不扣钱 · 正式比赛由 Agent 出招');
        intro.append(info, prizes, start, countdown);
        root.append(intro);
        start.focus({ preventScroll: true });
      }
      function practicePuzzle(kind) {
        const engine = globalThis.CityGame;
        const puzzle = { kind, ...engine.arcadePuzzle(kind, practiceSeed) };
        const boat = kind === 'boat';
        const area = make('div', 'puzzle-area');
        area.append(make('p', '', boat ? '三段水流，各要几桨？' : '三位客人，哪种茶奶比例最受欢迎？'));
        const clues = make('div', 'puzzle-clues');
        const values = boat ? puzzle.challenge.current : puzzle.challenge.orders;
        for (const [i, value] of values.entries()) {
          const cell = make('span', '', boat ? ['起步', '中段', '冲线'][i] : '客人 ' + (i + 1));
          cell.append(make('b', '', boat ? value + ' 桨' : '茶 ' + value[0] + '  奶 ' + value[1]));
          clues.append(cell);
        }
        const options = make('div', 'puzzle-actions');
        const feedback = make('small', '', boat ? '六桨分三段，多划不能抵少划。全对 +65，少一桨 +10，少两桨或更多 −25。' :
          '选一个配方，满足至少两位客人 +50，否则 −20。');
        feedback.setAttribute('aria-live', 'polite');
        for (const [key, plan] of Object.entries(puzzle.plans)) {
          const choose = button('', plan.label, () => {
            const result = engine.scoreArcade(puzzle, key);
            for (const option of options.children) option.disabled = true;
            choose.classList.add('chosen');
            result.beats.forEach((ok, i) => clues.children[i].classList.add(ok ? 'matched' : 'wrong'));
            const good = result.delta > 0;
            feedback.textContent = result.summary + '  ·  练习成绩 ' + (good ? '+' : '') + result.delta + ' 元  ·  不计入对局';
            burst(root, good);
            music?.cue(scenes[kind][4], { hit: good });
            music?.cue(good ? 'coins' : 'coinsOut');
            const retry = button('puzzle-retry', '再来一局', () => scene(kind));
            area.append(retry);
            retry.focus({ preventScroll: true });
          });
          choose.append(make('b', '', boat ? plan.strokes.join(' · ') : plan.mix.join('∶')));
          options.append(choose);
        }
        area.append(clues, options, feedback);
        root.append(area);
        options.firstChild.focus({ preventScroll: true });
      }
      function begin() {
        if (phase !== 'invite') return;
        stopTimers();
        root.querySelector('.drum-intro').remove();
        root.querySelector('.ink-nav')?.remove();
        root.querySelector('.ink-change')?.remove();
        music?.stop();
        music = globalThis.CityAudio?.scene();
        score(music, root, 8.5);
        root.classList.add('drumming');
        exit.textContent = '结束练习   Esc';
        const controls = make('div', 'drum-console');
        marks = make('div', 'drum-score');
        for (const n of [1, 2, 3]) marks.append(make('i', '', n));
        step = make('b', '');
        marks.append(step);
        prompt = make('p', 'drum-prompt', '瞄准金色区！');
        prompt.setAttribute('role', 'status');
        meter = make('div', 'drum-meter');
        meter.append(make('div', 'drum-zone'), make('div', 'drum-needle'));
        strike = button('ink-action', '击鼓', () => hit());
        strike.append(make('kbd', '', '空格'));
        countdown = make('div', 'drum-clock');
        controls.append(marks, prompt, meter, countdown, strike, make('small', '', '三鼓中两次就赢 · 超时算未中'));
        root.append(controls);
        strike.focus({ preventScroll: true });
        nextBeat();
      }
      function nextBeat() {
        phase = 'playing';
        const n = beats.length;
        step.textContent = '第 ' + (n + 1) + ' 鼓  /  共 3 鼓';
        prompt.textContent = ['瞄准金色区！', '加速！看准再敲！', '最后一鼓！'][n];
        prompt.className = 'drum-prompt';
        marks.children[n].className = 'due';
        const [center, width, travel] = zones[n];
        target = { center, width };
        meter.style.setProperty('--zone', (center - width / 2) * 100 + '%');
        meter.style.setProperty('--width', width * 100 + '%');
        const start = performance.now();
        deadline = start + travel * 2 + 480;
        function update() {
          const elapsed = performance.now() - start;
          if (elapsed >= deadline - start) return hit(true);
          position = Math.max(0, 1 - Math.abs(1 - Math.max(0, elapsed - 260) / travel));
          meter.style.setProperty('--position', position * 100 + '%');
          countdown.style.transform = 'scaleX(' + (1 - elapsed / (deadline - start)) + ')';
          frame = requestAnimationFrame(update);
        }
        update();
        // The timeout also advances a hidden tab, without relying on animation frames.
        beatTimer = setTimeout(() => hit(true), deadline - start);
      }
      function hit(timeout = false) {
        if (phase !== 'playing') return;
        phase = 'feedback';
        stopTimers();
        timeout ||= performance.now() >= deadline;
        const offset = Math.abs(position - target.center);
        const good = !timeout && offset <= target.width / 2;
        beats.push(good);
        const status = good ? 'good' : 'miss';
        prompt.className = 'drum-prompt ' + status;
        prompt.textContent = timeout ? '超时！' : good ? offset <= target.width / 6 ? '正中鼓心！' : '命中！' : '打偏了！';
        const mark = marks.children[beats.length - 1];
        mark.className = status;
        mark.textContent = good ? '✓' : '×';
        sound('festivalDrum', { hit: good });
        burst(root, good);
        beatTimer = setTimeout(beats.length === 3 ? result : nextBeat, 570);
      }
      function result() {
        stopTimers();
        phase = 'result';
        const count = beats.filter(Boolean).length;
        const delta = prices[count];
        const won = delta > 0;
        root.querySelector('.drum-console').remove();
        root.classList.remove('drumming');
        root.classList.add(won ? 'drum-win' : 'drum-lose');
        const title = root.querySelector('.ink-title');
        const words = count === 3 ? ['三击', '全中'] : won ? ['挑战', '成功'] : ['惜败', '收场'];
        title.setAttribute('aria-label', words.join(''));
        [...title.children].forEach((row, i) => row.dataset.ink = row.textContent = words[i]);
        const box = make('div', 'drum-result');
        box.setAttribute('role', 'status');
        box.append(make('strong', '', (won ? '+' : '−') + Math.abs(delta) + ' 元'),
          make('p', '', '命中 ' + count + ' / 3  ·  练习成绩，商号余额不变'));
        exit.textContent = '返回棋盘   Esc';
        const again = button('ink-action', '再练一次', () => scene('drum'));
        box.append(again);
        root.append(box);
        again.focus({ preventScroll: true });
        burst(root, won);
        sound(won ? 'coins' : 'coinsOut');
      }

      dialog.oncancel = e => { e.preventDefault(); close(); };
      signal?.addEventListener('abort', close, { once: true });
      window.addEventListener('keydown', keys, true);
      dialog.showModal();
      scene('drum');
    });
  }
  globalThis.CityComic = { cutIn, play };
})();
