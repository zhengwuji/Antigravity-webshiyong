@echo off
chcp 65001 >nul
title WebCodex + MCP SuperAssistant 启动器
cd /d "%~dp0"

echo ===================================================
echo   WebCodex + MCP SuperAssistant Proxy 启动器
echo   如尚未安装 WebCodex Desktop，请先前往下载安装：
echo   https://github.com/yyjeqhc/webcodex/releases
echo ===================================================
echo.

node "%~dp0..\MCP-SuperAssistant-G\scripts\webcodex\start-mcp-webcodex.mjs"
pause
