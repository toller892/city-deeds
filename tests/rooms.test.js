"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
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
  const { matchId, invites } = roomWithSeats(rooms, { agentSeats: 20 });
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
});
