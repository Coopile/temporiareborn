#!/usr/bin/env bash
set -Eeuo pipefail

cd /opt/temporia/RCCService

PORT="${RCC_PORT:-64989}"
if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "Invalid RCC_PORT: $PORT" >&2
  exit 2
fi

if [[ ! -s ./RCCService.exe ]]; then
  echo "RCCService.exe is missing from /opt/temporia/RCCService" >&2
  exit 1
fi
if [[ ! -d ./content ]]; then
  echo "RCC content directory is missing" >&2
  exit 1
fi

export WINEPREFIX="${WINEPREFIX:-/opt/temporia-wine}"
export WINEARCH=win32

echo "Initializing isolated 32-bit Wine prefix..."
wineboot --init
 wineserver -w || true

echo "Launching the existing Windows 2016 RCCService on port $PORT."
echo "This is an experimental compatibility test; successful startup does not yet prove SOAP rendering works."

exec xvfb-run -a --server-args="-screen 0 1600x1200x24" \
  wine ./RCCService.exe -console -verbose -port "$PORT"
