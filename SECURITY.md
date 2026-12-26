# 安全策略

## 支持版本

| 版本 | 是否接收安全修复 |
|---|---|
| 0.2.x | 是 |

## 安全模型

`pudding-bgi-local-mcp` 是面向本机的**高权限工具**，请注意以下事实：

- 它通过上游 pudding-bgi 注入桥与 BetterGI 交互，可调用 BGI 内部 API、读取状态、修改配置、运行脚本组与关闭进程；其权限边界基本等同于当前用户对 BetterGI 的控制能力。
- 注入桥默认监听回环地址 `127.0.0.1:26101`，首次连接时生成 token 并写回 `data/pudding/bridge.config.json`。该文件属于本机敏感数据，不应提交到版本库或分享给他人。
- 生成的 `bridge.config.json` 中 `requireConfirmation` 为 `false`，审批由 MCP 宿主负责。缺少逐次确认能力时，建议使用 `"allowWrite": false` 或 `"disabledMethods"` 限制可达能力。
- 本服务不收集、不读取、不代为输入 BetterGI 或游戏账户密码；Windows 凭据弹窗由系统与用户直接交互。
- 服务器只通过 stdio 与 MCP 客户端通信，不开放额外的网络监听端口；唯一的本地监听来自上游注入桥。

## 漏洞上报

请**不要**通过公开 Issue 报告安全漏洞。请使用 GitHub Security Advisory 私密上报：

<https://github.com/QianMing77/pudding-bgi-local-mcp/security/advisories/new>

报告中请尽量包含：

- 受影响版本（`package.json` / `initialize` 返回的版本）与 BetterGI、pudding-bgi 版本；
- 复现步骤或 PoC（请勿包含真实 token、账户密码或 Cookie）；
- 受影响工具名与预期/实际行为；
- 相关日志（**先移除 `bridge.config.json` token、路径中的个人用户名等敏感信息**）。

确认问题后会随版本修复并在 CHANGELOG 中记录；如需署名，请在报告中注明。

## 用户注意事项

- 只从本仓库和上游官方地址获取代码与二进制；可用 `npm run verify:upstream` 核对 `backend/` 完整性。
- 不要把 `data/`、`config.json`、`bridge.config.json` 或 token 泄露到截图、Issue、聊天记录中。
- 若怀疑 token 泄露，请停止 BetterGI，删除 `data/pudding/bridge.config.json`，让桥在下次连接时重新生成。
- 安全软件对注入器/桥二进制的告警需自行结合 `upstream.lock.json` 哈希与来源判断；项目不承诺绕过任何安全软件。

## 支持边界与不当使用说明

- 本项目的安全漏洞报告范围仅限于本项目自身的软件缺陷（如配置泄露、本地越权调用、命令注入等）。作者**不提供、不接受**关于绕过游戏反作弊系统、规避游戏厂商检测或绕过账号封禁的技术请求，相关 Issue 将被关闭。
- 作者不鼓励也不支持将本项目用于违反游戏用户协议的商业代练、批量牟利或账号共享出租场景（本条为安全与合规立场声明，不改变项目 GPL-3.0-only 授权）。
- 请勿在 Issue、截图或 PoC 中提交真实的游戏账号凭据、`bridge.config.json` token 或未脱敏的个人路径；作者不对公开提交的信息承担保密义务。

本项目按 GPL-3.0-only 提供，不附带任何明示或暗示担保，详见 [LICENSE](LICENSE)。
