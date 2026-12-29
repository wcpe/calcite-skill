# Calcite Skill

This package supports both Codex and Claude Code plugin layouts. Codex uses
.codex-plugin/plugin.json and hooks/codex.json. Claude Code uses
.claude-plugin/plugin.json and the root hooks.json. Both hosts share the
same skills, MCP servers, commands, extension examples, and guard script.

## Source of truth

The canonical user-facing skills live in the skills directory of the
@wcpe/calcite repository. This repository is the installable Codex wrapper
that adds MCP, hooks, commands, and extension examples. The published plugin
already contains its skill copies. End users do not need the Calcite source
repository.

Before publishing a new plugin version, maintainers manually copy the
user-facing skill directories from the Calcite repository into this plugin.
The plugin does not require the Calcite source checkout at runtime.

calcite-dev stays project-local in the Calcite repository because it describes
source development and global installation. It is not bundled here as a
consumer workflow.

[Calcite](https://github.com/wcpe/Calcite) 的 Codex 插件。使用本机的 `@wcpe/calcite` 驱动 Minecraft Java 客户端，附带操作指南、可编译的 Java 探针扩展示例、诊断工具、真机验收命令和编辑提示。无需为开发版单独维护插件市场。

## 快速开始

### 1. 准备全局 Calcite

在 **Calcite 源码根目录** 执行。Node 版本满足该仓库 `package.json` 的 engines，构建使用 JDK 21。全局 CLI 应当来自你要测试的这份源码。

```sh
npm ci --ignore-scripts
npm run dev:global
```

已有匹配的开发依赖可跳过第一条。`dev:global` 会显式构建、`npm install -g . --ignore-scripts` 并校验全局产物与 MCP。只复查可执行 `npm run check:global`。若 PATH 中有其他来源的同名命令，先确认归属，不要强行覆盖。

### 2. 接入 Codex

在 **calcite-skill 根目录** 运行。免市场接入需要可执行的 `codex` CLI，Windows 使用 `codex.exe`。

```sh
node commands/calcite.mjs doctor
node commands/calcite.mjs verify
node commands/calcite.mjs install --dry-run
node commands/calcite.mjs install
```

- `doctor` 只检查本地包和构建文件，`verify` 对两个 stdio 服务做发现和只读调用。两者都不会启动游戏。
- `install` 默认先通过 npm 安装 `@wcpe/calcite@latest`，然后在 `CODEX_HOME`（默认 `~/.codex`）的 `skills/` 下链接随附技能，通过 `codex mcp add` 注册 `calcite` 和 `calcite-guide`，创建独立的 `hooks.json`。遇到同名配置、其他来源的技能或已有不同的 hooks.json 时会停止，不覆盖已有内容。重复安装相同版本不会追加重复条目。
- `install --skills-only` 只安装插件 Skills、MCP 和 Hooks，不触碰全局 npm 包。`install --calcite-version <version>` 可以显式选择 Calcite 版本。`install --dry-run` 只显示计划，不联网。
- 打开新会话查看技能和 MCP。使用 `/hooks` 或桌面应用的钩子设置审核会话启动提示。安装程序不会自动授信。
- 如果旧版免市场安装生成的 `hooks.json` 仍包含编辑前后的提示，请先备份该文件，再仅移除指向 `guard-calcite.mjs` 的 `PreToolUse` 和 `PostToolUse` 条目，保留其他插件配置。
- 免市场安装直接引用此目录。移动前在本目录运行 `node commands/calcite.mjs uninstall`，它移除对应链接、两个 MCP 和匹配的提示配置，保留全局 npm 包与技能源码。
- 已通过标准 Codex 插件安装时，跳过免市场 `install`。两种方式择一。标准插件清单位于 `plugin.json` 和 `mcp.json`，兼容入口为 `.codex-plugin/plugin.json` 和 `.mcp.json`，钩子和 SVG 图标均使用插件相对路径。分发时包含点文件，安装副本更新后重新加载宿主。

插件优先使用显式指定的包或项目源码，然后按 `PATH` 顺序查找全局包。Linux 下只要 `calcite` 命令在 `PATH` 中，插件就能沿 npm 软链接定位实际包，也支持启动脚本位于 `<prefix>/bin`、包位于 `<prefix>/lib/node_modules` 的布局。无需设置 `CALCITE_PACKAGE_ROOT`。在 Calcite 源码目录外运行 `doctor`，检查 `ready` 为 `true`。通过 `npm install -g .` 链接的本地源码显示为 `local-global`，普通全局安装显示为 `global`。

开发时可用 `CALCITE_PROJECT_ROOT` 或 `CALCITE_SOURCE_ROOT` 选择源码。桌面宿主无法继承终端 PATH 时，可用 `CALCITE_PACKAGE_ROOT` 指向可信的 `@wcpe/calcite` 包根绝对路径，包含 `package.json`、`dist/` 和 `vendor/`。`CALCITE_HOME` 只负责运行数据。

## 在 Codex 中使用

选择对应技能或直接描述任务。宿主可能将名称显示为 `calcite:技能名`。项目源码开发另有随 Calcite 仓库提供的 `$calcite-dev`，不需要安装本插件即可使用。

| 技能 | 可以这样提问 |
| --- | --- |
| [calcite-usage](skills/calcite-usage/SKILL.md) | 查看本机现有实例，解释 CLI、REPL、Node 和 MCP 怎么选。 |
| [calcite-probe-patterns](skills/calcite-probe-patterns/SKILL.md) | 写一个按官方名称读取屏幕的扩展，编译并核验 JAR。 |
| [calcite-debug](skills/calcite-debug/SKILL.md) | 定位全局 CLI 更新后，Codex 为什么还找不到某个工具。 |
| [calcite-e2e-testing](skills/calcite-e2e-testing/SKILL.md) | 用真实标题界面验证扩展的命令与事件，不连接服务器。 |
| [calcite-visual-acceptance](skills/calcite-visual-acceptance/SKILL.md) | 用 HTML 编排视频、截图和检查项，按需使用真机采集。 |

### 可视化验收

向 Codex 提出“用 Calcite 真机验收”时，技能默认录屏并保存每段前、中、后的关键帧。复核画面与读数后，默认在当前对话内联展示视频卡片，按 `cards.json` 中的 `inline[].file` 顺序回放所有片段。可以指定只截图、只录屏或只在本地保存。普通查询不会触发录制。

**卡片只用于视频**。关键截图留在完整报告和证据文件中。仅截图时省略 `--card`，提供 `index.html` 和图片。视频和兼容副本都无法播放时，说明限制并附上报告和已有证据链接，不展示截图卡片。

命令行直接运行 `visual render` 只做本地预览。媒体合计不超过 64 MiB 时，`index.html` 可单独播放。较大的报告请保留整个目录。原始读数始终保存在同目录的 `evidence.json` 中。

用支持 `visual template` 的 Calcite 运行库导出离线 HTML。打开后拖入 MP4 或截图，划分片段、填写说明、添加检查项并预览。可直接导出单文件 HTML，也可通过 [YAML](skills/calcite-visual-acceptance/assets/review.yaml) 或 [JSON](skills/calcite-visual-acceptance/assets/review.json) 批量编排。命令行生成报告前先改好素材相对路径和时间点。

```bash
node commands/calcite.mjs visual template --out review.html
node commands/calcite.mjs visual render review.yaml --out preview
```

点击时间轴或检查项跳转，可在全片、当前步骤和自选 A–B 范围内循环、变速和暂停。视频可标记鼠标焦点和步骤提示。确认允许展示录像后，用 `node commands/calcite.mjs visual render review.yaml --out share --card` 生成视频卡片。仅当用户明确要求 MCP 卡片或宿主弹窗时，按 `host[].reviewId` 顺序调用 `show_visual_review`。详见 [播放与卡片交付](skills/calcite-visual-acceptance/references/evidence.md#播放与卡片交付)。

录制计划的 `player` 支持 3–16 个 Unicode 字母、数字或下划线，例如 `'验收员_01'`。录制默认 30 FPS、CRF 18。动作测试可在 YAML 设置 `minGameFps: 24`，录制前实测不足则停止。低帧时检查 `run.json` 中的 `quality` 和各段 `gameFps`。

`visual render --card` 保留原片和源帧率，可按步骤拆分预览。有 VP9 编码器且容量允许时，卡片同时包含 MP4 和同段 WebM。用 `cards.json` 的 `inline[].formats` 和 `host[].formats` 逐段核对，完整时间轴见 `index.html`。无需自行转码。

开发时可将 `CALCITE_PACKAGE_ROOT` 指向本机构建完成的 Calcite 工作树。插件将参数转发给运行库。已有素材见 [离线编排与交付](skills/calcite-visual-acceptance/references/evidence.md)。需要新采集时先读 [录制说明](skills/calcite-visual-acceptance/references/recording.md)，核实目标后执行 `visual check` 和 `visual record`。请勿提交原片和报告。

`commands/` 下的 Markdown 文件提供可复用的任务提示。在 Codex 中可通过技能选择器调用这些工作流。可直接执行的命令由 `commands/calcite.mjs` 提供。

## 命令

| 从插件根目录执行 | 行为 |
| --- | --- |
| `node commands/calcite.mjs --help` | 查看命令参数 |
| `node commands/calcite.mjs tools gui` | 从实际运行服务筛选 GUI 工具 |
| `node commands/calcite.mjs extension ./sample-build` | 用全局 probe API 编译示例，输出源文件、classes 和 `sample.jar`，只接受新目录 |
| `node commands/calcite.mjs e2e --title 1.21.11` | 用真实无头客户端加载示例，验证命令发现、调用、事件以及停止 |
| `node commands/calcite.mjs e2e --world 1.21.11` | 在临时单人世界中通过 GUI 与扩展分别验证背包打开和关闭，不启动 Paper |
| `node commands/calcite.mjs e2e --paper 1.20.1 --accept-eula` | 在临时目录启动仅监听回环的 Paper 测试服，额外验证背包打开和关闭 |
| `node --test` | 运行插件回归测试，不启动游戏 |

真机命令使用独立实例，可能下载游戏资源或 Java，正常结束与异常退出路径会尝试关闭本次进程和清理临时目录。只有同意相应服务端 EULA 后才能使用 Paper 模式。标题界面测试不验证进服、渲染或截图。

## MCP 与钩子

- `calcite` 直接运行全局 Calcite CLI 的 `mcp` 入口，插件不再套一层运行时代理。工具随全局版本而定。先 `list_clients`，再按需 `launch_client`、`get_state`、`get_gui`、`list_extensions`、`call_extension` 和 `stop_client`。每个服务进程有独立实例列表。
- `calcite-guide` 可以独立运行。`calcite_info` 列出可读文档，`calcite_search` 检索，`calcite_read` 按清单读取，`calcite_version_matrix` 展示签名对照，`calcite_check_code` 检查输入片段，`calcite_doctor` 诊断包是否就绪。
- 仅在会话启动或恢复时通过 `SessionStart` 识别源码和消费项目。编辑文件或运行命令时不会自动启动 Node 检查。需要检查代码片段时可手动调用 `calcite_check_code`。
- 只对获准的目标执行操作，扩展和模组以客户端权限运行。公开诊断时不要附上账号文件、聊天原文、服务器地址或本机路径。
