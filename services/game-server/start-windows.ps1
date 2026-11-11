$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$ConfigPath = Join-Path $ProjectRoot "config.json"
$TemplatePath = Join-Path $ProjectRoot "config.windows.example.json"

if (-not (Test-Path $ConfigPath)) {
    if (-not (Test-Path $TemplatePath)) {
        throw "config.json and config.windows.example.json are missing. Create config.json using the current Windows RCC host guide."
    }
    Copy-Item $TemplatePath $ConfigPath
    Write-Host "Created config.json from the Windows template." -ForegroundColor Yellow
    Write-Host "Edit config.json, set the RCC paths and both matching Render authorization values, then run this script again."
    exit 1
}

$Config = Get-Content $ConfigPath -Raw | ConvertFrom-Json

foreach ($Name in @("authorization", "baseUrl", "rcc", "content", "websiteBotAuth")) {
    if ([string]::IsNullOrWhiteSpace([string]$Config.$Name) -or [string]$Config.$Name -like "SET_TO_*" -or [string]$Config.$Name -like "*PATH*") {
        throw "config.json is missing a real value for '$Name'."
    }
}

try {
    $BaseUri = [Uri]([string]$Config.baseUrl)
    if (-not $BaseUri.IsAbsoluteUri -or $BaseUri.Scheme -notin @("http", "https")) {
        throw "baseUrl must be an absolute HTTP or HTTPS URL."
    }
} catch {
    throw "config.json baseUrl must be a valid backend API URL (for example https://api.temporia.fun)."
}
if ($BaseUri.Host -ieq "www.temporia.fun") {
    throw "Set config.json baseUrl to https://api.temporia.fun. www.temporia.fun is the frontend, not the asset API."
}

if ($Config.dockerDisabled -ne $true) {
    throw "Set dockerDisabled to true for this Windows PC host."
}

$RccPort = [int]$Config.rccPort
if ($RccPort -lt 1 -or $RccPort -gt 65535) {
    throw "config.json must set rccPort to a valid TCP port. Use 64990."
}
if ([int]$Config.port -lt 1 -or [int]$Config.port -gt 65535) {
    throw "config.json must set a valid HTTP management port. Use 3189."
}
if ([int]$Config.thumbnailWebsocketPort -lt 1 -or [int]$Config.thumbnailWebsocketPort -gt 65535) {
    throw "config.json must set a valid rendering WebSocket port. Use 3040."
}

$RccDirectory = [System.IO.Path]::GetFullPath([string]$Config.rcc)
$RccExecutable = Join-Path $RccDirectory "RCCService.exe"
$ContentDirectory = [System.IO.Path]::GetFullPath([string]$Config.content)

if (-not (Test-Path $RccExecutable -PathType Leaf)) {
    throw "RCCService.exe was not found at: $RccExecutable"
}
if (-not (Test-Path $ContentDirectory -PathType Container)) {
    throw "RCC content folder was not found at: $ContentDirectory"
}

# RCCService must already be running in its own PowerShell window. This script
# only starts the Node control/WebSocket host; it never starts RCCService.exe.
$RccReady = Test-NetConnection -ComputerName "127.0.0.1" -Port $RccPort -InformationLevel Quiet
if (-not $RccReady) {
    throw "RCCService is not listening on 127.0.0.1:$RccPort. Start it separately with: Set-Location `"$RccDirectory`; .\RCCService.exe -console -port $RccPort"
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js is not installed or is not on PATH."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm is not installed or is not on PATH."
}

Write-Host "Temporia PC host" -ForegroundColor Cyan
Write-Host "Using already-running RCCService on TCP port: $RccPort"
Write-Host "Management API port: $($Config.port)"
Write-Host "Rendering WebSocket port: $($Config.thumbnailWebsocketPort)"
Write-Host "This script will not launch or terminate RCCService.exe."

if (-not (Test-Path (Join-Path $ProjectRoot "node_modules") -PathType Container)) {
    npm install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }
}

# Merge native npm stdout/stderr inside cmd.exe. Windows PowerShell 5.1 can
# otherwise turn redirected native stderr (for example npm notices) into a
# terminating NativeCommandError when this script is run with *> logfile.
cmd.exe /d /c "npm run build 2>&1"
if ($LASTEXITCODE -ne 0) { throw "TypeScript build failed with exit code $LASTEXITCODE" }

cmd.exe /d /c "npm start 2>&1"
if ($LASTEXITCODE -ne 0) { throw "Temporia PC host exited with code $LASTEXITCODE" }
