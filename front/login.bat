@echo off
set "PATH=%LOCALAPPDATA%\nodejs;%PATH%"
cd /d "%~dp0"
echo ========================================
echo   Expo Login
echo ========================================
echo.
echo Please login with your Expo account (zhw8656)
echo.
call "%LOCALAPPDATA%\nodejs\npx.cmd" expo login
echo.
pause
