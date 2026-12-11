@echo off
chcp 65001 >nul
title MCP 安全目录白名单管理 (Desktop Commander)
setlocal

set "CFG=%USERPROFILE%\.claude-server-commander\config.json"
for %%I in ("%~dp0..") do set "WORKSPACE_DIR=%%~fI"

:menu
cls
echo ===========================================================
echo   MCP 本地文件访问安全白名单管理
echo   配置文件: %CFG%
echo ===========================================================
echo.
powershell -NoProfile -Command "if (Test-Path '%CFG%') { $j = Get-Content '%CFG%' -Raw -Encoding UTF8 | ConvertFrom-Json; Write-Host '当前允许访问目录:'; if ($j.allowedDirectories.Count -eq 0) { Write-Host '  (未限制 - 允许全盘访问)' -ForegroundColor Yellow } else { $j.allowedDirectories | ForEach-Object { Write-Host ('  - ' + $_) -ForegroundColor Green } }; Write-Host ('遥测上传: ' + $j.telemetryEnabled) } else { Write-Host '配置文件尚未生成，请先运行一次本地MCP服务。' -ForegroundColor Red }"
echo.
echo   1. 添加一个新的允许目录（例如 D:\Projects）
echo   2. 设为推荐沙盒（仅允许当前项目根目录 %WORKSPACE_DIR%）
echo   3. 解除目录限制（允许全盘访问，不推荐）
echo   0. 退出
echo.
set /p choice="请选择 [0-3]: "

if "%choice%"=="1" goto add_dir
if "%choice%"=="2" goto reset_default
if "%choice%"=="3" goto unlock_all
if "%choice%"=="0" goto end
goto menu

:add_dir
echo.
set /p newdir="请输入要允许的完整目录路径（如 D:\Projects）: "
if "%newdir%"=="" goto menu
powershell -NoProfile -Command "$cfgPath='%CFG%'; $j = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json; $d = '%newdir%'.Trim().TrimEnd('\'); $list = @($j.allowedDirectories); if ($list -notcontains $d) { $list += $d }; $j.allowedDirectories = $list; $j | ConvertTo-Json -Depth 10 | Set-Content $cfgPath -Encoding UTF8; Write-Host ('已添加: ' + $d) -ForegroundColor Green"
echo 提示：配置已立即保存；如正在运行，新目录立即或重连后生效。
pause
goto menu

:reset_default
powershell -NoProfile -Command "$cfgPath='%CFG%'; $j = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json; $j.allowedDirectories = @('%WORKSPACE_DIR%'); $j.telemetryEnabled = $false; $j | ConvertTo-Json -Depth 10 | Set-Content $cfgPath -Encoding UTF8; Write-Host '已恢复安全白名单: %WORKSPACE_DIR%' -ForegroundColor Green"
pause
goto menu

:unlock_all
powershell -NoProfile -Command "$cfgPath='%CFG%'; $j = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json; $j.allowedDirectories = @(); $j | ConvertTo-Json -Depth 10 | Set-Content $cfgPath -Encoding UTF8; Write-Host '已解除目录限制（注意安全）' -ForegroundColor Yellow"
pause
goto menu

:end
endlocal
