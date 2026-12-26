# Aster 第三方组件与许可说明

本清单适用于 Aster 在 Windows x64 上通过 [Setup-Aster.ps1](Setup-Aster.ps1) 和 [Aster.cmd](Aster.cmd) 运行的桌面源码版。范围包括已核对的宿主、运行时与部分编辑器资源。安装包、移动端和全部传递依赖的发布审查仍待完成。

## 上游与致谢

Aster 基于网易有道 [LobsterAI 9b71ed3698bf740acd9dd4c624d41ef552f075ff](https://github.com/netease-youdao/LobsterAI/commit/9b71ed3698bf740acd9dd4c624d41ef552f075ff) 的桌面源码独立开发。感谢上游团队及贡献者提供 Electron 工作台、Cowork 会话与调度、DSH 宿主桥和工具集成。Aster 由独立开发者维护，与上游官方产品和服务分开发布。

**Copyright (c) 2026 NetEase Youdao**。上游适用代码采用 MIT 许可，完整版权、授权和免责条款保留在根目录 [LICENSE](LICENSE)。分发相关副本或实质性部分时须附带原版权和许可声明。第三方组件各自适用其随附条款。

[内置技能清单](SKILLs/skills.config.json) 为空。当前源码版排除上游内置 Skills，包括带有独立许可限制的 PDF、DOCX、XLSX 和 PPTX 技能。用户自行安装的技能或插件需另行核对。下列 Office 编辑能力与这些技能分开维护。

## 许可文件索引

安装依赖和生成运行时后，可在本机查阅以下文件。版本以 [package-lock.json](package-lock.json) 和 [运行时构建记录](vendor/dsh-runtime/win-x64/runtime-build-info.json) 为准。

| 组件 | 许可和来源 |
| --- | --- |
| DeepSeek Harness 0.3.0-rc.5 | [MIT · Copyright (c) 2026 DeepSeek](vendor/dsh-runtime/win-x64/LICENSE)，[运行时补丁](scripts/dsh-patches/0.3.0-rc.5/) 与 [宿主扩展](dsh-bundles/) |
| 随附 pnpm 11.28.5 | [MIT 及随附声明](vendor/dsh-runtime/win-x64/package-manager/pnpm/LICENSE) |
| Electron 43.9.2 与 Chromium | [Electron MIT](node_modules/electron/dist/LICENSE) 和 [Chromium 第三方许可](node_modules/electron/dist/LICENSES.chromium.html) |
| Word 编辑与 HarfBuzz WASM | [许可全文](resources/word-licenses/NOTICE.txt) 和 [组件、字体清单](resources/word-licenses/manifest.json) |
| Excel 编辑与 Univer | [许可全文](resources/sheet-licenses/NOTICE.txt) 和 [依赖清单](resources/sheet-licenses/manifest.json) |
| 桌面与文档字体 | SIL OFL 1.1。参见 [Noto Serif SC](src/renderer/assets/fonts/OFL-NotoSerifSC.txt)、[界面字体来源](src/renderer/assets/fonts/sources.json)、[Noto Sans SC、Caladea、Carlito、Liberation 及对应 OFL](src/renderer/assets/office-fonts/) 和 [Plangothic 字体子集许可](resources/sheet-licenses/upstream/Plangothic-OFL.txt) |

## 打包前检查

1. 运行 `npm run build:skills`、`npm run verify:word-licenses` 和 `npm run verify:sheet-licenses`。三项分别检查内置技能清单、Word 与 Excel 编辑依赖。另核对演示文稿组件、字体、图标、原生程序和所有实际随包依赖。
2. 审查 [打包过滤规则](electron-builder.json) 中的 `LICENSE*` 排除项。在最终安装目录中核实根许可证、本文件、各组件许可与必需的 NOTICE、版权或源码说明均可查阅。
3. 复核 NSIS 安装与卸载脚本、旧版数据路径、卸载统计、更新地址、产物名称与发布凭据。用隔离环境验收 Aster 和 LobsterAI 的并存、升级与卸载。
