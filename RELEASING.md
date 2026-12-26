# 发布流程

本项目当前只通过 GitHub 分发（源码 + GitHub Release），不发布到 npm。`package.json` 中的 `"private": true` 用于阻止误执行 `npm publish`（仓库内含上游二进制副本，npm 包体积与许可证义务都不适合走 npm）。

## 版本号约定

- 采用语义化版本（`MAJOR.MINOR.PATCH`），当前版本 `0.2.0`。
- **版本号只写在 `package.json`**；`server.mjs` 的 `initialize` 响应从 `package.json` 读取，`config.example.json` 不再包含版本字段。
- 用户可见变更记录在 `CHANGELOG.md`（Keep a Changelog 格式）。

## 发布前检查

1. 确认工作区干净：`git status` 无未提交改动。
2. 运行完整检查：
   ```powershell
   npm run verify:upstream
   npm run test:all
   ```
3. 按变更类型更新 `package.json` 的 `version` 与 `CHANGELOG.md`（把 `Unreleased` 改为本次版本号并补日期）。
4. 如升级了上游 pudding-bgi 副本，确认已执行 `npm run verify:upstream -- --write`、更新 `UPSTREAM.md`，并复核 README 工具表与 `lib/protocol.mjs` 只读白名单。
5. 确认未提交 `config.json`、`data/`、`*.log`、bridge token 或本机绝对路径。

## 打标签与创建 GitHub Release

```powershell
git add package.json CHANGELOG.md
git commit -m "chore(release): vX.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin main
git push origin vX.Y.Z
```

随后在 GitHub 仓库的 Releases 页面基于 `vX.Y.Z` 标签创建 Release：

- 标题：`vX.Y.Z`；
- 说明：直接对应 `CHANGELOG.md` 中该版本的条目；
- 附件：可选上传源码 zip 与 `SHA256SUMS`（GitHub 自动提供 tag 的源码压缩包）；
- 勾选 "Set as the latest release"（若为最新稳定版）。

不使用 Release 也可以仅靠 tag 与仓库源码使用，但 Release 提供固定的版本说明、附件与可引用的版本页，建议每次发版都创建。

## 发布后

- 在 README 中如提到当前测试过的 BetterGI / pudding-bgi 版本，确认与实际一致。
- 如果上游出现新版本，按 [UPSTREAM.md](UPSTREAM.md) 的升级流程处理，不直接改动已发布 tag。
- 需要撤回时优先发布新的补丁版本并在 CHANGELOG 注明，避免强制移动已推送的 tag。
