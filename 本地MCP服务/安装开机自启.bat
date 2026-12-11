@echo off
chcp 65001 >nul
echo 正在注册 MCP SuperAssistant 本地服务开机静默自启...
powershell -NoProfile -Command "$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument '\"%~dp0后台静默启动.vbs\"'; $trigger = New-ScheduledTaskTrigger -AtLogOn; $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Seconds 0); Register-ScheduledTask -TaskName 'McpSuperAssistantLocalProxy' -Action $action -Trigger $trigger -Settings $settings -Description 'MCP SuperAssistant G Local Proxy (Port 3006)' -Force | Out-Null; Write-Host '已注册开机自启任务: McpSuperAssistantLocalProxy'"
echo.
echo 如需立即启动请双击「启动本地MCP服务.bat」或「后台静默启动.vbs」。
pause
