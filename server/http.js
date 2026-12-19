"use strict";

const http = require("node:http");
const { createHash } = require("node:crypto");
const { gzipSync } = require("node:zlib");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { z } = require("zod");
const { createRooms, GameError } = require("./rooms.js");
const { handleMcp } = require("./mcp.js");

const bodyLimit = 64 * 1024;
const createInput = z.strictObject({
  roomName: z.string().trim().min(1).max(48).optional(),
  hostName: z.string().trim().min(1).max(48).optional(),
  seed: z.number().int().min(0).max(999999999).nullable().optional(),
  players: z.number().int().min(2).max(20),
  agentSeats: z.number().int().min(1).max(20),
  maxRounds: z.number().int().min(8).max(1024).optional(),
  turnTimeoutSec: z.number().int().min(5).max(180).optional(),
});
const hostInput = z.strictObject({ hostToken: z.string().min(1).max(128) });

function send(res, status, payload, headers = {}, req = null) {
  const raw = Buffer.from(JSON.stringify(payload));
  const useGzip = raw.length >= 2048 && req && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers["accept-encoding"] || "");
  const body = useGzip ? gzipSync(raw, { level: 5 }) : raw;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    ...(useGzip ? { "Content-Encoding": "gzip", "Vary": "Accept-Encoding" } : {}),
    ...headers,
  });
  res.end(body);
}

function readJson(req) {
  if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new GameError(415, "unsupported_media_type", "请使用 application/json。");
  }
  const tooLarge = () => new GameError(413, "body_too_large", "请求正文过大。");
  if (Number(req.headers["content-length"]) > bodyLimit) throw tooLarge();
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > bodyLimit) {
        chunks.length = 0;
        reject(tooLarge());
      } else {
        chunks.push(chunk);
      }
    });
    req.once("error", reject);
    req.once("end", () => {
      if (size > bodyLimit) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new GameError(400, "invalid_json", "请求必须包含有效 JSON。"));
      }
    });
  });
}

function validateInput(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new GameError(400, "invalid_input", "请求参数无效。");
  return parsed.data;
}

function parseOrigin(input) {
  if (!input) return undefined;
  const url = new URL(input);
  if (!["https:", "http:"].includes(url.protocol) || url.origin !== input) {
    throw new Error("MONSOON_PUBLIC_ORIGIN must be a complete origin without a path");
  }
  return url;
}

function checkOrigin(req, publicOrigin, trustPublishProxy) {
  const hosts = req.headersDistinct.host || [];
  if (hosts.length !== 1) throw new GameError(403, "invalid_host", "请求地址无效。");
  const host = hosts[0].toLowerCase();
  const port = req.socket.localPort;
  const localHosts = ["localhost", "127.0.0.1", "[::1]"].map(name => port === 80 ? name : name + ":" + port);
  let expectedOrigin;
  if (publicOrigin && host === publicOrigin.host) expectedOrigin = publicOrigin.origin;
  else if (localHosts.includes(host)) expectedOrigin = "http://" + host;
  // This mode is for the publishing gateway that validates public domains and preserves Host.
  // Forwarded headers supplied by callers never select the expected origin.
  else if (!publicOrigin && trustPublishProxy && /^[a-z0-9.-]+(?::[0-9]{1,5})?$/.test(host)) {
    expectedOrigin = "https://" + host;
  }
  if (!expectedOrigin) throw new GameError(403, "invalid_host", "请求地址无效。");
  if (req.headers.origin !== undefined && req.headers.origin !== expectedOrigin) {
    throw new GameError(403, "invalid_origin", "请求来源无效。");
  }
}

// Keep offline exports self-contained. Online, send the board first and fetch
// each illustration only when its CSS rule is used. Serve only embedded assets.
function webAssets(file) {
  const art = new Map();
  const page = fs.readFileSync(file, "utf8").replace(/url\("data:image\/jpeg;base64,([a-zA-Z0-9+/=]+)"\)/g, (_, data) => {
    const bytes = Buffer.from(data, "base64");
    const name = "/art/" + createHash("sha256").update(bytes).digest("hex") + ".jpg";
    art.set(name, bytes);
    return 'url("' + name + '")';
  });
  const html = Buffer.from(page);
  return { art, html, gzip: gzipSync(html, { level: 5 }) };
}

function createServer({ rooms, publicOrigin, trustPublishProxy = false, indexPath, tickMs = 350, soundtrack }) {
  const configuredOrigin = parseOrigin(publicOrigin);
  const { art, html, gzip } = webAssets(indexPath || path.join(__dirname, "..", "index.html"));
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const pathname = (req.url || "").split("?", 1)[0];
    try {
      if (pathname === "/health" && (req.method === "GET" || req.method === "HEAD")) {
        return send(res, 200, { ok: true, service: "monsoon-harbour" });
      }
      checkOrigin(req, configuredOrigin, trustPublishProxy);
      if (soundtrack && pathname.startsWith("/score/") && await soundtrack(req, res, pathname)) return;
      if (pathname === "/mcp") {
        if (req.method !== "POST") {
          return send(res, 405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Use POST for stateless MCP." } }, { Allow: "POST" });
        }
        return await handleMcp(req, res, await readJson(req), rooms);
      }
      if ((pathname === "/" || pathname === "/index.html") && (req.method === "GET" || req.method === "HEAD")) {
        const compressed = /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers["accept-encoding"] || "");
        const body = compressed ? gzip : html;
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length, "Vary": "Accept-Encoding",
          ...(compressed ? { "Content-Encoding": "gzip" } : {}),
        });
        return res.end(req.method === "HEAD" ? undefined : body);
      }
      if (art.has(pathname) && (req.method === "GET" || req.method === "HEAD")) {
        const body = art.get(pathname);
        res.writeHead(200, {
          "Content-Type": "image/jpeg", "Content-Length": body.length,
          "Cache-Control": "private, max-age=31536000, immutable",
        });
        return res.end(req.method === "HEAD" ? undefined : body);
      }
      if (pathname === "/api/rooms" && req.method === "GET") {
        // Same public, credential-free summaries as the MCP list_matches tool.
        return send(res, 200, rooms.listMatches());
      }
      if (pathname === "/api/rooms" && req.method === "POST") {
        const input = validateInput(createInput, await readJson(req));
        return send(res, 201, rooms.createMatch(input));
      }
      const roomPath = /^\/api\/rooms\/([A-Za-z0-9_-]{12})(?:\/(start|close))?$/.exec(pathname);
      if (roomPath && !roomPath[2] && req.method === "GET") {
        const query = (req.url || "").includes("?") ? new URLSearchParams(req.url.slice(req.url.indexOf("?") + 1)) : null;
        const sinceRaw = query?.get("since");
        const sinceEvent = sinceRaw != null && /^\d+$/.test(sinceRaw) ? Number(sinceRaw) : undefined;
        return send(res, 200, rooms.publicState(roomPath[1], { sinceEvent }), {}, req);
      }
      if (roomPath?.[2] && req.method === "POST") {
        const { hostToken } = validateInput(hostInput, await readJson(req));
        const room = roomPath[2] === "close"
          ? rooms.closeMatch(roomPath[1], hostToken)
          : rooms.startMatch(roomPath[1], hostToken);
        return send(res, 200, room);
      }
      return send(res, 404, { code: "not_found", error: "找不到此地址。" });
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      const known = error instanceof GameError;
      const status = known ? error.status : 500;
      const message = known ? error.message : "服务暂时无法完成请求。";
      if (pathname === "/mcp") {
        return send(res, status, { jsonrpc: "2.0", id: null, error: { code: error.code === "invalid_json" ? -32700 : -32000, message } });
      }
      send(res, status, { code: known ? error.code : "internal_error", error: message });
    }
  });
  const timer = setInterval(() => {
    try { rooms.tick(); }
    catch { console.error("Monsoon room update failed."); }
  }, tickMs);
  timer.unref();
  server.once("close", () => { clearInterval(timer); rooms.close?.(); });
  return server;
}

if (require.main === module) {
  const env = process.env;
  const trustPublishProxy = env.MONSOON_TRUST_PUBLISH_PROXY === "1";
  // The page, spectators and MCP seats must all use the same board.
  const rooms = createRooms({
    gameApi: require("../melaka/atlas-map.js").game,
    dataFile: env.MONSOON_DATA_FILE || (trustPublishProxy ? undefined : path.join(os.homedir(), ".monsoon-harbour", "atlas-rooms.json")),
    turnTimeoutMs: env.MONSOON_TURN_TIMEOUT_MS ? Number(env.MONSOON_TURN_TIMEOUT_MS) : undefined,
  });
  const host = env.HOST || "127.0.0.1";
  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT");
  const parsedTick = env.MONSOON_TICK_MS ? Number(env.MONSOON_TICK_MS) : 6800;
  const tickMs = Number.isFinite(parsedTick) ? Math.max(200, Math.min(30000, Math.round(parsedTick))) : 6800;
  const server = createServer({
    rooms, publicOrigin: env.MONSOON_PUBLIC_ORIGIN, trustPublishProxy,
    indexPath: path.join(__dirname, "..", "melaka", "atlas.html"),
    soundtrack: require("../melaka/score.cjs"),
    tickMs,
  });
  server.listen(port, host, () => console.log("Monsoon game server listening on port " + server.address().port));
}

module.exports = { createServer };
