const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createServer } = require('../server/http.js');

test('online atlas loads before comic plates, preserving the complete offline illustrations', async t => {
  const indexPath = join(__dirname, 'atlas.html');
  const server = createServer({ rooms: { tick() {} }, indexPath });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(base + '/?room=example', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(response.headers.get('content-encoding'), 'gzip');
  assert.ok(Number(response.headers.get('content-length')) < 750000);
  const html = await response.text();
  assert.match(html, /南洋八景/);
  assert.doesNotMatch(html, /data:image\/jpeg/);
  const plain = await fetch(base + '/index.html', { headers: { 'accept-encoding': 'gzip;q=0' } });
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.equal(await plain.text(), html);
  const art = [...html.matchAll(/url\("(\/art\/[a-f0-9]{64}\.jpg)"\)/g)];
  const original = [...readFileSync(indexPath, 'utf8').matchAll(/data:image\/jpeg;base64,([^"]+)/g)];
  assert.equal(art.length, 12);
  assert.equal(original.length, art.length);
  for (const [i, [, url]] of art.entries()) {
    const image = await fetch(base + url);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(original[i][1], 'base64'));
  }
  assert.equal((await fetch(base + '/art/missing.jpg')).status, 404);
});

test('online lobby shares the public MCP room list and excludes private seat credentials', async t => {
  const { createRooms } = require('../server/rooms.js');
  const rooms = createRooms({ gameApi: require('./atlas-map.js').game });
  const server = createServer({ rooms, indexPath: join(__dirname, 'atlas.html') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/api/rooms';
  const invite = rooms.createMatch({ seed: 842, players: 3, agentSeats: 1 });
  rooms.joinMatch({ matchId: invite.matchId, agentName: '南风' }, invite.invites[0].inviteCode);
  const result = await fetch(url);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const raw = await result.text();
  assert(!raw.includes(invite.invites[0].inviteCode));
  assert(!raw.includes(invite.hostToken));
  assert.deepEqual(JSON.parse(raw), rooms.listMatches());
  assert.equal(JSON.parse(raw).matches[0].entrants[0].agentName, '南风');
  rooms.closeMatch(invite.matchId, invite.hostToken);
  assert.equal((await (await fetch(url)).json()).totalRooms, 0);
});
