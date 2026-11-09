$ErrorActionPreference = "Stop"

Set-Location -LiteralPath $PSScriptRoot
$configPath = Join-Path $PSScriptRoot "config.json"
$examplePath = Join-Path $PSScriptRoot "config.example.json"

if (-not (Test-Path -LiteralPath $configPath)) {
    Copy-Item -LiteralPath $examplePath -Destination $configPath
    Write-Host ""
    Write-Host "Created services/game-server/config.json from the example." -ForegroundColor Yellow
    Write-Host "Edit config.json before starting the PC host. Do not commit or share that file."
    exit 1
}

$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json

if ($config.dockerDisabled -ne $true) {
    throw "Set dockerDisabled to true so this Windows PC launches its local RCCService.exe."
}

if ([string]::IsNullOrWhiteSpace([string]$config.authorization) -or
    [string]$config.authorization -eq "SET_TO_RENDER_GameServerAuthorization") {
    throw "Set authorization to the existing Render GameServerAuthorization value."
}
if ([string]::IsNullOrWhiteSpace([string]$config.websiteBotAuth) -or
    [string]$config.websiteBotAuth -eq "SET_TO_RENDER_BotAuthorization") {
    throw "Set websiteBotAuth to the existing Render BotAuthorization value."
}

$rccDirectory = [Environment]::ExpandEnvironmentVariables([string]$config.rcc)
$contentDirectory = [Environment]::ExpandEnvironmentVariables([string]$config.content)
$rccExecutable = Join-Path $rccDirectory "RCCService.exe"

if (-not (Test-Path -LiteralPath $rccExecutable)) {
    throw "RCCService.exe was not found at: $rccExecutable"
}
if (-not (Test-Path -LiteralPath $contentDirectory)) {
    throw "RCCService content folder was not found at: $contentDirectory"
}

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or
    -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "Install Node.js LTS first, then reopen PowerShell and run this script again."
}

Write-Host "Installing the PC game-host dependencies..." -ForegroundColor Cyan
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

Write-Host "Building the PC game-host service..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw "The game-host TypeScript build failed." }

Write-Host "Starting the Temporia PC RCC host..." -ForegroundColor Green
Write-Host "Keep this PowerShell window open while the PC is hosting games."
npm start
if ($LASTEXITCODE -ne 0) { throw "The PC game-host process exited with an error." }
