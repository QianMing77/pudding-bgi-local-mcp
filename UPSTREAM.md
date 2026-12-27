# 上游版本记录（pudding-bgi）

`backend/` 是上游 pudding-bgi 0.1.7 的发布文件副本，我没改过里面任何文件；和上游源码提交的差异见下文。

| 项目 | 值 |
|---|---|
| 上游名称 | pudding-bgi |
| 版本 | 0.1.7 |
| 上游仓库 | <https://github.com/Pudding-Player/Pudding-BGI-Bridge> |
| 对应源码提交 | `c153c0b52534ba0efcf14c968b26404cd52576ee`（2026-12-25，提交说明“修复 DSH 会话被 BetterGI 独占，分离按需技能并定版 0.1.7”） |
| 对应源码归档 | <https://codeload.github.com/Pudding-Player/Pudding-BGI-Bridge/zip/c153c0b52534ba0efcf14c968b26404cd52576ee>（2,566,227 字节，SHA256 `f194046ab529c6c37fdb691542d38c70737b9e30c585a98fed47480137eb100f`） |
| Release 页面 | <https://cnb.cool/pudding-player/Pudding/-/releases/tag/bgi-v0.1.7> |
| 下载地址 | <https://cnb.cool/pudding-player/Pudding/-/releases/download/bgi-v0.1.7/bgi-0.1.7-win-x64.zip> |
| npm 发布包（本次入库来源） | <https://registry.npmjs.org/pudding-bgi/-/pudding-bgi-0.1.7.tgz>（4,821,025 字节，SHA256 `cf2f02f4bef98e5642dda8ff8a973e47b25d00bc4eb8dfecde73ab6bb9b4521c`，解包 53 个文件） |
| 许可证 | GPL-3.0-only（原文件 `backend/LICENSE` 已保留） |
| 是否修改 | 否（发布文件副本；与源码提交的元数据差异见下文） |
| 文件清单 | `upstream.lock.json`（53 个文件的 SHA256 与大小） |

## 校验

```powershell
npm run verify:upstream
```

脚本会逐个比对 `upstream.lock.json` 里登记的 `backend/` 文件哈希和大小，顺便检查有没有缺失或未登记的文件。

## 来源与 GPL 说明

- `backend/` 里的 `pudding-bgi-provider.exe`、`bridge/`、`resources/`、`skills/`、`dsh.mjs`、`.pudding-plugin/`、`LICENSE`、`version.json`、`README.md` 等对应上游 `0.1.7` 发布产物。0.1.7 已定版于固定提交 `c153c0b…`；上游仓库 `main` 之后若继续前进，对应源码仍以该固定提交为准，别直接拿 `main` 当 `0.1.7` 源码用。
- 0.1.7 相对 0.1.6 的发布差异：`dsh.mjs` 移除 DSH 会话独占策略与系统提示词注入；`cordis.patch.yml` 改挂 `resources/dsh-skills`，新增 `bgi-assistant`、`bgi-javascript`、`bgi-operator` 三个按需技能；`pudding-bgi-provider.exe` 与 `bridge/BgiBridge.*` 重新构建；工具集（17 个）和 `bridge/bridge.config.example.json` 结构保持不变。
- 本次升级（2026-12-27）时，`backend/version.json` 里的 CNB `bgi-0.1.7-win-x64.zip` 下载地址返回 404（同一时刻 `bgi-v0.1.6` 的 CNB zip 地址也返回 404），实际入库文件取自 npm 官方发布包 `pudding-bgi@0.1.7`；若后续 CNB 发布 zip 可下载，同版本替换后以 `upstream.lock.json` 的逐文件哈希校验是否一致。
- `backend/package.json` 是打包产物里的元数据形态（没有 `private` 字段、带 `files` 与 `repository` 字段），和源码里的 `plugins/bgi/package.json` 有元数据差异。`pudding-bgi-provider.exe` 和 `bridge/*.exe/*.dll` 是编译产物，对应源码由上面那个上游提交提供。
- 上游项目同样以 GPL-3.0-only 发布；这个仓库保留了上游 `backend/LICENSE` 与 `version.json`，每个 GitHub Release 都会通过 `npm run release:prepare` 附带 `pudding-bgi-0.1.7-source.zip` 作为对应源码归档。
- 以后要是改了 `backend/` 里的任何文件，记得把 `upstream.lock.json` 的 `modified` 改成 `true`，并在 CHANGELOG 和本文档里写清楚改了什么、哪天改的。

## 升级流程

1. 从上游官方渠道下载新版本 release，替换 `backend/` 目录；
2. 跑 `npm run verify:upstream -- --write` 更新 `upstream.lock.json`（脚本会从新的 `backend/version.json` 读版本和下载地址）；同步更新 `scripts/prepare-release.mjs` 的 `UPSTREAM` 版本、提交、源码归档大小与 SHA256；
3. 对比新旧工具列表：
   - 新增只读工具 → 更新 `lib/protocol.mjs` 的 `PROVIDER_READ_ONLY_TOOLS`；
   - 新增写工具或行为变化 → 更新 README 工具表、测试和 CHANGELOG；
4. 跑 `npm run test:all`；
5. 更新 `UPSTREAM.md` 的版本信息，以及 `README.md` 里写过的 BetterGI / pudding-bgi 版本。
