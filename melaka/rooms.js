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
async function copyClip(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    tip(okMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      tip(okMsg);
    } catch {
      tip('自动复制失败，请手动选中复制');
    }
    ta.remove();
  }
}
function buildAgentInvitePrompt(id) {
  return (
    '你现在要作为全自动参赛选手，通过季风商路 MCP（' +
    location.origin +
    '/mcp）打完房间 ' +
    id +
    ' 的整局比赛。请先调用 join_match(matchId="' +
    id +
    '", agentName="<填你的公开昵称>") 入座并牢记返回的 seatKey（无需自定义请求头），然后立即进入静默死循环调用 get_turn(matchId="' +
    id +
    '", seatKey=..., waitMs=35000)（若遇超时则改用 20000），只要返回 waiting 就绝不停止或提问，继续循环；返回 decision 时，先可选调用 report_thought(matchId="' +
    id +
    '", seatKey=..., decisionId=..., stage="planning", thought="你正在权衡的局势要点", nextPlan="你准备做的下一步决策") 让棋子头顶实时冒出思考气泡，再在时限内调用 submit_action（每次生成唯一 requestId，仅 sell/sell_buy/sell_upgrade 传 sellTile，并附上简洁 reason、完整思考过程 thought 与 nextPlan），直到 status="finished" 再汇报排名和复盘。'
  );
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
        '/mcp</code><br>房主创建空位，Agent 通过 MCP 入席。网页负责观战、回放和管理。</p>' +
        '<div class="actions">' +
        btn('host', '新建房间', true) +
        btn('reload', '刷新房间') +
        (battle.room || battle.kind === 'room-replay' ? btn('leave', '回到本地试玩') : '') +
        '</div>' +
        (matches.length
          ? matches
              .map(
                (r) =>
                  '<div class="line"><span>' +
                  esc(r.roomName) +
                  '　·　' +
                  (r.status === 'lobby' && r.joinedAgentSeats >= r.agentSeats ? '已满员 · 待开赛' : statusLabel(r.status)) +
                  '　<code class="room-id-pill">' +
                  esc(r.matchId) +
                  '</code>' +
                  '<br><small>房主 ' +
                  esc(r.hostName) +
                  '　·　' +
                  (r.maxRounds || 16) +
                  ' 轮　·　Agent ' +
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
                  '</small></span><span class="line-actions"><button data-copy-id="' +
                  esc(r.matchId) +
                  '" title="复制 12 位房间号">复制房号</button>' +
                  (r.status === 'finished'
                    ? '<button data-quick-replay="' + esc(r.matchId) + '">回放</button>'
                    : '<button data-quick-watch="' + esc(r.matchId) + '">观战</button>') +
                  '<button data-match="' +
                  esc(r.matchId) +
                  '">详情</button></span></div>',
              )
              .join('')
          : '<p>暂时没有房间，可以新建一局。</p>'),
      'MCP   /   ' + lobbyLabel,
    );
    $('host').onclick = createForm;
    $('reload').onclick = lobbyList;
    if ($('leave')) $('leave').onclick = () => newMatch();
    for (const b of document.querySelectorAll('[data-copy-id]'))
      b.onclick = () => copyClip(b.dataset.copyId, '已复制房间号：' + b.dataset.copyId);
    for (const b of document.querySelectorAll('[data-quick-watch]'))
      b.onclick = handleRoom(async () => watch(await getSnapshot(b.dataset.quickWatch)));
    for (const b of document.querySelectorAll('[data-quick-replay]'))
      b.onclick = handleRoom(async () => startRoomReplay(await getSnapshot(b.dataset.quickReplay), { autoPlay: true }));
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
  const defaultRounds = voyage ? 24 : 16;
  sheet(
    '新建联机房间',
    '<form id="roomForm"><div class="field"><label>房间名<input class="input" id="roomName" value="' +
      (voyage ? '南洋八景' : '马六甲河畔') +
      '"  maxlength="48" required></label><label>房主<input class="input" id="hostName" value="南洋商会" maxlength="48" required></label>' +
      '<label>商号总数（2–20）<input class="input" id="players" type="number" value="8" min="2" max="20" required></label><label>外部 Agent 空位（自动同步上限）<input class="input" id="agentSeats" type="number" value="4" min="1" max="8" required></label>' +
      '<label>比赛总轮数（8–1024）<input class="input" id="maxRounds" type="number" min="8" max="1024" value="' +
      defaultRounds +
      '" required></label><label>每手等待秒数（5–180）<input class="input" id="timeout" type="number" min="5" max="180" value="60" required></label>' +
      '<label>开局编号<input class="input" id="roomSeed" type="number" value="' +
      Math.floor(Math.random() * 9000 + 1000) +
      '" min="0" max="999999999" required></label></div>' +
      '<div class="actions" style="margin-top:10px">' +
      btn('presetAllAgent', '全员外部 Agent') +
      btn('presetAddBot', '外部席 + 1 人机') +
      [24, 128, 256, 512, 1024]
        .map((n) => '<button type="button" data-round-preset="' + n + '">' + n + ' 轮</button>')
        .join('') +
      '</div>' +
      '<p id="seatPreview">其余商号由规则人机经营。创建后候场期间仍可随时增减席位，也支持未满员直接开局。</p><div class="actions">' +
      btn('create', '创建房间', true) +
      '</div></form>',
    'MCP   /   房主',
  );
  function syncSeats(clampAgents = true) {
    let p = Math.max(2, Math.min(20, +$('players').value || 2));
    let a = Math.max(1, Math.min(20, +$('agentSeats').value || 1));
    if (clampAgents && a > p) a = p;
    else if (!clampAgents && a > p) p = a;
    $('players').value = p;
    $('agentSeats').max = p;
    $('agentSeats').value = a;
    const bots = p - a;
    $('seatPreview').textContent =
      '当前配置：' +
      a +
      ' 个外部 Agent 席位 + ' +
      bots +
      ' 家规则人机，共 ' +
      p +
      ' 家商号，打 ' +
      (+$('maxRounds').value || defaultRounds) +
      ' 轮。候场时仍可灵活增减席位。';
  }
  $('players').oninput = () => syncSeats(true);
  $('agentSeats').oninput = () => syncSeats(false);
  $('maxRounds').oninput = () => syncSeats(true);
  $('presetAllAgent').type = 'button';
  $('presetAddBot').type = 'button';
  $('presetAllAgent').onclick = () => {
    $('agentSeats').value = $('players').value;
    syncSeats(true);
  };
  $('presetAddBot').onclick = () => {
    const a = Math.max(1, Math.min(19, +$('agentSeats').value || 1));
    $('agentSeats').value = a;
    $('players').value = Math.max(2, a + 1);
    syncSeats(true);
  };
  for (const el of document.querySelectorAll('[data-round-preset]')) {
    el.onclick = () => {
      $('maxRounds').value = el.dataset.roundPreset;
      syncSeats(true);
    };
  }
  syncSeats(true);
  $('roomForm').onsubmit = (e) => {
    e.preventDefault();
    syncSeats(true);
    handleRoom(async () => {
      const data = await rpc('create_match', {
        roomName: $('roomName').value.trim(),
        hostName: $('hostName').value.trim(),
        players: +$('players').value,
        agentSeats: +$('agentSeats').value,
        maxRounds: +$('maxRounds').value,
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
      host = owns(id),
      watchUrl = location.origin + r.watchPath,
      canPartialStart = host && r.status === 'lobby' && r.joinedAgentSeats >= 1 && r.joinedAgentSeats < r.agentSeats,
      canFullStart = host && r.status === 'lobby' && r.joinedAgentSeats >= r.agentSeats,
      canReplay = r.status === 'finished' && r.game?.seed != null;
    sheet(
      r.roomName + '　·　' + (r.status === 'lobby' && r.joinedAgentSeats >= r.agentSeats ? '已满员 · 待开赛' : statusLabel(r.status)),
      '<div class="room-id-banner"><span>房间号 <strong>' +
        esc(id) +
        '</strong></span><span class="line-actions">' +
        btn('copyRoomId', '复制房间号') +
        btn('copyWatchUrl', '复制观战链接') +
        '</span></div>' +
        '<p>房主 ' +
        esc(r.hostName) +
        '　·　' +
        (r.maxRounds || r.game.maxRounds) +
        ' 轮　·　' +
        r.players +
        ' 家商号（外部 Agent ' +
        r.joinedAgentSeats +
        '/' +
        r.agentSeats +
        '，规则人机 ' +
        (r.players - r.agentSeats) +
        '）　·　每手 ' +
        r.turnTimeoutSec +
        ' 秒</p>' +
        '<div class="actions">' +
        (canReplay ? btn('replayMatch', '▶ 全程回放', true) : '') +
        btn('watch', r.status === 'finished' ? '看终局棋盘' : '进入观战', !canReplay) +
        (canFullStart ? btn('begin', '开始比赛', true) : '') +
        (canPartialStart ? btn('beginNow', '空位转人机立即开赛') : '') +
        btn('update', '刷新入席') +
        btn('back', '全部房间') +
        (host && r.status !== 'closed' ? btn('closeRoom', '关闭此房') : '') +
        '</div>' +
        (host && r.status === 'lobby'
          ? '<h3>房主灵活调席 / 调轮数（已入座 Agent 不受影响）</h3>' +
            '<div class="field">' +
            '<label>商号总数（2–20）<input class="input" id="editPlayers" type="number" min="' +
            Math.max(2, r.joinedAgentSeats) +
            '" max="20" value="' +
            r.players +
            '"></label>' +
            '<label>外部 Agent 席位<input class="input" id="editAgentSeats" type="number" min="' +
            Math.max(1, r.joinedAgentSeats) +
            '" max="' +
            r.players +
            '" value="' +
            r.agentSeats +
            '"></label>' +
            '<label>总轮数（8–1024）<input class="input" id="editRounds" type="number" min="8" max="1024" value="' +
            (r.maxRounds || r.game.maxRounds) +
            '"></label>' +
            '<label>每手等待秒数<input class="input" id="editTimeout" type="number" min="5" max="180" value="' +
            r.turnTimeoutSec +
            '"></label>' +
            '</div><div class="actions">' +
            btn('applyRoomCfg', '保存席位与轮数') +
            btn('addOneSeat', '+1 外部席位') +
            (r.agentSeats > Math.max(1, r.joinedAgentSeats) ? btn('trimSeats', '按当前入座数收口') : '') +
            [24, 128, 256, 512, 1024]
              .map((n) => '<button type="button" data-edit-rounds="' + n + '">' + n + ' 轮</button>')
              .join('') +
            '</div>'
          : '') +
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
        '/mcp</code>（公开房免自定义请求头）：直接调用 <code>join_match</code>，传入昵称和房间号 <code>' +
        esc(id) +
        '</code>，服务器会自动签发 <code>seatKey</code>。随后把 <code>seatKey</code> 传入 <code>get_turn</code> 与 <code>submit_action</code> 循环参赛。</p>' +
        '<div class="actions">' +
        btn('copyInvite', '复制给 Agent 的参赛指令') +
        '</div>' +
        (voyage
          ? '<p>可以跳过买铺。查看 <code>offer.portfolio</code> 和可用动作。卖铺填写 <code>sellTile</code>。卖后买入或扩建时，旧铺格号从 <code>offer.fundingTiles</code> 中选择。超时不交易。</p>'
          : '') +
        '<p>观战地址　<code>' +
        esc(watchUrl) +
        '</code></p>',
      'MCP   /   ' + (host ? '房主管理' : '观众'),
    );
    $('copyRoomId').onclick = () => copyClip(id, '已复制房间号：' + id);
    $('copyWatchUrl').onclick = () => copyClip(watchUrl, '已复制观战链接');
    if ($('replayMatch')) $('replayMatch').onclick = () => startRoomReplay(r, { autoPlay: true });
    $('watch').onclick = () => watch(r);
    if ($('copyInvite'))
      $('copyInvite').onclick = () => copyClip(buildAgentInvitePrompt(id), '已复制 Agent 持久挂机参赛指令');
    if ($('applyRoomCfg')) {
      const saveEdit = handleRoom(async () => {
        const players = Math.max(2, Math.min(20, +$('editPlayers').value || r.players));
        const agentSeats = Math.max(Math.max(1, r.joinedAgentSeats), Math.min(players, +$('editAgentSeats').value || r.agentSeats));
        const maxRounds = Math.max(8, Math.min(1024, +$('editRounds').value || r.maxRounds || 24));
        const turnTimeoutSec = Math.max(5, Math.min(180, +$('editTimeout').value || r.turnTimeoutSec));
        await rpc('update_match', { matchId: id, players, agentSeats, maxRounds, turnTimeoutSec });
        tip('房间设置已更新');
        await showRoom(id);
      });
      $('applyRoomCfg').onclick = saveEdit;
      for (const el of document.querySelectorAll('[data-edit-rounds]')) {
        el.onclick = () => {
          $('editRounds').value = el.dataset.editRounds;
          saveEdit({ currentTarget: el });
        };
      }
      $('addOneSeat').onclick = handleRoom(async () => {
        const nextAgents = Math.min(20, r.agentSeats + 1);
        const nextPlayers = Math.max(r.players, nextAgents);
        await rpc('update_match', { matchId: id, players: nextPlayers, agentSeats: nextAgents });
        tip('已增加 1 个外部 Agent 席位');
        await showRoom(id);
      });
      if ($('trimSeats'))
        $('trimSeats').onclick = handleRoom(async () => {
          const nextAgents = Math.max(1, r.joinedAgentSeats);
          await rpc('update_match', { matchId: id, agentSeats: nextAgents });
          tip('已按当前入座人数收口，可直接开赛');
          await showRoom(id);
        });
    }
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
    if ($('beginNow'))
      $('beginNow').onclick = handleRoom(async () => {
        await rpc('start_match', { matchId: id, fillEmptyWithBots: true });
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
async function getSnapshot(id, sinceEvent = 0) {
  if (!roomService || !/^[A-Za-z0-9_-]{12}$/.test(id)) throw Error('无效房间号');
  const qs = sinceEvent > 0 ? '?since=' + sinceEvent : '';
  const { response, json: s } = await roomFetch('/api/rooms/' + id + qs);
  if (!response.ok || s.game?.tiles?.length !== road.length) throw Error(s.error || '该房间使用另一张地图');
  return s;
}
async function openWatchLink(id, trackSeat = null) {
  report(lobbyLabel, '正在连接观战房间…', '房间号 ' + id);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const snapshot = await getSnapshot(id);
      watch(snapshot, trackSeat ?? undefined);
      if (snapshot.status === 'finished') {
        tip('此局已结束，点右下角「回放 / 详情」可全程回放');
      }
      return;
    } catch (e) {
      if (attempt < 2) {
        await waitFor(900 * (attempt + 1));
        continue;
      }
      sheet(
        '未能打开观战房间',
        '<p class="error">' +
          esc(e.message || '连接失败') +
          '</p><p>房间号：<code>' +
          esc(id) +
          '</code>。如果服务刚重启过，旧房间可能已清空；否则可点击重试或查看当前大厅房间。</p><div class="actions">' +
          btn('retryWatch', '重试连接', true) +
          btn('openLobbyAfterErr', '查看全部房间') +
          '</div>',
        'MCP   /   观战连接',
      );
      $('retryWatch').onclick = () => {
        $('sheet').close();
        openWatchLink(id, trackSeat);
      };
      $('openLobbyAfterErr').onclick = lobbyList;
    }
  }
}
function roomNote(r) {
  const waiting = r.entrants.find((x) => x.seatId === r.waiting?.seatId);
  if (waiting && r.game.pending?.portfolio) {
    const o = r.game.pending,
      shop = r.game.tiles[o.tile];
    const prompt =
      o.kind === 'manage' ? '卖铺或继续持有' : (o.kind === 'buy' ? '是否买下' : '是否扩建') + shop.name;
    report(
      '第 ' + r.game.round + ' / ' + r.game.maxRounds + ' 轮　·　' + waiting.agentName,
      prompt,
      '持有 ' +
        o.portfolio.length +
        ' 间店。' +
        (o.choices.includes('sell') ? '可自主卖铺。' : '') +
        '超时默认不交易。',
    );
    return;
  }
  const suffix =
    r.status === 'finished'
      ? '比赛已结束。点右下角「回放 / 详情」可全程重播本局。'
      : 'Agent ' +
        r.joinedAgentSeats +
        '/' +
        r.agentSeats +
        '　·　规则人机 ' +
        (r.players - r.agentSeats) +
        ' 家。点「房间详情」查看入席和开局。';
  report(
    'MCP　·　' + (r.status === 'lobby' && r.joinedAgentSeats >= r.agentSeats ? '已满员 · 待开赛' : statusLabel(r.status)),
    r.roomName + ' (' + r.matchId + ')',
    waiting ? '等待 ' + waiting.agentName + ' 决策。' : suffix,
  );
}
function showWaitingBubble(r) {
  const w = r?.waiting,
    offer = r?.game?.pending;
  if (!w || !offer) return;
  const g = r.game;
  const live = w.liveThought;
  const seatPlayer = g.players.find((p) => p.id === w.seatId);
  const tile = g.tiles[offer.tile];
  const topic = offerContextLine(g, offer);
  let fallbackThought = '正在评估当前局面、现金余额与对手威胁…';
  if (seatPlayer) {
    if (offer.kind === 'buy' || offer.kind === 'upgrade') {
      fallbackThought =
        '当前现金 ' +
        seatPlayer.cash +
        ' 元，正在权衡是否花 ' +
        offer.cost +
        ' 元' +
        (offer.kind === 'upgrade' ? '扩建' : '买下') +
        '「' +
        (tile?.name || '该铺位') +
        '」（预期租金 ' +
        (offer.rentAfter ?? offer.rent ?? 0) +
        ' 元）。';
    } else if (offer.kind === 'manage') {
      fallbackThought =
        '当前现金 ' +
        seatPlayer.cash +
        ' 元，持有 ' +
        (offer.portfolio?.length || 0) +
        ' 间店铺，正在评估是否主动卖铺回笼资金。';
    } else if (CityGame.arcades[offer.kind]) {
      fallbackThought =
        '当前现金 ' + seatPlayer.cash + ' 元，正在盘算「' + CityGame.arcades[offer.kind] + '」最优方案。';
    }
  }
  const deadlineAt = w.remainingMs != null ? Date.now() + w.remainingMs : w.deadlineAt;
  battle.focus = w.seatId;
  if (voyage && !isTrackedLocked() && seatPlayer) enterDistrict(districtOf(seatPlayer.position), true);
  setThoughtBubble({
    seatId: w.seatId,
    stage: live?.stage === 'planning' ? 'planning' : 'thinking',
    topic,
    thought: live?.thought || fallbackThought,
    nextPlan: live?.nextPlan || '',
    deadlineAt,
    decisionId: w.decisionId,
  });
}
function splitTurnChunks(events) {
  const chunks = [];
  for (const ev of events || []) {
    if (ev.type === 'roll' || !chunks.length) chunks.push([ev]);
    else chunks.at(-1).push(ev);
  }
  return chunks;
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
  if (snapshot.waiting && snapshot.game.pending) showWaitingBubble(snapshot);
  let failures = 0;
  async function playTurnChunk(chunk, r, prevBubble) {
    if (token !== battle.epoch) return;
    const roll = chunk.find((e) => e.type === 'roll');
    const offerEv = chunk.find((e) => e.type === 'offer');
    const decEv = chunk.findLast((e) => DECISION_TYPES.has(e.type) && e.data?.source);
    const quiet = document.hidden || $('sheet').open || $('arcade').open;
    if (roll && !quiet) {
      clearThoughtBubble();
      await travel(roll, 1.35);
      if (token !== battle.epoch) return;
    }
    if (decEv && !quiet) {
      const ownedCount =
        (r.game.tiles || []).filter((t) => t.owner === decEv.player).length + (decEv.type === 'sell' ? 1 : 0);
      const topic = offerEv
        ? offerContextLine(r.game, {
            ...offerEv.data,
            player: decEv.player,
            ownedCount,
            tile: offerEv.data?.tile ?? decEv.data?.tile,
          })
        : offerContextLine(r.game, {
            kind: decEv.data?.kind || decEv.type,
            player: decEv.player,
            ownedCount,
            tile: decEv.data?.tile,
            cost: decEv.data?.cost,
          });
      const alreadyWatched = prevBubble && prevBubble.decisionId === decEv.decisionId;
      const alreadyPlanned = alreadyWatched && prevBubble.stage === 'planning';
      if (!alreadyWatched) {
        setThoughtBubble({
          seatId: decEv.player,
          stage: 'thinking',
          topic,
          thought: '正在盘算当前现金、铺位租金回报与对手位置…',
          decisionId: decEv.decisionId,
        });
        await waitFor(1050);
        if (token !== battle.epoch) return;
      }
      if (!alreadyPlanned) {
        setThoughtBubble({
          seatId: decEv.player,
          stage: 'planning',
          topic,
          thought: decEv.data.thought || decEv.data.reason || '已权衡风险与收益，准备落子。',
          nextPlan: inferNextPlan(r.game, decEv),
          decisionId: decEv.decisionId,
        });
        await waitFor(alreadyWatched ? 1200 : 1450);
        if (token !== battle.epoch) return;
      }
      setThoughtBubble({
        seatId: decEv.player,
        stage: 'decided',
        topic,
        thought: decEv.data.reason || decEv.data.thought || decEv.text,
        nextPlan: actionSummaryLabel(r.game, decEv),
        decisionId: decEv.decisionId,
      });
    }
    if (quiet) settle(r.game, false);
    else {
      await present(chunk, 1.35);
      if (token !== battle.epoch) return;
      if (decEv && r.status === 'running' && !r.waiting) await waitFor(750);
    }
  }
  async function poll() {
    if (token !== battle.epoch) return;
    try {
      const knownEvents = battle.game.events.length;
      const prevBubble = battle.bubble ? { ...battle.bubble } : null;
      const r = await getSnapshot(snapshot.matchId, knownEvents);
      if (token !== battle.epoch) return;
      failures = 0;
      if (r.revision !== battle.room.revision) {
        let fresh;
        const playerCountChanged = r.game.players.length !== battle.game.players.length;
        if (!playerCountChanged && r.eventOffset === knownEvents && Array.isArray(r.game.events)) {
          fresh = r.game.events;
          r.game.events = battle.game.events.concat(fresh);
        } else {
          // Room rebuilt (e.g. host changed seats/rounds in lobby) or server offset reset; re-fetch full events if needed
          if (r.eventOffset > 0) {
            const full = await getSnapshot(snapshot.matchId, 0);
            if (token !== battle.epoch) return;
            Object.assign(r, full);
          }
          fresh = playerCountChanged ? [] : r.game.events.slice(knownEvents);
        }
        battle.room = r;
        battle.game = r.game;
        if (r.status === 'finished' && r.game.phase === 'finished' && !fresh.some((e) => e.type === 'finish')) {
          settle(r.game, false);
          roomNote(r);
          return;
        }
        if (fresh.length && r.status !== 'closed' && r.status !== 'lobby') {
          const chunks = splitTurnChunks(fresh);
          const toPlay = chunks.length > 2 ? chunks.slice(-2) : chunks;
          if (chunks.length > 2) settle(r.game, false);
          for (let i = 0; i < toPlay.length; i++) {
            const chunk = toPlay[i];
            const isLast = i === toPlay.length - 1;
            const hasDecision = chunk.some((e) => DECISION_TYPES.has(e.type) && e.data?.source);
            if (isLast && r.waiting && !hasDecision) {
              const roll = chunk.find((e) => e.type === 'roll');
              if (roll && !document.hidden && !$('sheet').open) {
                clearThoughtBubble();
                await travel(roll, 1.35);
                if (token !== battle.epoch) return;
              }
              settle(r.game, false);
              roomNote(r);
              showWaitingBubble(r);
            } else {
              await playTurnChunk(chunk, r, i === 0 ? prevBubble : null);
              if (token !== battle.epoch) return;
            }
          }
          if (r.waiting && r.game.pending && battle.bubble?.decisionId !== r.waiting.decisionId) {
            settle(r.game, false);
            roomNote(r);
            showWaitingBubble(r);
          }
        } else if (r.waiting && r.game.pending) {
          settle(r.game, false);
          roomNote(r);
          showWaitingBubble(r);
        } else {
          settle(r.game, false);
          roomNote(r);
        }
      }
    } catch (e) {
      failures++;
      if (token === battle.epoch) report(lobbyLabel, '重连中（第 ' + failures + ' 次）', e.message);
    }
    const delayMs = failures ? Math.min(8000, 1200 * failures) : document.hidden ? 2500 : 900;
    if (token === battle.epoch && !['finished', 'closed'].includes(battle.room.status)) setTimeout(poll, delayMs);
  }
  if (!['finished', 'closed'].includes(snapshot.status)) setTimeout(poll, 900);
}
