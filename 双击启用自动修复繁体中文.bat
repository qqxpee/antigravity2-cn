@echo off
title Antigravity 漢化自動修復 - 啟用

node "%~dp0scripts\autoheal_setup.js" --install --tw %*

if %errorlevel% neq 0 (
    echo.
    echo [錯誤] 啟用失敗！請確認已安裝 Node.js，並查看上方資訊。
    pause
    exit /b 1
)

echo.
timeout /t 5 2>nul || exit /b 0
