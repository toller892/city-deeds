const test = require('node:test');
const assert = require('node:assert/strict');
const classic = require('../engine.js');
const original = require('../world.js');
const { game, world } = require('./map.js');
const replay = require('./codex-run.json');
const { createRooms } = require('../server/rooms.js');
const { randomBytes } = require('node:crypto');
const strategy = ['steady', 'expand', 'cash'];

function play(seed, seats, actions) {
  const s = game.create(seed, seats);
  let index = 0;
  for (let i = 0; i < 16 * seats && s.phase !== 'finished'; i++) {
    assert.equal(game.roll(s), true);
    if (!s.pending) continue;
    const player = s.players.findIndex((p) => p.id === s.pending.player);
    const recorded = actions && player === 0;
    const choice = recorded ? actions[index++] : game.localDecision(s, strategy[player % 3]);
    if (recorded) assert.equal(s.pending.id, choice.id);
    const meta = recorded ? { source: 'external-agent', model: 'Codex' } : { source: 'local' };
    assert.equal(game.applyDecision(s, choice.action, { ...meta, reason: choice.reason }), true);
  }
  assert.equal(s.phase, 'finished');
  if (actions) assert.equal(index, actions.length);
  return s;
}

test('Malacca preview leaves the original 64-stop route and its economy intact', () => {
  assert.equal(classic.rules.tiles, 64);
  assert.equal(original.tiles.filter((t) => t.type === 'property').length, 38);
  assert.equal(game.rules.tiles, 22);
  assert.equal(world.tiles.filter((t) => t.type === 'property').length, 9);
  assert.equal(new Set(world.tiles.filter((t) => t.facade).map((t) => t.facade)).size, 9);
  assert.equal(world.tiles.filter((t) => t.arcade).length, 5);
  assert.deepEqual(new Set(world.tiles.map((t) => t.arcade).filter(Boolean)), new Set(Object.keys(game.arcades)));
  assert.deepEqual(game.rules.docks, [0, 8, 16, 21]);
  const s = classic.create(842, 3);
  play(842, 3);
  assert.deepEqual(classic.create(842, 3), s);
  assert.equal(s.tiles[6].name, '青瓦骑楼');
  assert.equal(game.create(842, 3).tiles[6].name, '金香铺');
});

test('Each freight template has supplies and a subsequent delivery dock from every origin', () => {
  for (let i = 0; i < world.tiles.length; i++)
    for (const order of world.orders) {
      const span = world.orderSpan(world.tiles, i, order.needs);
      assert.ok(span > 0 && span <= 66);
      assert.ok(world.tiles[(i + span) % 22].dock);
      for (const [item, qty] of Object.entries(order.needs)) {
        const passed = Array.from({ length: span - 1 }, (_, k) => world.tiles[(i + k + 1) % 22].good);
        assert.ok(passed.filter((g) => g === item).length >= qty);
      }
    }
  assert.throws(() => world.orderSpan(world.tiles, 0, { unknown: 1 }));
});

test('The demo opening is a real sale, rent transfer and a storm, with three playable challenges', () => {
  const s = play(842, 3);
  const find = (type) => s.events.find((e) => e.type === type);
  assert.equal(find('buy').turn, 0);
  assert.equal(find('buy').data.paid, 150);
  assert.equal(find('rent').turn, 1);
  assert.equal(find('rent').data.paid, 45);
  assert.equal(find('rent').data.creditor, 'human');
  assert.equal(find('monsoon').turn, 2);
  assert.equal(find('upgrade').turn, 9);
  for (const type of ['tea', 'drum', 'boat', 'delivery', 'lantern', 'encounter']) assert.ok(find(type), type);
  assert.equal(game.encounters.length, 18);
  assert.equal(s.turn, 48);
});

test('Recorded MCP replay reproduces 11 original actions, two upgrades and exact standings', () => {
  const s = play(replay.seed, replay.players, replay.actions);
  const rows = s.events.filter((e) => e.data?.source === 'external-agent');
  assert.equal(rows.length, 11);
  assert.equal(rows.filter((e) => e.type === 'upgrade').length, 2);
  assert.deepEqual(
    rows.map((e) => e.data.reason),
    replay.actions.map((a) => a.reason),
  );
  assert.deepEqual(s.events.at(-1).data.standings, replay.standings);
});

test('20-seat boards settle, stay on the route and remain deterministic', () => {
  for (const seed of [0, 124, 842]) {
    const s = play(seed, 20);
    assert.deepEqual(s.events, play(seed, 20).events);
    assert.equal(s.players.length, 20);
    assert.ok(s.players.every((p) => p.position >= 0 && p.position < 22 && p.cash >= 0));
  }
});

test('Open room uses the district rules, validates the active agent and closes only that room', () => {
  const host = randomBytes(32).toString('base64url');
  const key = randomBytes(32).toString('base64url');
  const rooms = createRooms({ gameApi: game });
  try {
    const input = { roomName: 'QA', hostName: 'test', seed: 842, players: 3, agentSeats: 1 };
    const { matchId } = rooms.createOpenMatch(input, host);
    const other = rooms.createOpenMatch(input, host);
    rooms.joinMatch({ matchId, agentName: 'QA1' }, key);
    rooms.startOpenMatch({ matchId }, host);
    rooms.tick();
    const turn = rooms.getTurn({ matchId }, key);
    assert.equal(turn.status, 'decision');
    assert.equal(turn.offer.name, '金香铺');
    const action = { matchId, decisionId: turn.decisionId, requestId: 'district-1', action: 'buy', reason: '收租' };
    assert.throws(() => rooms.submitAction(action, host));
    rooms.submitAction(action, key);
    rooms.tick();
    const state = rooms.publicState(matchId);
    assert.equal(state.game.tiles.length, 22);
    assert.equal(state.game.players[0].cash, 445);
    assert.equal(state.entrants[0].decisions.agent, 1);
    assert.equal(state.game.seed, null);
    assert.equal(state.game.rng, undefined);
    rooms.closeOpenMatch({ matchId }, host);
    assert.deepEqual(
      rooms.listMatches().matches.map((r) => r.matchId),
      [other.matchId],
    );
  } finally {
    rooms.close();
  }
});
