# 上游版本记录（pudding-bgi）

`backend/` 目录是对应上游 pudding-bgi 0.1.6 的发布文件副本，本项目未修改其中任何文件；与上游源码提交的差异说明见下文。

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

脚本会逐个比对 `upstream.lock.json` 中登记的 `backend/` 文件哈希、大小，并检查是否存在缺失、未登记文件。

## 来源与 GPL 说明

- `backend/` 中的 `pudding-bgi-provider.exe`、`bridge/`、`resources/`、`skills/`、`dsh.mjs`、`.pudding-plugin/`、`LICENSE`、`version.json` 等对应上游 `0.1.6` 发布产物。上游仓库当前 `main` 已是 `0.1.7`，不能直接用 `main` 代替 `0.1.6` 源码；对应源码须使用上表固定提交 `80ec2dc…`。
- 与 `0.1.6` 源码提交核对：`plugins/bgi/version.json` 去除换行差异后与 `backend/version.json` 内容一致；`dsh.mjs`、`cordis.patch.yml`、`manifest.json`、`resources/`、`skills/`、`LICENSE` 去除换行差异后哈希一致。`backend/package.json` 为打包产物中的元数据形态（无 `private` 字段、含 `repository` 字段），与源码中的 `plugins/bgi/package.json` 有元数据差异。`pudding-bgi-provider.exe` 与 `bridge/*.exe/*.dll` 是编译产物，其对应源码由上述上游提交提供。
- 上游项目同样以 GPL-3.0-only 发布；本仓库保留上游 `backend/LICENSE` 与 `version.json`，并在每个 GitHub Release 中通过 `npm run release:prepare` 附带 `pudding-bgi-0.1.6-source.zip` 作为对应源码归档。
- 如果未来修改了 `backend/` 内任何文件，必须把 `upstream.lock.json` 的 `modified` 改为 `true`，并在 CHANGELOG 与本文档中注明修改内容与日期。

## 升级流程

1. 从上游官方渠道下载新版本 release，替换 `backend/` 目录；
2. 运行 `npm run verify:upstream -- --write` 更新 `upstream.lock.json`（脚本会从新的 `backend/version.json` 读取版本与下载地址）；
3. 对比新旧工具列表：
   - 新增只读工具 → 更新 `lib/protocol.mjs` 的 `PROVIDER_READ_ONLY_TOOLS`；
   - 新增写工具或行为变化 → 更新 README 工具表、测试与 CHANGELOG；
4. 运行 `npm run test:all`；
5. 更新 `UPSTREAM.md` 的版本信息与 `README.md` 中测试过的 BetterGI / pudding-bgi 版本。
