"use strict";

const { createHash, randomBytes, randomInt } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const defaultGame = require("../engine.js");

const maxRooms = 32;
const strategies = ["steady", "expand", "cash"];
const roomIdPattern = /^[A-Za-z0-9_-]{12}$/;
const submissionIdPattern = /^[A-Za-z0-9_-]{1,80}$/;
const agentAuditEvents = new Set(["agent_joined", "agent_turn", "model_rejected"]);

class GameError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function hash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function credentialHash(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new GameError(401, "seat_key_required", "需要有效的参赛密钥。");
  }
  return hash(token);
}

function displayText(value, max) {
  return typeof value === "string" ? value.replace(/[\p{C}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function displayMultilineText(value, max) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

function readStore(dataFile) {
  if (!dataFile) return {};
  try {
    const stored = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    if (stored.version !== 1 || !stored.rooms || typeof stored.rooms !== "object" || Array.isArray(stored.rooms)) {
      throw new Error("Invalid Monsoon room storage format");
    }
    return stored.rooms;
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function writeStore(dataFile, rooms) {
  if (!dataFile) return;
  const temporary = `${dataFile}.${process.pid}.new`;
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  fs.writeFileSync(temporary, JSON.stringify({ version: 1, rooms }), { mode: 0o600 });
  fs.renameSync(temporary, dataFile);
}

function event(room, type, player, text, data = {}, decisionId) {
  const { round, turn } = room.game;
  room.game.events.push({ type, round, turn, player, text, data, ...(decisionId ? { decisionId } : {}) });
}

function createRooms({ gameApi: CityGame = defaultGame, dataFile, turnTimeoutMs = 60000, clock = Date.now } = {}) {
  if (!Number.isSafeInteger(turnTimeoutMs) || turnTimeoutMs < 1 || turnTimeoutMs > 300000) {
    throw new RangeError("turnTimeoutMs must be an integer between 1 and 300000");
  }
  let rooms = readStore(dataFile);
  const waiters = new Map();

  function notify(matchId) {
    const group = waiters.get(matchId);
    if (!group || !group.size) return;
    for (const wake of [...group]) wake();
  }

  function roomTimeoutMs(room) {
    return Number.isSafeInteger(room?.turnTimeoutMs) && room.turnTimeoutMs >= 1 ? room.turnTimeoutMs : turnTimeoutMs;
  }

  // Commit the state and accepted-action receipt together before serving either to clients.
  function save(room) {
    room.revision += 1;
    const next = { ...rooms };
    if (room.status === "closed") {
      // Keep snapshots in closure order without using up visible room capacity.
      delete next[room.matchId];
      const closedIds = Object.keys(next).filter(id => next[id].status === "closed");
      if (closedIds.length >= maxRooms) delete next[closedIds[0]];
    }
    next[room.matchId] = room;
    writeStore(dataFile, next);
    rooms = next;
    notify(room.matchId);
    return room;
  }

  function find(matchId) {
    if (typeof matchId !== "string" || !roomIdPattern.test(matchId) || !Object.hasOwn(rooms, matchId)) {
      throw new GameError(404, "match_not_found", "找不到这个房间。");
    }
    return rooms[matchId];
  }

  function seatFor(room, key) {
    const seat = findSeat(room, credentialHash(key));
    if (!seat) throw new GameError(403, "seat_forbidden", "这个席位密钥无法用于该房间。");
    return seat;
  }

  function findSeat(room, digest) {
    return room.seats.find(seat => (seat.clientHash ?? seat.inviteHash) === digest);
  }

  function createRoom({ seed, players, agentSeats, roomName, hostName, turnTimeoutSec, maxRounds } = {}, hostHash, joinPolicy) {
    if (!Number.isInteger(players) || players < CityGame.rules.minPlayers || players > CityGame.rules.maxPlayers ||
        !Number.isInteger(agentSeats) || agentSeats < 1 || agentSeats > players) {
      throw new GameError(400, "invalid_seats", "房间须有 2–20 个席位，至少邀请 1 名外部 Agent。");
    }
    if (seed != null && (!Number.isSafeInteger(seed) || seed < 0 || seed > 999999999)) {
      throw new GameError(400, "invalid_seed", "种子须为 0–999999999 的整数。");
    }
    if (turnTimeoutSec != null && (!Number.isInteger(turnTimeoutSec) || turnTimeoutSec < 5 || turnTimeoutSec > 180)) {
      throw new GameError(400, "invalid_timeout", "单手思考时限须为 5–180 秒的整数。");
    }
    const minRounds = CityGame.rules.minRounds ?? 8;
    const maxRoundsLimit = CityGame.rules.maxRoundsLimit ?? 1024;
    const defaultRounds = CityGame.rules.tiles >= 80 ? 24 : CityGame.rules.maxRounds;
    const targetRounds = maxRounds ?? defaultRounds;
    if (!Number.isInteger(targetRounds) || targetRounds < minRounds || targetRounds > maxRoundsLimit) {
      throw new GameError(400, "invalid_rounds", `轮数须为 ${minRounds}–${maxRoundsLimit} 的整数。`);
    }
    if (Object.values(rooms).filter(room => room.status !== "closed").length >= maxRooms) {
      throw new GameError(503, "room_capacity", "此实例已达到房间上限。");
    }
    let matchId;
    do { matchId = randomBytes(9).toString("base64url"); } while (Object.hasOwn(rooms, matchId));
    const game = CityGame.create(seed ?? randomInt(1000000000), players, { maxRounds: targetRounds });
    const seats = game.players.slice(0, agentSeats).map(player => ({ seatId: player.id, agentName: null }));
    return {
      matchId, status: "lobby", game, waiting: null, revision: 0, hostHash, joinPolicy, seats, receipts: {},
      turnTimeoutMs: turnTimeoutSec != null ? turnTimeoutSec * 1000 : turnTimeoutMs,
      roomName: displayText(roomName, 48) || `瓜拉湾 ${matchId.slice(-4)}`,
      hostName: displayText(hostName, 48) || null,
    };
  }

  function createMatch(input) {
    const hostToken = randomBytes(32).toString("base64url");
    const room = createRoom(input, hash(hostToken), "invite");
    const invites = room.seats.map(seat => ({
      seatId: seat.seatId, inviteCode: randomBytes(32).toString("base64url"),
    }));
    for (const [index, invite] of invites.entries()) room.seats[index].inviteHash = hash(invite.inviteCode);
    save(room);
    return { matchId: room.matchId, hostToken, invites, watchPath: watchPath(room.matchId) };
  }

  function createOpenMatch(input, key) {
    const generated = key === undefined;
    const hostKey = generated ? randomBytes(32).toString("base64url") : key;
    const room = createRoom(input, credentialHash(hostKey), "open");
    if (!room.hostName) throw new GameError(400, "invalid_host_name", "请填写房主显示名称。");
    const summary = summarizeRoom(save(room));
    return generated ? { ...summary, hostKey } : summary;
  }

  function watchPath(matchId) {
    return `/?room=${matchId}`;
  }

  function seatDecisionStats(room) {
    const counts = new Map();
    for (const entry of room.game.events || []) {
      const source = entry.data?.source;
      if (source !== "external-agent" && source !== "fallback") continue;
      if (!counts.has(entry.player)) counts.set(entry.player, { agent: 0, fallback: 0, total: 0 });
      const stat = counts.get(entry.player);
      if (source === "external-agent") stat.agent += 1;
      else stat.fallback += 1;
      stat.total += 1;
    }
    return counts;
  }

  function summarizeRoom(room) {
    const { matchId, status, seats } = room;
    const joinPolicy = room.joinPolicy ?? "invite";
    const stats = seatDecisionStats(room);
    const entrants = seats.map(({ seatId, agentName }) => ({
      seatId, agentName, joined: Boolean(agentName),
      decisions: stats.get(seatId) ?? { agent: 0, fallback: 0, total: 0 },
    }));
    const joinedAgentSeats = entrants.filter(entry => entry.joined).length;
    return {
      matchId, status, joinPolicy, entrants, joinedAgentSeats,
      maxRounds: room.game.maxRounds,
      turnTimeoutSec: Math.max(1, Math.round(roomTimeoutMs(room) / 1000)),
      roomName: room.roomName ?? `瓜拉湾 ${matchId.slice(-4)}`,
      hostName: room.hostName ?? null,
      players: room.game.players.length, agentSeats: seats.length,
      openAgentSeats: status === "lobby" && joinPolicy === "open" ? seats.length - joinedAgentSeats : 0,
      watchPath: watchPath(matchId),
    };
  }

  function matchSummary({ matchId } = {}) {
    return summarizeRoom(find(matchId));
  }

  function listMatches() {
    const matches = Object.values(rooms).filter(room => room.status !== "closed").reverse().map(summarizeRoom);
    return {
      totalRooms: matches.length,
      activeRooms: matches.filter(match => match.status !== "finished").length,
      matches,
    };
  }

  function publicState(matchId, { sinceEvent } = {}) {
    const room = find(matchId);
    const { game, waiting, revision } = room;
    const { rng: _rng, events, ...snapshot } = game;
    const totalEvents = events.length;
    const offset = Number.isInteger(sinceEvent) && sinceEvent > 0 ? Math.min(sinceEvent, totalEvents) : 0;
    const exposedEvents = offset > 0 ? events.slice(offset) : events;
    return {
      ...summarizeRoom(room), revision,
      waiting: waiting && {
        seatId: waiting.seatId,
        decisionId: waiting.decisionId,
        deadlineAt: waiting.deadlineAt,
        remainingMs: Math.max(0, waiting.deadlineAt - clock()),
        ...(waiting.liveThought ? { liveThought: waiting.liveThought } : {}),
        ...(waiting.thoughtLog?.length ? { thoughtLog: waiting.thoughtLog } : {}),
      },
      eventOffset: offset,
      totalEvents,
      game: { ...snapshot, events: exposedEvents, seed: game.phase === "finished" ? game.seed : null },
    };
  }

  function updateOpenMatch({ matchId, players, agentSeats, maxRounds, turnTimeoutSec } = {}, key) {
    const current = find(matchId);
    if (current.joinPolicy !== "open") {
      throw new GameError(409, "browser_host_required", "邀请房不支持动态调整席位。");
    }
    if (credentialHash(key) !== current.hostHash) {
      throw new GameError(403, "host_forbidden", "只有房主可以调整房间设置。");
    }
    if (current.status !== "lobby") {
      throw new GameError(409, "match_started", "只有开赛前的候场房间可以调整席位或轮数。");
    }
    const joined = current.seats.filter(seat => Boolean(seat.agentName));
    const nextPlayers = players ?? current.game.players.length;
    const nextAgentSeats = agentSeats ?? current.seats.length;
    const nextRounds = maxRounds ?? current.game.maxRounds;
    const nextTimeoutMs = turnTimeoutSec != null ? turnTimeoutSec * 1000 : roomTimeoutMs(current);
    const minRounds = CityGame.rules.minRounds ?? 8;
    const maxRoundsLimit = CityGame.rules.maxRoundsLimit ?? 1024;
    if (!Number.isInteger(nextPlayers) || nextPlayers < CityGame.rules.minPlayers || nextPlayers > CityGame.rules.maxPlayers) {
      throw new GameError(400, "invalid_seats", "商号总数须为 2–20 的整数。");
    }
    if (!Number.isInteger(nextAgentSeats) || nextAgentSeats < 1 || nextAgentSeats > nextPlayers) {
      throw new GameError(400, "invalid_seats", "外部 Agent 席位须在 1 到商号总数之间。");
    }
    if (nextAgentSeats < joined.length) {
      throw new GameError(409, "seats_occupied", `已有 ${joined.length} 名 Agent 入座，外部席位不能少于已入座人数。`);
    }
    if (!Number.isInteger(nextRounds) || nextRounds < minRounds || nextRounds > maxRoundsLimit) {
      throw new GameError(400, "invalid_rounds", `轮数须为 ${minRounds}–${maxRoundsLimit} 的整数。`);
    }
    if (turnTimeoutSec != null && (!Number.isInteger(turnTimeoutSec) || turnTimeoutSec < 5 || turnTimeoutSec > 180)) {
      throw new GameError(400, "invalid_timeout", "单手思考时限须为 5–180 秒的整数。");
    }
    const room = structuredClone(current);
    const needsRebuild = nextPlayers !== current.game.players.length || nextRounds !== current.game.maxRounds;
    if (needsRebuild) {
      const freshGame = CityGame.create(current.game.seed, nextPlayers, { maxRounds: nextRounds });
      for (const entry of joined) {
        const seatId = entry.seatId;
        if (!freshGame.players.some(p => p.id === seatId)) {
          throw new GameError(409, "seats_occupied", "当前已有后排席位入座，无法缩减至该商号总数。");
        }
        event({ game: freshGame }, "agent_joined", seatId, `${entry.agentName} 已入座。`, { agentName: entry.agentName });
      }
      room.game = freshGame;
    }
    const byId = new Map(current.seats.map(seat => [seat.seatId, seat]));
    const nextSeats = [];
    for (const player of room.game.players) {
      const existing = byId.get(player.id);
      if (existing?.agentName) nextSeats.push({ ...existing });
    }
    for (const player of room.game.players) {
      if (nextSeats.length >= nextAgentSeats) break;
      if (!nextSeats.some(s => s.seatId === player.id)) {
        nextSeats.push({ seatId: player.id, agentName: null });
      }
    }
    const order = new Map(room.game.players.map((p, idx) => [p.id, idx]));
    nextSeats.sort((a, b) => order.get(a.seatId) - order.get(b.seatId));
    room.seats = nextSeats;
    room.turnTimeoutMs = nextTimeoutMs;
    save(room);
    return summarizeRoom(room);
  }

  function startOpenMatch({ matchId, fillEmptyWithBots = false } = {}, key) {
    const room = find(matchId);
    if (room.joinPolicy !== "open") {
      throw new GameError(409, "browser_host_required", "邀请房由建房网页的房主开局。");
    }
    startMatch(matchId, key, { fillEmptyWithBots });
    return matchSummary({ matchId });
  }

  function startMatch(matchId, hostToken, { fillEmptyWithBots = false } = {}) {
    const current = find(matchId);
    if (credentialHash(hostToken) !== current.hostHash) {
      throw new GameError(403, "host_forbidden", "只有房主可以开局。");
    }
    if (current.status === "closed") throw new GameError(409, "match_closed", "房间已经关闭。");
    if (current.status !== "lobby") return publicState(matchId);
    const joinedSeats = current.seats.filter(seat => Boolean(seat.agentName));
    const hasEmpty = joinedSeats.length < current.seats.length;
    if (hasEmpty) {
      if (!fillEmptyWithBots || current.joinPolicy !== "open") {
        throw new GameError(409, "waiting_for_entrants", "请等受邀的 Agent 全部入座。");
      }
      if (joinedSeats.length < 1) {
        throw new GameError(409, "waiting_for_entrants", "至少需要 1 名外部 Agent 入座后才能开局。");
      }
    }
    const room = structuredClone(current);
    if (hasEmpty && fillEmptyWithBots) {
      room.seats = room.seats.filter(seat => Boolean(seat.agentName));
    }
    room.status = "running";
    event(room, "match_started", null, "联网竞赛开局。");
    save(room);
    return publicState(matchId);
  }

  function closeRoom(current, hostToken) {
    if (credentialHash(hostToken) !== current.hostHash) {
      throw new GameError(403, "host_forbidden", "只有房主可以关闭房间。");
    }
    if (current.status === "closed") return current;
    return save({ ...current, status: "closed", waiting: null });
  }

  function closeOpenMatch({ matchId } = {}, key) {
    const current = find(matchId);
    if (current.joinPolicy !== "open") {
      throw new GameError(409, "browser_host_required", "邀请房由建房网页的房主关闭。");
    }
    return summarizeRoom(closeRoom(current, key));
  }

  function closeMatch(matchId, hostToken) {
    const current = find(matchId);
    if (current.joinPolicy === "open") {
      throw new GameError(409, "mcp_host_required", "公开房由房主通过 MCP 关闭。");
    }
    closeRoom(current, hostToken);
    return publicState(matchId);
  }

  function joinMatch({ matchId, agentName } = {}, key) {
    const current = find(matchId);
    if (current.status === "closed") throw new GameError(409, "match_closed", "房间已经关闭。");
    const name = displayText(agentName, 48);
    if (!name) throw new GameError(400, "invalid_agent_name", "请填写 Agent 名称。");
    const generated = key === undefined && current.joinPolicy === "open";
    const activeKey = generated ? randomBytes(32).toString("base64url") : key;
    const digest = credentialHash(activeKey);
    const assigned = findSeat(current, digest);
    if (!assigned && current.joinPolicy !== "open") {
      throw new GameError(403, "seat_forbidden", "这个房间需要由房主发放的席位邀请码。");
    }
    const seat = assigned ?? current.seats.find(entry => !entry.agentName);
    if (!seat) throw new GameError(409, "no_open_seats", "这个房间的外部 Agent 席位已满。");
    if (!seat.agentName) {
      if (current.status !== "lobby") throw new GameError(409, "match_started", "房间已经开局。");
      const room = structuredClone(current);
      const claimed = room.seats.find(entry => entry.seatId === seat.seatId);
      claimed.agentName = name;
      if (room.joinPolicy === "open") claimed.clientHash = digest;
      event(room, "agent_joined", seat.seatId, `${name} 已入座。`, { agentName: name });
      save(room);
    }
    return {
      matchId, seatId: seat.seatId, agentName: seat.agentName || name, status: current.status,
      ...(generated ? { seatKey: activeKey } : {}),
    };
  }

  function getTurn({ matchId } = {}, key) {
    const room = find(matchId);
    const seat = seatFor(room, key);
    if (!seat.agentName) throw new GameError(409, "join_required", "请先使用 join_match 入座。");
    const { game, waiting, status, revision } = room;
    const base = { matchId, seatId: seat.seatId, round: game.round, revision };
    // Personal history survives turns with no shop decision, and is safe to poll repeatedly.
    base.encounters = game.events.filter(e => e.type === "encounter" && e.player === seat.seatId)
      .map(e => ({ turn: e.turn, round: e.round, ...e.data }));
    if (status === "finished") return { ...base, status, winner: game.winner, standings: game.events.at(-1).data.standings };
    if (status === "closed") {
      return { ...base, status: "finished", matchStatus: status, winner: game.winner, standings: game.events.at(-1)?.data?.standings ?? [] };
    }
    if (waiting?.seatId !== seat.seatId || clock() >= waiting.deadlineAt) {
      return {
        ...base, status: "waiting", matchStatus: status, currentSeatId: game.current,
        turnTimeoutSec: Math.max(1, Math.round(roomTimeoutMs(room) / 1000)),
        pollAfterMs: 900,
      };
    }
    const player = game.players.find(entry => entry.id === seat.seatId);
    const tile = game.tiles[game.pending.tile];
    return {
      ...base, status: "decision", decisionId: waiting.decisionId, deadlineAt: waiting.deadlineAt,
      remainingMs: Math.max(0, waiting.deadlineAt - clock()),
      allowedActions: game.pending.choices,
      ...(game.pending.portfolio ? { boardSize: game.tiles.length, orderStatus: CityGame.orderStatus(game, seat.seatId) } : {}),
      offer: { ...game.pending, name: tile.name, rent: tile.rent, good: tile.good, level: tile.level, owner: tile.owner },
      player: { ...player, netWorth: CityGame.netWorth(game, seat.seatId) },
      rivals: game.players.filter(entry => entry.id !== seat.seatId).map(entry => ({
        id: entry.id, name: entry.name, position: entry.position, bankrupt: entry.bankrupt,
        netWorth: CityGame.netWorth(game, entry.id),
      })),
      weather: game.weather,
      recentEvents: game.events.filter(entry => !agentAuditEvents.has(entry.type)).slice(-8)
        .map(({ type, player, round, turn, text }) => ({ type, player, round, turn, text })),
    };
  }

  function waitForTurn({ matchId, waitMs = 0 } = {}, key, { signal } = {}) {
    const initial = getTurn({ matchId }, key);
    const budget = Number.isInteger(waitMs) ? Math.min(Math.max(waitMs, 0), 55000) : 0;
    if (initial.status !== "waiting" || budget <= 0 || signal?.aborted) {
      return Promise.resolve(initial);
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        const group = waiters.get(matchId);
        if (group) {
          group.delete(onChange);
          if (!group.size) waiters.delete(matchId);
        }
        signal?.removeEventListener?.("abort", onAbort);
      };
      const finish = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        try { resolve(getTurn({ matchId }, key)); } catch (err) { reject(err); }
      };
      const onChange = () => {
        if (settled) return;
        try {
          const latest = getTurn({ matchId }, key);
          if (latest.status !== "waiting") finish(latest);
        } catch (err) {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        }
      };
      if (!waiters.has(matchId)) waiters.set(matchId, new Set());
      waiters.get(matchId).add(onChange);
      signal?.addEventListener?.("abort", onAbort, { once: true });
      timer = setTimeout(() => {
        try { finish(getTurn({ matchId }, key)); } catch (err) {
          if (!settled) { settled = true; cleanup(); reject(err); }
        }
      }, budget);
      timer.unref?.();
    });
  }

  function complete(room) {
    room.waiting = null;
    if (room.game.phase === "finished") room.status = "finished";
  }

  function reportThought({ matchId, decisionId, stage = "thinking", thought, nextPlan } = {}, key) {
    const current = find(matchId);
    const seat = seatFor(current, key);
    if (!seat.agentName) throw new GameError(409, "join_required", "请先使用 join_match 入座。");
    const waiting = current.waiting;
    if (!waiting || waiting.seatId !== seat.seatId || clock() >= waiting.deadlineAt) {
      throw new GameError(409, "decision_unavailable", "当前未轮到你的席位，或该决策已超时关闭。");
    }
    if (decisionId && waiting.decisionId !== decisionId) {
      throw new GameError(409, "decision_unavailable", "指定的 decisionId 与当前回合不匹配。");
    }
    const cleanThought = displayMultilineText(thought, 4000);
    if (!cleanThought) throw new GameError(400, "invalid_thought", "请提供正在思考的内容。");
    const cleanStage = stage === "planning" ? "planning" : "thinking";
    const cleanPlan = displayText(nextPlan, 240);
    const room = structuredClone(current);
    const seq = (room.waiting.liveThought?.seq || 0) + 1;
    const entry = {
      stage: cleanStage,
      thought: cleanThought,
      ...(cleanPlan ? { nextPlan: cleanPlan } : {}),
      updatedAt: clock(),
      seq,
    };
    room.waiting.liveThought = entry;
    room.waiting.thoughtLog = [...(room.waiting.thoughtLog || []).slice(-11), entry];
    save(room);
    return {
      status: "recorded",
      matchId,
      seatId: seat.seatId,
      decisionId: room.waiting.decisionId,
      stage: cleanStage,
      seq,
    };
  }

  function submitAction({ matchId, decisionId, requestId, action, reason, thought, nextPlan, sellTile } = {}, key) {
    const current = find(matchId);
    const seat = seatFor(current, key);
    if (!seat.agentName) throw new GameError(409, "join_required", "请先使用 join_match 入座。");
    if (typeof requestId !== "string" || !submissionIdPattern.test(requestId)) {
      throw new GameError(400, "invalid_request_id", "请为本次提交提供有效的 requestId。");
    }
    const receiptKey = `${seat.seatId}:${requestId}`;
    const previous = current.receipts[receiptKey];
    if (previous) {
      if (previous.decisionId !== decisionId || previous.action !== action || previous.sellTile !== sellTile) {
        throw new GameError(409, "request_id_reused", "该 requestId 已用于另一项决定。");
      }
      return previous;
    }
    const waiting = current.waiting;
    if (waiting?.seatId !== seat.seatId || waiting.decisionId !== decisionId || clock() >= waiting.deadlineAt) {
      throw new GameError(409, "decision_unavailable", "这一手已关闭，或当前未轮到你的席位。");
    }
    const room = structuredClone(current);
    const note = displayText(reason, 400);
    const directThought = displayMultilineText(thought, 4000);
    const loggedThought = (current.waiting?.thoughtLog || []).map(item => item.thought).filter(Boolean).join("\n");
    const fullThought = directThought || loggedThought || (note.length > 0 ? note : "");
    const planText = displayText(nextPlan, 240) || current.waiting?.liveThought?.nextPlan || "";
    if (!room.game.pending.choices.includes(action) || !CityGame.applyDecision(room.game, action, {
      source: "external-agent", model: seat.agentName, reason: note, thought: fullThought, nextPlan: planText, requestId, sellTile,
    })) {
      if (!room.waiting.rejected) {
        room.waiting.rejected = true;
        event(room, "model_rejected", seat.seatId, `${seat.agentName} 提交了当前不允许的动作。`, {}, decisionId);
        save(room);
      }
      throw new GameError(422, "invalid_action", "请选择本回合提供的动作。卖铺须指定自己持有的格号，换铺或扩建须选 fundingTiles 中的格号。");
    }
    const resolution = room.game.events.findLast(entry => entry.decisionId === decisionId &&
      (entry.type === action || entry.data?.action === action));
    const receipt = { status: "accepted", matchId, seatId: seat.seatId, decisionId, requestId, action, paid: resolution?.data.paid ?? 0 };
    if (resolution?.data?.sale) {
      const { sale, proceeds, delta, balance } = resolution.data;
      Object.assign(receipt, { sellTile: sale.tile, soldName: sale.name, proceeds, delta, balance });
    }
    if (CityGame.arcades[resolution?.data?.kind]) {
      const { hits, beats, delta, balance } = resolution.data;
      receipt[resolution.data.kind] = { hits, beats, delta, balance };
      if (resolution.data.kind === "boat") receipt.boat.shortage = resolution.data.shortage;
    }
    room.receipts[receiptKey] = receipt;
    complete(room);
    save(room);
    return receipt;
  }

  function step(current, now) {
    const room = structuredClone(current);
    const { game, waiting } = room;
    if (waiting) {
      const trading = Boolean(game.pending.portfolio);
      const local = trading
        ? { action: "pass", reason: "Agent 未在时限内决定，本手不做交易。" }
        : CityGame.localDecision(game, strategies[game.players.findIndex(player => player.id === waiting.seatId) % strategies.length]);
      event(room, "fallback", waiting.seatId, trading ? local.reason : "Agent 出招超时，这一手由本地策略接管。", { action: local.action }, waiting.decisionId);
      CityGame.applyDecision(game, local.action, { ...local, source: "fallback" });
      complete(room);
    } else {
      CityGame.roll(game);
      if (game.phase === "decision") {
        const seat = room.seats.find(entry => entry.seatId === game.pending.player);
        if (seat) {
          room.waiting = { seatId: seat.seatId, decisionId: game.pending.id, deadlineAt: now + roomTimeoutMs(room) };
          event(room, "agent_turn", seat.seatId, `正在等待 ${seat.agentName} 决定。`, { choices: game.pending.choices, tile: game.pending.tile }, game.pending.id);
        } else {
          const index = game.players.findIndex(player => player.id === game.current);
          const local = CityGame.localDecision(game, strategies[index % strategies.length]);
          CityGame.applyDecision(game, local.action, { ...local, source: "local" });
        }
      }
      if (game.phase === "finished") room.status = "finished";
    }
    save(room);
  }

  function tick() {
    const now = clock();
    for (const room of Object.values(rooms)) {
      if (room.status === "running" && (!room.waiting || now >= room.waiting.deadlineAt)) step(room, now);
    }
  }

  function close() {
    for (const group of [...waiters.values()]) {
      for (const wake of [...group]) wake();
    }
    waiters.clear();
  }

  return {
    createMatch, publicState, startMatch, closeMatch, createOpenMatch, updateOpenMatch, startOpenMatch, closeOpenMatch,
    listMatches, matchSummary, joinMatch, getTurn, waitForTurn, reportThought, submitAction, tick, close,
  };
}

module.exports = { createRooms, GameError };
