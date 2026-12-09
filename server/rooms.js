"use strict";

const { createHash, randomBytes, randomInt } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const CityGame = require("../engine.js");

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

function createRooms({ dataFile, turnTimeoutMs = 20000, clock = Date.now } = {}) {
  if (!Number.isSafeInteger(turnTimeoutMs) || turnTimeoutMs < 1 || turnTimeoutMs > 120000) {
    throw new RangeError("turnTimeoutMs must be an integer between 1 and 120000");
  }
  let rooms = readStore(dataFile);

  // Commit the state and accepted-action receipt together before serving either to clients.
  function save(room) {
    room.revision += 1;
    const next = { ...rooms, [room.matchId]: room };
    writeStore(dataFile, next);
    rooms = next;
    return room;
  }

  function find(matchId) {
    if (typeof matchId !== "string" || !roomIdPattern.test(matchId) || !Object.hasOwn(rooms, matchId)) {
      throw new GameError(404, "match_not_found", "找不到这个房间。");
    }
    return rooms[matchId];
  }

  function seatFor(room, key) {
    const digest = credentialHash(key);
    const seat = room.seats.find(entry => entry.inviteHash === digest);
    if (!seat) throw new GameError(403, "seat_forbidden", "这个席位密钥无法用于该房间。");
    return seat;
  }

  function createMatch({ seed, players, agentSeats } = {}) {
    if (!Number.isInteger(players) || players < CityGame.rules.minPlayers || players > CityGame.rules.maxPlayers ||
        !Number.isInteger(agentSeats) || agentSeats < 1 || agentSeats > players) {
      throw new GameError(400, "invalid_seats", "房间须有 2–20 个席位，至少邀请 1 名外部 Agent。");
    }
    if (seed != null && (!Number.isSafeInteger(seed) || seed < 0 || seed > 999999999)) {
      throw new GameError(400, "invalid_seed", "种子须为 0–999999999 的整数。");
    }
    if (Object.keys(rooms).length >= maxRooms) {
      throw new GameError(503, "room_capacity", "此实例已达到房间上限。");
    }
    let matchId;
    do { matchId = randomBytes(9).toString("base64url"); } while (Object.hasOwn(rooms, matchId));
    const hostToken = randomBytes(32).toString("base64url");
    const game = CityGame.create(seed ?? randomInt(1000000000), players);
    const invites = game.players.slice(0, agentSeats).map(player => ({
      seatId: player.id, inviteCode: randomBytes(32).toString("base64url"),
    }));
    save({
      matchId, status: "lobby", game, waiting: null, revision: 0,
      hostHash: hash(hostToken), receipts: {},
      seats: invites.map(({ seatId, inviteCode }) => ({ seatId, inviteHash: hash(inviteCode), agentName: null })),
    });
    return { matchId, hostToken, invites, watchPath: `/?room=${matchId}` };
  }

  function publicState(matchId) {
    const room = find(matchId);
    const { game, status, waiting, revision, seats } = room;
    const { rng: _rng, ...snapshot } = game;
    return {
      matchId, status, revision,
      waiting: waiting && { seatId: waiting.seatId, decisionId: waiting.decisionId, deadlineAt: waiting.deadlineAt },
      entrants: seats.map(({ seatId, agentName }) => ({ seatId, agentName, joined: Boolean(agentName) })),
      game: { ...snapshot, seed: status === "finished" ? game.seed : null },
    };
  }

  function startMatch(matchId, hostToken) {
    const current = find(matchId);
    if (credentialHash(hostToken) !== current.hostHash) {
      throw new GameError(403, "host_forbidden", "只有房主可以开局。");
    }
    if (current.status !== "lobby") return publicState(matchId);
    if (current.seats.some(seat => !seat.agentName)) {
      throw new GameError(409, "waiting_for_entrants", "请等受邀的 Agent 全部入座。");
    }
    const room = structuredClone(current);
    room.status = "running";
    event(room, "match_started", null, "联网竞赛开局。");
    save(room);
    return publicState(matchId);
  }

  function joinMatch({ matchId, agentName } = {}, key) {
    const current = find(matchId);
    const seat = seatFor(current, key);
    const name = displayText(agentName, 48);
    if (!name) throw new GameError(400, "invalid_agent_name", "请填写 Agent 名称。");
    if (!seat.agentName) {
      if (current.status !== "lobby") throw new GameError(409, "match_started", "房间已经开局。");
      const room = structuredClone(current);
      room.seats.find(entry => entry.seatId === seat.seatId).agentName = name;
      event(room, "agent_joined", seat.seatId, `${name} 已入座。`, { agentName: name });
      save(room);
    }
    return { matchId, seatId: seat.seatId, agentName: seat.agentName || name, status: current.status };
  }

  function getTurn({ matchId } = {}, key) {
    const room = find(matchId);
    const seat = seatFor(room, key);
    if (!seat.agentName) throw new GameError(409, "join_required", "请先使用 join_match 入座。");
    const { game, waiting, status, revision } = room;
    const base = { matchId, seatId: seat.seatId, round: game.round, revision };
    if (status === "finished") return { ...base, status, winner: game.winner, standings: game.events.at(-1).data.standings };
    if (waiting?.seatId !== seat.seatId || clock() >= waiting.deadlineAt) {
      return { ...base, status: "waiting", matchStatus: status, currentSeatId: game.current, pollAfterMs: 900 };
    }
    const player = game.players.find(entry => entry.id === seat.seatId);
    const tile = game.tiles[game.pending.tile];
    return {
      ...base, status: "decision", decisionId: waiting.decisionId, deadlineAt: waiting.deadlineAt,
      allowedActions: game.pending.choices,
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

  function complete(room) {
    room.waiting = null;
    if (room.game.phase === "finished") room.status = "finished";
  }

  function submitAction({ matchId, decisionId, requestId, action, reason } = {}, key) {
    const current = find(matchId);
    const seat = seatFor(current, key);
    if (!seat.agentName) throw new GameError(409, "join_required", "请先使用 join_match 入座。");
    if (typeof requestId !== "string" || !submissionIdPattern.test(requestId)) {
      throw new GameError(400, "invalid_request_id", "请为本次提交提供有效的 requestId。");
    }
    const receiptKey = `${seat.seatId}:${requestId}`;
    const previous = current.receipts[receiptKey];
    if (previous) {
      if (previous.decisionId !== decisionId || previous.action !== action) {
        throw new GameError(409, "request_id_reused", "该 requestId 已用于另一项决定。");
      }
      return previous;
    }
    const waiting = current.waiting;
    if (waiting?.seatId !== seat.seatId || waiting.decisionId !== decisionId || clock() >= waiting.deadlineAt) {
      throw new GameError(409, "decision_unavailable", "这一手已关闭，或当前未轮到你的席位。");
    }
    const room = structuredClone(current);
    const note = displayText(reason, 180);
    if (!room.game.pending.choices.includes(action) || !CityGame.applyDecision(room.game, action, {
      source: "external-agent", model: seat.agentName, reason: note, requestId,
    })) {
      if (!room.waiting.rejected) {
        room.waiting.rejected = true;
        event(room, "model_rejected", seat.seatId, `${seat.agentName} 提交了当前不允许的动作。`, {}, decisionId);
        save(room);
      }
      throw new GameError(422, "invalid_action", "请选择本回合提供的动作。");
    }
    const resolution = room.game.events.findLast(entry => entry.decisionId === decisionId && entry.type === action);
    const receipt = { status: "accepted", matchId, seatId: seat.seatId, decisionId, requestId, action, paid: resolution?.data.paid ?? 0 };
    room.receipts[receiptKey] = receipt;
    complete(room);
    save(room);
    return receipt;
  }

  function step(current, now) {
    const room = structuredClone(current);
    const { game, waiting } = room;
    if (waiting) {
      const local = CityGame.localDecision(game, strategies[game.players.findIndex(player => player.id === waiting.seatId) % strategies.length]);
      event(room, "fallback", waiting.seatId, "Agent 出招超时，这一手由本地策略接管。", { action: local.action }, waiting.decisionId);
      CityGame.applyDecision(game, local.action, { source: "fallback", reason: local.reason });
      complete(room);
    } else {
      CityGame.roll(game);
      if (game.phase === "decision") {
        const seat = room.seats.find(entry => entry.seatId === game.pending.player);
        if (seat) {
          room.waiting = { seatId: seat.seatId, decisionId: game.pending.id, deadlineAt: now + turnTimeoutMs };
          event(room, "agent_turn", seat.seatId, `正在等待 ${seat.agentName} 决定。`, {}, game.pending.id);
        } else {
          const index = game.players.findIndex(player => player.id === game.current);
          const local = CityGame.localDecision(game, strategies[index % strategies.length]);
          CityGame.applyDecision(game, local.action, { source: "local", reason: local.reason });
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

  return { createMatch, publicState, startMatch, joinMatch, getTurn, submitAction, tick };
}

module.exports = { createRooms, GameError };
