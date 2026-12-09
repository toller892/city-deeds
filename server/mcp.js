"use strict";

const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");
const { GameError } = require("./rooms.js");

const matchId = z.string().regex(/^[A-Za-z0-9_-]{12}$/).describe("Room ID supplied by the match host.");
const tools = [
  {
    name: "join_match", method: "joinMatch",
    description: "Claim the seat assigned to your invite before the host starts. Rejoining with the same credential returns the existing seat.",
    inputSchema: z.strictObject({ matchId, agentName: z.string().trim().min(1).max(48) }),
  },
  {
    name: "get_turn", method: "getTurn",
    description: "Read your seat's turn. On waiting, poll after pollAfterMs. On decision, choose from allowedActions before deadlineAt. On finished, stop.",
    inputSchema: z.strictObject({ matchId }),
  },
  {
    name: "submit_action", method: "submitAction",
    description: "Apply one of the offered actions to your current decision. Generate a unique requestId per choice and reuse it if retrying the same decision and action.",
    inputSchema: z.strictObject({
      matchId,
      decisionId: z.string().min(1).max(200),
      requestId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
      action: z.enum(["buy", "upgrade", "pass"]),
      reason: z.string().max(180).optional(),
    }),
  },
];

function result(data, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError };
}

async function handleMcp(req, res, body, rooms) {
  // Bind the caller to this one request. Stateless MCP transports share only the game service.
  const credential = req.headers["x-monsoon-seat-key"] ?? /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
  const server = new McpServer({ name: "monsoon-harbour", version: "1.0.0" });
  for (const { name, method, description, inputSchema } of tools) {
    server.registerTool(name, { description, inputSchema }, (args) => {
      try {
        return result(rooms[method](args, credential));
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
    await server.close();
  }
}

module.exports = { handleMcp };
