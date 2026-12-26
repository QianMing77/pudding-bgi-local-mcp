# 上游版本记录（pudding-bgi）

`backend/` 是上游 pudding-bgi 0.1.6 的发布文件副本，我没改过里面任何文件；和上游源码提交的差异见下文。

| 项目 | 值 |
|---|---|
| 上游名称 | pudding-bgi |
| 版本 | 0.1.6 |
| 上游仓库 | <https://github.com/Pudding-Player/Pudding-BGI-Bridge> |
| 对应源码提交 | `80ec2dc55f73d5c22ee7fde42cf9eef575075b79`（2026-12-22，提交说明“发布 0.1.6 双头像扇形静态图标并校验 npm 归档图标”） |
| 对应源码归档 | <https://codeload.github.com/Pudding-Player/Pudding-BGI-Bridge/zip/80ec2dc55f73d5c22ee7fde42cf9eef575075b79>（2,563,954 字节，SHA256 `761ae92b78c7810e006e41e3a25f7bf4661cc8f60d6b053bd363822e0c803f57`） |
| Release 页面 | <https://cnb.cool/pudding-player/Pudding/-/releases/tag/bgi-v0.1.6> |
| 下载地址 | <https://cnb.cool/pudding-player/Pudding/-/releases/download/bgi-v0.1.6/bgi-0.1.6-win-x64.zip> |
| 许可证 | GPL-3.0-only（原文件 `backend/LICENSE` 已保留） |
| 是否修改 | 否（发布文件副本；与源码提交的元数据差异见下文） |
| 文件清单 | `upstream.lock.json`（49 个文件的 SHA256 与大小） |

## 校验

```powershell
npm run verify:upstream
```

脚本会逐个比对 `upstream.lock.json` 里登记的 `backend/` 文件哈希和大小，顺便检查有没有缺失或未登记的文件。

## 来源与 GPL 说明

- `backend/` 里的 `pudding-bgi-provider.exe`、`bridge/`、`resources/`、`skills/`、`dsh.mjs`、`.pudding-plugin/`、`LICENSE`、`version.json` 等对应上游 `0.1.6` 发布产物。上游仓库当前 `main` 已经是 `0.1.7`，不能拿 `main` 当 `0.1.6` 源码用；对应源码得用上表那个固定提交 `80ec2dc…`。
- 和 `0.1.6` 源码提交核对过：`plugins/bgi/version.json` 去掉换行差异后和 `backend/version.json` 内容一致；`dsh.mjs`、`cordis.patch.yml`、`manifest.json`、`resources/`、`skills/`、`LICENSE` 去掉换行差异后哈希一致。`backend/package.json` 是打包产物里的元数据形态（没有 `private` 字段、带 `repository` 字段），和源码里的 `plugins/bgi/package.json` 有元数据差异。`pudding-bgi-provider.exe` 和 `bridge/*.exe/*.dll` 是编译产物，对应源码由上面那个上游提交提供。
- 上游项目同样以 GPL-3.0-only 发布；这个仓库保留了上游 `backend/LICENSE` 与 `version.json`，每个 GitHub Release 都会通过 `npm run release:prepare` 附带 `pudding-bgi-0.1.6-source.zip` 作为对应源码归档。
- 以后要是改了 `backend/` 里的任何文件，记得把 `upstream.lock.json` 的 `modified` 改成 `true`，并在 CHANGELOG 和本文档里写清楚改了什么、哪天改的。

## 升级流程

1. 从上游官方渠道下载新版本 release，替换 `backend/` 目录；
2. 跑 `npm run verify:upstream -- --write` 更新 `upstream.lock.json`（脚本会从新的 `backend/version.json` 读版本和下载地址）；
3. 对比新旧工具列表：
   - 新增只读工具 → 更新 `lib/protocol.mjs` 的 `PROVIDER_READ_ONLY_TOOLS`；
   - 新增写工具或行为变化 → 更新 README 工具表、测试和 CHANGELOG；
4. 跑 `npm run test:all`；
5. 更新 `UPSTREAM.md` 的版本信息，以及 `README.md` 里写过的 BetterGI / pudding-bgi 版本。
