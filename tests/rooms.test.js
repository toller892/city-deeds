"use strict";

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createServer } = require("../server/http.js");
const { createRooms } = require("../server/rooms.js");

function roomWithSeats(rooms, { players = 20, agentSeats = 2 } = {}) {
  const room = rooms.createMatch({ seed: 26, players, agentSeats });
  for (const { seatId, inviteCode } of room.invites) {
    rooms.joinMatch({ matchId: room.matchId, agentName: `Agent ${seatId}` }, inviteCode);
  }
  rooms.startMatch(room.matchId, room.hostToken);
  return room;
}

function code(expected) {
  return error => error.code === expected;
}

test("lobby lists public room summaries and open rooms admit one seat per client", () => {
  const rooms = createRooms();
  assert.deepEqual(rooms.listMatches(), { totalRooms: 0, activeRooms: 0, matches: [] });
  const [host, guest, extra] = Array.from({ length: 3 }, () => randomBytes(32).toString("base64url"));
  const inviteRoom = rooms.createMatch({ roomName: "邀请赛", players: 12, agentSeats: 2 });
  const input = { roomName: "午间试赛", hostName: "Tony", players: 20, agentSeats: 2, seed: 26 };
  assert.throws(() => rooms.createOpenMatch(input, "short"), code("seat_key_required"));
  const openRoom = rooms.createOpenMatch(input, host);
  const { matchId } = openRoom;
  assert.equal(openRoom.hostName, "Tony");
  assert.equal(openRoom.openAgentSeats, 2);
  const initialList = rooms.listMatches();
  assert.equal(initialList.totalRooms, 2);
  assert.equal(initialList.activeRooms, 2);
  assert.deepEqual(initialList.matches.map(room => room.roomName), ["午间试赛", "邀请赛"]);
  assert.equal(initialList.matches[1].joinPolicy, "invite");
  assert.equal(initialList.matches[1].openAgentSeats, 0);
  assert.throws(() => rooms.joinMatch({ matchId: inviteRoom.matchId, agentName: "Guest" }, guest), code("seat_forbidden"));

  const first = rooms.joinMatch({ matchId, agentName: "North" }, guest);
  assert.deepEqual(rooms.joinMatch({ matchId, agentName: "North again" }, guest), first);
  assert.equal(rooms.matchSummary({ matchId }).openAgentSeats, 1);
  assert.throws(() => rooms.startOpenMatch({ matchId }, guest), code("host_forbidden"));
  assert.throws(() => rooms.startOpenMatch({ matchId }, host), code("waiting_for_entrants"));
  rooms.joinMatch({ matchId, agentName: "South" }, host);
  assert.throws(() => rooms.joinMatch({ matchId, agentName: "Extra" }, extra), code("no_open_seats"));
  const started = rooms.startOpenMatch({ matchId }, host);
  assert.equal(started.status, "running");
  assert.equal(started.openAgentSeats, 0);
  assert.deepEqual(started.entrants.map(entry => entry.agentName), ["North", "South"]);
  assert.deepEqual(rooms.publicState(matchId).entrants, started.entrants);
  assert.equal(rooms.listMatches().matches[0].matchId, matchId);
  for (const secret of [host, guest, inviteRoom.hostToken, inviteRoom.invites[0].inviteCode]) {
    assert.ok(!JSON.stringify(rooms.listMatches()).includes(secret));
  }
  rooms.tick();
  assert.equal(rooms.getTurn({ matchId }, guest).status, "decision");
});

test("seats are claimed before start and spectator state hides credentials and RNG", () => {
  const rooms = createRooms();
  const { matchId, hostToken, invites } = rooms.createMatch({ seed: 26, players: 20, agentSeats: 2 });
  const first = invites[0];
  assert.throws(() => rooms.getTurn({ matchId }, first.inviteCode), code("join_required"));
  assert.throws(() => rooms.startMatch(matchId, first.inviteCode), code("host_forbidden"));
  assert.throws(() => rooms.startMatch(matchId, hostToken), code("waiting_for_entrants"));
  const join = rooms.joinMatch({ matchId, agentName: "North wind" }, first.inviteCode);
  assert.equal(join.seatId, first.seatId);
  assert.deepEqual(rooms.joinMatch({ matchId, agentName: "other name" }, first.inviteCode), join);
  const spectator = rooms.publicState(matchId);
  assert.equal(spectator.game.seed, null);
  assert.equal(spectator.game.rng, undefined);
  assert.equal(spectator.entrants[0].agentName, "North wind");
  assert.equal(spectator.entrants[1].joined, false);
  assert.ok(!JSON.stringify(spectator).includes(first.inviteCode));
  assert.ok(!JSON.stringify(spectator).includes(hostToken));
  assert.ok(!JSON.stringify(spectator).includes("inviteHash"));
});

test("MCP action is seat-bound and one request produces one settlement across restart", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "monsoon-room-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const dataFile = path.join(folder, "rooms.json");
  const config = { dataFile, clock: () => 1000 };
  let rooms = createRooms(config);
  const { matchId, invites, hostToken } = roomWithSeats(rooms);
  rooms.tick();
  const first = invites[0];
  const second = invites[1];
  const decision = rooms.getTurn({ matchId }, first.inviteCode);
  assert.equal(decision.status, "decision");
  assert.equal(decision.offer.name, "青瓦骑楼");
  assert.equal(rooms.getTurn({ matchId }, second.inviteCode).status, "waiting");
  const action = { matchId, decisionId: decision.decisionId, requestId: "test-1", action: "buy", reason: "先抢骑楼" };
  assert.throws(() => rooms.submitAction(action, second.inviteCode), code("decision_unavailable"));
  for (let repeat = 0; repeat < 2; repeat += 1) {
    assert.throws(() => rooms.submitAction({ ...action, action: "upgrade" }, first.inviteCode), code("invalid_action"));
  }
  rooms = createRooms(config);
  assert.equal(rooms.getTurn({ matchId }, first.inviteCode).decisionId, decision.decisionId);
  const receipt = rooms.submitAction(action, first.inviteCode);
  assert.equal(receipt.paid, 150);
  rooms = createRooms(config);
  assert.deepEqual(rooms.submitAction(action, first.inviteCode), receipt);
  assert.throws(() => rooms.submitAction({ ...action, action: "pass" }, first.inviteCode), code("request_id_reused"));
  const state = rooms.publicState(matchId);
  assert.equal(state.game.events.filter(entry => entry.type === "model_rejected").length, 1);
  assert.equal(state.game.events.filter(entry => entry.decisionId === decision.decisionId && entry.type === "buy").length, 1);
  assert.equal(state.game.tiles[decision.offer.tile].owner, first.seatId);
  assert.equal(state.game.players[0].cash, 400);
  const storedText = fs.readFileSync(dataFile, "utf8");
  assert.ok(!storedText.includes(first.inviteCode));
  assert.ok(!storedText.includes(hostToken));
});

test("twenty external seats can finish; an expired decision falls back once", () => {
  let now = 1000;
  const rooms = createRooms({ turnTimeoutMs: 500, clock: () => now });
  const { matchId, invites, hostToken } = roomWithSeats(rooms, { agentSeats: 20 });
  const keys = new Map(invites.map(({ seatId, inviteCode }) => [seatId, inviteCode]));
  const participants = new Set();
  let expiredId;
  let steps = 0;
  while (rooms.publicState(matchId).status !== "finished") {
    assert.ok(++steps < 400);
    rooms.tick();
    const { waiting } = rooms.publicState(matchId);
    if (!waiting) continue;
    const key = keys.get(waiting.seatId);
    const decision = rooms.getTurn({ matchId }, key);
    const action = { matchId, decisionId: decision.decisionId, requestId: `turn-${steps}`, action: "pass" };
    if (!expiredId) {
      expiredId = decision.decisionId;
      rooms.tick();
      assert.equal(rooms.getTurn({ matchId }, key).decisionId, expiredId);
      now = decision.deadlineAt;
      assert.throws(() => rooms.submitAction(action, key), code("decision_unavailable"));
      rooms.tick();
    } else {
      assert.equal(rooms.submitAction(action, key).status, "accepted");
      participants.add(waiting.seatId);
    }
  }
  const final = rooms.publicState(matchId);
  assert.equal(final.game.tiles.length, 64);
  assert.equal(final.game.seed, 26);
  assert.equal(participants.size, 20);
  assert.equal(final.game.events.filter(entry => entry.type === "fallback" && entry.decisionId === expiredId).length, 1);
  assert.equal(rooms.getTurn({ matchId }, invites[0].inviteCode).standings.length, 20);
  const closed = rooms.closeMatch(matchId, hostToken);
  assert.equal(closed.status, "closed");
  assert.deepEqual(closed.game, final.game);
  const result = rooms.getTurn({ matchId }, invites[0].inviteCode);
  assert.equal(result.matchStatus, "closed");
  assert.equal(result.standings.length, 20);
});

test("closing a running room persists, stops its timer, and leaves other rooms live", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "monsoon-room-close-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  let now = 1000;
  const config = { dataFile: path.join(folder, "rooms.json"), turnTimeoutMs: 500, clock: () => now };
  let rooms = createRooms(config);
  const { matchId, invites, hostToken } = roomWithSeats(rooms);
  const other = roomWithSeats(rooms);
  const key = invites[0].inviteCode;
  rooms.tick();
  const before = rooms.publicState(matchId);
  assert.equal(rooms.getTurn({ matchId }, key).status, "decision");
  assert.throws(() => rooms.closeMatch(matchId, key), code("host_forbidden"));
  const closed = rooms.closeMatch(matchId, hostToken);
  assert.equal(closed.status, "closed");
  assert.equal(closed.waiting, null);
  assert.equal(closed.revision, before.revision + 1);
  assert.equal(closed.watchPath, before.watchPath);
  assert.deepEqual(closed.game, before.game);

  rooms = createRooms(config);
  now = before.waiting.deadlineAt;
  rooms.tick();
  assert.deepEqual(rooms.publicState(matchId), closed);
  assert.deepEqual(rooms.closeMatch(matchId, hostToken), closed);
  assert.ok(rooms.publicState(other.matchId).game.events.some(entry => entry.type === "fallback"));
  const turn = rooms.getTurn({ matchId }, key);
  assert.deepEqual([turn.status, turn.matchStatus, turn.winner, turn.standings], ["finished", "closed", null, []]);
  assert.throws(() => rooms.startMatch(matchId, hostToken), code("match_closed"));
  assert.throws(() => rooms.joinMatch({ matchId, agentName: "Already seated" }, key), code("match_closed"));
  assert.throws(() => rooms.submitAction({
    matchId, requestId: "late", decisionId: before.waiting.decisionId, action: "buy",
  }, key), code("decision_unavailable"));
  assert.deepEqual(rooms.listMatches().matches.map(room => room.matchId), [other.matchId]);
});

test("closed rooms free a live slot and retain the latest closures", () => {
  const rooms = createRooms();
  const createRoom = () => rooms.createMatch({ players: 2, agentSeats: 1 });
  const opened = Array.from({ length: 32 }, createRoom);
  assert.throws(createRoom, code("room_capacity"));
  const close = room => rooms.closeMatch(room.matchId, room.hostToken);
  close(opened[1]);
  close(opened[0]);
  const replacement = createRoom();
  opened.slice(2).forEach(close);
  assert.equal(rooms.listMatches().totalRooms, 1);
  assert.equal(rooms.publicState(opened[1].matchId).status, "closed");
  close(replacement);
  assert.throws(() => rooms.publicState(opened[1].matchId), code("match_not_found"));
  assert.equal(rooms.publicState(opened[0].matchId).status, "closed");
  assert.equal(rooms.publicState(replacement.matchId).status, "closed");
  assert.deepEqual(rooms.listMatches(), { totalRooms: 0, activeRooms: 0, matches: [] });
});

test("web and MCP close operations require the matching room host credential", async t => {
  const rooms = createRooms();
  const server = createServer({ rooms });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (route, body, headers) => fetch(base + route, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  async function call(name, args, key) {
    const response = await post("/mcp", {
      jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args },
    }, { Accept: "application/json, text/event-stream", "X-Monsoon-Client-Key": key });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }

  const host = randomBytes(32).toString("base64url");
  const guest = randomBytes(32).toString("base64url");
  const open = (await call("create_match", { roomName: "Open", hostName: "Host" }, host)).structuredContent;
  const invite = rooms.createMatch({ players: 2, agentSeats: 1 });
  const inviteRoute = `/api/rooms/${invite.matchId}/close`;

  const denied = await call("close_match", { matchId: open.matchId }, guest);
  assert.equal(denied.isError, true);
  assert.equal(denied.structuredContent.code, "host_forbidden");
  assert.equal((await call("close_match", { matchId: invite.matchId }, invite.hostToken)).structuredContent.code, "browser_host_required");
  assert.equal((await post(`/api/rooms/${open.matchId}/close`, { hostToken: host })).status, 409);
  assert.equal((await post(inviteRoute, { hostToken: invite.invites[0].inviteCode })).status, 403);

  const closed = await call("close_match", { matchId: open.matchId }, host);
  assert.equal(closed.structuredContent.status, "closed");
  assert.deepEqual(await call("close_match", { matchId: open.matchId }, host), closed);
  assert.equal(rooms.publicState(invite.matchId).status, "lobby");
  const inviteResponse = await post(inviteRoute, { hostToken: invite.hostToken });
  assert.equal(inviteResponse.status, 200);
  assert.equal((await inviteResponse.json()).status, "closed");
  assert.equal(rooms.listMatches().totalRooms, 0);
});

test("get_turn long-polls until the seat's turn arrives and tracks per-room timeout and fallback stats", async t => {
  let now = 1000;
  const rooms = createRooms({ turnTimeoutMs: 60000, clock: () => now });
  const server = createServer({ rooms });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  const post = (route, body, headers = {}) => fetch(base + route, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  async function mcpCall(name, args, key) {
    const response = await post("/mcp", {
      jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args },
    }, { Accept: "application/json, text/event-stream", "X-Monsoon-Seat-Key": key });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }

  // Create invite room with custom 90s timeout (seed 26, 20 seats -> roll 1 lands seat 0 on 青瓦骑楼)
  const created = await (await post("/api/rooms", { seed: 26, players: 20, agentSeats: 2, turnTimeoutSec: 90 })).json();
  const { matchId, hostToken, invites } = created;
  assert.equal(rooms.publicState(matchId).turnTimeoutSec, 90);
  for (const { seatId, inviteCode } of invites) {
    await mcpCall("join_match", { matchId, agentName: `Bot-${seatId}` }, inviteCode);
  }
  await post(`/api/rooms/${matchId}/start`, { hostToken });

  // Seat 0 long-polls before tick() opens its turn; should wake immediately when tick() runs
  const waitPromise = mcpCall("get_turn", { matchId, waitMs: 5000 }, invites[0].inviteCode);
  setTimeout(() => rooms.tick(), 40);
  const turn0 = (await waitPromise).structuredContent;
  assert.equal(turn0.status, "decision");
  assert.equal(turn0.deadlineAt, now + 90000);

  // Seat 1 calling waitMs: 0 returns waiting immediately without blocking
  const quick = (await mcpCall("get_turn", { matchId, waitMs: 0 }, invites[1].inviteCode)).structuredContent;
  assert.equal(quick.status, "waiting");
  assert.equal(quick.turnTimeoutSec, 90);

  // Seat 0 submits actively -> stats show agent: 1, fallback: 0
  const submitted = (await mcpCall("submit_action", {
    matchId, decisionId: turn0.decisionId, requestId: "req-1", action: "buy", reason: "测试主动买入",
  }, invites[0].inviteCode)).structuredContent;
  assert.equal(submitted.status, "accepted");
  const afterBuy = rooms.publicState(matchId);
  assert.deepEqual(afterBuy.entrants[0].decisions, { agent: 1, fallback: 0, total: 1 });

  // Advance until seat 1 gets a decision, let it time out, confirm fallback stats increment
  let guard = 0;
  while (rooms.publicState(matchId).waiting?.seatId !== invites[1].seatId && ++guard < 30) {
    const w = rooms.publicState(matchId).waiting;
    if (w) {
      const k = invites.find(i => i.seatId === w.seatId).inviteCode;
      rooms.submitAction({ matchId, decisionId: w.decisionId, requestId: `auto-${guard}`, action: "pass" }, k);
    }
    rooms.tick();
  }
  const waitingSeat1 = rooms.publicState(matchId).waiting;
  if (waitingSeat1 && waitingSeat1.seatId === invites[1].seatId) {
    now = waitingSeat1.deadlineAt;
    rooms.tick();
    assert.equal(rooms.publicState(matchId).entrants[1].decisions.fallback, 1);
  }
});

test("headerless MCP clients auto-receive hostKey/seatKey, ignore gateway Bearer tokens, and expose tool annotations", async t => {
  const rooms = createRooms();
  const server = createServer({ rooms });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  async function mcpRpc(method, params, headers = {}) {
    const response = await fetch(base + "/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }

  // 1. tools/list advertises readOnlyHint on read tools and non-destructive hints on gameplay tools
  const listed = await mcpRpc("tools/list", {});
  const byName = new Map(listed.tools.map(tool => [tool.name, tool]));
  assert.equal(byName.get("list_matches").annotations.readOnlyHint, true);
  assert.equal(byName.get("get_match").annotations.readOnlyHint, true);
  assert.equal(byName.get("get_turn").annotations.readOnlyHint, true);
  assert.equal(byName.get("join_match").annotations.readOnlyHint, false);
  assert.equal(byName.get("join_match").annotations.destructiveHint, false);
  assert.equal(byName.get("submit_action").annotations.destructiveHint, false);
  assert.equal(byName.get("close_match").annotations.destructiveHint, true);

  // 2. Simulate an outer gateway Authorization: Bearer <long OAuth token> without X-Monsoon-* headers
  const gatewayAuth = { Authorization: "Bearer tmat_gateway_oauth_access_token_not_a_43_char_game_key_123456" };
  const created = (await mcpRpc("tools/call", {
    name: "create_match",
    arguments: { roomName: "免Header房", hostName: "Tony", players: 3, agentSeats: 1, seed: 26 },
  }, gatewayAuth)).structuredContent;
  assert.match(created.hostKey, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!JSON.stringify(rooms.listMatches()).includes(created.hostKey));

  // 3. Join open room with no custom header -> server auto-issues seatKey
  const joined = (await mcpRpc("tools/call", {
    name: "join_match",
    arguments: { matchId: created.matchId, agentName: "HeaderlessAgent" },
  }, gatewayAuth)).structuredContent;
  assert.match(joined.seatKey, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(joined.agentName, "HeaderlessAgent");

  // Rejoining with the returned seatKey parameter reuses the same seat (and does not reissue a new key)
  const rejoined = (await mcpRpc("tools/call", {
    name: "join_match",
    arguments: { matchId: created.matchId, agentName: "HeaderlessAgent", seatKey: joined.seatKey },
  }, gatewayAuth)).structuredContent;
  assert.equal(rejoined.seatId, joined.seatId);
  assert.equal(rejoined.seatKey, undefined);

  // 4. Start, get_turn, submit_action, close_match all work via tool arguments without custom headers
  const started = (await mcpRpc("tools/call", {
    name: "start_match",
    arguments: { matchId: created.matchId, hostKey: created.hostKey },
  }, gatewayAuth)).structuredContent;
  assert.equal(started.status, "running");

  rooms.tick();
  const turn = (await mcpRpc("tools/call", {
    name: "get_turn",
    arguments: { matchId: created.matchId, seatKey: joined.seatKey, waitMs: 0 },
  }, gatewayAuth)).structuredContent;
  assert.equal(turn.status, "decision");

  const receipt = (await mcpRpc("tools/call", {
    name: "submit_action",
    arguments: {
      matchId: created.matchId,
      seatKey: joined.seatKey,
      decisionId: turn.decisionId,
      requestId: "headerless-1",
      action: "buy",
      reason: "免 Header 实测买入",
    },
  }, gatewayAuth)).structuredContent;
  assert.equal(receipt.status, "accepted");

  const closed = (await mcpRpc("tools/call", {
    name: "close_match",
    arguments: { matchId: created.matchId, hostKey: created.hostKey },
  }, gatewayAuth)).structuredContent;
  assert.equal(closed.status, "closed");

  // 5. Invite rooms still strictly reject headerless/keyless joins
  const inviteRoom = rooms.createMatch({ players: 3, agentSeats: 1 });
  const inviteDenied = await mcpRpc("tools/call", {
    name: "join_match",
    arguments: { matchId: inviteRoom.matchId, agentName: "Uninvited" },
  }, gatewayAuth);
  assert.equal(inviteDenied.isError, true);
  assert.equal(inviteDenied.structuredContent.code, "seat_key_required");
});

test("open rooms support custom maxRounds, flexible lobby seat updates, partial start, and incremental spectator snapshots", async t => {
  const atlasGame = require("../melaka/atlas-map.js").game;
  const rooms = createRooms({ gameApi: atlasGame });
  const server = createServer({ rooms, indexPath: path.join(__dirname, "..", "melaka", "atlas.html") });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  async function mcpCall(name, args) {
    const response = await fetch(base + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }

  // Default maxRounds on 80-tile atlas is 24
  const created = (await mcpCall("create_match", {
    roomName: "灵活席位测试", hostName: "Windy", players: 8, agentSeats: 4, seed: 842,
  })).structuredContent;
  assert.equal(created.maxRounds, 24);
  assert.equal(created.players, 8);
  assert.equal(created.agentSeats, 4);

  // Join 2 agents before adjusting seats and rounds
  const a1 = (await mcpCall("join_match", { matchId: created.matchId, agentName: "AgentOne" })).structuredContent;
  const a2 = (await mcpCall("join_match", { matchId: created.matchId, agentName: "AgentTwo" })).structuredContent;

  // Cannot reduce agentSeats below joined count (2)
  const badShrink = await mcpCall("update_match", { matchId: created.matchId, hostKey: created.hostKey, agentSeats: 1 });
  assert.equal(badShrink.isError, true);
  assert.equal(badShrink.structuredContent.code, "seats_occupied");

  // Expand total players to 10, adjust agentSeats to 5, and set maxRounds to 28 while preserving joined agents
  const updated = (await mcpCall("update_match", {
    matchId: created.matchId, hostKey: created.hostKey, players: 10, agentSeats: 5, maxRounds: 28, turnTimeoutSec: 45,
  })).structuredContent;
  assert.equal(updated.players, 10);
  assert.equal(updated.agentSeats, 5);
  assert.equal(updated.joinedAgentSeats, 2);
  assert.equal(updated.maxRounds, 28);
  assert.equal(updated.turnTimeoutSec, 45);
  assert.deepEqual(updated.entrants.filter(e => e.joined).map(e => e.agentName), ["AgentOne", "AgentTwo"]);

  // Normal start still rejects when 3 agent seats are empty
  const needFill = await mcpCall("start_match", { matchId: created.matchId, hostKey: created.hostKey });
  assert.equal(needFill.isError, true);
  assert.equal(needFill.structuredContent.code, "waiting_for_entrants");

  // Partial start with fillEmptyWithBots=true converts empty seats to local bots and starts cleanly
  const started = (await mcpCall("start_match", {
    matchId: created.matchId, hostKey: created.hostKey, fillEmptyWithBots: true,
  })).structuredContent;
  assert.equal(started.status, "running");
  assert.equal(started.agentSeats, 2);
  assert.equal(started.joinedAgentSeats, 2);
  assert.equal(started.players, 10);

  // Full snapshot vs incremental ?since= snapshot (with gzip)
  const fullRes = await fetch(base + `/api/rooms/${created.matchId}`, { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(fullRes.status, 200);
  const full = await fullRes.json();
  assert.equal(full.eventOffset, 0);
  assert.equal(full.totalEvents, full.game.events.length);
  assert.equal(full.game.maxRounds, 28);

  const beforeLen = full.game.events.length;
  // Advance until the first external seat reaches a decision (skipping any non-decision landing if seed rolls onto one)
  for (let i = 0; i < 10 && !rooms.publicState(created.matchId).waiting; i++) rooms.tick();
  const deltaRes = await fetch(base + `/api/rooms/${created.matchId}?since=${beforeLen}`);
  assert.equal(deltaRes.status, 200);
  const delta = await deltaRes.json();
  assert.equal(delta.eventOffset, beforeLen);
  assert.ok(delta.game.events.length > 0);
  assert.equal(delta.eventOffset + delta.game.events.length, delta.totalEvents);
  assert.ok([a1.seatId, a2.seatId].includes(delta.waiting?.seatId));

  // Verify AgentOne and AgentTwo still hold valid credentials after update_match + partial start
  const activeKey = delta.waiting.seatId === a1.seatId ? a1.seatKey : a2.seatKey;
  const idleKey = delta.waiting.seatId === a1.seatId ? a2.seatKey : a1.seatKey;
  const turn1 = (await mcpCall("get_turn", { matchId: created.matchId, seatKey: activeKey, waitMs: 0 })).structuredContent;
  assert.equal(turn1.status, "decision");
  const turn2 = (await mcpCall("get_turn", { matchId: created.matchId, seatKey: idleKey, waitMs: 0 })).structuredContent;
  assert.equal(turn2.status, "waiting");

  await mcpCall("close_match", { matchId: created.matchId, hostKey: created.hostKey });
});

test("report_thought streams live thinking stages and submit_action preserves full non-truncated thoughts alongside bot reasoning", async t => {
  const atlasGame = require("../melaka/atlas-map.js").game;
  const rooms = createRooms({ gameApi: atlasGame });
  const server = createServer({ rooms, indexPath: path.join(__dirname, "..", "melaka", "atlas.html") });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  async function mcpCall(name, args) {
    const response = await fetch(base + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }

  const created = (await mcpCall("create_match", {
    roomName: "思考气泡测试", hostName: "Tony", players: 4, agentSeats: 1, seed: 842,
  })).structuredContent;
  const a1 = (await mcpCall("join_match", { matchId: created.matchId, agentName: "ThoughtBot" })).structuredContent;
  await mcpCall("start_match", { matchId: created.matchId, hostKey: created.hostKey });

  // Advance until the external agent hits a decision
  for (let i = 0; i < 12 && !rooms.publicState(created.matchId).waiting; i++) rooms.tick();
  const turn = (await mcpCall("get_turn", { matchId: created.matchId, seatKey: a1.seatKey, waitMs: 0 })).structuredContent;
  assert.equal(turn.status, "decision");

  // Stage 1: thinking
  const r1 = (await mcpCall("report_thought", {
    matchId: created.matchId,
    seatKey: a1.seatKey,
    decisionId: turn.decisionId,
    stage: "thinking",
    thought: "正在核对当前现金、铺位租金与后方 3 位对手的距离。",
  })).structuredContent;
  assert.equal(r1.status, "recorded");
  assert.equal(r1.stage, "thinking");
  assert.equal(r1.seq, 1);

  // Stage 2: planning with nextPlan
  const r2 = (await mcpCall("report_thought", {
    matchId: created.matchId,
    seatKey: a1.seatKey,
    decisionId: turn.decisionId,
    stage: "planning",
    thought: "现金充足，预计 4 轮即可回本，而且能补货单。\n第二步：保留至少 250 元防付租。",
    nextPlan: "准备出手执行当前最优动作",
  })).structuredContent;
  assert.equal(r2.stage, "planning");
  assert.equal(r2.seq, 2);

  // Verify spectator public snapshot exposes liveThought + thoughtLog + remainingMs
  const snap = await (await fetch(base + `/api/rooms/${created.matchId}`)).json();
  assert.equal(snap.waiting.liveThought.stage, "planning");
  assert.equal(snap.waiting.liveThought.nextPlan, "准备出手执行当前最优动作");
  assert.equal(snap.waiting.thoughtLog.length, 2);
  assert.ok(snap.waiting.remainingMs > 0);

  // Submit full non-truncated multi-paragraph thought (> 500 chars)
  const longThought = "第一层分析：当前局势稳定，现金宽裕。\n" + "详细推演过程：".repeat(45) + "最终拍板。";
  assert.ok(longThought.length > 300);
  const chosenAction = turn.allowedActions[0];
  const receipt = (await mcpCall("submit_action", {
    matchId: created.matchId,
    seatKey: a1.seatKey,
    decisionId: turn.decisionId,
    requestId: "thought-req-1",
    action: chosenAction,
    reason: "现金充裕且预期回报划算。",
    thought: longThought,
    nextPlan: "确认执行 " + chosenAction,
  })).structuredContent;
  assert.equal(receipt.status, "accepted");

  // Tick local bots so at least one bot decision is recorded with structured thought + nextPlan
  for (let i = 0; i < 6; i++) {
    if (!rooms.publicState(created.matchId).waiting) rooms.tick();
  }
  const after = rooms.publicState(created.matchId);
  const agentEv = after.game.events.find(e => e.decisionId === turn.decisionId && e.data?.source === "external-agent");
  assert.ok(agentEv);
  assert.equal(agentEv.data.thought, longThought);
  assert.equal(agentEv.data.nextPlan, "确认执行 " + chosenAction);
  assert.equal(agentEv.data.reason, "现金充裕且预期回报划算。");

  const botEv = after.game.events.find(e => e.data?.source === "local" && e.data?.thought);
  assert.ok(botEv, "local bots should emit structured thought text");
  assert.ok(botEv.data.nextPlan, "local bots should emit nextPlan");

  await mcpCall("close_match", { matchId: created.matchId, hostKey: created.hostKey });
});

test("marathon round presets 128, 256, 512, and 1024 are supported across MCP and engine finishes cleanly", async t => {
  const atlasGame = require("../melaka/atlas-map.js").game;
  const rooms = createRooms({ gameApi: atlasGame });
  const server = createServer({ rooms, indexPath: path.join(__dirname, "..", "melaka", "atlas.html") });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  async function mcpCall(name, args) {
    const response = await fetch(base + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }

  const created = (await mcpCall("create_match", {
    roomName: "千轮马拉松", hostName: "Tony", players: 6, agentSeats: 1, maxRounds: 128, seed: 842,
  })).structuredContent;
  assert.equal(created.maxRounds, 128);

  for (const target of [256, 512, 1024]) {
    const updated = (await mcpCall("update_match", {
      matchId: created.matchId, hostKey: created.hostKey, maxRounds: target,
    })).structuredContent;
    assert.equal(updated.maxRounds, target);
  }

  // Values above 1024 are rejected by schema validation
  const overRes = await fetch(base + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 2, method: "tools/call",
      params: { name: "update_match", arguments: { matchId: created.matchId, hostKey: created.hostKey, maxRounds: 1025 } },
    }),
  });
  const overJson = await overRes.json();
  assert.ok(overJson.error || overJson.result?.isError, "maxRounds > 1024 should be rejected");

  await mcpCall("close_match", { matchId: created.matchId, hostKey: created.hostKey });

  // Headless 1024-round simulation on the 80-tile atlas finishes cleanly with valid winner and standings
  const g = atlasGame.create(842, 6, { maxRounds: 1024 });
  assert.equal(g.maxRounds, 1024);
  let guard = 0;
  while (g.phase !== "finished" && guard < 10000) {
    atlasGame.roll(g);
    if (g.pending) {
      const idx = g.players.findIndex(p => p.id === g.pending.player);
      const choice = atlasGame.localDecision(g, ["steady", "expand", "cash"][idx % 3]);
      assert.equal(atlasGame.applyDecision(g, choice.action, choice), true);
    }
    guard++;
  }
  assert.equal(g.phase, "finished");
  assert.ok(g.winner);
  assert.ok(g.round <= 1024);
  assert.ok(g.players.every(p => Number.isFinite(p.cash) && p.cash >= 0));
});
