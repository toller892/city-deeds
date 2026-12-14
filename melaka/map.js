// Melaka is a self-contained route. Nothing here mutates the original 64 stops.
(() => {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const base = node ? require('../world.js') : globalThis.CityWorld;
  const engine = node ? require('../engine.js') : globalThis.CityGame;
  const store = (name, good, price, rent, facade) => ({
    type: 'property',
    name,
    good,
    price,
    rent,
    facade,
    group: base.goods[good].district,
    district: base.goods[good].district,
  });
  const play = (name, arcade, dock = false) => ({ name, type: 'rest', arcade, dock });
  const notice = (name) => ({ name, type: 'event' });
  const tiles = [
    { type: 'start', name: '海峡渡口', dock: true },
    store('榕城号', 'rattan', 130, 37, 'east4'),
    store('南洋栈', 'kopi', 145, 42, 'east3'),
    notice('海峡来信'),
    store('蓝花坊', 'batik', 175, 52, 'east2'),
    play('骑楼鼓场', 'drum'),
    store('金香铺', 'kuih', 150, 45, 'east1'),
    { type: 'fee', name: '港务署' },
    play('河畔码头', 'boat', true),
    store('海峡行', 'songket', 195, 56, 'east0'),
    notice('风向台'),
    play('桥头茶座', 'tea'),
    notice('商船告示'),
    { type: 'fee', name: '雨沟维修站', drain: true },
    notice('桥西布告'),
    store('红屋香栈', 'pepper', 191, 55, 'west0'),
    { type: 'dock', name: '钟楼码头', dock: true },
    play('红屋广场', 'drum'),
    store('锡器馆', 'tin', 180, 54, 'west1'),
    store('夜市食坊', 'food', 205, 63, 'west2'),
    store('沙嗲小馆', 'food', 214, 66, 'west3'),
    play('舢板渡头', 'boat', true),
  ];
  // A mark is picked up only on landing. The next eligible dock must come AFTER
  // the last required landing. Bound the walk even if a future map is malformed.
  function orderSpan(route, origin, needs) {
    const remaining = { ...needs };
    const limit = route.length * (Math.max(...Object.values(needs)) + 1);
    for (let d = 1; d <= limit; d++) {
      const t = route[(origin + d) % route.length];
      if (t.dock && !Object.keys(remaining).length) return d;
      if (remaining[t.good] && --remaining[t.good] === 0) delete remaining[t.good];
    }
    throw Error('货单缺少供货点或码头');
  }
  const world = {
    ...base,
    tiles,
    orderSpan,
    subtitle: '马六甲河畔',
    rules: [
      '22 格河畔环线，东岸过桥到红屋，再乘渡船回起点。每家每轮掷两颗骰子，最多 16 轮。',
      ...base.rules.slice(1, 3),
      '经过任一码头可交付船期货单，每圈回到海峡渡口另领 110 元。',
      ...base.rules.slice(6),
    ],
  };
  const game = engine.forWorld(world);
  if (node) module.exports = { world, game };
  else {
    globalThis.CityWorld = world;
    globalThis.CityGame = game;
  }
})();
