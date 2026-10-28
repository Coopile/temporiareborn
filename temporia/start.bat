@echo off
setlocal
cd /d "%~dp0"
title Temporia - Setup and Start

echo.
echo ==========================================
echo   Temporia - Checking dependencies
 echo ==========================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js was not found. Install Node.js LTS from https://nodejs.org/ and reopen this file.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm was not found. Reinstall Node.js LTS.
  pause
  exit /b 1
)
if not exist package.json (
  echo ERROR: package.json not found. Keep this file beside server.js in the temporia folder.
  pause
  exit /b 1
)
if not exist node_modules\pg\package.json (
  echo The PostgreSQL package is missing. Installing project dependencies now...
  call npm install
  if errorlevel 1 (
    echo.
    echo ERROR: npm install failed. Check the messages above and your internet connection.
    pause
    exit /b 1
  )
)
echo Starting Temporia...
call npm start
echo.
echo Temporia stopped. If there was an error, read the messages above.
pause
