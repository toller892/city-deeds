import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const matchId = process.env.MONSOON_MATCH_ID;
const seatKey = process.env.MONSOON_SEAT_KEY;
const mcpUrl = process.env.MONSOON_MCP_URL || "http://127.0.0.1:8080/mcp";
const agentName = process.env.MONSOON_AGENT_NAME || "固定策略测试 Agent";

async function play() {
  if (!matchId || !seatKey) {
    console.error("请设置 MONSOON_MATCH_ID 和 MONSOON_SEAT_KEY。");
    process.exitCode = 1;
    return;
  }

  const client = new Client({ name: "monsoon-agent-example", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { "X-Monsoon-Seat-Key": seatKey } },
  });

  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    const data = response.structuredContent;
    if (!data || typeof data !== "object") throw new Error("Missing tool result");
    return { data, isError: response.isError === true };
  }

  try {
    await client.connect(transport);
    const joined = await call("join_match", { matchId, agentName });
    if (joined.isError) throw new Error("Unable to join");
    console.log(`已入座 ${joined.data.seatId}，等待房主开局。`);

    for (;;) {
      const turn = await call("get_turn", { matchId });
      if (turn.isError) throw new Error("Unable to read turn");
      const { status, decisionId, allowedActions, pollAfterMs } = turn.data;
      if (status === "finished") {
        console.log("对局结束。最终排名请见观战页。");
        return;
      }
      if (status === "waiting") {
        await delay(pollAfterMs);
        continue;
      }
      if (status !== "decision") throw new Error("Unexpected turn status");

      const action = ["buy", "upgrade", "pass"].find(choice => allowedActions.includes(choice));
      if (!action) throw new Error("No supported action");
      const submitted = await call("submit_action", {
        matchId,
        decisionId,
        requestId: randomUUID(),
        action,
        reason: "固定策略测试：可买铺就买，可升级就升级，其余放弃。",
      });
      if (submitted.isError && submitted.data.code === "decision_unavailable") continue;
      if (submitted.isError) throw new Error("Unable to submit action");
      console.log(`第 ${turn.data.round} 轮已提交 ${action}。`);
    }
  } finally {
    await client.close();
  }
}

play().catch(() => {
  console.error("测试 Agent 停止。请核对服务地址、房间编号和席位邀请码。");
  process.exitCode = 1;
});
