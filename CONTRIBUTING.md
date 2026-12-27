# 贡献指南

想给 `pudding-bgi-local-mcp` 提 Issue 或 PR，先看一下这份指南、[SECURITY.md](SECURITY.md) 和 [DISCLAIMER.md](DISCLAIMER.md)。

## 环境准备

- Windows 10 / 11 x64
- Node.js 22+
- Windows PowerShell 5.1（系统自带）
- BetterGI 0.69.0（兼容 0.68.0；只有真实联调注入或子会话界面自动化时才需要；`npm test` 和 `npm run test:e2e` 用的是临时假目录，不要求本机装 BetterGI）
- Git

跑起来零第三方依赖，想加运行时依赖先开 Issue 聊一下；测试统一用 Node 内置的 `node:test`。

```powershell
git clone https://github.com/QianMing77/pudding-bgi-local-mcp.git
cd pudding-bgi-local-mcp
npm run verify:upstream
npm test
npm run test:e2e
```

不需要 `npm install`。

## 代码结构

- `server.mjs`：MCP stdio 网关入口，负责 JSON-RPC 循环、权限闸门和写操作串行锁。
- `lib/backend.mjs`：管理 `pudding-bgi-provider.exe` 子进程和请求转发。
- `lib/extra-tools.mjs`：`child_session.*` 工具 schema 和分发。
- `lib/protocol.mjs`：工具名归一化、只读白名单、`allowWrite` / `disabledMethods` 判定、错误和结果封装。
- `lib/settings.mjs`：默认值、配置校验、环境变量合并与缓存。
- `lib/powershell.mjs`：统一的 PowerShell 5.1 调用、超时和 JSON 解析。
- `lib/child.mjs`：子会话状态、界面自动化创建、计划任务派发和进程停止。
- `lib/validate.mjs`：无 I/O 的纯校验函数。
- `ps/`：`helper.ps1`（状态、计划任务派发、停进程）和 `child-session.ps1`（UIA 自动化）。PowerShell 源码建议保持 ASCII 或 UTF-8 with BOM，避免 Windows PowerShell 5.1 解析问题。
- `backend/`：上游 pudding-bgi 0.1.7 的发布文件副本，**不要直接修改**；升级流程和源码对应关系见 [UPSTREAM.md](UPSTREAM.md)。

## 编码约定

- 用 ESM（`.mjs`），2 空格缩进，跟着 `.editorconfig` 走。
- 日志只写 stderr，用 `[bgi-mcp]` / `[backend]` 前缀；stdout 只输出 JSON-RPC 消息。
- 错误对象用 `err.code` 表示机器可读错误码，消息用中文或清晰的英文。
- 改工具 schema 时同步更新 README 的「工具清单」。
- 新增或调整只读能力时，记得同步 `lib/protocol.mjs` 的只读白名单；不在白名单里的工具在 `allowWrite=false` 下会按写入拦截。
- 别提交 `config.json`、`data/`、`*.log`、bridge token 或任何本机绝对路径。
- `backend/` 的哈希由 `upstream.lock.json` 固定；要更新上游副本，只从官方 release 替换，然后跑 `npm run verify:upstream -- --write`。

## 测试要求

- 修 bug 时补一个能复现的测试：纯逻辑放 `test/unit/`，网关行为放 `test/gateway.test.mjs`。
- 单元测试和网关测试要确定性、不读写真实 BetterGI 目录；会启动真实 provider 的测试放 `test/e2e.test.mjs`。
- 别依赖外部网络。

## 提交与 PR

- 提交信息用 `type(scope): summary` 就行，比如 `fix(backend): clean up child process on start failure`、`docs(readme): add troubleshooting`。
- PR 里说一下改了什么、为什么、怎么验证；动了工具或权限就单独列出来。
- 提交前确认：
  - `npm run verify:upstream` 通过；
  - `npm test` 通过（改动涉及真实 provider 时同时跑 `npm run test:e2e`）；
  - README / CHANGELOG 按需更新；
  - 没提交 `config.json`、`data/`、日志、bridge token 或任何凭据。
- 贡献者合规确认（PR 里勾一下）：
- [ ] 本次提交不包含米哈游或其他第三方的非开源专有资源、游戏客户端文件或未授权代码；不包含绕过游戏反作弊机制、窃取账号凭据的功能；我理解本仓库以 GPL-3.0-only 授权（包含我提交的原创代码部分）。

## 安全问题

安全漏洞别走公开 Issue，按 [SECURITY.md](SECURITY.md) 私密上报。
