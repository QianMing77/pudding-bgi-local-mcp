# 发布流程

本项目当前只通过 GitHub 分发（源码 + GitHub Release），不发布到 npm。`package.json` 中的 `"private": true` 用于阻止误执行 `npm publish`（仓库内含上游二进制副本，npm 包体积与许可证义务都不适合走 npm）。

## 版本号约定

- 采用语义化版本（`MAJOR.MINOR.PATCH`），当前版本 `0.2.2`。
- 代码里的版本号从 `package.json` 读取；发版时修改 `version` 字段并同步更新 `CHANGELOG.md`。
- 用户可见变更记录在 `CHANGELOG.md`（Keep a Changelog 格式）。

## 发布前检查

1. 确认工作区干净：`git status` 无未提交改动。
2. 运行完整检查：
   ```powershell
   npm run verify:upstream
   npm run test:all
   ```
3. 按变更类型更新 `package.json` 的 `version`，并在 `CHANGELOG.md` 顶部新增本次版本小节（`## [X.Y.Z] - YYYY-MM-DD`），已发布版本的小节不要回改。
4. 如升级了上游 pudding-bgi 副本，确认已执行 `npm run verify:upstream -- --write`、更新 `UPSTREAM.md`，并复核 README 工具表与 `lib/protocol.mjs` 只读白名单。
5. 确认未提交 `config.json`、`data/`、`*.log`、bridge token 或本机绝对路径。

## 打标签与准备 Release 附件

```powershell
git add package.json CHANGELOG.md
git commit -m "chore(release): vX.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z"
npm run release:prepare
```

`release:prepare` 会检查：工作区干净、标签 `vX.Y.Z` 指向当前 `HEAD`、`backend/` 与 `upstream.lock.json` 一致、`backend/version.json` 版本与脚本锁定的上游版本一致；然后输出到 `dist/release-vX.Y.Z/`（已被 `.gitignore` 忽略，不进入提交）：

| 文件 | 用途 |
|---|---|
| `pudding-bgi-local-mcp-X.Y.Z.zip` | 由 `git archive` 从标签生成的仓库源码包（含 `backend/`） |
| `pudding-bgi-0.1.6-source.zip` | 上游 `0.1.6` 对应源码归档，固定提交 `80ec2dc55f73d5c22ee7fde42cf9eef575075b79`，SHA256 由脚本校验 |
| `release-notes-vX.Y.Z.md` | 从 `CHANGELOG.md` 当前版本条目提取的 Release 说明 |
| `SHA256SUMS` | 两个 zip 附件的 SHA256 校验清单（不含 `release-notes`，下载附件后可直接用 `sha256sum -c` 校验） |

## 推送与创建 GitHub Release

```powershell
git push origin main
git push origin vX.Y.Z
```

随后在 GitHub 仓库的 Releases 页面基于 `vX.Y.Z` 标签创建 Release：

- 标题：`vX.Y.Z`；
- 说明：粘贴 `dist/release-vX.Y.Z/release-notes-vX.Y.Z.md` 的内容（即 `CHANGELOG.md` 对应版本条目）；
- 附件：上传 `dist/release-vX.Y.Z/` 下的两个 zip 与 `SHA256SUMS`（`release-notes` 可不上传，用于填写说明）；
- 勾选 "Set as the latest release"（若为最新稳定版）。

GitHub 会额外自动生成仓库自身的 `Source code (zip/tar.gz)`。我们仍上传自建的仓库 zip 与 `SHA256SUMS`，便于固定校验值；附上游 `0.1.6` 源码归档是为了让 GPL 对应源码与二进制在同一个 Release 内直接可取，减少对外部链接可用性的依赖。

## 发布后

- 在 README 中如提到当前测试过的 BetterGI / pudding-bgi 版本，确认与实际一致。
- 如果上游出现新版本，按 [UPSTREAM.md](UPSTREAM.md) 的升级流程处理，不直接改动已发布 tag。
- 需要撤回时优先发布新的补丁版本并在 CHANGELOG 注明，避免强制移动已推送的 tag。
