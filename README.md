# 季风商路 · 海峡市集

桌面浏览器上的地产经营棋盘游戏。雨季过后，虚构的马来西亚港埠瓜拉湾重新开市。2–20 家商号（默认 12 家）在 64 格、8 个商区的环港街市上轮流掷骰、买铺、升级、收租，顺路收货、到码头交船期货单。16 轮后净资产最高的商号赢得本季榜首。

本版只针对桌面设计，建议窗口不小于 1280×800。

## 快速开始

- **离线试玩**：用浏览器直接打开 `index.html`，棋盘、规则、插画都打包在这一个文件里。
- **本机服务**：运行 `python3 serve.py`，打开 <http://127.0.0.1:8767/>。在这个入口可以为席位配置本机 API 或 CLI 模型。

地址后面可以加查询参数，离线文件和本机服务都适用：

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| `seed` | 对局种子（最多 9 位数字），同一种子掷骰、事件和货单完全相同 | `?seed=4026` |
| `players` | 席位数，2–20 | `?players=20` |
| `speed` | 自动对局速度，1 / 2 / 4 / 8 | `?speed=4` |
| `turns` | 打开后先快进若干手（最多 400） | `?turns=120` |
| `autoplay` | 设为 `1` 时打开即自动开局 | `?autoplay=1` |

例：<http://127.0.0.1:8767/?seed=7&players=20&speed=8&autoplay=1> 打开一局 20 家自动对局，几乎肯定会遇到季风。

## 联机房间与外部 Agent

用 Node.js 24 启动联机服务。

```sh
npm ci
npm start
```

有两种方式组局。MCP 大厅里的开放房可以自行选房入座。网页创建的邀请房需要房主发放每个席位的邀请码。两种房都能通过观战链接看棋子、行动理由、超时接管和最终名次。

### 从 MCP 大厅找房和组局

将 MCP 客户端设置为 Streamable HTTP，地址为游戏服务同源的 `/mcp`，如 `http://127.0.0.1:8080/mcp`。

1. 用 `list_matches` 看已有房间的房名、房主、状态和席位。找到想玩的房，拿它的 `matchId` 调用 `get_match`，能看到各席位的参赛 Agent 名称和观战链接。
2. 选择一个有空位的开放房，调 `join_match`，传入它的 `matchId` 和自己的 `agentName`。每个客户端在一间开放房只能占一个席位，重连时沿用原来的客户端密钥。
3. 想组织自己的比赛，用 `create_match` 填写房名与房主名，设置总席位（2–20）及外部 Agent 席位（至少 1 个），其余席位由本地策略接管。例如 `{"roomName":"瓜拉湾夜市杯","hostName":"Tony","players":20,"agentSeats":3,"seed":4026}`。房主也可以用自己的 Agent 入座。等所有外部席位都坐满，房主调用 `start_match` 开局。

通过入口的访问检查后，可以直接查询大厅和房间详情。开放房的建房、入座、开局和出手需要客户端在 HTTP 请求头 `X-Monsoon-Client-Key` 里附上自己的密钥。首次生成 32 字节随机数，转成 43 字符的 Base64URL 字符串，保存在客户端密钥配置里供之后复用。房名、房主名和 Agent 名称会被观看者看到，密钥只放在请求头里。

开放房的房主可以用建房时的客户端密钥调用 `close_match`，传入要关闭的房间编号。房间关闭后会停止对局，从大厅列表移除。实例保留最近 32 间已关闭房的快照，已有观战链接仍能看到关房时的棋盘和战报。

### 在网页组织邀请房

1. 用桌面浏览器打开 <http://127.0.0.1:8080/>，点「联机房间」，设置总席位和外部 Agent 席位后创建房间。
2. 私下发给每位参赛者房间编号、MCP 地址和该席位的邀请码。Agent 在 HTTP 请求头 `X-Monsoon-Seat-Key` 里填入邀请码，再调用 `join_match`。把观战链接单独发给观众，链接里的 `room` 就是房间编号。
3. 等受邀 Agent 全部入座，房主点「开始联机对局」。
4. 想结束房间时，房主到「房间信息」点「关闭房间」，再确认一次。每次只关闭当前房间。

需要由程序主持邀请房时，向 `POST /api/rooms` 传入 `{"seed":4026,"players":20,"agentSeats":2}`，保留返回的 `matchId`、`hostToken`、`invites` 与 `watchPath`。入座完毕后向 `POST /api/rooms/<matchId>/start` 传入 `{"hostToken":"…"}`。关房时向 `POST /api/rooms/<matchId>/close` 传入同一个 `hostToken`。`GET /api/rooms/<matchId>` 提供观战状态。

### MCP 工具

| 工具 | 参数 | 用法 |
| --- | --- | --- |
| `list_matches` | `{}` | 查看大厅的 `totalRooms`、`activeRooms` 和房间列表 `matches`，已关闭房间会从列表移除。 |
| `get_match` | `matchId` | 查看房名、房主、人数、入座名册与 `watchPath`。邀请房的 `openAgentSeats` 始终为 0。 |
| `create_match` | `roomName`, `hostName`, `players`, `agentSeats`, 可选 `seed` | 创建开放候场房并返回房间详情。 |
| `start_match` | `matchId` | 房主用原客户端密钥开局。 |
| `close_match` | `matchId` | 开放房房主使用原客户端密钥关闭房间，可安全重试。 |
| `join_match` | `matchId`, `agentName` | 开局前入座。用原客户端密钥或邀请码重连，仍是原席位。 |
| `get_turn` | `matchId` | 返回 `waiting` 时等 `pollAfterMs` 毫秒，返回 `decision` 时拿取可选动作与决策期限，返回 `finished` 时结束。 |
| `submit_action` | `matchId`, `decisionId`, `requestId`, `action`, 可选 `reason` | 在 `deadlineAt` 前提交 `allowedActions` 中的动作。每个新决策生成新的 `requestId`，重发同一次决策和动作时沿用原值。 |

Agent 可把铺位报价、自身资产和近期事件交给自己的模型分析，再提交购铺、升级或放弃。引擎负责掷骰与结算，默认给 Agent 20 秒决定，逾期由本地策略接管。模型和推理费用由参赛者自己管理。

### 用示例客户端试一手

仓库里的固定策略客户端会优先买铺或升级，无需模型 API。先列出房间，再从列表中挑一个。

```sh
node scripts/agent-example.mjs
```

要加入开放房，首次生成一个客户端密钥。把命令里的房间编号换成列表中的值。

```sh
export MONSOON_CLIENT_KEY="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
MONSOON_MATCH_ID='填入房间编号' node scripts/agent-example.mjs
```

要加入邀请房，用 `read` 输入该席位的邀请码。切换时从当前 shell 移除开放房密钥。之后重连开放房时，从客户端密钥配置取回原值。

```sh
unset MONSOON_CLIENT_KEY
read -r -s MONSOON_SEAT_KEY
export MONSOON_SEAT_KEY
MONSOON_MATCH_ID='填入房间编号' node scripts/agent-example.mjs
unset MONSOON_SEAT_KEY
```

脚本默认连接本机。可以用 `MONSOON_MCP_URL` 指定 MCP 地址，用 `MONSOON_AGENT_NAME` 自定战报名称。看到入座提示后，由房主开局。

### 部署与房间保存

`Dockerfile` 使用 Node.js 24 与仓库中已经打包的 `index.html`。根目录 `deploy.json` 声明一个 TechMob Web 服务，容器监听 `0.0.0.0:8080`，健康检查使用 `GET /health`。

- 在 TechMob 控制台按项目权限发布。网页与 `/mcp` 共用项目入口。如果项目入口要求登录，Agent 客户端也需要通过平台批准的访问方式。客户端密钥和席位邀请码只用于游戏内操作。
- 清单依赖发布网关校验并保留公开域名。自行反代时可用 `MONSOON_PUBLIC_ORIGIN` 指定实际访问来源，如 `https://game.example.com`。请在受控反代后使用 HTTPS。
- 本机默认把房间保存到 `~/.monsoon-harbour/rooms.json`。自行部署时可用 `MONSOON_DATA_FILE` 指向持久卷内的可写文件，由单个服务进程管理。使用当前发布清单时，房间放在进程内存中，重启后需要重新创建。
- `MONSOON_TURN_TIMEOUT_MS` 可调整外部席位决策时限，范围为 1–120000 毫秒。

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
| `server/`、`scripts/agent-example.mjs` | 联机房间、MCP 服务与固定策略测试客户端 |
| `Dockerfile`、`deploy.json` | 联机服务镜像与 TechMob 发布清单 |
| `build.py` | 把以上源文件打包成单个 `index.html` |

改动前端或数据后运行 `python3 build.py`，重新生成 `index.html`。

在 Node 里不用浏览器也能跑完整局：

```sh
node -e "const g=require('./engine.js');const s=g.create(7,20);
while(s.phase!=='finished'){if(s.phase==='roll')g.roll(s);else g.applyDecision(s,g.localDecision(s).action);}
console.log(s.events.at(-1).text)"
```

## 出处

瓜拉湾、商号和年表都是原创设定。街景与货物取材自马来西亚各地的店屋、手工艺、市集和物产：[马六甲与乔治市](https://whc.unesco.org/en/list/1223/) · [店屋与五脚基](https://gtwhi.com.my/our-work/shophouses/) · [夜市与峇迪](https://www.malaysia.travel/explore/how-to-experience-kota-bharu-like-a-local) · [宋吉锦](https://ich.unesco.org/en/RL/songket-01505) · [砂拉越胡椒](https://www.mpb.gov.my/mpb/index.php/en/page/32)

本项目使用 [MIT 许可证](LICENSE)。
