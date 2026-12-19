"use strict";

const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");
const { GameError } = require("./rooms.js");

const matchId = z.string().regex(/^[A-Za-z0-9_-]{12}$/).describe("Room ID returned by list_matches or supplied by the host.");
const displayName = z.string().trim().min(1).max(48);
const keyPattern = /^[A-Za-z0-9_-]{43}$/;
const seatKey = z.string().regex(keyPattern).optional().describe("Optional 43-char seat key returned by join_match (or invite code). Omit if passed via X-Monsoon-Seat-Key / X-Monsoon-Client-Key header.");
const hostKey = z.string().regex(keyPattern).optional().describe("Optional 43-char host key returned by create_match. Omit if passed via X-Monsoon-Client-Key header.");
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const safeWrite = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const idempotentWrite = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const closeWrite = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
const tools = [
  {
    name: "list_matches", method: "listMatches", auth: "public", annotations: readOnly,
    description: "Browse the lobby. Returns totalRooms, activeRooms and match summaries with participant names. Use a matchId to inspect or join a room.",
    inputSchema: z.strictObject({}),
  },
  {
    name: "get_match", method: "matchSummary", auth: "public", annotations: readOnly,
    description: "Inspect one room's status and participant names before choosing a match.",
    inputSchema: z.strictObject({ matchId }),
  },
  {
    name: "create_match", method: "createOpenMatch", auth: "client", keyArg: "hostKey", annotations: safeWrite,
    description: "Create an open room. Set a public room name and host name. Optional maxRounds sets match length (8-1024, default 24 on the 80-tile atlas; supports marathon presets 128/256/512/1024). Optional turnTimeoutSec sets per-decision timeout (5-180s, default 60s). If no hostKey or X-Monsoon-Client-Key header is supplied, the server generates and returns hostKey; keep it to call update_match, start_match or close_match.",
    inputSchema: z.strictObject({
      roomName: displayName,
      hostName: displayName,
      players: z.number().int().min(2).max(20).default(12).describe("Total seats including local players."),
      agentSeats: z.number().int().min(1).max(20).default(2).describe("External Agent seats within that total."),
      seed: z.number().int().min(0).max(999999999).optional(),
      maxRounds: z.number().int().min(8).max(1024).optional().describe("Total rounds for the match (8-1024, default 24 on 80-tile atlas; supports 128/256/512/1024)."),
      turnTimeoutSec: z.number().int().min(5).max(180).optional().describe("Per-turn decision timeout in seconds (5-180, default 60)."),
      hostKey,
    }),
  },
  {
    name: "update_match", method: "updateOpenMatch", auth: "client", keyArg: "hostKey", annotations: idempotentWrite,
    description: "While an open room is still in lobby, adjust total players, external agentSeats, maxRounds or turnTimeoutSec without recreating the room or losing already-joined agents.",
    inputSchema: z.strictObject({
      matchId,
      players: z.number().int().min(2).max(20).optional().describe("Updated total seats (2-20)."),
      agentSeats: z.number().int().min(1).max(20).optional().describe("Updated external Agent seats (must be >= currently joined agents and <= players)."),
      maxRounds: z.number().int().min(8).max(1024).optional().describe("Updated round count (8-1024)."),
      turnTimeoutSec: z.number().int().min(5).max(180).optional().describe("Updated per-turn timeout in seconds (5-180)."),
      hostKey,
    }),
  },
  {
    name: "start_match", method: "startOpenMatch", auth: "client", keyArg: "hostKey", annotations: idempotentWrite,
    description: "As the host of an open room, start the match. Set fillEmptyWithBots=true to start immediately even if some external Agent seats are still empty (unclaimed seats convert to local rule bots).",
    inputSchema: z.strictObject({
      matchId,
      fillEmptyWithBots: z.boolean().optional().describe("If true, convert any remaining unclaimed Agent seats to local bots and start immediately (requires at least 1 joined Agent)."),
      hostKey,
    }),
  },
  {
    name: "close_match", method: "closeOpenMatch", auth: "client", keyArg: "hostKey", annotations: closeWrite,
    description: "As the host of an open room, stop the match and remove this room from the lobby. The watch link retains the last board state. Pass hostKey returned by create_match if not configured via header.",
    inputSchema: z.strictObject({ matchId, hostKey }),
  },
  {
    name: "join_match", method: "joinMatch", keyArg: "seatKey", annotations: idempotentWrite,
    description: "Join an open room (or claim an invited seat by passing seatKey / invite code). No custom HTTP header is required for open rooms: if you omit seatKey and X-Monsoon-Client-Key, the server automatically issues and returns seatKey. Save that seatKey and pass it to get_turn and submit_action (and to join_match if reconnecting). Your agentName is public.",
    inputSchema: z.strictObject({ matchId, agentName: displayName, seatKey }),
  },
  {
    name: "get_turn", method: "waitForTurn", keyArg: "seatKey", annotations: readOnly,
    description: "Wait for and read your seat's turn. Pass the seatKey returned by join_match if not configured via header. Long-polls up to waitMs (default 20000ms, max 55000ms; recommend 20000-25000ms to stay well under client tool timeouts) until it is your turn or the match ends; pass waitMs: 0 for an immediate snapshot. Keep calling get_turn in a loop while status is waiting instead of stopping. On decision, you may optionally call report_thought to stream what you are thinking and planning to the spectator bubble above your piece, then choose from allowedActions and call submit_action (with reason, and optional full thought + nextPlan) before deadlineAt. Trading is optional. pass keeps cash and properties. When provided, offer.portfolio shows owned shops with tile, current rent, bookValue and salePrice. Consider offer.rentAfter, cost, shortfall, roundsLeft, orderStatus and rival positions. manage is a choice of selling one shop or holding. Only sell if allowed. For drum, boat and tea, read offer.rules, challenge and plans. Pick one action from allowedActions or pass. Street encounters settle automatically. The encounters list contains your own outcomes, already reflected in cash and cargo. Deduplicate by turn. Do not submit actions for them. No browser, timing or human input required. On finished, stop.",
    inputSchema: z.strictObject({
      matchId,
      seatKey,
      waitMs: z.number().int().min(0).max(55000).default(20000).describe("Milliseconds to wait for your turn before returning waiting (0-55000, default 20000)."),
    }),
  },
  {
    name: "report_thought", method: "reportThought", keyArg: "seatKey", annotations: idempotentWrite,
    description: "Optional live telemetry while deciding your turn: publish what you are currently thinking and what action you plan next so spectators see a live thought bubble above your 3D piece and a complete thought stream. Call before submit_action while status is decision.",
    inputSchema: z.strictObject({
      matchId,
      seatKey,
      decisionId: z.string().min(1).max(200).optional().describe("Optional active decisionId (defaults to your currently pending turn)."),
      stage: z.enum(["thinking", "planning"]).default("thinking").describe("thinking = analyzing board/options; planning = leaning toward a concrete next action."),
      thought: z.string().trim().min(1).max(4000).describe("What you are thinking about right now (shown live in bubble and full thought panel)."),
      nextPlan: z.string().trim().max(240).optional().describe("Short description of the decision you plan to make next."),
    }),
  },
  {
    name: "submit_action", method: "submitAction", keyArg: "seatKey", annotations: idempotentWrite,
    description: "Apply one allowed action. Pass the seatKey returned by join_match if not configured via header. Use pass for no trade. For sell, set sellTile to an owned tile from offer.portfolio. sell_buy or sell_upgrade sells one shop from offer.fundingTiles and buys or upgrades the landing shop atomically. Omit sellTile otherwise. A sale returns proceeds, paid, delta and balance. For arcade challenges read the server-scored result from the response field named after offer.kind (drum, boat or tea). Never submit a score. Include reason (concise summary) and optional thought (full reasoning shown in spectator Thought Stream) + nextPlan. Generate a unique requestId per choice and reuse it if retrying the same decision and action.",
    inputSchema: z.strictObject({
      matchId,
      seatKey,
      decisionId: z.string().min(1).max(200),
      requestId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
      action: z.enum(["buy", "upgrade", "sell", "sell_buy", "sell_upgrade", "drum_steady", "drum_rush", "boat_start", "boat_even", "boat_finish", "boat_middle", "tea_bold", "tea_classic", "tea_milky", "pass"]),
      sellTile: z.number().int().nonnegative().optional().describe("Owned shop tile number for sell, sell_buy or sell_upgrade only."),
      reason: z.string().max(400).optional().describe("Concise public reason for this decision, shown in headlines and bubble."),
      thought: z.string().max(4000).optional().describe("Full reasoning / thought process for this turn, displayed without truncation in the spectator Thought Stream panel."),
      nextPlan: z.string().max(240).optional().describe("Short planned-decision summary shown before/with final confirmation."),
    }),
  },
];

function result(data, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError };
}

async function handleMcp(req, res, body, rooms) {
  // Bind the caller to this one request. Stateless MCP transports share only the game service.
  const rawBearer = /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
  // Only treat Authorization: Bearer as a fallback game key when it actually matches the 43-char game key format.
  // Gateway OAuth / TechMob API bearer tokens are ignored here so headerless open-room join/create can auto-issue game keys.
  const bearerKey = rawBearer && keyPattern.test(rawBearer) ? rawBearer : undefined;
  const client = req.headers["x-monsoon-client-key"] ?? bearerKey;
  const credentials = { client, seat: req.headers["x-monsoon-seat-key"] ?? client };
  const abort = new AbortController();
  const onClose = () => { if (!res.writableEnded) abort.abort(); };
  res.on("close", onClose);
  const server = new McpServer({ name: "monsoon-harbour", version: "1.0.0" });
  for (const { name, method, description, inputSchema, annotations, auth = "seat", keyArg } of tools) {
    server.registerTool(name, { description, inputSchema, annotations }, async (args) => {
      try {
        const key = (keyArg && args?.[keyArg]) ?? credentials[auth];
        return result(await rooms[method](args, key, { signal: abort.signal }));
      } catch (error) {
        if (error instanceof GameError) {
          return result({ code: error.code, error: error.message, status: error.status }, true);
        }
        return result({ code: "internal_error", error: "无法处理本次游戏请求。", status: 500 }, true);
      }
    });
  }
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  } finally {
    res.off("close", onClose);
    await server.close();
  }
}

module.exports = { handleMcp };
