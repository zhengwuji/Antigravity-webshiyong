@echo off
chcp 65001 >nul
echo 正在停止监听 3006 端口的本地 MCP 代理服务...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3006 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host ('已停止 PID ' + $_.OwningProcess) }"
echo 完成。
pause
