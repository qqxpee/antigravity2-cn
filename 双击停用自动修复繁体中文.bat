@echo off
title Antigravity 漢化自動修復 - 停用

node "%~dp0scripts\autoheal_setup.js" --uninstall %*

if %errorlevel% neq 0 (
    echo.
    echo [錯誤] 停用失敗！請查看上方資訊。
    pause
    exit /b 1
)

echo.
timeout /t 5 2>nul || exit /b 0
