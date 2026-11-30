@echo off
title Antigravity 汉化自动修复 - 启用

node "%~dp0scripts\autoheal_setup.js" --install %*

if %errorlevel% neq 0 (
    echo.
    echo [错误] 启用失败！请确认已安装 Node.js，并查看上方信息。
    pause
    exit /b 1
)

echo.
timeout /t 5 2>nul || exit /b 0
