// Relay the composer's HLS stream as the player needs it.
// No media files are copied into the build or persisted by this server.
const root = new URL('https://xulimusic.com/audio/hxzl/1-河西走廊之梦/');
module.exports = async function soundtrack(req, res, pathname) {
  if (req.method !== 'GET' || !/^\/score\/(index\.m3u8|segment_00(?:0[89]|[1-3][0-9]|4[0-6])\.ts)$/.test(pathname))
    return false;
  const part = pathname.slice(7);
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    res.writeHead(403).end();
    return true;
  }
  const manifest = part === 'index.m3u8';
  const abort = new AbortController();
  res.once('close', () => abort.abort());
  try {
    const upstream = await fetch(new URL(part, root), {
      redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(9500)]),
    });
    if (!upstream.ok) throw Error('stream unavailable');
    let bytes = Buffer.from(await upstream.arrayBuffer());
    if (manifest) {
      const body = bytes.toString();
      if (
        !body.startsWith('#EXTM3U') ||
        body
          .split(/\r?\n/)
          .some((l) => (l && !(l.startsWith('#') || /^segment_00\d\d\.ts$/.test(l))) || l.includes('URI='))
      )
        throw Error('unexpected playlist');
      // Include the 00:48 pickup, six seconds before the first swell.
      const cues = body.trim().split(/\r?\n/);
      const first = cues.indexOf('segment_0008.ts');
      if (first < 2 || !cues[first - 1].startsWith('#EXTINF:') || cues.at(-1) !== '#EXT-X-ENDLIST')
        throw Error('track changed');
      const header = cues
        .slice(
          0,
          cues.findIndex((l) => l.startsWith('#EXTINF:')),
        )
        .map((line) => (line.startsWith('#EXT-X-MEDIA-SEQUENCE:') ? '#EXT-X-MEDIA-SEQUENCE:8' : line));
      bytes = Buffer.from([...header, ...cues.slice(first - 1), ''].join('\n'));
    } else if (bytes[0] !== 0x47) throw Error('unexpected segment');
    res.writeHead(200, {
      'Content-Type': manifest ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
    });
    res.end(bytes);
  } catch {
    if (!res.destroyed) res.writeHead(502).end();
  }
  return true;
};
