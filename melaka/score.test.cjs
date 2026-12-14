const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const soundtrack = require('./score.cjs');

function request(name, headers = {}) {
  const res = new EventEmitter();
  res.writeHead = (status, headers) => Object.assign(res, { status, headers });
  res.end = bytes => { res.bytes = bytes; };
  res.done = soundtrack({ method: 'GET', headers }, res, '/score/' + name).then(handled => {
    assert.ok(handled);
    return res;
  });
  return res;
}

const ts = Buffer.alloc(188);
ts[0] = 0x47;

test('two listeners share one retry on an upstream reset, then reuse the validated segment', async t => {
  let n = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (++n === 1) throw new TypeError('ECONNRESET');
    return new Response(ts);
  });
  const name = 'segment_0008.ts';
  const a = request(name), b = request(name);
  a.destroyed = true;
  a.emit('close');
  await a.done;
  assert.equal(a.status, undefined);
  assert.equal((await b.done).status, 200);
  assert.deepEqual((await request(name).done).bytes, ts);
  assert.equal((await request(name, { 'sec-fetch-site': 'cross-site' }).done).status, 403);
  assert.equal(fetch.mock.callCount(), 2);
});

test('never cache truncated or non-audio bytes and recover once the original is available', async t => {
  let n = 0;
  t.mock.method(globalThis, 'fetch', async () => new Response(++n < 3 ? ts.subarray(0, 52) : ts));
  const name = 'segment_0009.ts';
  assert.equal((await request(name).done).status, 502);
  assert.equal((await request(name).done).status, 200);
  assert.equal(n, 3);
});

test('reuse a previous segment during a brief outage but never beyond its expiry', async t => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => now ? new Response(null, { status: 503 }) : new Response(ts));
  const name = 'segment_0010.ts';
  assert.equal((await request(name).done).status, 200);
  now = 18 * 60_000;
  assert.deepEqual((await request(name).done).bytes, ts);
  now = 61 * 60_000;
  assert.equal((await request(name).done).status, 502);
});

test('cancel an upstream request when its last listener leaves', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', (url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const res = request('segment_0011.ts');
  res.destroyed = true;
  res.emit('close');
  await res.done;
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(res.status, undefined);
});
