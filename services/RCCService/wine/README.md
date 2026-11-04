# Temporia 2016 RCCService — Wine test

This directory adds an **isolated test container** for the Windows RCCService already stored in `services/RCCService`. It does not change the .NET renderer, the game-server Dockerfile, or the production deployment.

## Build from the repository root

```bash
docker build -f services/RCCService/wine/Dockerfile -t temporia-rcc-wine-test services/RCCService
```

## Run locally

```bash
docker run --rm --name temporia-rcc-wine-test -p 64989:64989 temporia-rcc-wine-test
```

The container initializes a private 32-bit Wine prefix, starts Xvfb, and launches the existing `RCCService.exe` with `-console -verbose -port 64989`.

To use a different port:

```bash
docker run --rm -e RCC_PORT=64990 -p 64990:64990 temporia-rcc-wine-test
```

## What counts as a successful test

1. The container builds successfully.
2. RCCService stays running rather than exiting during startup.
3. The configured TCP port becomes reachable from outside the container.
4. A real SOAP render request using Temporia's existing Lua scripts returns a valid image.

A running process or open port alone is **not** proof that avatar rendering works. Check the RCC logs and make an actual SOAP request before connecting this container to the website.

## Important limitations

- This uses Wine to run the existing Windows executable; it is not a native Linux RCC build.
- Compatibility with this particular protected 2016 binary and its bundled graphics/runtime DLLs is unverified.
- The current AppSettings.xml BaseUrl and content paths are preserved. Do not hex-patch the executable just to make the container start.
- Do not point the production API at this service until the SOAP render test succeeds.
- A free hosting tier may sleep, restart, or restrict long-running processes; this container does not guarantee free 24/7 hosting.
