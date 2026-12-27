# pudding-bgi-local-mcp

[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows-lightgrey)
![Node.js: >=22](https://img.shields.io/badge/node-%3E%3D22-green)

本地 BetterGI MCP（Model Context Protocol）服务器：内置 [pudding-bgi 0.1.7](https://github.com/Pudding-Player/Pudding-BGI-Bridge) 注入桥后端（17 个工具），并补充 7 个 `child_session.*` 子会话工具，用于界面自动化创建 BetterGI 桌面分身子会话、环境预检，以及在子会话内派发一条龙、脚本组和关闭进程。

> 非官方声明：这是个社区改写项目，和米哈游 / HoYoverse、BetterGI 或 pudding-bgi 官方都没有关系。仓库里没有游戏客户端资源，也不改游戏进程内存；自动化功能怎么用，请遵守游戏用户协议和当地法律法规。
>
> **重要风险提示（使用前必读）**：这个仓库通过注入 BetterGI 和界面自动化来驱动《原神》相关任务。自动化与模拟操作属于米哈游游戏用户协议限制或禁止的范围，**用这个仓库可能导致游戏账号被警告、限制功能、封停、回收游戏内物品/货币或数据清零**。这里说的“不修改游戏内存”不代表用它就符合游戏用户协议，也不保证不会被游戏检测系统识别。工具以高权限在本地运行，默认 `allowWrite=true`（允许写操作），工具返回的路径和配置内容也可能进入你用的云端模型对话上下文。用不用、后果如何，都由你自己承担（法律强制规定不得免责的除外）。完整说明见 [DISCLAIMER.md](DISCLAIMER.md)。

## 功能特性

- 透传 pudding-bgi 0.1.7 的 17 个工具，覆盖 `connection.*`、`api.search / describe / read / invoke`、`run_script_groups`、`close_game / close_tool`、`recovery.*` 等。
- `child_session.*` 提供子会话状态查询、环境预检、桌面分身界面自动化创建，以及在子会话内通过临时计划任务启动一条龙 / 脚本组、关闭子会话进程。
- 跑起来只用 Node.js 标准库和系统自带的 Windows PowerShell 5.1，不用装 npm 依赖。想快一点可以 `npm run build:probe` 编译 `native/ChildProbe`（要 .NET 8 SDK），只读状态和预检会走原生查询；没编译或者调用失败会自动退回 PowerShell。
- `allowWrite=false` 时只放行只读白名单工具，`disabledMethods` 可按工具名禁用，非只读工具在网关内串行执行。
- `backend/` 是上游 0.1.7 的发布文件副本，我没改过（和上游源码提交的元数据差异见 [UPSTREAM.md](UPSTREAM.md)）；`npm run verify:upstream` 可以校验全部 53 个文件的哈希。

## 架构

```text
MCP 客户端（DSH / WorkBuddy / Claude Desktop / Cursor / 任意 stdio 客户端）
        │  MCP stdio（JSON-RPC 2.0，按行分隔）
        ▼
server.mjs（网关）
  ├─ 原样转发 pudding-bgi-provider.exe 的 17 个工具
  │    └─ 后端进程 backend/pudding-bgi-provider.exe（pudding-bgi 0.1.7）
  │         ├─ 注入桥 bridge/BgiBridge.Injector.exe + BgiBridge.dll → BetterGI 进程
  │         └─ 在 BetterGI 进程内监听 127.0.0.1:26101（data/pudding/bridge.config.json 可配置首次值）
  │              → BGI 内部 API、游戏状态读取、脚本组编辑等
  └─ 本地 child_session.* 7 个工具
       ├─ native/ChildProbe/publish/ChildProbe.exe（可选，npm run build:probe 编译；用于只读状态与预检采集）
       └─ ps/helper.ps1、ps/child-session.ps1、ps/preflight.ps1（Windows PowerShell 5.1）
            └─ 进程查看/停止、预检采集与兜底、计划任务 RunEx 派发、界面自动化创建 Child Session
```

## 环境要求

- Windows 10 / 11 x64
- Node.js 22 或更高版本
- Windows PowerShell 5.1（系统自带，路径 `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`）
- BetterGI（当前适配并测试 BetterGI 0.69.0，兼容 0.68.0；安装目录需包含 `BetterGI.exe`）
- 管理员权限（注入连接与界面自动化要求 MCP 宿主进程与 BetterGI 权限一致，推荐均以管理员运行）

## 安装

```powershell
git clone https://github.com/QianMing77/pudding-bgi-local-mcp.git
cd pudding-bgi-local-mcp
```

没有运行时 npm 依赖，不用 `npm install`。想自检可以跑：

```powershell
npm run verify:upstream   # 校验 backend/ 与 upstream.lock.json 一致
npm test                  # 单元测试 + 网关测试（假后端，不依赖 BetterGI）
npm run test:e2e          # 真实 provider 冒烟（启动内置 provider，需要 Windows）
```

## 配置

### 1. 准备配置文件

```powershell
Copy-Item config.example.json config.json
```

也可以不建 `config.json`，只用环境变量 `BGI_HOME`。`config.json` 已经在 `.gitignore` 里，别提交。

### 2. 配置字段

`config.example.json` 与代码默认值 `DEFAULTS` 保持完全一致，并有单元测试约束。

| 字段 | 默认值 | 说明 |
|---|---|---|
| `bgiHome` | `""` | BetterGI 安装目录（含 `BetterGI.exe`）。留空时按 `BGI_HOME` → 注册表卸载信息 → 运行中进程自动发现 |
| `dataDir` | `"data"` | 运行数据目录，支持相对仓库根目录的路径或绝对路径。会生成 `data/pudding/bridge.config.json`、`data/pudding/user` 等 |
| `bridgeListen` | `"127.0.0.1:26101"` | 注入桥监听地址，仅在首次生成 `bridge.config.json` 时写入；修改已有配置请见下方说明 |
| `timeoutMs` | `30000` | 后端启动握手与 `tools/list` 超时（毫秒） |
| `helperTimeoutMs` | `60000` | PowerShell 助手脚本（状态查询、计划任务派发、停止进程）超时（毫秒） |
| `backendTimeoutMs` | `3600000` | 后端工具调用默认超时（毫秒） |
| `allowWrite` | `true` | 设为 `false` 时只放行只读白名单工具，其余工具返回 `WRITE_DISABLED` |
| `disabledMethods` | `[]` | 按归一化工具名禁用（例如 `"api.invoke"`，不带 `mcp__bgi__` 前缀） |
| `serverName` | `"pudding-bgi-local"` | `initialize` 返回的 `serverInfo.name` |

配置加载规则：

- 未知字段会在 stderr 打印警告并被忽略；字段类型错误会阻止启动并给出明确错误。
- 配置在进程启动时读取并缓存一次，修改 `config.json` 后需要重启 MCP 客户端 / 服务器。
- `bridge.config.json` 在首次运行时自动生成，之后不会覆盖已有文件。若其中 token 已生成，修改 `config.json` 的 `bridgeListen` 不会生效——请直接编辑 `data/pudding/bridge.config.json`，或删除该文件后重启服务重新生成（重新生成后需重新连接注入桥）。

### 3. 环境变量

环境变量优先级高于 `config.json` 中的同名字段：

| 环境变量 | 作用 |
|---|---|
| `BGI_HOME` | BetterGI 安装目录，覆盖 `bgiHome` |
| `BGI_MCP_CONFIG` | 指定配置文件路径，默认 `<仓库根>/config.json` |
| `BGI_MCP_DATA_DIR` | 覆盖 `dataDir` |
| `BGI_MCP_ALLOW_WRITE` | 设为 `0` 或 `false` 时相当于 `allowWrite=false` |

## MCP 客户端接入

先把 `<仓库绝对路径>` 替换为本机 clone 后的目录（例如 `G:\tools\pudding-bgi-local-mcp`）：

```json
{
  "mcpServers": {
    "bgi": {
      "command": "node",
      "args": ["<仓库绝对路径>\\server.mjs"],
      "env": {
        "BGI_HOME": "<BetterGI 安装目录>"
      }
    }
  }
}
```

把这段放到客户端对应的 MCP 配置位置就行（DSH、WorkBuddy、Claude Desktop、Cursor 这类用 `mcpServers` JSON 或等价 stdio 配置的客户端都可以）。几个注意点：

- 服务器走 stdio，日志只写 stderr；让 MCP 客户端拉起就行，别直接在终端里跑然后手敲 JSON。
- 第一次用建议先调 `connection.connect { "startIfNotRunning": true }`，把根 BetterGI 拉起来或者复用已有的，再注入桥。
- `child_session.ensure` 要求主 Windows 桌面已经登录解锁；如果弹出 Windows 安全凭据框，得在那个界面输入账户密码（不是 PIN），或者提前在 BetterGI 桌面分身「更多 → 保存登录密码」里存好。这个服务不会收集或替你输入密码。

## 工具清单（24 个）

### 后端透传工具（pudding-bgi 0.1.7，17 个）

| 工具 | 权限 | 说明 |
|---|---|---|
| `groups.list` | 只读 | 列出配置组与一条龙配置 |
| `connection.status` | 只读 | 查询连接状态 |
| `connection.connect` | 写入 | 启动/复用 BetterGI 并连接注入桥 |
| `connection.disconnect` | 写入 | 断开注入桥 |
| `api.search` | 只读 | 搜索 BGI 内部 API |
| `api.describe` | 只读 | 查看 API 详情 |
| `api.read` | 只读 | 读取 BGI 内部状态/配置 |
| `api.invoke` | 写入 | 调用 BGI 内部 API（可读写） |
| `job.get` | 只读 | 查询后端作业状态 |
| `job.cancel` | 写入 | 取消后端作业 |
| `run_script_groups` | 写入 | 运行脚本组 |
| `close_game` | 写入 | 关闭游戏 |
| `close_tool` | 写入 | 关闭工具 |
| `recovery.list` | 只读 | 列出可恢复项 |
| `recovery.status` | 只读 | 恢复状态 |
| `recovery.preview` | 只读 | 恢复预览 |
| `recovery.restore` | 写入 | 执行恢复 |

### 本地子会话工具（7 个）

| 工具 | 权限 | 说明 |
|---|---|---|
| `child_session.status` | 只读 | WTS 开关、当前 Child Session ID、子会话内 BetterGI / 原神进程；返回 `childSessionStale`、`childBgiProcessCount`、`childGameProcessCount` |
| `child_session.preflight` | 只读 | 预检提交内存余量、抢焦点弹窗、运行中的任务实例、游戏最小化与显卡设备移除日志；可选 `sessionId`、`minFreeCommitGB`（默认 6，0 关闭内存检查）；返回 `ok`、`issues`、`warnings`、`facts` |
| `child_session.ensure` | 写入 | 界面自动化：启动/复用根 BGI → 「BetterGI 桌面分身 → 打开 → 启动」→ 轮询子会话 ID；`timeoutSeconds` 15–600，默认 150；已有子会话时返回 `existed:true` 并追加 `stale` / 进程计数 / `hint` |
| `child_session.start_one_dragon` | 写入 | 子会话内通过临时计划任务运行 `BetterGI.exe --instance childSession --startOneDragon "<配置名>"`；可选 `minFreeCommitGB`、`skipPreflight` |
| `child_session.start_groups` | 写入 | 子会话内通过临时计划任务运行 `BetterGI.exe --instance childSession --startGroups <组名...>`；可选 `minFreeCommitGB`、`skipPreflight` |
| `child_session.close_game` | 写入 | 仅结束子会话内的原神进程 |
| `child_session.close_tool` | 写入 | 仅结束子会话内的 BetterGI 进程 |

- `start_one_dragon` / `start_groups` 派发前默认执行预检，命中以下任一情况会拒绝派发并在 `error` 中返回首个问题对应的 `code`（`COMMIT_HEADROOM_LOW`、`CHILD_BLOCKING_DIALOG`、`CHILD_TASK_ALREADY_RUNNING`、`CHILD_GAME_MINIMIZED`、`GAME_DEVICE_REMOVED`），全部问题见 `error.data.issues`：可用提交内存低于 `minFreeCommitGB`、子会话存在 `OpenWith.exe` / `CredentialUIBroker.exe`、已有带 `--startOneDragon` / `--startGroups` 参数的实例运行（不带任务参数的常驻子 BGI 不计入）、原神窗口最小化、原神日志尾部仍有 `0x887a0005`。传 `skipPreflight: true` 可跳过预检；无 Child Session 仍优先报 `CHILD_SESSION_NOT_FOUND`，配置校验错误码顺序不变；预检探针自身异常时回退为原派发行为。

工具名兼容 `mcp__bgi__` 前缀和 `bgi.` 前缀，网关会自动归一化。

## 权限与安全模型

这个仓库提供的是高权限本地工具，请在信任的环境里用：

- 注入桥由 pudding-bgi 提供，会把桥注入 BetterGI 进程；`api.invoke` 可调用 BGI 内部 API 并修改配置/状态。权限边界基本等同于当前用户对 BetterGI 的控制能力。
- 桥在回环地址 `127.0.0.1:26101` 监听（默认），token 由桥首次连接时生成并写回 `data/pudding/bridge.config.json`。`data/` 已经在 `.gitignore` 里，别提交也别分享；万一 token 泄露，停掉 BetterGI 后删掉这个文件，下次连接会重新生成。
- 生成的 `bridge.config.json` 里 `requireConfirmation` 是 `false`，注入操作的确认责任在外层 MCP 客户端/宿主。宿主没有逐次确认能力的话，建议在配置里设 `"allowWrite": false`，只留只读查询。
- `allowWrite=false` 的只读白名单为：`groups.list`、`connection.status`、`api.search`、`api.describe`、`api.read`、`job.get`、`recovery.list`、`recovery.status`、`recovery.preview`、`child_session.status`、`child_session.preflight`。其他任何工具（包括未来上游新增、尚未白名单的工具）一律返回 `WRITE_DISABLED`。
- 所有非只读工具在网关内通过串行队列执行，避免界面自动化与写操作互相重叠。
- 涉及配置修改的操作，可先使用后端的 `recovery.*` 能力备份/恢复；网关不会自动创建快照。

## 已知边界

1. 注入/连接要求 MCP 宿主进程与 BetterGI 权限一致（推荐均为管理员）；权限不足时 `connection.connect` 会返回上游权限错误。
2. 注入桥只面向当前登录会话的根 BetterGI；子会话不注入，而是通过官方命令行参数 + 临时计划任务派发。BetterGI 0.69.0 起只认领自己创建的桌面分身；预存或外部子会话退出时不会自动注销，可用 `child_session.status` 的 `childSessionStale` 或 `child_session.ensure` 的 `stale` 判断，清理需在主桌面手工关闭/注销。
3. `child_session.ensure` 依赖 UIAutomation 名称匹配（窗口「更好的原神」、卡片「BetterGI 桌面分身」、按钮「启动」）。BetterGI 改版可能改变这些界面名称，导致自动化失败；已有子会话时脚本直接返回 `existed:true`（附 `stale` 判定），不重新走创建流程。
4. 登录凭据由 BetterGI 自身管理，凭据输入方式见上文「MCP 客户端接入」。
5. 仅支持 Windows x64；非 Windows 平台启动时会直接报错退出。
6. 默认端口 `26101` 同一时间只应有一个注入实例使用；多实例同时注入会端口冲突。
7. 当前适配并测试 BetterGI 0.69.0 / pudding-bgi 0.1.7（保留 BetterGI 0.68.0 兼容）；上游升级可能新增工具或改变行为，升级流程见 [UPSTREAM.md](UPSTREAM.md)。

## 故障排查

| 现象 | 排查方向 |
|---|---|
| `connection.connect` 返回权限错误 | 以管理员身份运行 MCP 客户端 / 宿主进程，并确认 BetterGI 权限一致 |
| 找不到 BetterGI | 在 `config.json` 设置 `bgiHome`，或设置环境变量 `BGI_HOME` |
| 启动日志提示 `listen=...` 与配置不一致 | `bridge.config.json` 已存在，修改 `config.json` 的 `bridgeListen` 不会覆盖；直接编辑或删除该文件后重启 |
| 端口 `26101` 被占用 | 检查是否有其他注入实例或残留进程占用；可修改 `bridgeListen` 并重新生成 `bridge.config.json` |
| `child_session.ensure` 找不到桌面分身 / 启动按钮 | 确认 BetterGI 版本与界面名称匹配、主桌面已解锁；查看 stderr 中的具体 UIA 错误 |
| 弹出 Windows 安全凭据框 | 在主桌面输入账户密码（不是 PIN），或在 BetterGI 中保存登录密码 |
| 修改 `config.json` 后不生效 | 配置只在进程启动时加载，重启 MCP 客户端 / 服务器 |
| 注入器被安全软件拦截 | 注入桥二进制来自上游 pudding-bgi，可能被杀软误报；自己核对一下 `upstream.lock.json` 里的哈希，再决定要不要加白名单 |

## 开发与测试

目录结构：

```text
server.mjs              # MCP stdio 网关入口
lib/
  backend.mjs           # provider 子进程管理与 JSON-RPC 转发
  extra-tools.mjs       # child_session.* 工具定义与分发
  protocol.mjs          # 工具名归一化、权限闸门、错误与结果封装
  settings.mjs          # 配置默认值、校验与合并
  powershell.mjs        # 统一 PowerShell 调用与 JSON 解析
  child.mjs             # 子会话状态、界面自动化与进程派发
  preflight.mjs         # 预检规则评估与阈值参数归一化（纯函数）
  probe.mjs             # ChildProbe 调用与 PowerShell 兜底
  validate.mjs          # 纯校验函数
  util.mjs              # 仓库根路径与 package 读取
ps/                     # helper.ps1、child-session.ps1、preflight.ps1（Windows PowerShell 5.1）
native/ChildProbe/      # 可选原生只读查询程序源码（构建产物不入库）
backend/                # pudding-bgi 0.1.7 发布文件副本（GPL-3.0-only，未修改）
scripts/
  verify-upstream.mjs   # 校验 backend/ 与 upstream.lock.json 一致
  build-probe.mjs       # 编译 native/ChildProbe 到 native/ChildProbe/publish/
  prepare-release.mjs   # 生成 Release 本地附件、说明与 SHA256SUMS
test/
  unit/                 # 纯函数、配置与本地辅助脚本测试
  gateway.test.mjs      # 网关集成测试（test/fixtures/fake-backend.mjs）
  e2e.test.mjs          # 真实 provider 冒烟（Windows）
upstream.lock.json      # 上游 53 个文件的大小与 SHA256 清单
```

常用命令：

```powershell
npm test                  # 单元 + 网关测试（不依赖真实 BetterGI）
npm run test:e2e          # 真实 provider 冒烟（需要 Windows）
npm run test:all          # 全部测试
npm run verify:upstream   # 校验 backend/ 上游副本完整性
npm run build:probe       # 可选：编译 native/ChildProbe（需 .NET 8 SDK）
npm run release:prepare   # 提交并打 tag 后生成 GitHub Release 本地附件（输出到 dist/）
```

测试这块：`npm test` 用 `test/fixtures/fake-backend.mjs` 模拟 provider，不启动真实 BetterGI；`npm run test:e2e` 会启动内置的 `pudding-bgi-provider.exe`，但用的是临时 `BGI_HOME` 假目录，不会碰你真实的 BetterGI 配置。

## 上游版本与升级

`backend/` 是对应 [Pudding-Player/Pudding-BGI-Bridge](https://github.com/Pudding-Player/Pudding-BGI-Bridge) 版本 `0.1.7` 的发布文件副本（GPL-3.0-only，我没动过；和上游源码提交的细微元数据差异见 UPSTREAM.md）。当前版本号、对应源码提交 `c153c0b…`、来源地址和文件哈希都记在 [UPSTREAM.md](UPSTREAM.md) 与 `upstream.lock.json` 里；`npm run release:prepare` 会在 Release 附件里带上该提交的对应源码包。

升级步骤：

1. 用上游官方 release 替换 `backend/` 目录；
2. 执行 `npm run verify:upstream -- --write` 重新生成 `upstream.lock.json`；
3. 核对新增/删除的工具，必要时更新 `lib/protocol.mjs` 的只读白名单和 README 工具表；
4. 执行 `npm run test:all`，更新 `UPSTREAM.md` 与 `CHANGELOG.md`。

## 贡献与安全

- 想参与开发先看 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 安全漏洞按 [SECURITY.md](SECURITY.md) 私密上报，别公开提 Issue。
- 变更记录在 [CHANGELOG.md](CHANGELOG.md)，发布流程在 [RELEASING.md](RELEASING.md)。

## 许可证与署名

- 这个仓库以 GPL-3.0-only 发布，全文见 [LICENSE](LICENSE)。
- `backend/` 包含上游 pudding-bgi 0.1.7 的发布文件（含 `LICENSE`），许可证同样是 GPL-3.0-only；对应源码提交和差异说明见 [UPSTREAM.md](UPSTREAM.md)。
- 使用前请阅读 [DISCLAIMER.md](DISCLAIMER.md)。
