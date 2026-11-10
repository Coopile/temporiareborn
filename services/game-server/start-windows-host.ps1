$ErrorActionPreference = "Stop"

# Backwards-compatible entry point. Keep all validation and startup logic in
# start-windows.ps1 so both launcher names use the same Windows configuration.
$canonicalScript = Join-Path $PSScriptRoot "start-windows.ps1"
if (-not (Test-Path -LiteralPath $canonicalScript -PathType Leaf)) {
    throw "The canonical Windows RCC host script was not found: $canonicalScript"
}

& $canonicalScript
