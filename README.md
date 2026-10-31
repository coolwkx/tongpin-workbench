# 同频工作台 · Tongpin Workbench

微信风格的 Windows 多 Agent 协作聊天工作台。当前版本 **1.9.0**，使用 Electron 与原生 HTML/CSS/JavaScript，应用代码没有运行时 npm 依赖。

## 功能

- 一个协作群，以及 Claude、ChatGPT、千问、DeepSeek 四个默认单聊。
- Agent 角色和工具配置、群聊 @ 接力、按会话与群成员选择对应厂商模型。
- OpenAI 兼容 API、Anthropic Messages、千问、DeepSeek API。
- 本机 Codex App Server 与 ChatGPT 登录，支持思考强度、标准/快速速度、聊天/编程用途。
- 流式回复、代码复制、Markdown 标题/列表/表格、附件和 @ 高亮。
- 本地项目读写、文件差异审批、PowerShell 命令审批和网页读取。
- Agent Token 计量、独立估算、账户额度快照、导入导出和系统托盘。

## 开发运行

需要 Windows 和 Electron **45.1.0**。从官方发行版解压 Electron 后，用 electron.exe 加仓库目录参数启动。已安装 Node.js/npm 的开发环境也可在仓库目录执行：

```powershell
npx --yes electron@45.1.0 .
```

首次启动默认模拟演示。在线 API 需要在本机设置中填写对应 Key 和 Base URL。本机 Codex 模式需要安装 Codex 桌面版并完成 ChatGPT 登录；聊天/编程用途均走 Codex 通道，不是嵌入 ChatGPT 网页端。

## 本地打包

将 Electron 45.1.0 Windows 运行时解压到 `D:/Codex/work/tongpin-workbench/electron-45.1.0`，执行：

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

构建脚本优先读取本机 build-info.json；仓库提供不含本机路径的 build-info.example.json 作为回退。分发时需保留完整程序目录。

## 数据与配置

当前默认数据目录为 `D:/Codex/data/tongpin-workbench`，导出目录为 `D:/Codex/outputs/tongpin-workbench`。运行需要 D 盘可用；其他机器可调整 main.cjs 中默认路径。

API Key 由 Windows 加密保存，渲染页面不接收明文。Codex 登录由 Codex 管理。聊天、密钥、缓存、诊断日志、本机验证报告和绝对构建路径不提交到仓库。

## 代码结构

| 文件 | 职责 |
| --- | --- |
| main.cjs / preload.cjs | 原生窗口、托盘、隔离 IPC |
| ui.html / ui-core.js | 聊天界面和协作队列 |
| agent-engine.cjs | API、流式回复与工具循环 |
| codex-bridge.cjs / codex-ui.js | 本机 Codex 与参数选择 |
| tools.cjs | 项目边界、文件及命令审批 |
| storage.cjs | 原子保存、密钥加密 |
| model-catalog.cjs / chat-model.js | 模型发现及会话选择 |
| usage-ledger.cjs / usage-ui.js | Token 与账户额度 |
| markdown.js / markdown.css | 受控 Markdown 排版 |

## 验证范围

1.5 版完成 53 项隔离桌面检查及 Codex 标准/快速两次真实短回复验证；1.6 版完成 26 项 Markdown 专项检查。测试报告属于本机验证产物，不包含在仓库中。

## 授权与素材

项目当前声明为 UNLICENSED，未授予公开使用授权。品牌素材来源及许可见 assets/brands/SOURCES.txt 和 LICENSE-lobe-icons.txt。Electron/Chromium 的许可证随打包运行时分发。

## 结构化多 Agent 任务

群聊点击「协作任务」，分配规划、开发、测试、审核负责人并开启执行模式。开发实际写文件，测试运行命令，审核实际读文件；只有证据门槛满足才进入人工验收。支持一次返工、轮次限制、断点继续和历史记录。详见 [协作任务说明](协作任务说明.md)。

输入框支持 Ctrl+V 粘贴截图和图片，显示缩略图，可移除或随消息发送；普通文字粘贴保持原生行为。桌面附件单个上限 8 MB，工作区建议不超过 48 MB。

## 本机 Claude Code + DeepSeek

工作台可直接启动本机 Claude Code，无需打开 VS Code。自动识别 `D:\ClaudeCode-DeepSeek` 启动器配置及当前用户安装的 Claude Code；通过当前 Windows 用户解密已有 DeepSeek 配置，仅在主进程和子进程内使用，不传入网页、不写入仓库。实际模型和计费属于 DeepSeek，聊天界面明确标注。支持独立模型选择、强度、流式回复、图片、用量、停止和工作台 MCP 工具。原客户端配置保持原样。

本机连接禁用 Claude Code 内置工具、插件和旧 MCP 配置；仅开放当前 Agent 的工作台工具，写入/命令仍需工作台审批。审核任务沿用只读限制。可在 Claude 聊天中切换回 Anthropic API，两个连接的会话模型独立保存。

## 流式回复的阅读体验

向上滚动会暂停自动跟随，流式文字、工具通知和历史重绘保持阅读位置。点击「回到最新消息」或手动滚到底部后恢复跟随。切换会话会记住本次打开期间的阅读位置；主动发送自己的新消息时回到最新。按帧合并 Markdown 排版，历史消息不重复播放入场动画。

## 项目自动审批

输入区「审批」按钮可设置当前项目的手动审批、自动文件、授权命令或两者同时启用。命令按完整文本匹配，支持在审批弹窗中记住授权；敏感配置始终单独确认。策略在本机按项目保存，审核角色仍只读，审批记录可查看。详见 [自动审批说明](自动审批说明.md)。
