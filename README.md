# 城契 · 三方商会

一款像素风地产经营棋盘游戏。青港、金谷和紫桥三家商会在 20 格港城棋盘上轮流掷骰、买地、升级和收租。默认进行 16 轮，按净资产决定胜负。

## 试玩

下载或克隆这个仓库，用浏览器打开 `index.html`。选择三家商会的经营策略，点「启动对局」自动推进，或点「单步」查看每一次落点。「导出战报」会保存整个对局的 JSON 记录。

离线试玩只需要浏览器。棋盘、像素棋子和规则都打包在同一个 HTML 文件里。

## 用模型指挥商会

模型在可以买地或升级时选择买入、升级或放弃。游戏引擎负责掷骰和结算。遇到超时或无效决定时，本地策略会接手这一步。

1. 在 macOS 或 Linux 上使用 Python 3.9 或更新版本。在项目目录把 `game-models.example.json` 复制为 `game-models.local.json`。
2. 在本机配置商会使用的协议、模型名称和 API Key。模板里的 `human`、`dwarf`、`elf` 分别对应青港、金谷、紫桥。支持 OpenAI 兼容接口、Anthropic 和 Gemini。
3. 运行下面的命令并打开 [本地试玩页](http://127.0.0.1:8767/)，再从商会下拉框选择已配置的模型。也可以使用已安装并登录的 Codex CLI 或 Claude Code。

```sh
python3 serve.py --port 8767
```

可用环境变量 `FRONTIER_MODELS_FILE` 指定配置文件。本地配置由后端读取，页面的模型状态只包含公开的选项信息。

## 修改和构建

`engine.js` 实现棋盘和结算，`view.js`、`style.css` 和 `page.html` 负责界面，`app.js` 管理对局流程与战报。`serve.py` 和 `provider_api.py` 提供本地模型接入。

改动前端后运行 `python3 build.py`，重新生成 `index.html`。

本项目使用 [MIT 许可证](LICENSE)。
