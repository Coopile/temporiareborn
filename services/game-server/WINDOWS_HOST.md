# Windows RCC host setup

This older guide is kept for existing bookmarks. Follow the canonical [Windows RCC host guide](WINDOWS-HOST.md) instead; it matches the current scripts and ports.

Use these current files:

- Local configuration template: `config.windows.example.json`
- Startup script: `start-windows.ps1`
- HTTP game-server control port: `3189`
- Rendering WebSocket port: `3040`

The website backend runs on Render. The separate Windows PC service in `services/game-server` launches local `RCCService.exe` processes when game or rendering work is requested. Do not start the legacy `start-windows-host.ps1` workflow with the old `3188` configuration; that script now forwards to the canonical startup script.
