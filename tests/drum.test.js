'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('../server/http.js');
const { createRooms } = require('../server/rooms.js');
const game = require('../engine.js');

function challenge(seed = 4026, weather = 'clear') {
  const s = game.create(seed, 12);
  s.weather = { kind: weather, until: 2 };
  game.roll(s);
  assert.equal(s.pending.kind, 'drum');
  return s;
}

test('the same seed replays every drum. Only the engine scores, without advancing dice or orders', () => {
  for (const [seed, action, delta] of [[6, 'drum_rush', 100], [10, 'drum_rush', -30],
    [4026, 'drum_rush', 60], [6, 'drum_steady', 40], [10, 'drum_steady', -15], [4026, 'drum_steady', 20], [6, 'pass', 0]]) {
    const s = challenge(seed);
    const expected = structuredClone(s);
    const before = s.rng;
    assert.equal(game.applyDecision(s, 'buy'), false);
    assert.equal(game.applyDecision(s, action, { delta: 9999, hits: 3 }), true);
    assert.equal(game.applyDecision(s, action), false);
    game.applyDecision(expected, action);
    assert.deepEqual(s, expected);
    assert.equal(s.rng, before);
    const entry = s.events.at(-1);
    assert.equal(entry.data.delta, delta);
    assert.equal(entry.data.beats.filter(Boolean).length, entry.data.hits);
    assert.equal(entry.player, s.players[0].id);
    assert.equal(game.netWorth(s, entry.player), 550 + delta);
    assert.equal(s.players[1].cash, 550);
    assert.equal(s.turn, 1);
    assert.equal(s.phase, 'roll');
  }
});

test('weather modifies plans. No cooldown, and a loss cannot exceed available cash', () => {
  const rain = challenge(4026, 'rain');
  const clear = challenge();
  const festival = challenge(4026, 'lantern');
  assert.ok(rain.pending.plans.drum_rush.hitPct[0] < clear.pending.plans.drum_rush.hitPct[0]);
  assert.ok(clear.pending.plans.drum_rush.hitPct[0] < festival.pending.plans.drum_rush.hitPct[0]);
  assert.equal(game.localDecision(rain, 'expand').action, 'drum_steady');
  assert.equal(game.localDecision(festival).action, 'drum_rush');
  const s = game.create(10, 12);
  Object.assign(s.players[0], { cash: 9, lastDrumRound: 1 });
  game.roll(s);
  assert.equal(s.pending.kind, 'drum');
  game.applyDecision(s, 'drum_rush');
  assert.equal(s.players[0].cash, 0);
  assert.equal(s.events.at(-1).data.delta, -9);
});

test('last-seat drum settles before the champion is ranked', () => {
  const s = game.create(4026, 12);
  s.maxRounds = 1;
  s.current = s.players.at(-1).id;
  game.roll(s);
  assert.equal(s.pending.kind, 'drum');
  game.applyDecision(s, 'drum_rush');
  assert.equal(s.phase, 'finished');
  assert.equal(s.events.at(-2).type, 'drum');
  assert.equal(s.events.at(-1).data.standings[0].netWorth, 610);
  assert.equal(s.winner, s.players.at(-1).id);
});

test('MCP drum is seat-bound, rejects client scores, and a retried choice gets the same receipt', async t => {
  const rooms = createRooms();
  const server = createServer({ rooms });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const keys = [0, 1].map(() => randomBytes(32).toString('base64url'));
  const call = async (name, args, seat = 0) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'X-Monsoon-Client-Key': keys[seat] },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    return (await response.json()).result;
  };
  const { matchId } = (await call('create_match', {
    players: 2, agentSeats: 2, hostName: 'host', roomName: 'arcade', seed: 15,
  })).structuredContent;
  for (const i of [0, 1]) await call('join_match', { matchId, agentName: 'Agent ' + i }, i);
  await call('start_match', { matchId });
  rooms.tick();
  const turn = (await call('get_turn', { matchId, waitMs: 0 })).structuredContent;
  assert.equal(turn.offer.kind, 'drum');
  assert.deepEqual(turn.allowedActions, ['drum_steady', 'drum_rush', 'pass']);
  assert.deepEqual(turn.offer.plans.drum_rush.payouts, [-30, -30, 60, 100]);
  assert.equal(turn.offer.beats, undefined);
  const args = { matchId, decisionId: turn.decisionId, requestId: 'first', action: 'drum_rush', reason: '冲大奖' };
  assert.equal((await call('submit_action', args, 1)).structuredContent.code, 'decision_unavailable');
  assert.equal((await call('submit_action', { ...args, hits: 3 })).isError, true);
  assert.equal((await call('submit_action', { ...args, action: 'buy' })).structuredContent.code, 'invalid_action');
  const result = (await call('submit_action', args)).structuredContent;
  assert.deepEqual(result.drum, { hits: 3, beats: [true, true, true], delta: 100, balance: 650 });
  assert.deepEqual((await call('submit_action', args)).structuredContent, result);
  assert.equal(rooms.publicState(matchId).game.events.filter(e => e.type === 'drum').length, 1);
  assert.equal(rooms.publicState(matchId).entrants[0].decisions.agent, 1);
});

test('unattended MCP drum times out once, then the match keeps moving', () => {
  let now = 100;
  const rooms = createRooms({ clock: () => now, turnTimeoutMs: 500 });
  const { matchId, hostToken, invites } = rooms.createMatch({ seed: 4026, players: 12, agentSeats: 1 });
  const seat = invites[0].inviteCode;
  rooms.joinMatch({ matchId, agentName: 'offline' }, seat);
  rooms.startMatch(matchId, hostToken);
  rooms.tick();
  const turn = rooms.getTurn({ matchId }, seat);
  now = turn.deadlineAt;
  rooms.tick();
  assert.throws(() => rooms.submitAction({ matchId, decisionId: turn.decisionId, action: 'drum_rush', requestId: 'late' }, seat),
    error => error.code === 'decision_unavailable');
  rooms.tick();
  const state = rooms.publicState(matchId);
  assert.equal(state.game.turn, 2);
  assert.equal(state.game.events.filter(e => e.type === 'drum' && e.data.source === 'fallback').length, 1);
  assert.equal(state.entrants[0].decisions.fallback, 1);
});
