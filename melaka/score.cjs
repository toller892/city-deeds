// Relay only the composer's original 00:48-to-end stream. Keep validated pieces
// briefly in this process so spectators can share a fetch. Never write media to disk.
const { setTimeout: delay } = require('node:timers/promises');
const root = new URL('https://xulimusic.com/audio/hxzl/1-河西走廊之梦/');
const allowed = /^\/score\/(index\.m3u8|segment_00(?:0[89]|[1-3][0-9]|4[0-6])\.ts)$/;
const parts = new Map();
const pending = new Map();
const freshMs = 15 * 60_000;
const staleMs = 60 * 60_000;

function playlist(bytes) {
  const lines = bytes.toString().trim().split(/\r?\n/);
  const segments = lines.filter(line => line && !line.startsWith('#'));
  if (lines[0] !== '#EXTM3U' || lines.at(-1) !== '#EXT-X-ENDLIST' ||
      lines.some(line => /URI\s*=/i.test(line)) || segments.length !== 47 ||
      segments.some((line, i) => line !== 'segment_' + String(i).padStart(4, '0') + '.ts'))
    throw Error('unexpected playlist');
  const first = lines.indexOf('segment_0008.ts');
  const start = lines.findIndex(line => line.startsWith('#EXTINF:'));
  if (start < 1 || !lines[first - 1].startsWith('#EXTINF:')) throw Error('track changed');
  const header = lines.slice(0, start)
    .map(line => line.startsWith('#EXT-X-MEDIA-SEQUENCE:') ? '#EXT-X-MEDIA-SEQUENCE:8' : line);
  return Buffer.from([...header, ...lines.slice(first - 1), ''].join('\n'));
}

async function readPart(part, signal) {
  const response = await fetch(new URL(part, root), { redirect: 'error', signal });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw Object.assign(Error('upstream unavailable'), { status: response.status });
  }
  const manifest = part === 'index.m3u8';
  const limit = manifest ? 64 * 1024 : 512 * 1024;
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw Error('oversize audio response');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, size);
  if (manifest) return playlist(bytes);
  if (!size || size % 188 !== 0) throw Error('truncated audio');
  for (let offset = 0; offset < size; offset += 188)
    if (bytes[offset] !== 0x47) throw Error('invalid transport stream');
  return bytes;
}

async function refresh(part, prior, signal) {
  // Keep cold-start retries inside the player's manifest timeout. A warm player
  // can use the last good copy immediately after the first upstream failure.
  for (let attempt = 0; ; attempt++) {
    try {
      const bytes = await readPart(part, AbortSignal.any([signal, AbortSignal.timeout(4200)]));
      parts.set(part, { bytes, at: Date.now() });
      return bytes;
    } catch (err) {
      if (signal.aborted) throw err;
      if (prior && Date.now() - prior.at < staleMs) return prior.bytes;
      if (attempt || (err.status && err.status < 500 && err.status !== 408)) throw err;
      await delay(250, undefined, { signal });
    }
  }
}

async function getPart(part, res) {
  const prior = parts.get(part);
  if (prior && Date.now() - prior.at < freshMs) return prior.bytes;
  let job = pending.get(part);
  if (!job) {
    const abort = new AbortController();
    job = { abort, clients: 0 };
    pending.set(part, job);
    job.promise = refresh(part, prior, abort.signal).finally(() => {
      if (pending.get(part) === job) pending.delete(part);
    });
  }
  job.clients++;
  const leave = () => {
    if (--job.clients === 0 && pending.get(part) === job) {
      pending.delete(part);
      job.abort.abort();
    }
  };
  res.once('close', leave);
  try {
    return await job.promise;
  } finally {
    res.off('close', leave);
  }
}

module.exports = async function soundtrack(req, res, pathname) {
  if (req.method !== 'GET' || !allowed.test(pathname)) return false;
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    res.writeHead(403).end();
    return true;
  }
  const part = pathname.slice(7);
  try {
    const bytes = await getPart(part, res);
    if (res.destroyed) return true;
    res.writeHead(200, {
      'Content-Type': part === 'index.m3u8' ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
    });
    res.end(bytes);
  } catch {
    if (!res.destroyed) res.writeHead(502, { 'Cache-Control': 'no-store' }).end();
  }
  return true;
};
