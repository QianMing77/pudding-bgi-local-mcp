# 贡献指南

感谢你考虑为 `pudding-bgi-local-mcp` 做贡献。提交 Issue 或 PR 前请先阅读本指南与 [SECURITY.md](SECURITY.md)。

## 环境准备

- Windows 10 / 11 x64
- Node.js 22+
- Windows PowerShell 5.1（系统自带）
- BetterGI 0.68（仅运行 `npm run test:e2e` 或真实联调时需要）
- Git

本项目运行时**零第三方依赖**。新增运行时依赖需要先开 Issue 讨论；测试统一使用 Node 内置 `node:test`。

```powershell
git clone https://github.com/QianMing77/pudding-bgi-local-mcp.git
cd pudding-bgi-local-mcp
npm run verify:upstream
npm test
npm run test:e2e
```

不需要 `npm install`。

## 代码结构

- `server.mjs`：MCP stdio 网关入口，负责 JSON-RPC 循环、权限闸门与写操作串行锁。
- `lib/backend.mjs`：管理 `pudding-bgi-provider.exe` 子进程与请求转发。
- `lib/extra-tools.mjs`：`child_session.*` 工具 schema 与分发。
- `lib/protocol.mjs`：工具名归一化、只读白名单、`allowWrite` / `disabledMethods` 判定、结果封装。
- `lib/settings.mjs`：默认值、配置校验、环境变量合并与缓存。
- `lib/powershell.mjs`：统一的 PowerShell 5.1 调用、超时与 JSON 解析。
- `lib/bgi.mjs`、`lib/child.mjs`：子会话与进程操作实现。
- `lib/validate.mjs`：无 I/O 的纯校验函数。
- `ps/`：`helper.ps1`（状态、计划任务派发、停止进程）与 `child-session.ps1`（UIA 自动化）。PowerShell 源码建议保持 ASCII 或 UTF-8 with BOM，避免 Windows PowerShell 5.1 解析问题。
- `backend/`：上游 pudding-bgi 0.1.6 对应发布文件副本，**不要直接修改**；升级流程与源码对应关系见 [UPSTREAM.md](UPSTREAM.md)。

## 编码约定

- 使用 ESM（`.mjs`），2 空格缩进，遵循 `.editorconfig`。
- 日志只写 stderr，使用 `[bgi-mcp]` / `[backend]` 前缀；stdout 只能输出 JSON-RPC 消息。
- 错误对象使用 `err.code` 表示机器可读错误码，消息用中文或清晰英文描述。
- 修改工具 schema 时同步更新 README 的「工具清单」。
- 新增或调整只读能力时，必须同步 `lib/protocol.mjs` 的只读白名单；未在白名单中的工具在 `allowWrite=false` 下按写入拦截。
- 不要提交 `config.json`、`data/`、`*.log`、bridge token 或任何本机绝对路径。
- `backend/` 的哈希由 `upstream.lock.json` 固定；如需更新上游副本，只从官方 release 替换并执行 `npm run verify:upstream -- --write`。
- 提交前运行：
  - `npm run verify:upstream`
  - `npm test`
  - 改动涉及真实 provider 时运行 `npm run test:e2e`

## 测试要求

- 修复 bug 时添加能复现问题的测试：纯逻辑放 `test/unit/`，网关行为放 `test/gateway.test.mjs`。
- 单元测试与网关测试必须确定性、不读写真实 BetterGI 目录；涉及真实 provider / PowerShell 系统状态的测试放到 `test/e2e.test.mjs`。
- 不要依赖外部网络。

## 提交与 PR

- 提交信息建议采用 `type(scope): summary`，例如 `fix(backend): clean up child process on start failure`、`docs(readme): add troubleshooting`。
- PR 请说明：改了什么、为什么、如何验证；涉及工具或权限变化时明确列出。
- PR 检查项：
  - [ ] `npm run verify:upstream` 通过
  - [ ] `npm test` 通过
  - [ ] 涉及真实 provider 时 `npm run test:e2e` 通过
  - [ ] README / CHANGELOG 已按需更新
  - [ ] 未提交 `config.json`、`data/`、日志或任何凭据

## 适合首次贡献的任务

- 为 `lib/bgi.mjs` 的路径/名称校验补充单测。
- 改进错误信息与故障排查文档。
- 补充英文 README 或英文错误说明。
- 为网关的写操作串行锁、`shutdown` 流程补充测试。
- 整理 UIA 自动化依赖的界面名称常量，降低 BetterGI 改版适配成本。

## 安全问题

不要通过公开 Issue 报告安全漏洞，请按 [SECURITY.md](SECURITY.md) 私密上报。
