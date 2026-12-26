# Aster · 个人桌面 Agent

Aster 是面向日常研发与办公的 Windows 桌面智能体。你可以用自己的模型完成多步任务，查看工具调用过程，保留项目背景，并安排定时任务和提醒。首次启动无需登录有道账号。

[快速开始](#快速开始) · [执行链路](docs/展示/Aster-执行链路.svg) · [演示截图](docs/展示/) · [验收记录](docs/acceptance.json) · [第三方许可](THIRD-PARTY-NOTICES.md)

![Aster 项目工作台，显示本期文件、待跟进事项与提醒](docs/展示/workspace.png)

## 功能

| 能力 | 用法 |
| --- | --- |
| 通用对话 | 在指定工作目录中分析文件、调用命令或通过 MCP 扩展工具，查看流式进度、处理审批并随时停止当前任务。 |
| 上下文与记忆 | 恢复历史会话，查看上下文占用，压缩长对话。启用记忆后，Agent 可按工作目录检索相关偏好和历史内容。 |
| 任务与提醒 | 按指定时间、固定间隔或 Cron 计划执行任务。个人提醒支持延后、静默时段和投递去重。 |
| 项目工作台 | 显式选择资料，检索原文，核对引用与文件版本，确认后导出 Markdown。下次整理时可继续跟进已确认的待办。 |

## 快速开始

当前提供 Windows x64 源码版。先安装 Git、PowerShell 7 和带 npm 的 Node.js，建议使用 Node.js 24.22.3。首次构建需要联网下载依赖、Electron 和运行时。

在 PowerShell 7 中执行以下命令。

```powershell
git clone https://github.com/KNIGHT15235/Aster.git
Set-Location Aster
.\Setup-Aster.ps1
.\Aster.cmd
```

构建完成后，日常使用可直接双击 `Aster.cmd`。在首次配置页选择模型服务，填写服务地址、模型 ID 和自己的 API Key。工作台在线生成功能使用兼容 OpenAI Chat Completions 的接口。跳过配置也能使用本地摘录、项目记忆和提醒。

## 试用示例

用 [星图搜索](examples/星图搜索/) 的三份样例验证一个问题。测试通过，能否判断新版本已经上线？

1. 在工作台选择样例文件夹，先添加迭代计划和测试记录。写下项目规则“上线结论以生产发布回执为准”。
2. 生成第一份草稿，点击引用核对文件和行号。将核对上线和收集七天指标列为待办，确认并保存。
3. 添加第三份发布回执，重新生成。核对发布状态和剩余待办，对比[第一期](docs/展示/第1期复盘.md)和[第二期](docs/展示/第2期复盘.md)确认稿。

下载或克隆后用浏览器打开 [离线演示](docs/演示.html)，可翻页、放大截图并查看导出的原文。

## 运行与数据

- 通用对话使用 Cowork 和 DeepSeek Harness。先核对工作目录与权限。通用定时任务可能自动批准工具操作，建议先在隔离目录中验证。不要在任务提示词中填写凭据。
- 项目工作台单独处理已选资料。在线生成会向所选模型发送相关片段、问题、确认记忆、上期摘要和待办。后台复盘只生成草稿，不调用终端或外部工具。移除来源会暂停计划并停止继承旧报告，历史文件和手动添加的记忆仍保留在本地。
- Windows 默认数据目录为 `%APPDATA%\Aster`。模型配置凭据使用系统加密存储，普通笔记、对话和导出文件保存在本机。保持应用运行即可接收提醒。退出应用或关机期间不会执行任务。

## 开发与验证

技术栈包括 Electron、React、TypeScript、Node.js、SQLite 和 DeepSeek Harness。主要实现见 [工作台界面](src/renderer/components/aster/)、[项目服务](src/main/aster/)、[会话适配器](src/main/libs/agentEngine/dshRuntimeAdapter.ts) 和 [调度器](src/main/scheduledTask/lobsterScheduler.ts)。

在项目根目录打开 PowerShell，先执行 `$env:Path = "$PWD\.aster-tools;$env:Path"` 选择项目工具链。

| 命令 | 用途 |
| --- | --- |
| `npm.cmd run aster:build` | 重建桌面应用 |
| `npm.cmd run aster:start` | 启动已构建的应用 |
| `npm.cmd run aster:smoke` | 通过本地模拟接口测试对话和重启 |
| `node scripts/aster-acceptance.cjs` | 用隔离配置回放两期离线样例 |
| `node scripts/aster-eval.mjs` | 运行小型检索回归集，见[样例结果](docs/retrieval-results.json) |

可选的 `node scripts/aster-acceptance.cjs --live` 从不回显的终端读取测试密钥，会用样例资料请求两次 DeepSeek，可能产生费用。

## 来源与许可

Aster 基于网易有道 [LobsterAI 9b71ed3](https://github.com/netease-youdao/LobsterAI/commit/9b71ed3698bf740acd9dd4c624d41ef552f075ff) 二次开发，保留 [MIT 许可和版权声明](LICENSE)。独立改动包括自选模型首启、数据目录隔离、项目工作台、证据检索、跨期跟进和个人提醒。

目前仅支持本地源码构建。上游安装、卸载和更新脚本尚未适配 Aster 发布流程，请勿直接用于分发。其他组件遵循各自的[许可条款](THIRD-PARTY-NOTICES.md)。
