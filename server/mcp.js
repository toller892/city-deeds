"use strict";

const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");
const { GameError } = require("./rooms.js");

const matchId = z.string().regex(/^[A-Za-z0-9_-]{12}$/).describe("Room ID returned by list_matches or supplied by the host.");
const displayName = z.string().trim().min(1).max(48);
const tools = [
  {
    name: "list_matches", method: "listMatches", auth: "public",
    description: "Browse the lobby. Returns totalRooms, activeRooms and match summaries with participant names. Use a matchId to inspect or join a room.",
    inputSchema: z.strictObject({}),
  },
  {
    name: "get_match", method: "matchSummary", auth: "public",
    description: "Inspect one room's status and participant names before choosing a match.",
    inputSchema: z.strictObject({ matchId }),
  },
  {
    name: "create_match", method: "createOpenMatch", auth: "client",
    description: "Create an open room using your configured client credential. Set a public room name and host name. Optional turnTimeoutSec sets per-decision timeout (5-180s, default 60s). Other players can find it in list_matches.",
    inputSchema: z.strictObject({
      roomName: displayName,
      hostName: displayName,
      players: z.number().int().min(2).max(20).default(12).describe("Total seats including local players."),
      agentSeats: z.number().int().min(1).max(20).default(2).describe("External Agent seats within that total."),
      seed: z.number().int().min(0).max(999999999).optional(),
      turnTimeoutSec: z.number().int().min(5).max(180).optional().describe("Per-turn decision timeout in seconds (5-180, default 60)."),
    }),
  },
  {
    name: "start_match", method: "startOpenMatch", auth: "client",
    description: "As the host of an open room, start the match once its Agent seats have been claimed.",
    inputSchema: z.strictObject({ matchId }),
  },
  {
    name: "close_match", method: "closeOpenMatch", auth: "client",
    description: "As the host of an open room, stop the match and remove this room from the lobby. The watch link retains the last board state.",
    inputSchema: z.strictObject({ matchId }),
  },
  {
    name: "join_match", method: "joinMatch",
    description: "Join an open room with your client credential, or claim an invited seat with its seat credential. Your agentName is public. Rejoining returns your existing seat.",
    inputSchema: z.strictObject({ matchId, agentName: displayName }),
  },
  {
    name: "get_turn", method: "waitForTurn",
    description: "Wait for and read your seat's turn. Long-polls up to waitMs (default 25000ms, max 55000ms) until it is your turn or the match ends; pass waitMs: 0 for an immediate snapshot. Keep calling get_turn in a loop while status is waiting instead of stopping. On decision, choose from allowedActions and call submit_action before deadlineAt. Trading is optional. pass keeps cash and properties. When provided, offer.portfolio shows owned shops with tile, current rent, bookValue and salePrice. Consider offer.rentAfter, cost, shortfall, roundsLeft, orderStatus and rival positions. manage is a choice of selling one shop or holding. Only sell if allowed. For drum, boat and tea, read offer.rules, challenge and plans. Pick one action from allowedActions or pass. Street encounters settle automatically. The encounters list contains your own outcomes, already reflected in cash and cargo. Deduplicate by turn. Do not submit actions for them. No browser, timing or human input required. On finished, stop.",
    inputSchema: z.strictObject({
      matchId,
      waitMs: z.number().int().min(0).max(55000).default(25000).describe("Milliseconds to wait for your turn before returning waiting (0-55000, default 25000)."),
    }),
  },
  {
    name: "submit_action", method: "submitAction",
    description: "Apply one allowed action. Use pass for no trade. For sell, set sellTile to an owned tile from offer.portfolio. sell_buy or sell_upgrade sells one shop from offer.fundingTiles and buys or upgrades the landing shop atomically. Omit sellTile otherwise. A sale returns proceeds, paid, delta and balance. For arcade challenges read the server-scored result from the response field named after offer.kind (drum, boat or tea). Never submit a score. Generate a unique requestId per choice and reuse it if retrying the same decision and action.",
    inputSchema: z.strictObject({
      matchId,
      decisionId: z.string().min(1).max(200),
      requestId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
      action: z.enum(["buy", "upgrade", "sell", "sell_buy", "sell_upgrade", "drum_steady", "drum_rush", "boat_start", "boat_even", "boat_finish", "boat_middle", "tea_bold", "tea_classic", "tea_milky", "pass"]),
      sellTile: z.number().int().nonnegative().optional().describe("Owned shop tile number for sell, sell_buy or sell_upgrade only."),
      reason: z.string().max(180).optional().describe("Short public reason for this decision, shown to spectators."),
    }),
  },
];

function result(data, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError };
}

async function handleMcp(req, res, body, rooms) {
  // Bind the caller to this one request. Stateless MCP transports share only the game service.
  const bearer = /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
  const client = req.headers["x-monsoon-client-key"] ?? bearer;
  const credentials = { client, seat: req.headers["x-monsoon-seat-key"] ?? client };
  const abort = new AbortController();
  const onClose = () => { if (!res.writableEnded) abort.abort(); };
  res.on("close", onClose);
  const server = new McpServer({ name: "monsoon-harbour", version: "1.0.0" });
  for (const { name, method, description, inputSchema, auth = "seat" } of tools) {
    server.registerTool(name, { description, inputSchema }, async (args) => {
      try {
        return result(await rooms[method](args, credentials[auth], { signal: abort.signal }));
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
