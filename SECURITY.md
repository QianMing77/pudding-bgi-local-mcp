# 安全策略

## 支持版本

| 版本 | 是否接收安全修复 |
|---|---|
| 0.2.x | 是 |

## 安全模型

`pudding-bgi-local-mcp` 是个面向本机的高权限工具，下面几点先了解：

- 它通过上游 pudding-bgi 注入桥和 BetterGI 交互，能调 BGI 内部 API、读状态、改配置、跑脚本组、关进程；权限边界基本等于当前用户对 BetterGI 的控制能力。
- 注入桥默认监听回环地址 `127.0.0.1:26101`，首次连接时生成 token 并写回 `data/pudding/bridge.config.json`。这个文件是本机敏感数据，别提交到版本库，也别发给别人。
- 生成的 `bridge.config.json` 里 `requireConfirmation` 是 `false`，审批交给 MCP 宿主。宿主没有逐次确认能力的话，建议用 `"allowWrite": false` 或 `"disabledMethods"` 限制能调用的工具。
- 这个服务不收集、不读取、也不替你输入 BetterGI 或游戏账号密码；Windows 凭据弹窗由系统和用户直接交互。
- 服务器只通过 stdio 和 MCP 客户端通信，不开放额外网络监听端口；唯一的本地监听来自上游注入桥。

## 漏洞上报

请**不要**通过公开 Issue 报安全漏洞，走 GitHub Security Advisory 私密上报：

<https://github.com/QianMing77/pudding-bgi-local-mcp/security/advisories/new>

报告里尽量写清楚：

- 受影响版本（`package.json` / `initialize` 返回的版本）以及 BetterGI、pudding-bgi 版本；
- 复现步骤或 PoC（别带真实 token、账号密码或 Cookie）；
- 受影响的工具名，以及预期和实际行为；
- 相关日志（先删掉 `bridge.config.json` token、路径里的个人用户名等敏感信息）。

确认后会跟着版本修，并在 CHANGELOG 里记录；想要署名的话在报告里说一声。

## 用户注意事项

- 代码和二进制只从本仓库和上游官方地址拿；可以用 `npm run verify:upstream` 核对 `backend/` 完整性。
- 别把 `data/`、`config.json`、`bridge.config.json` 或 token 贴到截图、Issue、聊天记录里。
- 怀疑 token 泄露的话，停掉 BetterGI，删掉 `data/pudding/bridge.config.json`，下次连接时桥会重新生成。
- 安全软件对注入器/桥二进制告警时，自己结合 `upstream.lock.json` 哈希和来源判断；项目不承诺绕过任何安全软件。

## 支持边界与不当使用说明

- 安全漏洞报告范围只覆盖这个仓库自己的软件缺陷（比如配置泄露、本地越权调用、命令注入）。**不提供、不接受**绕过游戏反作弊、规避厂商检测或绕过封禁的技术请求，相关 Issue 会直接关闭。
- 我不鼓励也不支持把它用于违反游戏用户协议的商业代练、批量牟利或账号共享出租（这句只是立场说明，不影响项目的 GPL-3.0-only 授权）。
- 别在 Issue、截图或 PoC 里贴真实游戏账号凭据、`bridge.config.json` token 或没脱敏的个人路径；公开贴出来的信息我没法替你保密。

项目按 GPL-3.0-only 提供，不带任何明示或暗示担保，详见 [LICENSE](LICENSE)。
