@echo off
set "PATH=%LOCALAPPDATA%\nodejs;%PATH%"
cd /d "%~dp0"
echo ==============================================
echo   Fit AI - Starting Expo Server...
echo ==============================================
echo.
echo Press 'w' to open Web in browser
echo Scan QR code using Expo Go app on phone
echo.
call "%LOCALAPPDATA%\nodejs\npx.cmd" expo start
pause
