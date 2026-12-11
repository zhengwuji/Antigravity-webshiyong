# Antigravity-webshiyong — 谷歌网页端 AI 本地 MCP 增强版

本项目基于 [MCP-SuperAssistant-G](https://github.com/andrewngcanton-gif/MCP-SuperAssistant-G) 进行了社区 PR/Issue 融合、安全护栏加固、防风控节流优化与一键本地 MCP 服务封装，让 **Gemini、AI Studio、ChatGPT、DeepSeek、Claude、Grok** 等网页端模型可以直接安全地调用本机工具（类似 IDE Agent 的体验）。

---

## 目录结构

- `扩展/MCP-SuperAssistant-G/`：已编译好的 Chrome MV3 扩展程序，可直接在浏览器加载使用。
- `本地MCP服务/`：便携式一键本地 MCP 代理服务（集成 `mcp-superassistant-proxy` 与 `desktop-commander`，端口 `3006`）。
- `MCP-SuperAssistant-G/`：完整扩展源码与自动化测试套件（支持 `pnpm build` 自动同步构建产物到 `扩展/MCP-SuperAssistant-G/`）。

---

## 快速开始（3 步使用）

### 1. 加载 Chrome 扩展
1. 打开 Chrome 地址栏进入 `chrome://extensions/`
2. 打开右上角 **开发者模式**
3. 点击 **加载未解压的扩展程序**，选择本仓库中的 `扩展/MCP-SuperAssistant-G` 目录

### 2. 启动本地 MCP 服务（默认监听 `http://localhost:3006/sse`）
> 前置要求：本机已安装 [Node.js](https://nodejs.org/)（建议 v20+）。首次启动会自动安装依赖到 `本地MCP服务/node_modules`。

在 `本地MCP服务/` 目录下按需选择：
- **首次/调试使用**：双击 `启动本地MCP服务.bat`
- **无黑框后台运行**：双击 `后台静默启动.vbs`
- **开机静默自启**：双击 `安装开机自启.bat`（随时可用 `取消开机自启.bat` 卸载）
- **停止服务**：双击 `停止本地MCP服务.bat`

### 3. 连接并使用
1. 打开 `https://gemini.google.com/`（或 AI Studio / ChatGPT 等已支持站点）
2. 点击右侧边栏右上角的 **重连（↻）**，状态变为绿色「已连接」即可看到本机工具列表
3. 点击顶部 **「直接插入」** 将 MCP 工具指令注入输入框，即可开始让网页 AI 调用本地工具

---

## 核心增强与安全机制

### 已采纳的社区能力与新增优化
- **Gemini 新版 Capsule / Lexical 编辑器兼容**：修复新版 UI 工具芯片插入、多芯片空白符与换行规范化问题
- **大工具集 Compact 延迟展开与固定（Pin）**：超过 10 个工具自动折叠二级工具并支持自定义常用核心工具置顶
- **多预设自定义指令 + 一键直接插入**：支持多套指令模板切换与顶部快捷注入
- **多 MCP 服务器同时在线聚合 + 鉴权**：支持 Bearer Token、自定义请求头及多个端点并发挂载（`<别名>.<工具名>` 路由）
- **运行中实时取消与耗时计时**：工具执行卡片支持运行计时与一键中断，且不会误触发断线重连
- **通用智能输出截断（默认 16 KB）**：自动保留超长输出的头尾并附带截断说明，卡片内仍可展开完整原文
- **审计日志（Audit）与上下文估算器**：实时估算会话 Token 与轮次，支持导出 JSON 调用日志
- **全局快捷键**：`Alt+I` 插入指令、`Alt+R` 发送防失忆提醒、`Alt+X` 取消运行中的工具

### IDE 安全模式与防网页端风控保护
- **默认分级执行（`readonly-only`）**：仅只读工具（读文件、搜索、列目录）自动放行，写文件、改代码、运行终端命令必须人工点「运行」确认
- **高危命令硬拦截**：拦截 `rm -rf`、`Remove-Item -Recurse -Force`、`git push --force`、`git reset --hard`、`format`、`DROP TABLE` 等高危指令，支持自定义正则拦截规则
- **防风控拟人延时（`humanizeAutoSubmit`）**：自动发送延时 `> 0s` 时自动附加 `0.4~1.6s` 随机抖动，避免固定机械节奏触发限流
- **连续自动发送熔断保护（`maxAutoSubmitRounds: 12`）**：连续自动提交达上限后自动暂停并提示人工确认，防止死循环刷消息
- **本地目录白名单沙盒**：可通过 `本地MCP服务/管理安全目录.bat` 将 `desktop-commander` 文件访问限制在指定工作区目录内，同时默认关闭遥测

---

## 从源码构建（可选）

```bash
cd MCP-SuperAssistant-G
pnpm install
pnpm type-check
pnpm test:unit
pnpm build
```

构建完成后会自动同步最新扩展文件到 `../扩展/MCP-SuperAssistant-G/`。
