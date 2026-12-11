@echo off
chcp 65001 >nul
echo 正在取消 MCP SuperAssistant 本地服务开机自启...
powershell -NoProfile -Command "Unregister-ScheduledTask -TaskName 'McpSuperAssistantLocalProxy' -Confirm:$false -ErrorAction SilentlyContinue; Write-Host '已取消开机自启任务: McpSuperAssistantLocalProxy'"
pause
