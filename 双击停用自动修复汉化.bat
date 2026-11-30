@echo off
title Antigravity 汉化自动修复 - 停用

node "%~dp0scripts\autoheal_setup.js" --uninstall %*

if %errorlevel% neq 0 (
    echo.
    echo [错误] 停用失败！请查看上方信息。
    pause
    exit /b 1
)

echo.
timeout /t 5 2>nul || exit /b 0
