'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../engine.js');
const stations = new Map([[5, 'drum'], [16, 'boat'], [23, 'tea'], [43, 'drum'], [48, 'boat']]);

function land(tile, legacy = false) {
  // The opening roll for 4026 with twelve seats moves exactly five spaces.
  const s = game.create(4026, 12);
  if (legacy) for (const site of s.tiles) delete site.arcade;
  s.players[0].position = (tile + s.tiles.length - 5) % s.tiles.length;
  assert.ok(game.roll(s));
  assert.equal(s.players[0].position, tile);
  return s;
}

test('only the five marked landings open a challenge on the 64-tile board, including older saves', () => {
  const s = game.create(4026, 12);
  assert.equal(s.tiles.length, 64);
  for (let i = 0; i < s.tiles.length; i++) {
    assert.equal(s.tiles[i].arcade, stations.get(i));
    for (const legacy of [true, false]) {
      const landed = land(i, legacy);
      const kind = landed.pending?.kind;
      assert.equal(game.arcades[kind] ? kind : undefined, stations.get(i));
      if (stations.has(i)) assert.equal(landed.pending.tile, i);
    }
  }
  assert.deepEqual(land(17).events.find(e => e.type === 'roll').data.docks, [16]);
});

test('every water pattern has one perfect route, and every tea order has one majority', () => {
  const stream = { rng: 9517 };
  for (const kind of ['boat', 'tea']) {
    const results = new Set(), best = new Set();
    for (let i = 0; i < 100; i++) {
      const offer = { kind, ...game.arcadePuzzle(kind, stream) };
      const actions = Object.keys(offer.plans);
      const scores = actions.map(action => game.scoreArcade(offer, action));
      for (const score of scores) {
        assert.equal(score.beats.length, 3);
        assert.equal(score.hits, score.beats.filter(Boolean).length);
        results.add(score.delta);
      }
      const winners = actions.filter((_, i) => scores[i].delta === (kind === 'boat' ? 65 : 50));
      assert.equal(winners.length, 1);
      best.add(winners[0]);
      if (kind === 'boat') {
        assert.equal(offer.challenge.current.reduce((a,b) => a + b), 6);
        assert.deepEqual(offer.plans[winners[0]].strokes, offer.challenge.current);
      } else {
        const [tea,milk] = offer.plans[winners[0]].mix;
        assert.equal(offer.challenge.orders.filter(([a,b]) => a/b === tea/milk).length, 2);
      }
    }
    assert.equal(best.size, kind === 'boat' ? 4 : 3);
    assert.deepEqual(results, new Set(kind === 'boat' ? [65, 10, -25] : [50, -20]));
  }
});

test('each arcade action settles once and preserves the dice stream, including a free pass', () => {
  for (const [tile, kind] of stations) {
    const s = land(tile);
    const invalid = kind === 'boat' ? 'tea_bold' : 'boat_start';
    const untouched = structuredClone(s);
    assert.equal(game.applyDecision(s, invalid), false);
    assert.deepEqual(s, untouched);
    const chosen = game.localDecision(s).action;
    for (const action of s.pending.choices) {
      const copy = JSON.parse(JSON.stringify(s));
      const cash = copy.players[0].cash;
      assert.ok(game.applyDecision(copy, action, { delta: 1000000, source: 'external-agent' }));
      const result = copy.events.at(-1);
      assert.equal(result.type, action === 'pass' ? 'pass' : kind);
      assert.equal(result.data.kind, kind);
      assert.equal(result.data.balance, copy.players[0].cash);
      assert.equal(result.data.delta, copy.players[0].cash - cash);
      assert.equal(result.data.source, 'external-agent');
      if (action === 'pass') assert.equal(result.data.delta, 0);
      if (action === chosen && kind !== 'drum') assert.equal(result.data.delta, kind === 'boat' ? 65 : 50);
      assert.equal(copy.rng, s.rng);
      const settled = structuredClone(copy);
      assert.equal(game.applyDecision(copy, action), false);
      assert.deepEqual(copy, settled);
    }
  }
});
