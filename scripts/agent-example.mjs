import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const matchId = process.env.MONSOON_MATCH_ID;
const clientKey = process.env.MONSOON_CLIENT_KEY;
const seatKey = process.env.MONSOON_SEAT_KEY;
const mcpUrl = process.env.MONSOON_MCP_URL || "http://127.0.0.1:8080/mcp";
const agentName = process.env.MONSOON_AGENT_NAME || "固定策略测试 Agent";
const waitMs = Number.isInteger(Number(process.env.MONSOON_WAIT_MS)) ? Number(process.env.MONSOON_WAIT_MS) : 25000;
const authCookie = process.env.MONSOON_AUTH_COOKIE;
const statusLabels = { lobby: "候场", running: "进行中", finished: "已结束" };

async function play() {
  if (matchId && Boolean(clientKey) === Boolean(seatKey)) {
    console.error("参加开放房请设置 MONSOON_CLIENT_KEY，参加邀请房请设置 MONSOON_SEAT_KEY。两种密钥选一项。");
    process.exitCode = 1;
    return;
  }

  const headers = {};
  if (process.env.MONSOON_ACCESS_TOKEN) {
    headers.Authorization = 'Bearer ' + process.env.MONSOON_ACCESS_TOKEN;
  } else if (authCookie) headers.Cookie = authCookie;
  if (matchId && clientKey) headers["X-Monsoon-Client-Key"] = clientKey;
  if (matchId && seatKey) headers["X-Monsoon-Seat-Key"] = seatKey;
  const client = new Client({ name: "monsoon-agent-example", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers },
  });

  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    const data = response.structuredContent;
    if (!data || typeof data !== "object") throw new Error("Missing tool result");
    return { data, isError: response.isError === true };
  }

  try {
    await client.connect(transport);
    if (!matchId) {
      const lobby = await call("list_matches", {});
      if (lobby.isError || !Array.isArray(lobby.data.matches)) throw new Error("Unable to list matches");
      console.log(`大厅共有 ${lobby.data.totalRooms} 间房，${lobby.data.activeRooms} 间活动中。`);
      for (const room of lobby.data.matches) {
        const state = statusLabels[room.status] || room.status;
        const policy = room.joinPolicy === "open" ? "开放房" : "邀请房";
        const host = room.hostName ? ` · 房主 ${room.hostName}` : "";
        console.log(`${room.matchId} · ${room.roomName}${host} · ${state} · ${policy} · Agent ${room.joinedAgentSeats}/${room.agentSeats} · 可自助入席 ${room.openAgentSeats}`);
      }
      console.log("用 MONSOON_MATCH_ID 指定要加入的房间，再设置相应的密钥运行脚本。");
      return;
    }

    const joined = await call("join_match", { matchId, agentName });
    if (joined.isError) throw new Error("Unable to join");
    console.log(`已入座 ${joined.data.seatId}，等待房主开局。`);

    const seenEncounters = new Set();
    for (;;) {
      const turn = await call("get_turn", { matchId, waitMs });
      if (turn.isError) throw new Error("Unable to read turn");
      const { status, decisionId, allowedActions, pollAfterMs } = turn.data;
      for (const event of turn.data.encounters || []) {
        if (seenEncounters.has(event.turn)) continue;
        seenEncounters.add(event.turn);
        console.log('第 ' + event.round + ' 轮 · ' + event.title + ' · ' + event.effect + '，当时余额 ' + event.balance + ' 元。');
      }
      if (status === "finished") {
        console.log("对局结束。最终排名请见观战页。");
        return;
      }
      if (status === "waiting") {
        if (waitMs === 0) await delay(pollAfterMs || 900);
        continue;
      }
      if (status !== "decision") throw new Error("Unexpected turn status");

      const { offer, player, weather } = turn.data;
      const preferred = player.cash < 80 ? "pass" :
        weather.kind === "lantern" || (weather.kind === "clear" && player.cash >= 400) ? "drum_rush" : "drum_steady";
      let action = "pass", sellTile;
      let reason = "保留周转金，继续持有现有商铺。";
      if (offer.portfolio) {
        const { default: trading } = await import("../melaka/trading.js");
        ({ action, reason, sellTile } = trading.decide(offer, player, turn.data.rivals, "steady", turn.data.boardSize));
      } else if (["buy", "upgrade"].includes(offer.kind) && allowedActions.includes(offer.kind) && player.cash - offer.cost >= 120) {
        action = offer.kind;
        reason = "投入后仍有至少 120 元现金。";
      }
      if (offer.kind === "drum") {
        action = preferred;
        reason = ({ pass: "留钱周转。", drum_rush: "趁灯会或现金充足冲击大奖。", drum_steady: "稳打控制损失。" })[action];
      } else if (offer.kind === "boat") {
        action = allowedActions.find(id => offer.plans[id]?.strokes.every((n, i) => n >= offer.challenge.current[i])) || "pass";
        reason = "按三段水流分配六桨。";
      } else if (offer.kind === "tea") {
        action = allowedActions.find(id => {
          if (!offer.plans[id]) return false;
          const [tea, milk] = offer.plans[id].mix;
          return offer.challenge.orders.filter(([a, b]) => a * milk === b * tea).length >= 2;
        }) || "pass";
        reason = "把订单换成相同比例再选多数口味。";
      }
      if (!action) throw new Error("No supported action");
      const submitted = await call("submit_action", {
        matchId,
        decisionId,
        requestId: randomUUID(),
        action,
        ...(sellTile === undefined ? {} : { sellTile }),
        reason,
      });
      if (submitted.isError && submitted.data.code === "decision_unavailable") continue;
      if (submitted.isError) throw new Error("Unable to submit action");
      console.log(`第 ${turn.data.round} 轮已提交 ${action}。`);
      if (submitted.data.soldName) console.log(`售出${submitted.data.soldName}，收回 ${submitted.data.proceeds} 元，余额 ${submitted.data.balance} 元。`);
      const score = submitted.data[offer.kind];
      if (score) console.log(`彩蛋净收益 ${score.delta} 元，余额 ${score.balance} 元。`);
    }
  } finally {
    await client.close();
  }
}

play().catch((error) => {
  console.error("测试 Agent 停止。请核对 MCP 地址、网关访问登录态（如站点开启了公司账号登录）以及房间编号和游戏密钥。");
  if (error?.message) console.error("错误详情:", error.message);
  process.exitCode = 1;
});
