(() => {
  'use strict';

  // Hand-authored pixel sprites. One character is one pixel; `G` and `T` take a merchant's
  // own dark and light colours so every piece keeps its silhouette in any palette.
  const palette = {
    k: '#1b1a2b', w: '#f6e7bf', W: '#fffaf0', b: '#7a5232', B: '#4a311f', l: '#b98a55',
    y: '#e8a83a', Y: '#ffd56b', r: '#b8433a', R: '#7c2630', n: '#2f4f8f', N: '#1d2f5c',
    c: '#2f9a96', C: '#8fd6cc', g: '#4f8a4a', s: '#c9a46a', S: '#8f6f45', p: '#3a2a22',
    e: '#6f7680', E: '#b7bcc4', o: '#e2733a', m: '#6a2040', h: '#5a3522', v: '#8fc2e6',
  };

  const art = {
    // Goods
    kopi: [
      '...w..w....',
      '....w..w...',
      '...w..w....',
      '..kkkkkkk..',
      '..kWWWWWkkk',
      '..khhhhhk.k',
      '..kWWWWWkkk',
      '..kWWWWWk..',
      '...kWWWk...',
      '.kkkkkkkkk.',
      '..kkkkkkk..',
    ],
    batik: [
      'kkkkkkkkkkk',
      'knWnnnnWnnk',
      'kWnWnnWnWnk',
      'knWnnnnWnnk',
      'knnnWnnnnWk',
      'knnWnWnnWnk',
      'knnnWnnnnWk',
      'kNNNNNNNNNk',
      'kkkkkkkkkkk',
      '.kNNNNNNNk.',
      '..kkkkkkk..',
    ],
    songket: [
      'kkkkkkkkkkk',
      'kmmmmYmmmmk',
      'kmmmYmYmmmk',
      'kmmYmmmYmmk',
      'kmYmmYmmYmk',
      'kmmYmmmYmmk',
      'kmmmYmYmmmk',
      'kmmmmYmmmmk',
      'kYYYYYYYYYk',
      'kkkkkkkkkkk',
      '...........',
    ],
    rattan: [
      '...kkkkk...',
      '..kl...lk..',
      '..k.....k..',
      'kkkkkkkkkkk',
      'klbllbllblk',
      'kblbblbblbk',
      'klbllbllblk',
      '.kblbblbbk.',
      '.klbllbllk.',
      '..kkkkkkk..',
      '...........',
    ],
    food: [
      '.........k.',
      '.......kokk',
      '......kok..',
      '....kkok...',
      '...kokk....',
      '..kok.k.k..',
      '.kkk.kokok.',
      'kgggggggggk',
      'kgGgggggggk',
      '.kgggggggk.',
      '..kkkkkkk..',
    ],
    pepper: [
      '...kkkkk...',
      '....ksk....',
      '...kssskk..',
      '..ksssssk..',
      '.kssSsSssk.',
      '.ksSpSpSsk.',
      '.kssspsssk.',
      '.kSsssssSk.',
      '..kkkkkkkpk',
      '.........kp',
      '...........',
    ],
    kuih: [
      '...........',
      '.kkkkkkkkk.',
      '.krrrrrrrk.',
      '.kYYYYYYYk.',
      '.krrrrrrrk.',
      '.kYYYYYYYk.',
      '.kgggggggk.',
      '.kkkkkkkkk.',
      'kwwwwwwwwwk',
      '.kkkkkkkkk.',
      '...........',
    ],
    tin: [
      '...........',
      '...kkkkk...',
      '..kEEEEEk..',
      '..keeeeek..',
      '.kkkkkkkkk.',
      'kEEEEkEEEEk',
      'keeeekeeeek',
      'kkkkkkkkkkk',
      '...........',
      '...........',
      '...........',
    ],
    // Merchant pieces (12 × 14)
    human: [
      '.....k......',
      '.....kk.....',
      '.....kTk....',
      '.....kTTk...',
      '.....kTTTk..',
      '.....kTTTTk.',
      '.....kkkkkk.',
      '.....k......',
      'kkkkkkkkkkkk',
      'kGGGGGGGGGGk',
      '.kGGwGGwGGk.',
      '..kGGGGGGk..',
      '...kkkkkk...',
      '............',
    ],
    dwarf: [
      '....kkkk....',
      '...kTTTTk...',
      '..kkkkkkkk..',
      '.kGGGGGGGGk.',
      'kkkkkkkkkkkk',
      'kTkTTTTTTkTk',
      'kTkTkkkkTkTk',
      'kTkTkwwkTkTk',
      'kTkTkwwkTkTk',
      'kkkkkkkkkkkk',
      'kGkGGkkGGkGk',
      'kGkG.kk.GkGk',
      'kkkk.kk.kkkk',
      '............',
    ],
    elf: [
      'kkkkkkkkkkkk',
      'kBBBBBBBBBBk',
      'kkkkkkkkkkkk',
      '.kTGTTTTGTk.',
      '.kGTGTTGTGk.',
      '.kTGTTTTGTk.',
      '.kTTTGGTTTk.',
      '.kTTGTTGTTk.',
      '.kTTTGGTTTk.',
      '.kGTGTTGTGk.',
      '.kTGTTTTGTk.',
      '.kGkGkkGkGk.',
      '.k.k.kk.k.k.',
      '............',
    ],
    seat4: [
      '....kkkkk...',
      '...kyyyyyk..',
      '..kkkkkkkkk.',
      '.kGGGGGkTTk.',
      'kGGGwkGkTTTk',
      'kGGGGGGkkTTk',
      'kGGGGGGk.kTk',
      '.kGGGGGk..kk',
      '.kTGGGGk....',
      '.kTTGGGk....',
      '..kTTGGk....',
      '..kGGGGk....',
      '...kkkk.....',
      '............',
    ],
    seat5: [
      'kkkkkkkkkkkk',
      'kTTGGTTGGTTk',
      'kTTGGTTGGTTk',
      'kkTkkTkkTkkk',
      '.kk.kk.kk.k.',
      '.kk......kk.',
      '.kk..YY..kk.',
      '.kk.kYYk.kk.',
      'kkkkkkkkkkkk',
      'kGGGGGGGGGGk',
      'kGwGGGGGGwGk',
      'kGGGGGGGGGGk',
      'kkkkkkkkkkkk',
      '............',
    ],
    seat6: [
      '...kkkkkk...',
      '...k....k...',
      'kkkkkkkkkkkk',
      'kTTTTTTTTTTk',
      'kTkkkkkkkkTk',
      'kTkGGGGGGkTk',
      'kTkGkGGkGkTk',
      'kTkGGkkGGkTk',
      'kTkGkGGkGkTk',
      'kTkGGGGGGkTk',
      'kTkkkkkkkkTk',
      'kTTTTTTTTTTk',
      'kkkkkkkkkkkk',
      '............',
    ],
    // Seats 7–20: each keeps a distinct silhouette so it reads even in grey.
    seat7: [ // anchor 锚
      '.....kk.....',
      '....kTTk....',
      '....kTTk....',
      '.....kk.....',
      '..kkkGGkkk..',
      '..kTTGGTTk..',
      '..kkkGGkkk..',
      '....kGGk....',
      '....kGGk....',
      'k...kGGk...k',
      'kGk.kGGk.kGk',
      '.kGGkGGkGGk.',
      '..kkGGGGkk..',
      '....kkkk....',
    ],
    seat8: [ // wau kite 风筝
      '.....kk.....',
      '....kTTk....',
      '...kTGGTk...',
      'kkkTGGGGTkkk',
      'kTTTGTTGTTTk',
      '.kkTGGGGTkk.',
      '...kTGGTk...',
      '..kTTGGTTk..',
      '.kTTkGGkTTk.',
      'kTTk.kk.kTTk',
      'kkk..kk..kkk',
      '.....kGk....',
      '......kGk...',
      '.......kk...',
    ],
    seat9: [ // fish 鱼
      '............',
      '....kkkkk...',
      '..kkTTTTTk.k',
      '.kTTGTTTTTkk',
      'kTkTTGTTTTGk',
      'kTTTTGTTTGGk',
      'kTTTTGTTTTGk',
      '.kTTGTTTTTkk',
      '..kkTTTTTk.k',
      '....kkkkk...',
      '....kGGk....',
      '..kkGGGGkk..',
      '..kGGGGGGk..',
      '..kkkkkkkk..',
    ],
    seat10: [ // durian 榴莲
      '.....kk.....',
      '..k.kGGk.k..',
      '.kGkGTTGkGk.',
      '..kTGTTGTk..',
      'kkGTTGGTTGkk',
      'kGTGTTTTGTGk',
      '.kTTGTTGTTk.',
      'kGTGTTTTGTGk',
      'kkGTTGGTTGkk',
      '..kTGTTGTk..',
      '.kGkGTTGkGk.',
      '..k.kGGk.k..',
      '.....kk.....',
      '............',
    ],
    seat11: [ // coconut palm 椰树
      '..kk....kk..',
      '.kTTk..kTTk.',
      'kTGGTkkTGGTk',
      '.kkGTTTTGkk.',
      '..kTTGGTTk..',
      '.kTGkGGkGTk.',
      'kTGk.kGk.kGk',
      '.kk..kGk..k.',
      '.....kGk....',
      '....kGk.....',
      '....kGk.....',
      '..kkkkkkkk..',
      '.kTTTTTTTTk.',
      '.kkkkkkkkkk.',
    ],
    seat12: [ // parasol 伞
      '.....kk.....',
      '...kkTTkk...',
      '..kTGTTGTk..',
      '.kTGGTTGGTk.',
      'kTGGGTTGGGTk',
      'kkkkkkkkkkkk',
      '.k..k..k..k.',
      '.....kk.....',
      '.....kk.....',
      '.....kk.....',
      '....kGGk....',
      '...kGTTGk...',
      '..kGGGGGGk..',
      '..kkkkkkkk..',
    ],
    seat13: [ // gasing top 陀螺
      '.....kk.....',
      '.....kk.....',
      '...kkkkkk...',
      '.kkTTTTTTkk.',
      'kTTGGGGGGTTk',
      'kGGTTTTTTGGk',
      'kTTGGGGGGTTk',
      '.kkTTTTTTkk.',
      '...kGGGGk...',
      '....kTTk....',
      '.....kk.....',
      '.....kk.....',
      '....k..k....',
      '............',
    ],
    seat14: [ // bell 铃
      '.....kk.....',
      '....kTTk....',
      '....kkkk....',
      '...kTTGGk...',
      '..kTTGGGGk..',
      '..kTGGGGGk..',
      '..kTGGGGGk..',
      '.kTGGGGGGGk.',
      '.kTGGGGGGGk.',
      'kkkkkkkkkkkk',
      'kTTTTTTTTTTk',
      'kkkkkTTkkkkk',
      '.....kTk....',
      '......k.....',
    ],
    seat15: [ // perahu sail 帆船
      '.....k......',
      '.....kk.....',
      '.....kTk....',
      '..k..kTTk...',
      '.kGk.kTTTk..',
      '.kGGkkTTTTk.',
      'kGGGGkTTTTTk',
      'kkkkkkkkkkkk',
      'kGGGGGGGGGGk',
      '.kGTGGGGTGk.',
      '..kGGGGGGk..',
      '...kkkkkk...',
      '..kTk..kTk..',
      '............',
    ],
    seat16: [ // star 星
      '.....kk.....',
      '.....kk.....',
      '....kTTk....',
      '....kTTk....',
      'kkkkkTTkkkkk',
      '.kTTTGGTTTk.',
      '..kTGGGGTk..',
      '...kTGGTk...',
      '..kTTkkTTk..',
      '..kTk..kTk..',
      '.kTk....kTk.',
      '.kk......kk.',
      '..kkkkkkkk..',
      '..kGGGGGGk..',
    ],
    seat17: [ // hibiscus 大红花
      '..kk....kk..',
      '.kGGk..kGGk.',
      '.kGGGkkGGGk.',
      '..kGGTTGGk..',
      'kkkGTYYTGkkk',
      'kGGTYkkYTGGk',
      'kGGTYkkYTGGk',
      'kkkGTYYTGkkk',
      '..kGGTTGGk..',
      '.kGGGkkGGGk.',
      '.kGGk..kGGk.',
      '..kk.kk.kk..',
      '.....kk.....',
      '............',
    ],
    seat18: [ // square-holed coin 方孔钱
      '...kkkkkk...',
      '..kGGGGGGk..',
      '.kGTTTTTTGk.',
      'kGTTTkkTTTGk',
      'kGTTk..kTTGk',
      'kGTTk..kTTGk',
      'kGTTTkkTTTGk',
      '.kGTTTTTTGk.',
      '..kGGGGGGk..',
      '...kkkkkk...',
      '....kGGk....',
      '..kkGGGGkk..',
      '..kGGGGGGk..',
      '..kkkkkkkk..',
    ],
    seat19: [ // tingkat tiffin 叠格饭盒
      '....kkkk....',
      '...k....k...',
      '..kkkkkkkk..',
      '..kTTTTTTk..',
      '..kGGGGGGk..',
      '.kkkkkkkkkk.',
      '..kTTTTTTk..',
      '..kGGGGGGk..',
      '.kkkkkkkkkk.',
      '..kTTTTTTk..',
      '..kGGGGGGk..',
      '.kkkkkkkkkk.',
      '..kGGGGGGk..',
      '..kkkkkkkk..',
    ],
    seat20: [ // terendak hat 斗笠
      '.....kk.....',
      '....kTTk....',
      '...kTGGTk...',
      '..kTTGGTTk..',
      '.kTTGTTGTTk.',
      'kkkkkkkkkkkk',
      '...kssssk...',
      '...kspspk...',
      '....kssk....',
      '..kkGGGGkk..',
      '.kGGTGGTGGk.',
      '.kGGTGGTGGk.',
      '.kGGGGGGGGk.',
      '.kkkkkkkkkk.',
    ],
    // Fallbacks for seats and goods a replaced dataset may introduce.
    pawn: [
      '....kkkk....',
      '...kTTTTk...',
      '..kTTGGTTk..',
      '..kTGGGGTk..',
      '..kTTGGTTk..',
      '...kTTTTk...',
      '....kGGk....',
      '...kGGGGk...',
      '...kGTTGk...',
      '..kGGGGGGk..',
      '.kGGTTTTGGk.',
      'kGGGGGGGGGGk',
      'kkkkkkkkkkkk',
      '............',
    ],
    crate: [
      '...........',
      '.kkkkkkkkk.',
      '.klllllllk.',
      '.kbkkkkkbk.',
      '.klklllklk.',
      '.klllkllk..',
      '.klklllklk.',
      '.kbkkkkkbk.',
      '.klllllllk.',
      '.kkkkkkkkk.',
      '...........',
    ],
    // Event icons (16 × 16)
    monsoon: [
      '....kkkk........',
      '..kkEEEEkk.kk...',
      '.kEEEEEEEEkEEk..',
      'kEEEeEEEEEEEEEk.',
      'kEeeeeEEEEEeeEEk',
      'keeeeeeeeeeeeeek',
      '.kkkkkkkkkkkkkk.',
      '...v...v...v....',
      '..v...v...v...v.',
      '.v...v...v...v..',
      'v...v...v...v...',
      '...v...v...v....',
      '..v...v...v...v.',
      '.v...v...v...v..',
      '.....kkkkkk.....',
      '....krrrrrrk....',
    ],
    lantern: [
      '.......k........',
      '.......k........',
      '.....kkkkk......',
      '....kyyyyyk.....',
      '...kroooookr....',
      '..krooYYooork...',
      '..kroYYYYYork...',
      '..kroYYYYYork...',
      '..krooYYooork...',
      '...kroooookr....',
      '....kyyyyyk.....',
      '.....kkkkk......',
      '......kyk.......',
      '......kyk.......',
      '.....kykyk......',
      '................',
    ],
    ship: [
      '.......k........',
      '.......kk.......',
      '.......kWk......',
      '.......kWWk.....',
      '.......kWWWk....',
      '.......kWWWWk...',
      '.......kkkkkkk..',
      '..kk...k........',
      '.kssk.kssk.kssk.',
      '.kSsk.kSsk.kSsk.',
      'kkkkkkkkkkkkkkkk',
      'kbbbbbbbbbbbbbbk',
      '.kbBbbbbbbbbBbk.',
      '..kbbbbbbbbbbk..',
      'cc.kkkkkkkkkk.cc',
      '.cccc......cccc.',
    ],
    ledger: [
      '..kkkkkkkkkkkk..',
      '.kwwwwwkkwwwwwk.',
      'kwwwwwwkkwwwwwwk',
      'kwkkkwwkkwkkkwwk',
      'kwwwwwwkkwwwwwwk',
      'kwkkkkwkkwkkkkwk',
      'kwwwwwwkkwwrrrwk',
      'kwkkkwwkkwrRRrwk',
      'kwwwwwwkkwrRRrwk',
      'kwkkkkwkkwwrrwwk',
      'kwwwwwwkkwwwwwwk',
      'kkkkkkkkkkkkkkkk',
      '.kbbbbbbbbbbbbk.',
      '..kkkkkkkkkkkk..',
      '................',
      '................',
    ],
    broken: [
      '................',
      '....kkkkkkkk....',
      '...kYYYYkYYYk...',
      '..kYyyyk.kyyYk..',
      '..kYykk...kyYk..',
      '..kYk.......kk..',
      '..kk....kk......',
      '.......kYYk.....',
      '..kk..kYyyYk....',
      '..kYkkYyyyyYk...',
      '...kYyyyyyyk....',
      '....kkkkkkk.....',
      '................',
      '................',
      '................',
      '................',
    ],
  };

  const cache = new Map();

  // Unknown merchant ids fall back to a generic pawn; unknown goods to a crate.
  function resolve(name, colors) {
    if (art[name]) return name;
    if (typeof name !== 'string') return null;
    if (colors && colors.G) return 'pawn';
    return 'crate';
  }

  function render(name, colors = {}) {
    name = resolve(name, colors);
    const rows = art[name];
    if (!rows) return null;
    const key = name + '|' + (colors.G || '') + '|' + (colors.T || '');
    if (cache.has(key)) return cache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = rows[0].length;
    canvas.height = rows.length;
    const context = canvas.getContext('2d');
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const char = row[x];
        const color = char === 'G' ? colors.G : char === 'T' ? colors.T : palette[char];
        if (!color) continue;
        context.fillStyle = color;
        context.fillRect(x, y, 1, 1);
      }
    });
    cache.set(key, canvas);
    return canvas;
  }

  // A scaled PNG for HTML <img>, so the browser never smooths a sprite.
  function dataUrl(name, colors, scale = 2) {
    const key = 'url|' + name + '|' + (colors?.G || '') + '|' + (colors?.T || '') + '|' + scale;
    if (cache.has(key)) return cache.get(key);
    const source = render(name, colors);
    if (!source) return '';
    const canvas = document.createElement('canvas');
    canvas.width = source.width * scale;
    canvas.height = source.height * scale;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = false;
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    cache.set(key, url);
    return url;
  }

  function icon(name, colors, label, scale = 2) {
    const image = document.createElement('img');
    image.className = 'sprite sprite-' + name;
    image.src = dataUrl(name, colors, scale);
    const rows = art[resolve(name, colors)] || art.crate;
    image.width = rows[0].length * scale;
    image.height = rows.length * scale;
    image.alt = label || '';
    if (!label) image.setAttribute('aria-hidden', 'true');
    return image;
  }

  // G = dark body colour, T = light trim. Twenty hues spaced so neighbours in the
  // roster never share a family; each seat also has its own silhouette above.
  const seatColors = {
    human: { G: '#17616a', T: '#b8edf1' },
    dwarf: { G: '#794b1e', T: '#ffe099' },
    elf: { G: '#2f4f8f', T: '#c9d8fa' },
    seat4: { G: '#963d32', T: '#ffc1ab' },
    seat5: { G: '#28623d', T: '#c5edac' },
    seat6: { G: '#873761', T: '#ffcbe0' },
    seat7: { G: '#1f3a5f', T: '#f2c14e' },
    seat8: { G: '#c2571a', T: '#ffe3b3' },
    seat9: { G: '#0f7c8c', T: '#ffd6a0' },
    seat10: { G: '#5b6b1f', T: '#e6f08a' },
    seat11: { G: '#3d2a6b', T: '#d9c8ff' },
    seat12: { G: '#b0263c', T: '#ffe08a' },
    seat13: { G: '#2e2e38', T: '#f0f0f0' },
    seat14: { G: '#8a6d00', T: '#fff3a6' },
    seat15: { G: '#1d5fa8', T: '#ffffff' },
    seat16: { G: '#a33f8a', T: '#fff0a0' },
    seat17: { G: '#d23d6c', T: '#ffd1df' },
    seat18: { G: '#3c6e5a', T: '#f7d679' },
    seat19: { G: '#6a4a3a', T: '#b9e3ff' },
    seat20: { G: '#4a7d9c', T: '#fff5d6' },
  };

  // Seats a replaced dataset adds beyond these get a stable colour from their id.
  function colorFor(id) {
    let hash = 0;
    for (const c of String(id)) hash = Math.imul(hash ^ c.codePointAt(0), 16777619) >>> 0;
    const hue = hash % 360;
    return { G: hslHex(hue, 0.55, 0.3), T: hslHex((hue + 40) % 360, 0.85, 0.82) };
  }

  function hslHex(h, s, l) {
    const f = n => {
      const k = (n + h / 30) % 12;
      const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(value * 255).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }
  const traderColors = new Proxy(seatColors, {
    get(target, key) {
      if (typeof key !== 'string' || key in target) return target[key];
      if (key === 'toJSON' || key === 'then') return undefined;
      target[key] = colorFor(key);
      return target[key];
    },
  });

  globalThis.CitySprites = { palette, art, render, dataUrl, icon, traderColors, colorFor };
})();
