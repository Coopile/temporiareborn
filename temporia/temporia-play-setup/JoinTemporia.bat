@echo off
setlocal
set "CLIENT_DIR=%~dp0"
if not exist "%CLIENT_DIR%JoinLauncher.exe" (
  echo JoinLauncher.exe was not found beside this script.
  pause
  exit /b 1
)
if "%~1"=="" (
  echo No Temporia game URL was received. Click Play on Temporia instead of opening this file directly.
  pause
  exit /b 2
)
echo Received Temporia join request:
echo %~1
echo Starting JoinLauncher with the join URL...
start "Temporia Client" "%CLIENT_DIR%JoinLauncher.exe" "%~1"
endlocal
