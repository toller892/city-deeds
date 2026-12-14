const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const original = require('../world.js');
const {
  game,
  world,
  places,
  addresses,
  styleSlots,
  makeRoute,
  additions,
  districtOf,
  stopsPerDistrict,
} = require('./atlas-map.js');
const soundtrack = require('./score.cjs');

test('Eight district pages have a route for each stop and a unique facade for every shop', () => {
  const river = Array.from({ length: 22 }, (_, i) => [i, 0]);
  const points = makeRoute(river);
  assert.equal(places.length, 8);
  assert.equal(points.length, 80);
  assert.equal(addresses.size, 54);
  assert.equal(new Set(Array.from(addresses.values(), (a) => a.facade)).size, 54);
  for (const [i, t] of world.tiles.entries()) {
    assert.equal(t.district, districtOf(i));
    assert.equal(points[i].length, 2);
    assert.ok(points[i].every(Number.isFinite));
    if (t.district === 3) assert.ok(river.includes(points[i]));
    assert.equal(addresses.has(i), t.type === 'property');
    if (!addresses.has(i)) continue;
    const { district, facade, position } = addresses.get(i);
    assert.equal(district, t.district);
    if (district === 3) assert.match(facade, /^(east|west)\d$/);
    else assert.ok(Number.isFinite(styleSlots[district][position]));
  }
});
test('Properties and rental income carry across the first district boundary', () => {
  const s = game.create(842, 3);
  for (const expected of [400, 440, 440, 252]) {
    assert.ok(game.roll(s));
    if (s.pending) assert.ok(game.applyDecision(s, 'buy', { source: 'external-agent' }));
    assert.equal(s.players[0].cash, expected);
  }
  assert.equal(s.players[0].position, 15);
  for (const i of [6, 15]) assert.equal(s.tiles[i].owner, s.players[0].id);
});
test('The soundtrack includes the six-second pickup through the original last segment', async (t) => {
  const segments = Array.from({ length: 47 }, (_, i) => 'segment_' + String(i).padStart(4, '0') + '.ts');
  const playlist = [
    '#EXTM3U',
    '#EXT-X-MEDIA-SEQUENCE:0',
    ...segments.flatMap((s) => ['#EXTINF:6,', s]),
    '#EXT-X-ENDLIST',
  ].join('\n');
  const mocked = t.mock.method(globalThis, 'fetch', async () => new Response(playlist));
  const req = { method: 'GET', headers: {} };
  const res = new EventEmitter();
  res.writeHead = (status) => {
    assert.equal(status, 200);
    return res;
  };
  res.end = (body) => {
    res.body = body.toString();
  };
  assert.equal(await soundtrack(req, res, '/score/index.m3u8'), true);
  const lines = res.body.trim().split('\n');
  assert.equal(lines[1], '#EXT-X-MEDIA-SEQUENCE:8');
  assert.deepEqual(
    lines.filter((s) => s.endsWith('.ts')),
    segments.slice(8),
  );
  assert.equal(lines.at(-1), '#EXT-X-ENDLIST');
  assert.equal(await soundtrack(req, res, '/score/segment_0007.ts'), false);
  assert.equal(mocked.mock.callCount(), 1);
});
test('All original stops remain in sequence and each district gains two working properties', () => {
  assert.equal(original.tiles.length, 64);
  assert.equal(stopsPerDistrict, 10);
  assert.deepEqual(game.rules.docks, [0, 20, 40, 60]);
  assert.equal(world.tiles.filter((t) => t.arcade).length, 5);
  const oldNames = original.tiles.map((t) => t.name);
  assert.deepEqual(
    world.tiles.map((t) => t.name).filter((n) => oldNames.includes(n)),
    oldNames,
  );
  assert.equal(new Set(world.tiles.map((t) => t.name)).size, 80);
  for (const [d, extra] of additions.entries()) {
    assert.equal(extra.length, 2);
    for (const [j, name] of extra) {
      const i = d * 10 + j;
      const t = world.tiles[i];
      assert.equal(t.name, name);
      assert.equal(t.group, d);
      assert.equal(t.good, world.districtInfo[d].good);
      // Position the next roll on this plot. The engine still supplies dice, events, offers and rent.
      const s = game.create(842, 3);
      for (const player of s.players) player.cash = 3000;
      function land(seat) {
        s.current = s.players[seat].id;
        const probe = structuredClone(s);
        assert.ok(game.roll(probe));
        s.players[seat].position = (i + 80 - probe.dice[0] - probe.dice[1]) % 80;
        assert.ok(game.roll(s));
        assert.equal(s.players[seat].position, i);
      }
      for (const action of ['buy', 'upgrade', 'upgrade']) {
        land(0);
        assert.equal(s.pending.tile, i);
        assert.ok(game.applyDecision(s, action, { source: 'external-agent' }));
        assert.equal(s.tiles[i].owner, s.players[0].id);
      }
      assert.equal(s.tiles[i].level, 2);
      const before = s.players[0].cash;
      land(1);
      assert.equal(s.players[0].cash - before, t.rent * 3);
    }
  }
});
test('20-seat atlas finishes with all eight districts visited', () => {
  const s = game.create(842, 20);
  const seen = new Set();
  while (s.phase !== 'finished' && s.turn < 320) {
    assert.ok(game.roll(s));
    if (s.pending) {
      const choice = game.localDecision(s, 'steady');
      assert.ok(game.applyDecision(s, choice.action, choice));
    }
    for (const p of s.players) seen.add(districtOf(p.position));
  }
  assert.equal(s.phase, 'finished');
  assert.equal(seen.size, 8);
  assert.equal(s.events.at(-1).data.standings.length, 20);
});
