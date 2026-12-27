# Changelog

变更记录遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 格式，版本号走语义化版本。

## [0.3.0] - 2026-12-27

### Added

- `child_session.status` 追加 `childSessionStale`、`childBgiProcessCount`、`childGameProcessCount`；`child_session.ensure` 在复用已有子会话（`existed:true`）时追加 `stale`、`bgiProcessCount`、`gameProcessCount`，命中陈旧会话时附 `hint`，适配 BetterGI 0.69.0 只认领自己创建的桌面分身的归属语义。
- `lib/preflight.mjs` 新增纯函数 `evaluateChildSessionPresence` 及对应单元测试。

### Changed

- `backend/` 同步升级为 pudding-bgi 0.1.7（53 个文件；provider 与 bridge 重建；DSH 会话独占策略移除并改为按需技能；工具集与桥配置结构保持不变），`upstream.lock.json`、`UPSTREAM.md`、`RELEASING.md`、`scripts/prepare-release.mjs` 同步锁定固定提交 `c153c0b` 及源码归档哈希。
- `server.mjs` 的 `instructions` 改为引用 `backend/version.json` 的 `UPSTREAM_VERSION`；README / CONTRIBUTING / package 描述更新为 BetterGI 0.69.0 与 pudding-bgi 0.1.7，并注明保留 0.68.0 兼容。
- 测试夹具 `runForVersion` 与版本断言更新到 BetterGI 0.69.0 / pudding-bgi 0.1.7。

## [0.2.2] - 2026-12-27

### Added

- 新增 `DISCLAIMER.md`，在 README 顶部、SECURITY、CONTRIBUTING 与 PR 模板补充账号风险、支持边界与贡献者合规确认。
- 新增只读工具 `child_session.preflight`（纳入 `allowWrite=false` 白名单）与可选原生查询程序 `native/ChildProbe`（`npm run build:probe` 构建，构建产物已加入 `.gitignore`）。

### Changed

- MCP `initialize` 的 `instructions` 与 `child_session.*` 工具的 `description` 补充账号风险与按需调用约束（既有参数不变）。
- `child_session.start_one_dragon` 与 `child_session.start_groups` 增加派发前预检及可选参数 `minFreeCommitGB`（默认 6）、`skipPreflight`；既有参数不变，预检探针异常时不阻塞派发，`CHILD_SESSION_NOT_FOUND` 等原有错误优先级不变。
- `child_session.status` 优先使用已编译的 `ChildProbe` 查询进程与 WTS 状态，未构建或执行异常时回退原 PowerShell 实现，返回字段不变。

## [0.2.1] - 2026-12-26

### Changed

- 子会话状态、界面自动化与命令行派发合并到 `lib/child.mjs`，清理网关不会调用的目标分支。
- `clientInfo.version` 改由 `package.json` 提供；后端与 PowerShell 错误对象统一使用 `codedError` 构造。
- `SHA256SUMS` 只列出随 Release 上传的两个 zip 附件，`release-notes` 照常生成供填写说明，下载后可直接运行 `sha256sum -c` 校验。
- 同步修正文档中的目录结构、`test:e2e` 运行前提、版本号与发布步骤说明，统一把这个仓库称为服务或网关。

### Removed

- 移除仓库内零调用的导出函数（`sleep`、`resetSettingsCache`、`resetHomeCache`、`normalizeTarget`）与 PowerShell 中未调用的 P/Invoke 声明。
- 移除模板化的 `CODE_OF_CONDUCT.md` 文件。

## [0.2.0] - 2026-12-26

首次开源发布（基于内部 0.2.0 预览整理）。

### Added

- 完整开源文档：README、LICENSE（GPL-3.0-only）、CHANGELOG、CONTRIBUTING、SECURITY、CODE_OF_CONDUCT、UPSTREAM。
- 仓库基础文件：`.gitignore`、`.editorconfig`、`.gitattributes`、GitHub Issue 模板、PR 模板、Windows CI 工作流。
- 上游完整性校验：`upstream.lock.json` 与 `scripts/verify-upstream.mjs`（`npm run verify:upstream`）。
- Release 附件准备：`scripts/prepare-release.mjs`（`npm run release:prepare`）在标签匹配、工作区干净、上游副本一致时生成仓库源码包、上游 `0.1.6` 对应源码包（固定提交 `80ec2dc…` 并校验 SHA256）、Release 说明与 `SHA256SUMS` 到 `dist/release-v<版本>/`；`UPSTREAM.md` 记录对应源码提交与归档哈希。
- 分层测试：`test/unit/*` 纯函数与配置单测、`test/gateway.test.mjs` 假后端网关测试、`test/e2e.test.mjs` 真实 provider 冒烟测试（`npm run test:e2e`）。
- 网关写操作串行锁、SIGINT/SIGTERM 与 `shutdown` 优雅退出。
- 配置项 `allowWrite=false` 的只读白名单强制；`disabledMethods` 按工具名生效。

### Changed

- 许可证统一为 **GPL-3.0-only**（根目录新增 GPL-3.0 全文；根 `package.json` 的 `license` 从 `MIT` 更正为 `GPL-3.0-only`，与 `backend/` 上游 GPL-3.0-only 副本保持一致）。
- 网关拆分为 `lib/protocol.mjs`、`lib/extra-tools.mjs` 与精简后的 `server.mjs`；`lib/bgi.mjs` 只保留子会话所需的官方命令行启动/停止/状态逻辑。
- 统一 PowerShell 调用层到 `lib/powershell.mjs`：合并原先两套 spawn/超时/解析实现，修复 `child-session.ps1` 返回 `{ok:false}` 且 exit 1 时被当作成功的问题。
- `lib/backend.mjs` 健壮性改进：启动失败清理子进程与 pending 请求、解析出 `bgiHome` 后再写 `bridge.config.json`、已有配置的 `bettergiPath` 为空时补齐、保留上游错误 `code`/`data`、处理 stdin 错误、`stop()` 等待退出。
- 版本号单一来源：`server.mjs` 从 `package.json` 读取版本，移除重复的 `serverVersion` 配置项。
- 配置默认值与 `config.example.json` 严格对齐；移除未使用配置项 `target`、`launchPollMs`、`logTailLines`（旧配置中出现时按未知字段告警并忽略）。
- 统一工具名归一化与错误返回格式（`TOOL_NOT_FOUND`、`WRITE_DISABLED`、`METHOD_DISABLED`、`BACKEND_*`、`PS_*`）。
- 平台与 Node 版本启动检查：非 Windows 或 Node < 22 时明确报错退出。

### Removed

- 已失效的本地模块：`lib/catalog.mjs`、`lib/recovery.mjs`、`lib/jobs.mjs`。
- `child_session.start_one_dragon` / `child_session.start_groups` 返回值中的本地 `jobId`（该 ID 无法被 provider 的 `job.get`/`job.cancel` 识别，属于误导字段）。
- `child_session.start_one_dragon` schema 中未实现的 `timeoutSeconds` 参数。
- 根 `package.json` 之前的 `MIT` 声明。
