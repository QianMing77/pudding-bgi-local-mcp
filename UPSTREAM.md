# 上游版本记录（pudding-bgi）

`backend/` 目录是上游 pudding-bgi 的原样副本，本项目未修改其中任何文件。

| 项目 | 值 |
|---|---|
| 上游名称 | pudding-bgi |
| 版本 | 0.1.6 |
| 上游仓库 | <https://github.com/Pudding-Player/Pudding-BGI-Bridge> |
| Release 页面 | <https://cnb.cool/pudding-player/Pudding/-/releases/tag/bgi-v0.1.6> |
| 下载地址 | <https://cnb.cool/pudding-player/Pudding/-/releases/download/bgi-v0.1.6/bgi-0.1.6-win-x64.zip> |
| 许可证 | GPL-3.0-only（原文件 `backend/LICENSE` 已保留） |
| 是否修改 | 否（原样副本） |
| 文件清单 | `upstream.lock.json`（49 个文件的 SHA256 与大小） |

## 校验

```powershell
npm run verify:upstream
```

脚本会逐个比对 `upstream.lock.json` 中登记的 `backend/` 文件哈希、大小，并检查是否存在缺失、未登记文件。

## 来源与 GPL 说明

- `backend/` 中的 `pudding-bgi-provider.exe`、`bridge/`、`resources/`、`skills/`、`dsh.mjs`、`.pudding-plugin/`、`LICENSE`、`version.json` 等均来自上述上游 `0.1.6` 版本。
- 上游项目同样以 GPL-3.0-only 发布；对应的上游源代码可从上游仓库获取。本仓库同时提供完整 LICENSE 文本，并保留上游 `backend/LICENSE` 与 `version.json` 以便核对版本与许可。
- 如果未来修改了 `backend/` 内任何文件，必须把 `upstream.lock.json` 的 `modified` 改为 `true`，并在 CHANGELOG 与本文档中注明修改内容与日期。

## 升级流程

1. 从上游官方渠道下载新版本 release，替换 `backend/` 目录；
2. 运行 `npm run verify:upstream -- --write` 更新 `upstream.lock.json`（脚本会从新的 `backend/version.json` 读取版本与下载地址）；
3. 对比新旧工具列表：
   - 新增只读工具 → 更新 `lib/protocol.mjs` 的 `PROVIDER_READ_ONLY_TOOLS`；
   - 新增写工具或行为变化 → 更新 README 工具表、测试与 CHANGELOG；
4. 运行 `npm run test:all`；
5. 更新 `UPSTREAM.md` 的版本信息与 `README.md` 中测试过的 BetterGI / pudding-bgi 版本。
