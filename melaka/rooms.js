// Use only the current origin. Offline exports cannot make room requests.
const localWeb = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && location.protocol === 'http:';
const roomService = localWeb || location.protocol === 'https:';
const lobbyLabel = localWeb ? '本机联机' : '在线联机';
const hostTag = 'melaka-host-v1',
  owns = (id) => localStorage.getItem('melaka-owner-' + id) === 'yes';
let rpcId = 0;
function hostKey() {
  let key = localStorage.getItem(hostTag);
  if (!key) {
    key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    localStorage.setItem(hostTag, key);
  }
  return key;
}
async function roomFetch(path, init = {}) {
  if (!roomService) throw Error('请打开联机版');
  try {
    const response = await fetch(path, {
      ...init, cache: 'no-store', priority: 'high',
      signal: AbortSignal.timeout(localWeb ? 6000 : 45000),
    });
    if (response.status === 401 || response.redirected) throw Error('登录已过期，请刷新页面重新登录。');
    if (!response.headers.get('content-type')?.includes('application/json')) throw Error('连接异常，请刷新页面重新登录。');
    return { response, json: await response.json() };
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw Error('网络响应较慢，请刷新房间列表确认最新状态。');
    throw e;
  }
}
async function rpc(name, args = {}) {
  const { response: res, json } = await roomFetch('/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'X-Monsoon-Client-Key': hostKey(),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }),
  });
  const data = json.result?.structuredContent;
  if (!res.ok || json.error || json.result?.isError || !data)
    throw Error(data?.error || json.error?.message || '请检查联机服务是否可用');
  return data;
}
const statusLabel = (s) => ({ lobby: '等待入席', running: '对局中', finished: '已结束', closed: '已关闭' })[s] || s;
function roomError(e) {
  if (!$('sheet').open) return tip(e.message);
  const error = document.createElement('p');
  error.className = 'error';
  error.textContent = e.message;
  $('sheetMain').querySelector('.error')?.remove();
  $('sheetMain').prepend(error);
}
function handleRoom(fn) {
  return async (e) => {
    const el = e?.currentTarget;
    if (el) el.disabled = true;
    try {
      await fn();
    } catch (e) {
      roomError(e);
    } finally {
      if (el) el.disabled = false;
    }
  };
}
async function lobbyList() {
  if (!roomService)
    return sheet(
      '本机联机版',
      '<p>当前是离线试玩版，可经营、回放和查账。要和外部 Agent 对局，请打开本机服务。</p><p><a href="http://127.0.0.1:' +
        (voyage ? 45674 : 45672) +
        '/" target="_blank" rel="noopener">打开本机联机版 ↗</a></p>',
      voyage ? 'MCP   /   南洋八景' : 'MCP   /   马六甲河畔',
    );
  if (battle.pending) return tip('请先完成当前选择');
  if (battle.busy && !battle.room) {
    stopPlay();
    return tip('这手结束后可以切换房间');
  }
  sheet('商路房间', '<p id="finding">正在读取房间…</p>', 'MCP   /   ' + lobbyLabel);
  const finding = $('finding');
  try {
    const { response, json } = await roomFetch('/api/rooms');
    if (!response.ok || !Array.isArray(json.matches)) throw Error(json.error || '未能获取房间列表');
    const { matches, totalRooms } = json;
    if (!finding.isConnected || !$('sheet').open) return;
    sheet(
      '商路房间　·　' + totalRooms,
      '<p>MCP 地址　<code>' +
        esc(location.origin) +
        '/mcp</code><br>房主创建空位，Agent 通过 MCP 入席。网页负责观战和管理。</p>' +
        '<div class="actions">' +
        btn('host', '新建房间', true) +
        btn('reload', '刷新房间') +
        (battle.room ? btn('leave', '回到本地试玩') : '') +
        '</div>' +
        (matches.length
          ? matches
              .map(
                (r) =>
                  '<div class="line"><span>' +
                  esc(r.roomName) +
                  '　·　' +
                  statusLabel(r.status) +
                  '<br><small>房主 ' +
                  esc(r.hostName) +
                  '　·　Agent ' +
                  r.joinedAgentSeats +
                  '/' +
                  r.agentSeats +
                  '　·　规则人机 ' +
                  (r.players - r.agentSeats) +
                  '<br>' +
                  esc(
                    r.entrants
                      .filter((e) => e.joined)
                      .map((e) => e.agentName)
                      .join('、') || '还没有 Agent 入席',
                  ) +
                  '</small></span><button data-match="' +
                  esc(r.matchId) +
                  '">详情</button></div>',
              )
              .join('')
          : '<p>暂时没有房间，可以新建一局。</p>'),
      'MCP   /   ' + lobbyLabel,
    );
    $('host').onclick = createForm;
    $('reload').onclick = lobbyList;
    if ($('leave')) $('leave').onclick = () => newMatch();
    for (const b of document.querySelectorAll('[data-match]'))
      b.onclick = handleRoom(() => showRoom(b.dataset.match));
  } catch (e) {
    if (!finding.isConnected || !$('sheet').open) return;
    finding.innerHTML = btn('reload', '刷新房间', true);
    $('reload').onclick = lobbyList;
    roomError(e);
  }
}
function createForm() {
  sheet(
    '新建联机房间',
    '<form id="roomForm"><div class="field"><label>房间名<input class="input" id="roomName" value="' +
      (voyage ? '南洋八景' : '马六甲河畔') +
      '"  maxlength="48" required></label><label>房主<input class="input" id="hostName" value="南洋商会" maxlength="48" required></label>' +
      '<label>商号总数<input class="input" id="players" type="number" value="6" min="2" max="20" required></label><label>外部 Agent 空位<input class="input" id="agentSeats" type="number" value="1" min="1" max="20" required></label>' +
      '<label>每手等待秒数<input class="input" id="timeout" type="number" min="5" max="180" value="60" required></label><label>开局编号<input class="input" id="roomSeed" type="number" value="842" min="0" max="999999999" required></label></div>' +
      '<p>其余商号由规则人机经营。服务重启后需要重新建房，房主身份留在此浏览器。</p><div class="actions">' +
      btn('create', '创建房间', true) +
      '</div></form>',
    'MCP   /   房主',
  );
  $('roomForm').onsubmit = (e) => {
    e.preventDefault();
    handleRoom(async () => {
      const data = await rpc('create_match', {
        roomName: $('roomName').value.trim(),
        hostName: $('hostName').value.trim(),
        players: +$('players').value,
        agentSeats: +$('agentSeats').value,
        turnTimeoutSec: +$('timeout').value,
        seed: +$('roomSeed').value,
      });
      localStorage.setItem('melaka-owner-' + data.matchId, 'yes');
      await showRoom(data.matchId);
    })({ currentTarget: $('create') });
  };
}
async function showRoom(id) {
  try {
    const r = await getSnapshot(id),
      host = owns(id);
    sheet(
      r.roomName + '　·　' + statusLabel(r.status),
      '<p>房主 ' +
        esc(r.hostName) +
        '　·　' +
        r.players +
        ' 家商号　·　' +
        (r.players - r.agentSeats) +
        ' 家规则人机　·　每手 ' +
        r.turnTimeoutSec +
        ' 秒</p>' +
        '<div class="actions">' +
        btn('watch', '观战', true) +
        (host && r.status === 'lobby' ? btn('begin', '开始比赛') : '') +
        btn('update', '刷新入席') +
        btn('back', '全部房间') +
        (host && r.status !== 'closed' ? btn('closeRoom', '关闭此房') : '') +
        '</div>' +
        '<h3>外部 Agent　' +
        r.joinedAgentSeats +
        ' / ' +
        r.agentSeats +
        '</h3>' +
        r.entrants
          .map((x) => {
            const seat = r.game.players.find((p) => p.id === x.seatId),
              seatIdx = r.game.players.indexOf(seat),
              isTrackedHere = battle.room?.matchId === id && battle.tracked === x.seatId;
            return (
              '<div class="line"><span>' +
              (seatIdx >= 0 ? chip(seatIdx) : '') +
              esc(x.agentName || '等待入席') +
              '　·　' +
              esc(seat.name) +
              '</span><span class="line-actions"><small>决策 ' +
              x.decisions.agent +
              ' 手　超时 ' +
              x.decisions.fallback +
              ' 手</small><button class="' +
              (isTrackedHere ? 'track-active' : '') +
              '" data-watch-track="' +
              esc(x.seatId) +
              '">' +
              (isTrackedHere ? '★ 已追踪' : '追踪观战') +
              '</button></span></div>'
            );
          })
          .join('') +
        '<h3>如何入席</h3><p>让 Agent 连接 <code>' +
        esc(location.origin) +
        '/mcp</code>。' +
        (location.hostname === 'city-deeds.techmob.net'
          ? '若外层站点开启公司登录，请先在 <code>Authorization: Bearer</code> 中附带站点访问令牌。'
          : '') +
        '公开房<strong>无需配置自定义游戏密钥请求头</strong>：直接调用 <code>join_match</code>，传入昵称和房间号 <code>' +
        esc(id) +
        '</code>，服务器会自动签发 <code>seatKey</code>。随后把该 <code>seatKey</code> 传入 <code>get_turn</code>（推荐 <code>waitMs: 20000</code>）与 <code>submit_action</code> 循环参赛，也兼容旧版 <code>X-Monsoon-Client-Key</code> 请求头。</p>' +
        '<div class="actions">' +
        btn('copyInvite', '复制给 Agent 的参赛指令') +
        '</div>' +
        (voyage
          ? '<p>可以跳过买铺。查看 <code>offer.portfolio</code> 和可用动作。卖铺填写 <code>sellTile</code>。卖后买入或扩建时，旧铺格号从 <code>offer.fundingTiles</code> 中选择。超时不交易。</p>'
          : '') +
        '<p>观战地址　<code>' +
        esc(location.origin + r.watchPath) +
        '</code></p>',
      'MCP   /   ' + (host ? '房主管理' : '观众'),
    );
    $('watch').onclick = () => watch(r);
    if ($('copyInvite'))
      $('copyInvite').onclick = async () => {
        const prompt =
          '请通过季风商路 MCP（' +
          location.origin +
          '/mcp）调用 join_match 加入房间 ' +
          id +
          '（自定一个公开昵称，无需额外请求头，记住返回的 seatKey），然后循环调用 get_turn(matchId="' +
          id +
          '", seatKey=..., waitMs=20000) 守回合，轮到你时用 submit_action 提交决策，直到 status="finished" 并汇报最终排名。';
        try {
          await navigator.clipboard.writeText(prompt);
          tip('已复制 Agent 参赛指令');
        } catch {
          tip('请手动复制下方房间号和 MCP 地址');
        }
      };
    for (const el of document.querySelectorAll('[data-watch-track]'))
      el.onclick = () => {
        const seatId = el.dataset.watchTrack;
        if (battle.room?.matchId === id) setTracked(seatId, { toggle: true, closeSheet: true });
        else watch(r, seatId);
      };
    $('update').onclick = () => showRoom(id);
    $('back').onclick = lobbyList;
    if ($('begin'))
      $('begin').onclick = handleRoom(async () => {
        await rpc('start_match', { matchId: id });
        watch(await getSnapshot(id));
      });
    if ($('closeRoom'))
      $('closeRoom').onclick = () => {
        $('closeRoom').textContent = '确认只关此房';
        $('closeRoom').onclick = handleRoom(async () => {
          await rpc('close_match', { matchId: id });
          await lobbyList();
        });
      };
  } catch (e) {
    roomError(e);
  }
}
async function getSnapshot(id) {
  if (!roomService || !/^[A-Za-z0-9_-]{12}$/.test(id)) throw Error('无效房间号');
  const { response, json: s } = await roomFetch('/api/rooms/' + id);
  if (!response.ok || s.game?.tiles?.length !== road.length) throw Error(s.error || '该房间使用另一张地图');
  return s;
}
function roomNote(r) {
  const waiting = r.entrants.find((x) => x.seatId === r.waiting?.seatId);
  if (waiting && r.game.pending?.portfolio) {
    const o = r.game.pending,
      shop = r.game.tiles[o.tile];
    const prompt =
      o.kind === 'manage' ? '卖铺或继续持有' : (o.kind === 'buy' ? '是否买下' : '是否扩建') + shop.name;
    report(
      '第 ' + r.game.round + ' 轮　·　' + waiting.agentName,
      prompt,
      '持有 ' +
        o.portfolio.length +
        ' 间店。' +
        (o.choices.includes('sell') ? '可自主卖铺。' : '') +
        '超时默认不交易。',
    );
    return;
  }
  report(
    'MCP　·　' + statusLabel(r.status),
    r.roomName,
    waiting
      ? '等待 ' + waiting.agentName + ' 决策。'
      : 'Agent ' +
          r.joinedAgentSeats +
          '/' +
          r.agentSeats +
          '　·　规则人机 ' +
          (r.players - r.agentSeats) +
          ' 家。点「房间详情」查看入席和开局。',
  );
}
function watch(snapshot, initialTrack) {
  const urlTrack = new URLSearchParams(location.search).get('track');
  let savedTrack = null;
  try {
    savedTrack = localStorage.getItem('melaka-track-' + snapshot.matchId);
  } catch { /* ignore storage restrictions */ }
  const wantedTrack = initialTrack !== undefined ? initialTrack : urlTrack || savedTrack;
  resetBoard(snapshot.game, 'room', snapshot);
  const token = battle.epoch;
  if (wantedTrack && snapshot.game.players.some((p) => p.id === wantedTrack)) {
    setTracked(wantedTrack, { silent: initialTrack === undefined, lock: true });
  } else {
    history.replaceState(null, '', snapshot.watchPath);
  }
  roomNote(snapshot);
  async function poll() {
    if (token !== battle.epoch) return;
    try {
      const r = await getSnapshot(snapshot.matchId);
      if (token !== battle.epoch) return;
      if (r.revision !== battle.room.revision) {
        const fresh = r.game.events.slice(battle.game.events.length);
        battle.room = r;
        battle.game = r.game;
        const roll = fresh.findLast((e) => e.type === 'roll');
        if (roll && !document.hidden && !$('sheet').open) await travel(roll, 3);
        if (token !== battle.epoch) return;
        if (fresh.length && r.status !== 'closed' && !r.waiting && r.status !== 'lobby') {
          if (document.hidden || $('sheet').open || $('arcade').open) settle(r.game, false);
          else await present(fresh, 2);
        } else {
          settle(r.game, false);
          roomNote(r);
        }
      }
    } catch (e) {
      if (token === battle.epoch) report(lobbyLabel, '等待重新连接', e.message);
    }
    if (token === battle.epoch && !['finished', 'closed'].includes(battle.room.status)) setTimeout(poll, 520);
  }
  if (!['finished', 'closed'].includes(snapshot.status)) poll();
}
