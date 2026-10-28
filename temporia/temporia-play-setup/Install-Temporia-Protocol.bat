@echo off
setlocal
set "CLIENT_DIR=%~dp0"
set "HANDLER=%CLIENT_DIR%JoinTemporia.bat"
if not exist "%CLIENT_DIR%JoinLauncher.exe" (
  echo ERROR: Put this file and JoinTemporia.bat in the same folder as JoinLauncher.exe.
  pause
  exit /b 1
)
reg add "HKCU\Software\Classes\temporia-player" /ve /d "URL:Temporia Player Protocol" /f >nul
reg add "HKCU\Software\Classes\temporia-player" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\Software\Classes\temporia-player\shell\open\command" /ve /d "\"%HANDLER%\" \"%%1\"" /f >nul
if errorlevel 1 (
  echo Failed to register protocol. Try running this script again.
  pause
  exit /b 1
)
echo Registered temporia-player:// protocol for this Windows user.
echo Test by clicking Play on a Temporia game page.
pause
