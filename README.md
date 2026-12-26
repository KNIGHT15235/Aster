# <img src="public/logo.png" width="36" height="36" alt="Aster"> Aster · 桌面 Personal Agent

Aster 是一款运行在 Windows 上的个人智能体。选定工作目录，接入自己的模型，就可以让它查阅源码、整理本地资料、记住项目约定，或按计划检查任务进展。你可以查看每一步工具调用、调整权限，随时停止执行。

[五项核心能力](#五项核心能力) · [使用场景](#使用场景) · [技术架构](#技术架构) · [快速开始](#快速开始) · [开发与验证](#开发与验证)

**一次只读排查**　免打扰期间到期的提醒，重启后会漏掉或重复弹出吗？

![Aster 展开一轮三步的执行过程，先读取提醒实现，再读取测试，最后按时间线解释通知行为](docs/展示/agent-loop.png)

Aster 先读取 [reminders.ts](src/main/aster/reminders.ts)，再读取 [reminders.test.ts](src/main/aster/reminders.test.ts)。展开「读取了 2 个文件」可核对依据。这个用例中，提醒在静默期结束后投递一次，再次重启不会重复弹出。

> 截图来自隔离的 Windows 桌面实例。演示模型 `aster-demo` 在本地按脚本返回工具请求和回答，Aster 实际执行了两次文件读取并回传结果。跨夜行为由自动化测试模拟时钟验证。

## 五项核心能力

| 能力 | 可以做什么 | 关键实现 |
| --- | --- | --- |
| **Agent Loop** | 用一个问题发起多步任务，查看中间结果，随时停止或恢复会话。 | [会话适配器](src/main/libs/agentEngine/dshRuntimeAdapter.ts) 映射桌面会话与运行时会话，以 `callId` 关联调用和结果，过滤取消后迟到的事件。 |
| **工具调用与权限** | 读取文件、执行命令，通过 MCP 接入外部工具。按任务选择仅查看、工作区内修改或完全权限。 | [宿主桥接](src/main/libs/dsh/dshHostBridgeWiring.ts) 处理操作风险与审批，[权限处理器](src/main/ipcHandlers/cowork/permissions.ts) 校验请求归属。 |
| **上下文管理** | 查看系统提示、工具定义和对话各占多少 Token，长对话可手动压缩。 | [压缩引擎](dsh-bundles/lobsterai-host/plugins/compaction-engine.mjs) 根据剩余空间将早期对话压缩为摘要，保留近期轮次和成对的工具调用与结果。 |
| **长期记忆与检索** | 跨会话复用写作偏好，按工作目录区分项目约定，支持搜索、修改与删除。 | [记忆服务](src/main/memory/lobsterMemoryService.ts) 按 Agent 和项目限定范围，用 SQLite FTS5 与 BM25 检索，短查询可回退到子串匹配。 |
| **持久化调度与主动跟进** | 单次、固定间隔或 Cron 执行任务，查看运行历史。个人提醒支持稍后提醒和免打扰。 | [任务调度器](src/main/scheduledTask/lobsterScheduler.ts) 持久化运行记录，防止同一任务并发执行。[提醒服务](src/main/aster/reminders.ts) 通过 SQLite 条件更新避免重复领取。 |

## 使用场景

| 整理本地资料 · 工具权限 | 连续排查问题 · 上下文管理 |
| :--- | :--- |
| ![权限选择面板，已选仅可查看](docs/展示/permissions.png) | ![上下文占用明细与手动压缩入口](docs/展示/context.png) |
| 先选「仅可查看」，让 Aster 列出下载目录中的同名文件和归档建议。确认清单后，再授权移动文件。 | 追查一段长日志时，先看工具和对话各占多少空间。压缩旧轮次后，继续追问「哪些错误有测试可以复现？」 |

| 跨会话协作 · 长期记忆 | 例行检查 · 任务调度 |
| :--- | :--- |
| [![记忆设置中的三条示例偏好，可编辑、删除或批量管理](docs/展示/long-memory.png)](docs/展示/long-memory.png) | [![三个已暂停的示例任务，分别按固定间隔、Cron 和指定时间执行](docs/展示/scheduled-tasks.png)](docs/展示/scheduled-tasks.png) |
| 在「设置 → 记忆」保存“技术文档用简体中文，保留 API 和函数原名”。下次新建会话时可继续沿用，项目专属规则单独设置。 | 每 4 小时检查本地测试报告，每周一整理待办，或在发布前生成检查清单。图中任务均已暂停。 |

## 技术架构

**Electron · React · TypeScript · Node.js · SQLite · DeepSeek Harness（DSH）**

[渲染进程会话服务](src/renderer/services/cowork.ts) 通过 [Preload IPC](src/main/preload.ts) 与 Electron 主进程通信。[Cowork 路由](src/main/libs/agentEngine/coworkEngineRouter.ts) 将通用对话交给 DSH 运行时，桌面端接收流式消息、工具进度与审批请求。

```mermaid
sequenceDiagram
    participant UI as 桌面会话
    participant Agent as Cowork 与 DSH
    participant LLM as 模型服务
    participant Tool as 本地工具或 MCP
    UI->>Agent: 目标、工作目录与权限模式
    Agent->>Agent: 装配上下文与相关记忆
    loop 模型请求工具时
        Agent->>LLM: 发送上下文和工具定义
        LLM-->>Agent: 工具名称与参数
        opt 操作需要确认
            Agent->>UI: 展示操作范围
            UI-->>Agent: 返回审批决定
        end
        Agent->>Tool: 执行获准的操作
        Tool-->>Agent: 返回结果
        Agent-->>UI: 更新工具调用记录
    end
    Agent->>LLM: 提交包含工具结果的上下文
    LLM-->>Agent: 最终回答
    Agent-->>UI: 流式展示并记录会话
```

**后台任务**　通过[定时执行入口](src/main/libs/dsh/dshScheduledTurn.ts)发起独立的 Agent 任务。个人提醒由本地时钟和数据库驱动，到期通知无需调用模型。

**项目工作台**　适合需要逐条核对来源的场景。以[发布核验样例](examples/星图搜索/)为例，测试通过能否证明已上线？[证据检索](src/main/aster/evidence.ts)定位原文，[工作区服务](src/main/aster/workspace.ts)核对文件版本，[生成服务](src/main/aster/review.ts)会参考已选资料、已确认的项目记忆和历史待办生成草稿，不调用终端。可在克隆后打开[离线演示](docs/演示.html)查看操作过程。

## 快速开始

当前提供 Windows x64 源码版。先安装 Git、PowerShell 7 和带 npm 的 Node.js，建议使用 Node.js 24.22.3。首次构建需要联网下载依赖、Electron 和运行时。

在 PowerShell 7 中执行以下命令。

```powershell
git clone https://github.com/KNIGHT15235/Aster.git
Set-Location Aster
.\Setup-Aster.ps1
.\Aster.cmd
```

构建完成后，日常使用可直接双击 `Aster.cmd`。无需登录有道账号。在[首次配置页](docs/展示/setup.png)选择模型服务，填写服务地址、模型 ID 和自己的 API Key。通用对话中的多步执行需要模型支持工具调用。工作台在线生成使用兼容 OpenAI Chat Completions 的接口。跳过配置也能使用本地摘录、项目记忆和提醒。

**试用首屏场景**　进入「通用对话」，将工作目录设为 `src/main/aster`，选择「仅可查看」，发送下面的问题。不同模型的调用顺序和回答会有差异。

> 请阅读 `reminders.ts` 和 `reminders.test.ts`，按时间线解释免打扰期间到期的单次提醒在重启后如何处理。只读文件，不执行命令。

## 运行与数据

- **权限**　通用定时任务默认可自动批准工具操作。先在隔离目录中验证任务，避免在提示词中放入凭据。记忆中的偏好不能代替工具权限设置。
- **数据**　Windows 默认数据目录为 `%APPDATA%\Aster`。模型配置凭据通过系统加密保存，普通对话、笔记和导出文件存放在本机。使用在线模型时，相关消息、工具结果和资料片段可能会发往所选服务。
- **运行条件**　接收提醒和执行计划需要应用保持运行。退出或关机期间不会执行。个人提醒的重启补发规则不适用于所有定时任务。

## 开发与验证

在项目根目录打开 PowerShell，先执行 `$env:Path = "$PWD\.aster-tools;$env:Path"` 选择项目工具链。

| 命令 | 用途 |
| --- | --- |
| `npm.cmd run aster:build` | 重建桌面应用 |
| `npm.cmd run aster:start` | 启动已构建的应用 |
| `npm.cmd run aster:smoke` | 通过本地模拟接口测试对话和重启 |
| `node node_modules/vitest/vitest.mjs run src/main/aster/reminders.test.ts` | 验证提醒重启恢复、去重与失败重试 |
| `node scripts/aster-acceptance.cjs` | 隔离运行工作台样例，见[验收记录](docs/acceptance.json) |
| `node scripts/aster-eval.mjs` | 运行小型检索回归集，见[样例结果](docs/retrieval-results.json) |

可选的 `node scripts/aster-acceptance.cjs --live` 从不回显的终端读取测试密钥，会用样例资料请求两次 DeepSeek，可能产生费用。

## 来源与许可

Aster 基于网易有道 [LobsterAI 9b71ed3](https://github.com/netease-youdao/LobsterAI/commit/9b71ed3698bf740acd9dd4c624d41ef552f075ff) 二次开发，保留 [MIT 许可和版权声明](LICENSE)。通用会话、工具调用和任务调度沿用上游框架。Aster 的改动包括自选模型首启、数据目录隔离、项目工作台、证据检索、跨期跟进和个人提醒。

目前仅支持本地源码构建。上游安装、卸载和更新脚本尚未适配 Aster 发布流程，请勿直接用于分发。其他组件遵循各自的[许可条款](THIRD-PARTY-NOTICES.md)。
