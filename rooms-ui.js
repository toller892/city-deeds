(() => {
  'use strict';

  const roomIdPattern = /^[A-Za-z0-9_-]{12}$/;
  const roomStatuses = new Set(['lobby', 'running', 'finished', 'closed']);
  const terminalStatuses = new Set(['finished', 'closed']);
  const pollInterval = 850;
  const byId = id => document.getElementById(id);

  async function roomRequest(path, body) {
    const options = { cache: 'no-store', signal: AbortSignal.timeout(6500) };
    if (body) Object.assign(options, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const response = await fetch(path, options);
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(typeof result?.error === 'string' ? result.error : '联机服务没有返回有效结果。');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function mount({ roomId, maxSeats, defaults, onEnter, onSnapshot }) {
    const dialog = byId('room-dialog');
    const form = byId('room-create');
    const create = byId('room-create-submit');
    const roomNameInput = byId('room-name');
    const hostNameInput = byId('room-host-name');
    const seed = byId('room-seed');
    const players = byId('room-players');
    const agents = byId('room-agent-seats');
    const timeoutSelect = byId('room-timeout');
    const details = byId('room-details');
    const entrantList = byId('room-entrants');
    const hostPanel = byId('room-host');
    const inviteList = byId('room-invites');
    const start = byId('room-start');
    const closeMatch = byId('room-close-match');
    const errorNote = byId('room-dialog-error');
    const watch = byId('room-watch');
    const connectionSupported = ['http:', 'https:'].includes(location.protocol);
    const localUrl = new URL(location.pathname, location.href);
    byId('room-local-link').href = localUrl.href;

    let activeMatch = roomId;
    let shareUrl = '';
    let host = null;
    let snapshot = null;
    let pollTimer;
    let polling = false;
    let creating = false;
    let starting = false;
    let closing = false;
    let entrantsKey = '';
    let stalled = '';

    function statusText() {
      if (!activeMatch || !roomIdPattern.test(activeMatch)) return '房间编号无效。';
      if (!connectionSupported) return '请通过联机服务的网页地址打开观战链接。';
      if (snapshot?.status === 'closed') return '房间已关闭';
      if (stalled) return stalled;
      if (!snapshot) return '正在连接房间 ' + activeMatch + '…';
      if (snapshot.status === 'finished') return '对局已结束';
      if (snapshot.status === 'lobby') {
        const joined = snapshot.joinedAgentSeats ?? snapshot.entrants.filter(entrant => entrant.joined).length;
        const reserved = snapshot.agentSeats ?? snapshot.entrants.length;
        return '等待开局 · 外部 Agent ' + joined + '/' + reserved + ' 已入席';
      }
      if (snapshot.waiting) {
        const { seatId, deadlineAt } = snapshot.waiting;
        const agent = snapshot.entrants.find(entrant => entrant.seatId === seatId)?.agentName || seatId;
        const end = typeof deadlineAt === 'number' ? (deadlineAt < 1e12 ? deadlineAt * 1000 : deadlineAt) : Date.parse(deadlineAt);
        const remaining = Number.isFinite(end) ? ' · 剩余 ' + Math.max(0, Math.ceil((end - Date.now()) / 1000)) + ' 秒' : '';
        return '等待 ' + agent + ' 决策' + remaining;
      }
      return '联机对局进行中';
    }

    function seatName(seatId) {
      return globalThis.CityWorld.participants.find(seat => seat.id === seatId)?.name || seatId;
    }

    function updateStatus() {
      const active = activeMatch !== null;
      watch.hidden = !active;
      details.hidden = !active;
      form.hidden = active || !connectionSupported;
      byId('room-server-required').hidden = active || connectionSupported;
      setText(byId('room-toggle'), active ? '房间信息' : '联机房间');
      if (!active) return;
      const status = statusText();
      const title = snapshot?.roomName || '房间 ' + activeMatch;
      const policy = snapshot?.joinPolicy === 'open' ? 'MCP 公开房间' : '邀请码房间';
      const owner = snapshot?.hostName ? '房主 ' + snapshot.hostName : '';
      const meta = byId('room-meta');
      setText(byId('room-title'), snapshot ? title : '房间信息');
      meta.hidden = !snapshot;
      if (snapshot) {
        const seats = (snapshot.players ?? snapshot.game.players.length) + ' 个总席位';
        const limit = snapshot.turnTimeoutSec ? '单手限时 ' + snapshot.turnTimeoutSec + ' 秒' : '';
        setText(meta, ['编号 ' + activeMatch, policy, seats, limit, owner].filter(Boolean).join(' · '));
      }
      setText(byId('room-watch-status'), snapshot ? [title, owner, policy, status].filter(Boolean).join(' · ') : status);
      setText(byId('room-dialog-status'), status);
      byId('room-watch-link').value = shareUrl;
      byId('room-copy-watch').disabled = !shareUrl;
      hostPanel.hidden = !host || snapshot?.status === 'closed';
      const entrants = snapshot?.entrants ?? [];
      const key = JSON.stringify([snapshot?.status, entrants]);
      if (key !== entrantsKey) {
        entrantsKey = key;
        entrantList.replaceChildren(...entrants.map(entrant => {
          const row = document.createElement('li');
          const nameText = seatName(entrant.seatId) + ' · ' + (entrant.joined ? entrant.agentName || '已入席' : '等待入席');
          row.append(document.createTextNode(nameText));
          const stats = entrant.decisions;
          if (stats && (stats.total > 0 || snapshot?.status === 'running' || snapshot?.status === 'finished')) {
            const badge = document.createElement('span');
            badge.className = 'room-entrant-stats' + (stats.fallback > 0 ? ' is-fallback-warn' : '');
            badge.textContent = ' · 主动 ' + stats.agent + ' / 超时 ' + stats.fallback;
            row.append(badge);
          }
          return row;
        }));
      }
      const canStart = snapshot?.status === 'lobby' && host?.invites.every(invite =>
        entrants.some(entrant => entrant.seatId === invite.seatId && entrant.joined));
      start.hidden = Boolean(snapshot && snapshot.status !== 'lobby');
      start.disabled = !canStart || starting || closing || Boolean(stalled);
      byId('room-start-hint').hidden = start.hidden;
      setText(start, starting ? '正在开局…' : '开始联机对局');
      closeMatch.disabled = !snapshot || starting || closing || Boolean(stalled);
      setText(closeMatch, closing ? '正在关闭…' : '关闭房间');
    }

    function showError(text) {
      errorNote.textContent = text;
      errorNote.hidden = !text;
    }

    function validateSnapshot(data) {
      if (data.matchId !== activeMatch || !Number.isSafeInteger(data.revision) ||
        !roomStatuses.has(data.status) || !Array.isArray(data.entrants) ||
        !Array.isArray(data.game?.players) || !Array.isArray(data.game?.tiles) || !Array.isArray(data.game?.events)) {
        throw new Error('联机服务返回的房间数据不完整。');
      }
    }

    function applySnapshot(data) {
      validateSnapshot(data);
      stalled = '';
      if (!snapshot || data.revision > snapshot.revision) {
        snapshot = data;
        if (snapshot.status === 'closed') clearTimeout(pollTimer);
        onSnapshot(data);
      }
      updateStatus();
    }

    async function poll() {
      if (polling || !connectionSupported || !roomIdPattern.test(activeMatch || '') || terminalStatuses.has(snapshot?.status)) return;
      polling = true;
      let delay = pollInterval;
      try {
        const response = await roomRequest('/api/rooms/' + activeMatch);
        applySnapshot(response);
      } catch (error) {
        stalled = error.status === 404 ? '找不到联机房间 ' + activeMatch + '。' : '暂时无法连接房间，正在重试。';
        updateStatus();
        delay = error.status === 404 ? null : 2500;
      } finally {
        polling = false;
        if (delay !== null && !terminalStatuses.has(snapshot?.status)) pollTimer = setTimeout(poll, delay);
      }
    }

    function setWatchUrl(watchPath) {
      if (!roomIdPattern.test(activeMatch || '') || !connectionSupported) return;
      const preferred = typeof watchPath === 'string' && watchPath.startsWith('/') && !watchPath.startsWith('//')
        ? new URL(watchPath, localUrl) : localUrl;
      const url = new URL(preferred.origin === location.origin ? preferred.pathname : localUrl.pathname, localUrl);
      url.searchParams.set('room', activeMatch);
      shareUrl = url.href;
    }

    async function copy(text, input) {
      const feedback = byId('room-copy-feedback');
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        if (input) {
          input.focus();
          input.select();
          copied = document.execCommand('copy');
        }
      }
      setText(feedback, copied ? '已复制。' : '浏览器未允许直接复制。可选中内容手动复制。');
      feedback.hidden = false;
    }

    function showHostInvites() {
      byId('room-mcp-url').value = new URL('/mcp', location.origin).href;
      inviteList.replaceChildren(...host.invites.map(invite => {
        const row = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = seatName(invite.seatId) + ' · ' + invite.seatId;
        const key = document.createElement('code');
        key.textContent = invite.inviteCode;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '复制邀请码';
        button.setAttribute('aria-label', '复制' + seatName(invite.seatId) + '的邀请');
        button.onclick = () => void copy(invite.inviteCode);
        row.append(name, key, button);
        return row;
      }));
    }

    function syncSeatLimit() {
      if (!players.validity.valid) return;
      agents.max = String(players.valueAsNumber);
      if (agents.valueAsNumber > players.valueAsNumber) agents.value = agents.max;
    }

    players.max = String(maxSeats);
    players.addEventListener('input', syncSeatLimit);
    byId('room-toggle').onclick = () => {
      showError('');
      byId('room-copy-feedback').hidden = true;
      if (activeMatch === null && !creating && !form.dataset.ready) {
        const config = defaults();
        players.value = String(config.players);
        agents.value = String(Math.min(config.players, 2));
        syncSeatLimit();
        form.dataset.ready = 'yes';
      }
      updateStatus();
      if (!dialog.open) dialog.showModal();
    };
    byId('room-close').onclick = () => dialog.close();
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
    });
    byId('room-copy-watch').onclick = () => void copy(shareUrl, byId('room-watch-link'));
    byId('room-copy-mcp').onclick = () => {
      const address = byId('room-mcp-url');
      void copy(address.value, address);
    };

    form.onsubmit = async event => {
      event.preventDefault();
      if (creating || activeMatch !== null || !connectionSupported || !form.reportValidity()) return;
      showError('');
      creating = create.disabled = true;
      try {
        const agentSeats = agents.valueAsNumber;
        const roomName = roomNameInput.value.trim();
        const owner = hostNameInput.value.trim();
        const turnTimeoutSec = timeoutSelect ? Number(timeoutSelect.value) : undefined;
        const result = await roomRequest('/api/rooms', {
          seed: seed.value ? seed.valueAsNumber : null, players: players.valueAsNumber, agentSeats,
          ...(Number.isInteger(turnTimeoutSec) ? { turnTimeoutSec } : {}),
          ...(roomName ? { roomName } : {}), ...(owner ? { hostName: owner } : {}),
        });
        if (!roomIdPattern.test(result.matchId || '') || typeof result.hostToken !== 'string' ||
          !Array.isArray(result.invites) || result.invites.length !== agentSeats || result.invites.some(invite =>
            typeof invite.seatId !== 'string' || typeof invite.inviteCode !== 'string')) {
          throw new Error('联机服务没有返回完整的邀请信息。');
        }
        activeMatch = result.matchId;
        host = { token: result.hostToken, invites: result.invites };
        setWatchUrl(result.watchPath);
        showHostInvites();
        // The public URL includes only the room id. The host token and invites stay in this page.
        history.replaceState(null, '', shareUrl);
        onEnter(activeMatch);
        updateStatus();
        void poll();
      } catch (error) {
        showError(error.message || '建房失败，请稍后重试。');
      } finally {
        creating = create.disabled = false;
      }
    };

    start.onclick = async () => {
      if (starting || start.disabled || !host) return;
      showError('');
      starting = true;
      updateStatus();
      try {
        const result = await roomRequest('/api/rooms/' + activeMatch + '/start', { hostToken: host.token });
        applySnapshot(result);
        dialog.close();
      } catch (error) {
        showError(error.message || '开局失败，请稍后重试。');
      } finally {
        starting = false;
        updateStatus();
      }
    };

    closeMatch.onclick = async () => {
      if (closeMatch.disabled || !host || snapshot?.status === 'closed') return;
      if (!window.confirm('确定关闭这个房间？关闭后停止对局和入席，观战链接仍可查看最后的棋盘。')) return;
      showError('');
      closing = true;
      updateStatus();
      try {
        const result = await roomRequest('/api/rooms/' + activeMatch + '/close', { hostToken: host.token });
        applySnapshot(result);
      } catch (error) {
        showError(error.message || '关房失败，请稍后重试。');
      } finally {
        closing = false;
        updateStatus();
      }
    };

    setWatchUrl();
    updateStatus();
    if (activeMatch !== null) void poll();
    addEventListener('pagehide', () => clearTimeout(pollTimer), { once: true });
  }

  globalThis.CityRoomUI = { mount };
})();
