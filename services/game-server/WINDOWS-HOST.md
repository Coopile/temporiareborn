# Run the Temporia RCC host on your Windows PC

The website backend stays on Render. The Windows PC runs the existing `services/game-server` Node manager and starts the local `services/RCCService/RCCService.exe` processes when Render asks it to create a game or render a thumbnail.

## 1. Prepare the PC

1. Clone or pull the `Coopile/temporiareborn` repository on the Windows PC.
2. Install a supported Node.js LTS release.
3. Open PowerShell in `services/game-server`.
4. Copy `config.windows.example.json` to `config.json`.
5. Edit `config.json`:
   - `authorization`: exactly the same secret value as the Render backend's `GameServerAuthorization`.
   - `baseUrl`: `https://api.temporia.fun`.
   - `rcc`: absolute path to the `services/RCCService` folder in your clone. Keep the trailing backslash.
   - `content`: absolute path to `services/RCCService/content`. Keep the trailing backslash.
   - `dockerDisabled`: keep this set to `true` so the Windows manager launches `RCCService.exe` directly.
   - `websiteBotAuth`: exactly the same secret value as the Render backend's `BotAuthorization`.

Do not commit `config.json` or paste either secret into chat. The repository ignores this local config file.

## 2. Run the PC host

From PowerShell in `services/game-server`, run:

```powershell
.\start-windows.ps1
```

The script builds the TypeScript service and starts it. The default local ports are:

- `3189`: authenticated game-server management API.
- `3040`: authenticated rendering WebSocket.

Keep this PowerShell window open while you want games and RCC rendering online.

## 3. Create the two Cloudflare Tunnel hostnames

Use two hostnames under your existing domain. These are subdomains; they do not require buying another domain.

| Public hostname | Local service |
|---|---|
| `rcc.temporia.fun` | `http://localhost:3189` |
| `render.temporia.fun` | `http://localhost:3040` |

Cloudflare Tunnel must support WebSocket connections for `render.temporia.fun`. The website backend connects to it over `wss://render.temporia.fun`.

Keep both services behind Cloudflare Tunnel. Do not expose the management port directly to the public internet.

## 4. Configure Render

On the backend Render service, set:

- `GameServerAuthorization`: the same value used for `authorization` in the PC's `config.json`.
- `BotAuthorization`: the same value used for `websiteBotAuth` in the PC's `config.json`.
- `Render__BaseUrl`: `wss://render.temporia.fun`.

The backend uses `GameServerAuthorization` for the rendering WebSocket authentication key.

## 5. Configure the game-server host list

Edit `services/Roblox/Roblox.Website/game-servers.json` and replace its empty list with the management tunnel and your public game address:

```json
{
  "GameServers": [
    {
      "domain": "YOUR_PUBLIC_GAME_HOST_OR_IP",
      "ip": "rcc.temporia.fun:443",
      "maxServerCount": 5
    }
  ]
}
```

- `ip` is the HTTPS management tunnel. Keep the port as `443`.
- `domain` is the address the player client uses to reach the actual game process. It must resolve directly to your PC's public IP or another public game-network endpoint. Do not use the proxied RCC management hostname for this field.

The game server uses ports `53640` through `53649`. Forward those ports on your router to the Windows PC and allow the game's required TCP/UDP traffic through Windows Firewall. A Cloudflare HTTP tunnel for the management API does not automatically tunnel the game's raw network traffic.

After editing `game-servers.json`, deploy the backend again on Render. Keep the PC host running before testing Play.

## Notes

- The checked-in `game-servers.json` starts empty intentionally. Render will not attempt to launch RCC locally or assume that `127.0.0.1` is the PC.
- If the PC is shut down, sleeps, loses internet, or the host process exits, game starts and rendering will be unavailable until it is running again.
- The website backend and frontend remain hosted on Render. Only the RCC/game-server worker runs on the PC.
