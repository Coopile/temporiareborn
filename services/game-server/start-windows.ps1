$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$ConfigPath = Join-Path $ProjectRoot "config.json"
$TemplatePath = Join-Path $ProjectRoot "config.windows.example.json"

if (-not (Test-Path $ConfigPath)) {
    Copy-Item $TemplatePath $ConfigPath
    Write-Host "Created config.json from the Windows template." -ForegroundColor Yellow
    Write-Host "Edit config.json and set your RCC path and the two matching Render authorization values, then run this script again."
    exit 1
}

$Config = Get-Content $ConfigPath -Raw | ConvertFrom-Json

foreach ($Name in @("authorization", "baseUrl", "rcc", "content", "websiteBotAuth")) {
    if ([string]::IsNullOrWhiteSpace([string]$Config.$Name) -or [string]$Config.$Name -like "SET_TO_*" -or [string]$Config.$Name -like "C:\\PATH\\TO\\*") {
        throw "config.json is missing a real value for '$Name'."
    }
}

if ($Config.dockerDisabled -ne $true) {
    throw "Set dockerDisabled to true. This Windows PC runs RCCService.exe directly; it must not use the Linux Docker launcher."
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

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js is not installed or is not on PATH."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm is not installed or is not on PATH."
}

Write-Host "Temporia PC RCC host" -ForegroundColor Cyan
Write-Host "Management port: $($Config.port)"
Write-Host "Rendering WebSocket port: $($Config.thumbnailWebsocketPort)"
Write-Host "Using RCCService: $RccExecutable"

if (-not (Test-Path (Join-Path $ProjectRoot "node_modules") -PathType Container)) {
    npm install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }
}

npm run build
if ($LASTEXITCODE -ne 0) { throw "TypeScript build failed with exit code $LASTEXITCODE" }

npm start
if ($LASTEXITCODE -ne 0) { throw "Temporia PC RCC host exited with code $LASTEXITCODE" }
