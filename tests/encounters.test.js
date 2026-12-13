'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const game = require('../engine.js');
const {createRooms} = require('../server/rooms.js');

function move(s) {
  const index = s.events.length;
  assert.equal(game.roll(s), true);
  if (s.pending) assert.equal(game.applyDecision(s, game.localDecision(s).action), true);
  return s.events.slice(index);
}

test('all 16 street encounters and both follow-ups occur only on shop landings, at most one per turn', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 36; seed++) {
    const s = game.create(seed, 12);
    while (s.phase !== 'finished') {
      const entries = move(s);
      const encounters = entries.filter(e => e.type === 'encounter');
      assert.ok(encounters.length <= 1);
      for (const {player, data, turn} of encounters) {
        assert.equal(s.tiles[data.tile].type, 'property');
        assert.equal(entries.find(e => e.type === 'roll').data.to, data.tile);
        assert.equal(data.before + data.delta, data.balance);
        assert.ok(data.balance >= 0);
        if (data.cargo) assert.ok(data.cargo.held >= 0 && data.cargo.held <= game.rules.cargoCap);
        if (data.previousTurn !== undefined) {
          assert.ok(data.previousTurn < turn);
          const start = s.events.find(e => e.turn === data.previousTurn && e.type === 'encounter');
          assert.equal(start.player, player);
          assert.equal(start.data.id, data.id === 'thanks' ? 'wallet' : 'thief');
          assert.equal(data.delta, data.id === 'thanks' ? 55 : -start.data.delta);
        }
        seen.add(data.id);
      }
    }
  }
  assert.equal(seen.size, 18);
  assert.deepEqual(seen, new Set(game.encounters.map(c => c.id)));
});

test('random losses spare rent, cannot sell property, and are recorded at their actual amount', () => {
  const s = game.create(51, 12);
  s.tiles[6].owner = s.players[1].id;
  s.tiles[1].owner = s.players[0].id;
  s.players[0].cash = 47;
  const events = move(s);
  assert.equal(events.find(e => e.type === 'encounter').data.paid, 7);
  assert.equal(events.find(e => e.type === 'rent').data.paid, 40);
  assert.equal(s.players[0].cash, 0);
  assert.equal(s.players[0].streetStory.lost, 7);
  assert.equal(s.tiles[1].owner, s.players[0].id);
  assert.equal(s.players[0].bankrupt, false);
});

test('theft and recovery survive JSON resumption and do not consume the dice stream', () => {
  const s = game.create(51, 12);
  const initial = s.rng;
  assert.ok(game.roll(s));
  assert.equal(s.rng, (initial + 2 * 0x6d2b79f5) >>> 0);
  assert.equal(s.players[0].cash, 515);
  assert.equal(game.roll(s), false);
  assert.ok(game.applyDecision(s, 'pass'));
  const resumed = JSON.parse(JSON.stringify(s));
  for (let i = 0; i < 12; i++) {
    move(s);
    move(resumed);
  }
  const actual = resumed.events.filter(e => e.type === 'encounter' && e.player === s.players[0].id);
  assert.deepEqual(actual.map(e => [e.data.id, e.data.delta]), [['thief', -35], ['recover', 35]]);
  assert.equal(JSON.stringify(s), JSON.stringify(resumed));
});

test('a fixed arcade does not spend a pending street story, and the final shop rewards it before ranking', () => {
  const s = game.create(4026, 12);
  const player = s.players[0];
  player.streetStory = {id: 'wallet', turn: 0};
  const events = move(s);
  assert.ok(events.find(e => e.type === 'drum'));
  assert.equal(player.streetStory.id, 'wallet');
  const last = game.create(4, 12);
  last.players[0].streetStory = {id: 'wallet',turn: 1};
  last.round = last.maxRounds;
  last.turn = 180;
  for (const rival of last.players.slice(1)) rival.bankrupt = true;
  game.roll(last);
  assert.equal(last.players[0].cash, 605);
  assert.equal(last.players[0].streetStory, undefined);
  assert.ok(game.applyDecision(last, 'pass'));
  assert.equal(last.events.at(-1).data.standings[0].cash, 605);
});

test('MCP polling and resubmitting a shop choice never duplicate an automatic loss', () => {
  const rooms = createRooms();
  try {
    const {matchId, invites, hostToken} = rooms.createMatch({players: 2, agentSeats: 2, seed: 134});
    for (const {seatId, inviteCode} of invites) rooms.joinMatch({matchId, agentName: seatId}, inviteCode);
    rooms.startMatch(matchId, hostToken);
    rooms.tick();
    const key = invites[0].inviteCode;
    const result = rooms.getTurn({matchId}, key);
    assert.deepEqual(result.encounters.map(e => e.delta), [-35]);
    assert.equal(result.player.cash, 515);
    assert.deepEqual(rooms.getTurn({matchId}, key).encounters, result.encounters);
    assert.deepEqual(rooms.getTurn({matchId}, invites[1].inviteCode).encounters, []);
    const input = {matchId, decisionId: result.decisionId, action: 'pass', requestId: 'test-street'};
    assert.deepEqual(rooms.submitAction(input, key), rooms.submitAction(input, key));
    assert.equal(rooms.publicState(matchId).game.events.filter(e => e.type === 'encounter').length, 1);
  } finally { rooms.close(); }
});
