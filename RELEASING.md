# 发布流程

目前只通过 GitHub 分发（源码 + GitHub Release），没发到 npm。`package.json` 里的 `"private": true` 是防手滑执行 `npm publish` 的（仓库里带着上游二进制副本，体积和许可证义务都不适合走 npm）。

## 版本号约定

- 采用语义化版本（`MAJOR.MINOR.PATCH`），当前版本 `0.3.0`。
- 代码里的版本号从 `package.json` 读取；发版时改 `version` 字段并同步更新 `CHANGELOG.md`。
- 用户可见的变更记录在 `CHANGELOG.md`（Keep a Changelog 格式）。

## 发布前检查

1. 先确认工作区干净：`git status` 没有未提交改动。
2. 跑一遍完整检查：
   ```powershell
   npm run verify:upstream
   npm run test:all
   ```
3. 按变更类型改 `package.json` 的 `version`，并在 `CHANGELOG.md` 顶部加一节（`## [X.Y.Z] - YYYY-MM-DD`）；已经发布的版本小节别回头改。
4. 如果升级了上游 pudding-bgi 副本，确认跑过 `npm run verify:upstream -- --write`、更新了 `UPSTREAM.md`，再核对 README 工具表和 `lib/protocol.mjs` 只读白名单。
5. 确认没提交 `config.json`、`data/`、`*.log`、bridge token 或本机绝对路径。

## 打标签与准备 Release 附件

```powershell
git add package.json CHANGELOG.md
git commit -m "chore(release): vX.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z"
npm run release:prepare
```

`release:prepare` 会检查工作区干净、标签 `vX.Y.Z` 指向当前 `HEAD`、`backend/` 与 `upstream.lock.json` 一致、`backend/version.json` 版本和脚本锁定的上游版本一致；都过了就输出到 `dist/release-vX.Y.Z/`（已在 `.gitignore` 里，不进提交）：

| 文件 | 用途 |
|---|---|
| `pudding-bgi-local-mcp-X.Y.Z.zip` | 由 `git archive` 从标签生成的仓库源码包（含 `backend/`） |
| `pudding-bgi-0.1.7-source.zip` | 上游 `0.1.7` 对应源码归档，固定提交 `c153c0b52534ba0efcf14c968b26404cd52576ee`，SHA256 由脚本校验 |
| `release-notes-vX.Y.Z.md` | 从 `CHANGELOG.md` 当前版本条目提取的 Release 说明 |
| `SHA256SUMS` | 两个 zip 附件的 SHA256 校验清单（不含 `release-notes`，下载附件后可直接用 `sha256sum -c` 校验） |

## 推送与创建 GitHub Release

```powershell
git push origin main
git push origin vX.Y.Z
```

然后在 GitHub 仓库的 Releases 页面基于 `vX.Y.Z` 标签建 Release：

- 标题：`vX.Y.Z`；
- 说明：粘贴 `dist/release-vX.Y.Z/release-notes-vX.Y.Z.md` 的内容（即 `CHANGELOG.md` 对应版本条目）；
- 附件：上传 `dist/release-vX.Y.Z/` 下的两个 zip 和 `SHA256SUMS`（`release-notes` 不用传，留着填说明）；
- 勾选 "Set as the latest release"（如果是最新稳定版）。

GitHub 会额外自动生成仓库自身的 `Source code (zip/tar.gz)`。我还是上传自己打的仓库 zip 和 `SHA256SUMS`，方便固定校验值；附上游 `0.1.7` 源码归档，是为了让 GPL 对应源码和二进制在同一个 Release 里直接能拿到，少依赖外部链接。

## 发布后

- README 里如果写了当前测试过的 BetterGI / pudding-bgi 版本，发布后确认一下和实际一致。
- 上游出新版本的话，按 [UPSTREAM.md](UPSTREAM.md) 的升级流程处理，别直接改已发布的 tag。
- 要撤回就发一个新的补丁版本并在 CHANGELOG 里说明，别强移已经推送的 tag。
