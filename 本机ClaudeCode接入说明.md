# 本机 Claude Code + DeepSeek 接入（1.8.0）

完整退出系统托盘中的同频工作台，再打开新版。若没有配置 Anthropic Key，程序会自动检测并选择本机 Claude Code + DeepSeek；也可在 Claude 单聊的接入下拉框手动选择。

当前本机模型来自桌面启动器：deepseek-flash[1m] 与 deepseek-flash。可在聊天输入框上方切换，强度支持低、中、高、最高。默认低强度。底层是 DeepSeek 模型，使用 DeepSeek API 计费，不能当作 Anthropic Claude 模型或 Claude 会员额度。

程序直接调用当前用户 .local/bin/claude.exe，不需要启动 VS Code 或点击原快捷方式。原加密配置由 Windows 当前用户解密，仅在主进程和子进程中使用。原客户端、密钥文件和聊天记录不修改、不迁移。

文件、命令、网页使用工作台 MCP 工具；写入和命令仍逐次审批。规划和审核由后端收紧为只读。禁用原生内置工具、插件、自动发现的项目指令、历史 MCP 与自动会话保存，使用工作台传入的目标和历史。

本机连接与 Anthropic API 可随时切换，分别保留会话模型。DeepSeek 用量计入同一 Agent 的调用记录并归属 DeepSeek，余额仍以服务商账户返回值为准。该接入不会与原 VS Code 会话实时同步历史。

验证：本机 Claude Code 2.1.291 的实际回复测试、隔离文件 MCP 读取、12 项桌面接入与用量测试均通过。速度为测试样本，不保证每次一致。

官方接口说明：https://code.claude.com/docs/en/cli-reference
DeepSeek Anthropic 兼容说明：https://api-docs.deepseek.com/guides/anthropic_api/
