@echo off
setlocal
cd /d "%~dp0RCCService2018"
if not exist "RCCService.exe" (
  echo RCCService.exe is missing. Extract the full package first.
  pause
  exit /b 1
)
echo Starting RCCService2018 locally. Keep port 64989 off the public internet.
RCCService.exe -console -verbose
pause
