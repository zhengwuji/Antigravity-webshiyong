@echo off
chcp 65001 >nul
title MCP SuperAssistant 本地服务 (端口 3006)
cd /d "%~dp0"

echo ===================================================
echo   MCP SuperAssistant G - 本地 MCP 代理服务 (3006)
echo   地址: http://localhost:3006/sse
echo   保持此窗口开启，在 Chrome 扩展侧栏点「重连」即可使用
echo ===================================================
echo.

if not exist "%~dp0node_modules\@srbhptl39\mcp-superassistant-proxy\dist\index.js" (
  echo [首次运行] 正在安装本地 MCP 代理依赖，请稍候...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo 依赖安装失败，请确认已安装 Node.js ^(>=20^) 后重试。
    pause
    exit /b 1
  )
)

node "%~dp0node_modules\@srbhptl39\mcp-superassistant-proxy\dist\index.js" --config "%~dp0mcp-config.json" --outputTransport sse --port 3006
pause
