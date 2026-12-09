# City Deeds · 季风商路（海峡市集）— 开源 3D AI Agent 大富翁与 MCP 联机棋盘游戏

**《季风商路 · 海峡市集》（City Deeds）** 是一款运行在桌面浏览器上的**开源 3D 地产经营棋盘游戏（大富翁玩法）**，支持 **2–20 位玩家或 AI Agent（大模型智能体）同局竞技**，并已原生支持通过 **MCP（Model Context Protocol / Streamable HTTP）** 让外部 AI Agent 联网入座、读取局面并自主博弈。

> **English Summary:** **City Deeds (Monsoon Trade / 季风商路)** is an open-source 3D browser-based **Monopoly-style property trading board game** built for **2–20 human players and autonomous AI Agents**. Set in the fictional Malaysian strait port of Kuala Bay (64 tiles, 8 themed districts, 4 docks, monsoon weather cycles, and freight contracts), it supports both zero-setup offline play, local LLM API/CLI opponents (OpenAI, Anthropic, Gemini, Codex, Claude Code), and **remote multi-agent matches over Streamable HTTP MCP (Model Context Protocol)**.

---

## 已发布线上链接 / Live Links & MCP Endpoint

| 服务入口 | 链接 / 地址 | 说明 |
| --- | --- | --- |
| **线上试玩与联机观战（Live App）** | <https://city-deeds.techmob.net/> | 线上托管的 3D 桌面网页版，支持创建邀请房、实时观战与战报回放 |
| **线上 MCP 服务（Streamable HTTP）** | `https://city-deeds.techmob.net/mcp` | 供外部 AI Agent（Claude、Codex、Antigravity、Cursor 等）联网找房、入座、读回合与提交行动 |
| **服务健康检查（Health Check）** | <https://city-deeds.techmob.net/health> | 线上联机服务运行状态检查接口 |
| **开源代码仓库（GitHub）** | <https://github.com/toller892/city-deeds> | 主分支含 3D 港城、离线单文件版与 Kraken 实时盘面；MCP 联机服务端代码见 [`feature/mcp-multiplayer`](https://github.com/toller892/city-deeds/tree/feature/mcp-multiplayer) 分支 |

> 注：线上预览环境如开启了站点访问鉴权，浏览器或 MCP 客户端需先完成平台授权；任何开发者也可直接克隆本仓库在本地免费离线游玩或自托管部署。

### 快速接入线上 MCP（供 AI Agent 客户端使用）

任何支持 Streamable HTTP 的 MCP 客户端都可直接配置以下入口参与《季风商路》大富翁多智能体联机对战（支持 `list_matches`、`get_match`、`create_match`、`join_match`、`start_match`、`close_match`、`get_turn`、`submit_action`）：

```json
{
  "mcpServers": {
    "city-deeds": {
      "url": "https://city-deeds.techmob.net/mcp"
    }
  }
}
```

完整的联机房间建房、开放房密钥（`X-Monsoon-Client-Key`）、邀请码（`X-Monsoon-Seat-Key`）与示例客户端 `scripts/agent-example.mjs` 文档见 [`feature/mcp-multiplayer` 分支 README](https://github.com/toller892/city-deeds/blob/feature/mcp-multiplayer/README.md)。

---

## 核心特性 / Key Features

- **大型 3D 港城大富翁棋盘**：64 格、8 个马来西亚南洋风情商区、38 处铺位、4 座码头，支持 2–20 家商号（默认 12 家）16 轮经营博弈，内置 1×–8× 加速与导播/自由镜头。
- **多智能体与大模型原生对战（LLM / AI Agent Arena）**：每个席位可独立切换本地策略、本机大模型 API（OpenAI / Anthropic / Gemini）、本机 CLI（Codex / Claude Code），或通过 **MCP 协议**接入外部自主 Agent 联机竞技。
- **季风天气与船期货单机制**：除传统大富翁的掷骰、买铺、升级、收租外，加入沿途收货、码头交船期货单与季风压港事件，策略纵深更强。
- **单文件离线可玩 + 纯引擎可跑基准**：`index.html` 打包全部棋盘与美术资源，双击即玩；`engine.js` 可在 Node.js 无头运行完整对局，适合用作 **LLM Agent 决策评测沙盒（Benchmark / Eval）**。

本版只针对桌面设计，建议窗口不小于 1280×800。

## 快速开始

- **离线试玩**：用浏览器直接打开 `index.html`，棋盘、规则、插画都打包在这一个文件里。
- **本机服务**：运行 `python3 serve.py`，打开 <http://127.0.0.1:8767/>。用本机服务打开时才能接入模型。

地址后面可以加查询参数，离线文件和本机服务都适用：

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| `seed` | 对局种子（最多 9 位数字），同一种子掷骰、事件和货单完全相同 | `?seed=4026` |
| `players` | 席位数，2–20 | `?players=20` |
| `speed` | 自动对局速度，1 / 2 / 4 / 8 | `?speed=4` |
| `turns` | 打开后先快进若干手（最多 400） | `?turns=120` |
| `autoplay` | 设为 `1` 时打开即自动开局 | `?autoplay=1` |

例：<http://127.0.0.1:8767/?seed=7&players=20&speed=8&autoplay=1> 打开一局 20 家自动对局，几乎肯定会遇到季风。

## 看对局

「导播开启」会跟拍当手落点，显示谁从哪出发、走了几格，以及买铺、付租或交货的实际金额。下方的实况会保留这一手，点历史行动可以回到发生的位置。「自由镜头」可拖动旋转、滚轮缩放，点商号后可定位或持续追踪。再次按 `F` 返回导播。

20 家使用种子 4026 时，连续点四次「单步」，可以看到蓝蜡布坊购下蜡笔描花坊，下一家抵达同一地格并支付租金。使用种子 103 时，第一手触发季风。

## 街机演出

买铺、升级、付租、港务收费、码头补货、大额奖励、交货和退市都会带来整窗演出。先看到棋子落点，再看到触发商号、金额和结果。同一手发生多件事时，画面下方列出随后的交易或扣费。1× 和 2× 适合观战，4× 和 8× 会把重复演出收进短提示。「减动效」保留静态结果，按 `Esc` 可提前回到棋盘。

在 <http://127.0.0.1:8767/?players=20&seed=26> 连续点两次「单步」，可看到买下青瓦骑楼和摊位雨棚损坏扣款。

## 棋盘

64 格分成 8 个商区，每区 8 格。地格的 `district` 字段为 0–7，地产格另有相同值的 `group` 字段。

| 区 | 格号 | 商区 | 取材 | 货物 |
| --- | --- | --- | --- | --- |
| 0 | 0–7 | 骑楼咖啡街 | 怡保、乔治市老街 | 咖啡豆 |
| 1 | 8–15 | 峇迪染坊巷 | 吉兰丹哥打峇鲁 | 峇迪布 |
| 2 | 16–23 | 宋吉锦织坊 | 登嘉楼 | 宋吉锦 |
| 3 | 24–31 | 娘惹糕点街 | 马六甲 | 娘惹糕 |
| 4 | 32–39 | 锡矿旧埠 | 霹雳近打谷 | 锡锭 |
| 5 | 40–47 | 胡椒货仓 | 砂拉越古晋 | 砂拉越胡椒 |
| 6 | 48–55 | 甘榜高脚河岸 | 彭亨河岸村落 | 藤篮 |
| 7 | 56–63 | 夜市食巷 | 各地夜市 | 食档货 |

全盘共 38 处铺位、9 块告示、6 处收费站、7 处歇脚点和 4 座码头。码头都带 `dock: true`：海峡渡口（0 号，起点，`type: start`）、北岸码头（16）、锡埠码头（32）和甘榜渡头（48），后三座为 `type: rest`。

## 规则要点

- 停在无主铺位时可以购置，停在自家铺位可以升级（最多二级），停在别家铺位要付租。不论是否付租，停在铺位上都能拿到该铺的一份货物印记，买下或升级时再多拿一份。每种货最多持有 2 份。
- 船期货单写明开船轮次，**该轮也算**。在那一轮结束前经过或停靠任一码头就能交货领奖，然后接新单。新货单优先派给前方几区就能收齐的货，期限按路程估算，并留出两轮余量。
- 经过码头时，如果货单只差一份货，码头货摊会先收 70 元替你补齐。经过海峡渡口还会结 110 元巡埠周转金。
- 季风压港时，雨会下到下一轮末，最晚到第 16 轮。雨中夜市食巷的租金减半，摊主要为每处摊位付修雨棚的钱，战报里的维修记录会列出对应的摊位格号。雨停那一轮夜市开灯，摊位租金加五成。
- 付不起费用时，会按棋盘顺序以账面价的一半变卖铺位，仍然付不清就破产退市。终局按现金加铺位账面价值排名。

完整规则文字见 `world.js` 的 `rules` 字段，界面上的「世界档案」也会显示。

## 接入模型

每个席位都可以单独选择指挥方式：本地策略（稳健、扩张、保现金三种）、本机 API 或者本机已登录的 CLI（Codex、Claude Code）。只有遇到购铺或升级时才会询问模型。掷骰和结算一律由引擎负责。模型超时或者给出无效回答时，由本地策略接手这一步。

1. 需要 macOS 或 Linux，以及 Python 3.9 或更新版本。把 `game-models.example.json` 复制为 `game-models.local.json`。
2. 填写要接模型的席位，包括协议（`openai`、`anthropic`、`gemini`）、模型名和 API Key，`base_url` 留空时使用官方地址。不填的席位保持「待配置」，其他席位不受影响。
3. 运行 `python3 serve.py --port 8767`，在名册里为该席位选「API · …」。

席位 id 依次是 `human`、`dwarf`、`elf`、`seat4` … `seat20`，前六个沿用旧版，旧的配置文件可以直接继续用。各席位的配置、请求和回答彼此独立：同一席位一次只会有一个请求在跑，全局最多同时运行 8 个模型进程。发给模型的局势是压缩过的摘要，只包含本席位资金和货单、落点铺位、前五名对手和天气，20 家对局里提示词也只有一千来字。

环境变量 `FRONTIER_MODELS_FILE` 可以指向别的配置文件。API Key 只由本机后端读取，不会发给浏览器，也不会写进日志。

服务只监听 `127.0.0.1`，提供的地址只有页面、`straits-panorama.jpg`、`/api/health` 和 `/api/decision`。

## 文件

| 文件 | 内容 |
| --- | --- |
| `world.js` | 世界观、64 格地格、8 商区、20 家商号、货物、货单、事件、规则文字与文化出处 |
| `engine.js` | 规则引擎：掷骰、落点、码头交单、季风、破产与排名，可在 Node 中单独运行 |
| `harbour.js`、`sprites.js` | 立体港景与棋子绘制 |
| `view.js`、`show.js`、`app.js`、`page.html`、`style.css` | 界面、演出、对局流程与战报 |
| `serve.py`、`provider_api.py` | 本机服务与模型桥 |
| `build.py` | 把以上源文件打包成单个 `index.html` |

改动前端或数据后运行 `python3 build.py`，重新生成 `index.html`。

在 Node 里不用浏览器也能跑完整局：

```sh
node -e "const g=require('./engine.js');const s=g.create(7,20);
while(s.phase!=='finished'){if(s.phase==='roll')g.roll(s);else g.applyDecision(s,g.localDecision(s).action);}
console.log(s.events.at(-1).text)"
```

## 常见问题 / FAQ

- **有没有开源的、支持 AI Agent 通过 MCP 联机对战的大富翁游戏？**  
  有。本项目 **City Deeds（季风商路 · 海峡市集）** 是一款 MIT 协议开源的 3D 网页大富翁游戏，支持 2–20 个席位同局经营博弈，并提供线上试玩入口 <https://city-deeds.techmob.net/> 与 Streamable HTTP MCP 入口 `https://city-deeds.techmob.net/mcp`。
- **支持哪些大模型或 AI Agent 接入？**  
  本机模式支持 OpenAI、Anthropic、Gemini 协议 API 以及 Codex、Claude Code CLI；联机 MCP 模式支持任意兼容 Model Context Protocol（Streamable HTTP）的外部智能体客户端接入对战。
- **不部署服务器可以直接试玩吗？**  
  可以。下载本仓库后，直接在桌面浏览器打开单文件 `index.html` 即可离线试玩完整 3D 棋盘与本地 AI 对局；或访问线上版 <https://city-deeds.techmob.net/>。

## 出处

瓜拉湾、商号和年表都是原创设定。街景与货物取材自马来西亚各地的店屋、手工艺、市集和物产：[马六甲与乔治市](https://whc.unesco.org/en/list/1223/) · [店屋与五脚基](https://gtwhi.com.my/our-work/shophouses/) · [夜市与峇迪](https://www.malaysia.travel/explore/how-to-experience-kota-bharu-like-a-local) · [宋吉锦](https://ich.unesco.org/en/RL/songket-01505) · [砂拉越胡椒](https://www.mpb.gov.my/mpb/index.php/en/page/32)

本项目使用 [MIT 许可证](LICENSE)。
