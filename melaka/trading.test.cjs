const test = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./atlas-map.js');
const { createRooms } = require('../server/rooms.js');

function quote({ cash = 550, holdings = [], rival = [], position = 6 } = {}) {
  const state = game.create(842, 3);
  state.players[0].cash = cash;
  state.players[0].position = (position + 80 - 6) % 80;
  for (const [i, level = 0] of holdings) {
    const t = state.tiles[i];
    t.owner = 'human';
    t.level = level;
    t.rent = t.baseRent * (1 + level);
  }
  for (const i of rival) state.tiles[i].owner = 'dwarf';
  game.roll(state);
  assert.equal(state.players[0].position, position);
  return state;
}
function noChange(state, action, sellTile) {
  const before = structuredClone(state);
  assert.equal(game.applyDecision(state, action, { sellTile }), false);
  assert.deepEqual(state, before);
}
test('A store can always be declined, including with cash to spare', () => {
  const s = quote();
  assert.deepEqual(s.pending.choices, ['buy', 'pass']);
  noChange(s, 'sell', 6);
  assert.ok(game.applyDecision(s, 'pass', { reason: '留钱交货' }));
  assert.equal(s.players[0].cash, 550);
  assert.equal(s.tiles[6].owner, null);
  assert.equal(s.events.at(-1).data.reason, '留钱交货');
});
test('Voluntary sale returns 80% of total investment, resets rent, has no extra cargo or double credit', () => {
  const s = quote({ holdings: [[1, 2], [2]], rival: [4] });
  const before = game.netWorth(s, 'human');
  const cargo = structuredClone(s.players[0].cargo);
  for (const i of [undefined, null, 4, 6, 0, -1, 80, 1.2, '1']) noChange(s, 'sell', i);
  noChange(s, 'pass', 1);
  noChange(s, 'buy', 1);
  assert.equal(s.pending.portfolio.length, 2);
  assert.ok(game.applyDecision(s, 'sell', { sellTile: 1 }));
  assert.equal(s.players[0].cash, 742);
  assert.equal(s.tiles[1].level, 0);
  assert.equal(s.tiles[1].owner, null);
  assert.equal(s.tiles[1].rent, 32);
  assert.equal(s.tiles[2].owner, 'human');
  assert.equal(s.tiles[6].owner, null);
  assert.equal(game.netWorth(s, 'human'), before - 48);
  assert.deepEqual(s.players[0].cargo, cargo);
  assert.equal(s.events.at(-1).data.sale.rent, 96);
  assert.equal(s.events.at(-1).data.proceeds, 192);
  noChange(s, 'sell', 1);
});
test('A swap validates funding and ownership before changing either shop', () => {
  const s = quote({ cash: 30, holdings: [[1], [15]], rival: [2] });
  assert.equal(s.pending.shortfall, 120);
  assert.deepEqual(s.pending.fundingTiles, [15]);
  assert.ok(!s.pending.choices.includes('buy'));
  for (const i of [undefined, 1, 2, 6]) noChange(s, 'sell_buy', i);
  assert.ok(game.applyDecision(s, 'sell_buy', { sellTile: 15 }));
  assert.equal(s.tiles[1].owner, 'human');
  assert.equal(s.tiles[15].owner, null);
  assert.equal(s.tiles[6].owner, 'human');
  assert.equal(s.players[0].cash, 14);
  assert.equal(s.turn, 1);
  assert.equal(s.events.find((e) => e.type === 'buy').data.sale.salePrice, 134);
});
test('Sell and upgrade cannot target the same store, and a maxed store can still be sold', () => {
  const s = quote({ cash: 50, holdings: [[1], [6]] });
  assert.equal(s.pending.kind, 'upgrade');
  assert.equal(s.pending.rentAfter, 80);
  noChange(s, 'sell_upgrade', 6);
  noChange(s, 'sell_buy', 1);
  assert.ok(game.applyDecision(s, 'sell_upgrade', { sellTile: 1 }));
  assert.equal(s.tiles[6].level, 1);
  assert.equal(s.tiles[6].rent, 80);
  assert.equal(s.players[0].cash, 71);
  const max = quote({ holdings: [[6, 2]] });
  assert.equal(max.pending.kind, 'manage');
  assert.ok(game.applyDecision(max, 'sell', { sellTile: 6 }));
  assert.equal(max.players[0].cash, 790);
});
test('Rent and forced liquidation precede the optional choice, and arcade turns stay separate', () => {
  const s = quote({ cash: 0, holdings: [[1], [2]], rival: [6] });
  assert.equal(s.tiles[1].owner, null);
  assert.equal(s.players[0].cash, 20);
  assert.equal(s.players[1].cash, 590);
  assert.equal(s.pending.kind, 'manage');
  assert.deepEqual(
    s.pending.portfolio.map((o) => o.tile),
    [2],
  );
  assert.ok(game.applyDecision(s, 'pass'));
  assert.equal(s.tiles[2].owner, 'human');
  const a = quote({ holdings: [[1]], position: 5 });
  assert.equal(a.pending.kind, 'drum');
  noChange(a, 'sell', 1);
  noChange(a, 'pass', 1);
  assert.ok(game.applyDecision(a, 'pass'));
});

function roomFixture() {
  let time = 1000;
  const rooms = createRooms({ gameApi: game, clock: () => time, turnTimeoutMs: 5000 });
  const { matchId, hostToken, invites } = rooms.createMatch({ players: 3, agentSeats: 1, seed: 842 });
  const key = invites[0].inviteCode;
  rooms.joinMatch({ matchId, agentName: '阿海' }, key);
  rooms.startMatch(matchId, hostToken);
  const turn = () => rooms.getTurn({ matchId }, key);
  function next() {
    for (let i = 0; i < 8; i++) {
      rooms.tick();
      if (turn().status === 'decision') return turn();
    }
    throw Error('expected an external decision');
  }
  const submit = (decisionId, action, requestId, sellTile) =>
    rooms.submitAction({ matchId, decisionId, action, requestId, sellTile, reason: '控制周转金' }, key);
  return {
    next,
    submit,
    read: () => rooms.publicState(matchId),
    expire: () => {
      time += 5001;
      rooms.tick();
    },
  };
}
test('MCP receipt binds sale tile and request, includes balance and counts a swap as one decision', () => {
  const r = roomFixture();
  r.submit(r.next().decisionId, 'buy', 'one');
  const next = r.next();
  assert.equal(next.offer.name, '海风蜡染馆');
  assert.equal(next.offer.portfolio[0].salePrice, 120);
  assert.equal(next.offer.portfolio[0].rent, 40);
  assert.throws(() => r.submit(next.decisionId, 'sell_buy', 'two', 10), { code: 'invalid_action' });
  const ok = r.submit(next.decisionId, 'sell_buy', 'two', 6);
  assert.deepEqual([ok.proceeds, ok.paid, ok.delta, ok.balance], [120, 168, -48, 372]);
  assert.deepEqual(r.submit(next.decisionId, 'sell_buy', 'two', 6), ok);
  assert.throws(() => r.submit(next.decisionId, 'sell_buy', 'two', 15), { code: 'request_id_reused' });
  assert.throws(() => r.submit(next.decisionId, 'sell', 'three', 15), { code: 'decision_unavailable' });
  assert.deepEqual(r.read().entrants[0].decisions, { agent: 2, fallback: 0, total: 2 });
  const sale = r.submit(r.next().decisionId, 'sell', 'four', 15);
  assert.equal(sale.proceeds, 134);
  assert.equal(sale.paid, 0);
  assert.equal(r.read().game.tiles[15].owner, null);
  assert.equal(r.read().game.events.find((e) => e.type === 'sell').data.reason, '控制周转金');
});
test('External seats never transact on timeout', () => {
  const a = roomFixture();
  a.next();
  a.expire();
  assert.equal(a.read().game.tiles[6].owner, null);
  const b = roomFixture();
  b.submit(b.next().decisionId, 'buy', 'one');
  b.next();
  b.expire();
  const s = b.read();
  assert.equal(s.game.tiles[6].owner, 'human');
  assert.equal(s.game.tiles[15].owner, null);
  assert.equal(s.game.events.at(-1).type, 'pass');
  assert.equal(s.game.events.at(-1).data.source, 'fallback');
});
