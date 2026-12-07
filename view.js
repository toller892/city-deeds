(() => {
  'use strict';

  const guilds = {
    human: { mark: '青', color: '#086e80', tint: '#ddf4f5' },
    dwarf: { mark: '金', color: '#96550b', tint: '#fff0cd' },
    elf: { mark: '紫', color: '#68428c', tint: '#f0e4ff' },
  };
  const sprites = {
    human: {
      palette: { o: '#123749', h: '#a5f8ff', m: '#32c9df', s: '#148097', f: '#ffd4a4' },
      // A sailor's brimmed cap and jacket.
      rows: [
        '....oooo....',
        '...ohhhho...',
        '..ohhmmmo...',
        '..oooooooo..',
        '...ofofoo...',
        '...offfo....',
        '....oooo....',
        '...ohhmmo...',
        '..ohmmmmso..',
        '..ohmmmmso..',
        '...oooooo...',
        '...oo..oo...',
      ],
    },
    dwarf: {
      palette: { o: '#512d1c', h: '#ffe282', m: '#ffb638', s: '#b66b18', f: '#ffcd9e' },
      // Horned helmet, square beard and broad boots.
      rows: [
        '..oo....oo..',
        '..oho..oho..',
        '...ohhhho...',
        '..ohmmmmoo..',
        '..oooooooo..',
        '..ofoffofo..',
        '...ohhhho...',
        '..ohhmmhho..',
        '.ohhmmmmsso.',
        '.ommmmmmsso.',
        '..oooooooo..',
        '..ooo..ooo..',
      ],
    },
    elf: {
      palette: { o: '#30224e', h: '#edd2ff', m: '#b47bef', s: '#744cb0', f: '#ffcfbf' },
      // Pointed hood and ears above a flared cloak.
      rows: [
        '.....oo.....',
        '....ohho....',
        '...ohhmmo...',
        '.oohmmmmooo.',
        '..ofmomofo..',
        '...offffo...',
        '....oooo....',
        '...ohmmo....',
        '...ohmsso...',
        '..ohmmmsso..',
        '.ohmmmmmso..',
        '.oooooooooo.',
      ],
    },
  };
  const districts = ['海蓝街区', '琥珀街区', '朱砂街区', '青竹街区'];
  const types = { start: '出港', event: '港讯', fee: '缴费', rest: '休整' };
  const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  const money = new Intl.NumberFormat('zh-CN');
  const byId = id => document.getElementById(id);
  const number = n => String(n).padStart(2, '0');

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function colors(node, id) {
    const guild = guilds[id];
    if (guild) {
      node.style.setProperty('--guild', guild.color);
      node.style.setProperty('--tint', guild.tint);
    }
    return node;
  }

  function makePiece(player) {
    const piece = colors(element('span', 'piece'), player.id);
    piece.dataset.player = player.id;
    piece.setAttribute('role', 'img');
    const canvas = element('canvas', 'piece-sprite');
    const { palette, rows } = sprites[player.id];
    canvas.width = rows[0].length;
    canvas.height = rows.length;
    canvas.setAttribute('aria-hidden', 'true');
    const context = canvas.getContext('2d');
    if (context) {
      rows.forEach((row, y) => {
        Array.from(row).forEach((pixel, x) => {
          if (!palette[pixel]) return;
          context.fillStyle = palette[pixel];
          context.fillRect(x, y, 1, 1);
        });
      });
    }
    piece.append(canvas);
    return piece;
  }

  // Paint the isometric harbour at sprite resolution for crisp pixel scaling.
  function drawHarbour(root) {
    const scene = element('canvas', 'harbour-sprite');
    scene.width = 150;
    scene.height = 57;
    const context = scene.getContext('2d');
    context.scale(0.25, 0.25);
    function face(points, fill) {
      const projected = points.map(([x, y, z = 0]) => [291 + 18 * (x - y), 12 + 7 * (x + y) - 13 * z]);
      context.beginPath();
      context.moveTo(...projected[0]);
      projected.slice(1).forEach(([x, y]) => context.lineTo(x, y));
      context.closePath();
      context.fillStyle = fill;
      context.fill();
    }
    function plane(x, y, w, d, z, fill) {
      face([[x,y,z], [x+w,y,z], [x+w,y+d,z], [x,y+d,z]], fill);
    }
    function block(x, y, w, d, base, height, palette) {
      const top = base + height;
      plane(x,y,w,d,top,palette[0]);
      face([[x+w,y,top],[x+w,y+d,top],[x+w,y+d,base],[x+w,y,base]],palette[1]);
      face([[x,y+d,top],[x+w,y+d,top],[x+w,y+d,base],[x,y+d,base]],palette[2]);
    }
    function house(x, y, w, d, h, roof, roofLight) {
      const base = 0.6, top = base + h;
      plane(x+0.25,y+0.15,w,d,base,'#98a490');
      block(x,y,w,d,base,h,['#f5e9c5','#abac91','#eee3bd']);
      const ridge = y + d / 2, peak = top + 0.85;
      face([[x,y,top],[x+w,y,top],[x+w,ridge,peak],[x,ridge,peak]],roof);
      face([[x,ridge,peak],[x+w,ridge,peak],[x+w,y+d,top],[x,y+d,top]],roofLight);
      face([[x+w,y,top],[x+w,ridge,peak],[x+w,y+d,top]],'#d7c7a0');
      for (let i = 0.32; i < w-0.25; i += 0.72) {
        face([[x+i,y+d,top-0.26],[x+i+0.28,y+d,top-0.26],[x+i+0.28,y+d,top-0.78],[x+i,y+d,top-0.78]],'#4c6560');
      }
    }
    function tree(x,y) {
      block(x,y,0.16,0.16,0.6,0.7,['#7d7656','#716548','#8f8062']);
      const apex = [x+0.08,y+0.08,3];
      face([[x-0.58,y+0.62,1.1],[x+0.64,y+0.62,1.1],apex],'#517f67');
      face([[x+0.64,y+0.62,1.1],[x+0.64,y-0.52,1.1],apex],'#345d54');
    }
    function quay(x, y, w, d) {
      plane(x+0.35,y+0.25,w+0.17,d+0.17,0,'#8eb8ad');
      block(x,y,w,d,0,0.6,['#d6d3ad','#82968a','#96a38b']);
    }
    function skiff(x,y) {
      const hull = [[x-0.6,y+0.28],[x,y],[x+2,y],[x+2.38,y+0.26],[x+1.95,y+0.65],[x,y+0.65]];
      face(hull,'#4c766f');
      face(hull.map(([u,v])=>[u,v,0.23]),'#fbf0d1');
      block(x+0.5,y+0.11,0.84,0.35,0.23,0.28,['#bd7753','#875f4c','#e2c2a1']);
    }
    // Short pixel lines mark the water around the quays.
    for (let i=0; i<34; i++) {
      const x = (i*7 % 23)-2, y = (i*11 % 19)-2;
      plane(x,y,0.8+(i%4)*0.3,0.14,0,'#7cc1da');
    }
    const land = [[-1,1,10,7],[10,0,6.8,5.2],[3,9.7,10.7,4.1]];
    land.forEach(args=>quay(...args));
    plane(-0.7,4.25,9.4,0.55,0.61,'#f6eccb');
    plane(4.55,1.2,0.65,6.4,0.61,'#f6eccb');
    plane(10.3,2.85,6.2,0.45,0.61,'#f2e6c6');
    plane(3.3,11.5,10,0.46,0.61,'#f5e9c9');
    block(7.4,7.7,1.1,3.35,0,0.63,['#b39770','#7f7962','#a18a69']);
    block(8.8,2,1.4,0.95,0,0.63,['#b39770','#7f7962','#a18a69']);
    block(13.7,11.75,2.45,0.65,0,0.45,['#b39770','#7f7962','#a18a69']);
    const objects = [];
    function place(x,y,draw) { objects.push({depth:x+y, draw}); }
    const roofs = [
      [0,2.2,3.15,1.5,1.5,'#9e624a','#c58563'],
      [5.55,1.7,2.5,1.7,2.1,'#567977','#78938a'],
      [0.1,5.55,3.3,1.7,1.35,'#a5694f','#d49871'],
      [5.65,5.2,2.55,1.8,1.65,'#8f604d','#c18365'],
      [10.7,1.25,2.3,1.25,1.35,'#536e6d','#79938a'],
      [13.7,3.5,2.15,1.25,1.25,'#9f7155','#c2976b'],
      [4.25,10.25,2.45,1.05,1.2,'#906b56','#bf9271'],
      [8.55,10.15,2.45,1.1,1.35,'#526d6a','#7c9690'],
      [6.35,12.15,2.65,1.2,1.25,'#a16249','#c88762'],
    ];
    roofs.forEach(args=>place(args[0]+args[2]/2,args[1]+args[3]/2,()=>house(...args)));
    [[-0.3,5],[3.9,2.9],[3.9,6.25],[8.25,4.5],[11.15,4.3],[12,4.5],[15.9,1.3],[11.65,12.6],[12.55,12.75],[4,12.45]].forEach(([x,y])=>place(x,y,()=>tree(x,y)));
    place(14.25,1.65,()=>{
      const palette = ['#f6eacd','#b3b29b','#e8ddbc'];
      block(14,1.1,1.15,1.15,0.6,0.35,palette);
      block(14.22,1.32,0.72,0.72,0.95,2.5,palette);
      block(14.19,1.29,0.78,0.78,2.45,0.55,['#c18462','#926b54','#b47b60']);
      block(14.08,1.18,0.97,0.97,3.45,0.2,['#486963','#3e625b','#678178']);
      block(14.23,1.33,0.66,0.66,3.65,0.7,['#ebd38c','#a38d65','#ebc77d']);
      block(14.07,1.17,1,1,4.35,0.2,['#775e4a','#80674f','#a47c5a']);
    });
    objects.sort((a,b)=>a.depth-b.depth).forEach(item=>item.draw());
    skiff(1,10.65); skiff(15.6,8); skiff(11.7,15.6);
    root.replaceChildren(scene);
  }

  function placeTile(index, side) {
    const edge = side - 1;
    if (index < edge) return [index + 1, 1];
    if (index < 2 * edge) return [side, index - edge + 1];
    if (index < 3 * edge) return [side - (index - edge * 2), side];
    return [1, side - (index - edge * 3)];
  }

  function renderTiles(game, board, tiles, playerPieces) {
    const side = game.tiles.length / 4 + 1;
    board.style.setProperty('--side', side);
    while (tiles.length > game.tiles.length) tiles.pop().remove();
    game.tiles.forEach((tile, index) => {
      let cell = tiles[index];
      if (!cell) {
        cell = element('div');
        tiles.push(cell);
        board.append(cell);
      }
      const property = tile.type === 'property';
      const owner = game.players.find(player => player.id === tile.owner);
      const visitors = game.players.filter(player => !player.bankrupt && player.position === index);
      const active = visitors.some(player => player.id === game.current) && game.phase !== 'finished';
      const [col, row] = placeTile(index, side);
      cell.style.gridArea = row + ' / ' + col;
      cell.dataset.tileIndex = index;
      cell.className = 'tile ' + (property ? 'district-' + tile.group : 'special ' + tile.type) + (active ? ' occupied' : '');
      const top = element('div', 'tile-top');
      top.append(element('span', 'tile-num', number(index)), element('span', 'zone', property ? districts[tile.group] : types[tile.type]));
      const info = property ? (owner ? guilds[owner.id].mark + ' · ' + tile.level + '级' : money.format(tile.price) + ' 元') : ({
        start:'过港进账', event:'抽取港讯', fee:'支付费用', rest:'停靠休整',
      })[tile.type];
      const bottom = element('div', 'tile-bottom');
      const value = element('span', 'tile-value', info);
      if (owner) colors(value, owner.id).classList.add('owned');
      bottom.append(value);
      const pieces = element('span', 'pieces');
      for (const player of visitors) {
        if (!playerPieces.has(player.id)) playerPieces.set(player.id, makePiece(player));
        const piece = playerPieces.get(player.id);
        piece.setAttribute('aria-label', player.name + '棋子');
        pieces.append(piece);
      }
      cell.title = [tile.name, property ? districts[tile.group] : types[tile.type],
        property ? (owner ? owner.name + ' · ' + tile.level + '级' : '售价 ' + tile.price) : info,
        ...visitors.map(player => player.name + '停驻')].join(' · ');
      cell.replaceChildren(top, element('strong', 'tile-name', tile.name), bottom, pieces);
    });
  }

  function makeAccount(player, handlers) {
    const card = colors(element('article', 'account'), player.id);
    const heading = element('div','account-heading');
    const crest = element('span','crest',guilds[player.id].mark);
    crest.setAttribute('aria-hidden', 'true');
    const name = element('h3');
    const status = element('span','account-status');
    heading.append(crest,name,status);
    const stats = element('div','account-stats');
    const cash = element('strong');
    const properties = element('strong');
    for (const [label, value] of [['现金', cash],['持契', properties]]) {
      const stat = element('div');
      stat.append(element('span','stat-label',label),value);
      stats.append(stat);
    }
    const label = element('label','commander','指挥');
    const select = element('select');
    select.addEventListener('change',()=>handlers.setCommander(player.id,select.value));
    label.append(select);
    card.append(heading,stats,label);
    return { card, name, status, cash, properties, select };
  }

  function updateChoices(select, choices, current) {
    // Keep the control and its options in place while the user is navigating it.
    choices.forEach((item,index)=>{
      const option = select.options[index] || select.appendChild(element('option'));
      if (option.value !== item.value) option.value = item.value;
      if (option.text !== item.label) option.text = item.label;
      if (option.disabled !== Boolean(item.disabled)) option.disabled = Boolean(item.disabled);
    });
    while (select.options.length > choices.length) select.remove(select.options.length-1);
    if (select.value !== current) select.value = current;
  }

  function renderLog(logs, list) {
    const fragment = document.createDocumentFragment();
    for (const log of logs.slice(-16).reverse()) {
      const li = colors(element('li'),log.player);
      li.append(element('small', '', '轮 ' + number(log.round)), element('span','log-text',log.text));
      fragment.append(li);
    }
    if (!logs.length) fragment.append(element('li','empty-log','开局后记录每次行动。'));
    list.replaceChildren(fragment);
  }

  function renderDice(values) {
    const dice = byId('dice');
    dice.setAttribute('aria-label',values ? '骰子点数 ' + values.join('、') : '尚未掷骰');
    dice.replaceChildren(...(values || [0,0]).map(value=>{
      const die = element('span','die' + (value ? '' : ' unrolled'));
      if (!value) die.textContent = '–';
      for (const at of pips[value] || []) {
        const pip = element('i');
        pip.style.gridArea = (1+Math.floor(at/3)) + ' / ' + (1+at%3);
        die.append(pip);
      }
      return die;
    }));
  }

  function mount(handlers) {
    const accounts = new Map(), playerPieces = new Map(), tiles = [];
    const board = byId('board'), list = byId('logs');
    board.querySelectorAll('.tile').forEach(cell=>cell.remove());
    byId('guilds').replaceChildren();
    drawHarbour(byId('island'));
    for (const action of ['start','step','reset','export']) {
      byId(action).onclick = ()=>handlers[action === 'export' ? 'exportLog' : action]();
    }
    byId('speed').onchange = event=>handlers.setSpeed(Number(event.target.value));

    function render({game,commanders,settings,speed,running,busy,online,logs}) {
      const finished = game.phase === 'finished';
      const current = game.players.find(player=>player.id === game.current);
      const winner = game.players.find(player=>player.id === game.winner);
      const pending = game.pending;
      const properties = game.tiles.filter(tile=>tile.type === 'property');
      byId('owned-count').textContent = number(properties.filter(tile=>tile.owner).length);
      byId('property-count').textContent = '/ ' + properties.length;
      byId('round').textContent = '第 ' + game.round + ' / ' + game.maxRounds + ' 轮';
      byId('phase').textContent = finished ? '已结算' : pending ? '等待经营决定' : running ? '自动巡港' : game.turn ? '对局已暂停' : '准备开局';
      byId('turn-name').textContent = finished ? (winner?.name || '对局') + '胜出' : (current?.name || '') + '执棋';
      const tileName = pending ? game.tiles[pending.tile]?.name : game.tiles[current?.position]?.name;
      byId('instruction').textContent = finished ? '巡港结束 · 可导出完整战报' : pending ?
        tileName + ' · 待决定是否' + (pending.kind === 'upgrade' ? '升级' : '购地') + '（' + money.format(pending.cost) + '）' :
        '所在港位 · ' + (tileName || '港区') + '　/　等待掷骰';
      renderDice(game.dice);
      renderTiles(game,board,tiles,playerPieces);
      for (const player of game.players) {
        let account = accounts.get(player.id);
        if (!account) {
          account = makeAccount(player,handlers);
          accounts.set(player.id,account);
          byId('guilds').append(account.card);
        }
        account.name.textContent = player.name;
        account.status.textContent = player.bankrupt ? '已清算' : finished ? (player.id === game.winner ? '胜出' : '') : player.id === game.current ? '当前执棋' : '';
        account.cash.textContent = money.format(player.cash);
        account.properties.textContent = game.tiles.filter(tile=>tile.owner === player.id).length + ' 处';
        account.select.setAttribute('aria-label',player.name + '指挥方式');
        updateChoices(account.select,commanders[player.id] || [],settings[player.id]);
        account.select.disabled = Boolean(game.turn || busy || running || finished);
      }
      byId('speed').value = String(speed || 1);
      byId('start').disabled = finished;
      byId('start').classList.toggle('is-running',running);
      byId('start').querySelector('span').textContent = running ? '暂停对局' : '启动对局';
      byId('step').disabled = busy || running || finished;
      byId('connection').textContent = online?.connected ? '模型桥在线 · ' + online.count + ' 槽' : '离线本地';
      renderLog(logs || [],list);
    }
    return {render};
  }

  globalThis.CityView = {mount};
})();
