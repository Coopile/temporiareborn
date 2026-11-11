# Run Temporia RCCService and the PC host on Windows

The website backend stays on Render at `https://www.temporia.fun`. Your Windows PC runs two separate processes:

1. `RCCService.exe`, which you start manually in its own PowerShell window.
2. The `services/game-server` Node manager, which talks to the already-running RCCService on localhost. The Node manager does not start or stop RCCService on Windows.

## 1. Prepare the PC

1. Update your local `temporiareborn` folder from the repository.
2. Install a supported Node.js LTS release.
3. Confirm these files exist:
   - `services/RCCService/RCCService.exe`
   - `services/RCCService/content/`
   - `services/game-server/package.json`
   - `services/game-server/start-windows.ps1`

## 2. Set up services/game-server/config.json

In PowerShell:

```powershell
$Repo = 'C:\\PATH\\TO\\temporiareborn'
Set-Location -LiteralPath "$Repo\\services\\game-server"
Copy-Item .\\config.windows.example.json .\\config.json
notepad .\\config.json
```

Set the following values in `config.json`:

- `authorization`: exactly the same secret value as Render's `GameServerAuthorization`.
- `websiteBotAuth`: exactly the same secret value as Render's `BotAuthorization`.
- `baseUrl`: `https://api.temporia.fun` (the RCC worker must download `/Asset` content from the .NET API; `www.temporia.fun` is the website frontend).
- `rccPort`: `64990`.
- `port`: `3189`.
- `thumbnailWebsocketPort`: `3040`.
- `rcc`: full path to your `services/RCCService/` directory.
- `content`: full path to your `services/RCCService/content/` directory.
- `dockerDisabled`: `true`.

Do not commit `config.json` or share either secret.

## 3. Start RCCService manually

Open a **first** PowerShell window. Use your actual repository path:

```powershell
$Repo = 'C:\\PATH\\TO\\temporiareborn'
$RccDirectory = Join-Path $Repo 'services\\RCCService'
Set-Location -LiteralPath $RccDirectory
.\\RCCService.exe -console -port 64990
```

Keep this window open. RCCService must remain running on port `64990`.

In a **second** PowerShell window, verify the port is listening:

```powershell
Test-NetConnection 127.0.0.1 -Port 64990
```

Look for `TcpTestSucceeded : True`.

## 4. Start the Temporia PC manager

In the second PowerShell window:

```powershell
$Repo = 'C:\\PATH\\TO\\temporiareborn'
Set-Location -LiteralPath "$Repo\\services\\game-server"
.\\start-windows.ps1
```

This builds and starts the Node manager. It checks that RCCService is already listening on `127.0.0.1:64990` and fails clearly if it is not. On Windows it will not spawn or terminate RCCService.

The local ports are:

- `3189`: loopback-only asset proxy and local manager API. Do not expose it publicly.
- `3040`: rendering WebSocket; this is the only port exposed through Cloudflare Tunnel.
- `64990`: local RCCService SOAP endpoint; keep it private.

Keep both PowerShell windows open.

## 5. Expose only the rendering WebSocket through Cloudflare Tunnel

Use the existing hostname:

| Public hostname | Local service |
|---|---|
| `render.temporia.fun` | `http://127.0.0.1:3040` |

Enable WebSocket support. The backend connects using `wss://render.temporia.fun`.

Do **not** create public tunnels for ports `3189` or `64990`. RCC accesses the local asset proxy on port `3189`; only the PC's rendering WebSocket is public.

## 6. Configure Render

On the backend Render service, set:

- `GameServerAuthorization`: same value as `authorization` in the PC's `config.json`.
- `BotAuthorization`: same value as `websiteBotAuth` in the PC's `config.json`.
- `Render__BaseUrl`: `wss://render.temporia.fun`.

The backend uses `GameServerAuthorization` for the rendering WebSocket key.

## 7. Rendering-only scope

This setup is for avatar and asset rendering. Do not configure a public game-server endpoint or expose the manager API for this workflow.

## Troubleshooting

- **RCCService port test fails:** check that the first PowerShell window is still running `RCCService.exe -console -port 64990`.
- **The PC manager says RCCService is not responding:** confirm `rccPort` is exactly `64990` and the port test succeeds.
- **Node manager cannot start:** check Node.js, npm, then the output of `npm run build`.
- **Render cannot connect:** verify the `render.temporia.fun` Cloudflare route, `Render__BaseUrl`, and matching authorization values.
- **Asset requests fail:** confirm local `config.json` uses `https://api.temporia.fun` and `websiteBotAuth` matches the backend's `BotAuthorization`.

The website and API remain hosted on Render. The Windows PC runs the RCC process and the separate local rendering manager.
