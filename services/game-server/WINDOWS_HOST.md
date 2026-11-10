# Run Temporia's RCC game host on a Windows PC

The website backend does not need to launch RCCService inside its Render container. The existing architecture uses the separate `services/game-server` Node service as a controller; that service can launch the local Windows `RCCService.exe` when `dockerDisabled` is `true`.

## 1. Prepare the PC

1. Clone or update the Temporia repository on the Windows PC.
2. Confirm these files exist:
   - `services/RCCService/RCCService.exe`
   - `services/RCCService/content/`
   - `services/game-server/package.json`
3. Install a supported Node.js LTS release and reopen PowerShell.

## 2. Create the local configuration

From the repository, copy `services/game-server/config.example.json` to `services/game-server/config.json`. The `config.json` file is intentionally ignored by Git.

Edit the local file:

- `authorization`: use the existing Render `GameServerAuthorization` value.
- `websiteBotAuth`: use the existing Render `BotAuthorization` value.
- `baseUrl`: keep `https://api.temporia.fun`.
- `rcc`: absolute path to the folder containing `RCCService.exe`, including the trailing slash.
- `content`: absolute path to the RCCService `content` folder.
- `dockerDisabled`: must be `true` on this Windows PC.
- `port`: the private HTTP control port. The example uses `3188`.

Do not put either authorization value in this repository, a screenshot, or a chat message.

## 3. Start the host

In PowerShell:

```powershell
cd C:\Temporia\temporiareborn\services\game-server
.\start-windows-host.ps1
```

The script validates the paths and local config, installs npm dependencies, builds the TypeScript service, and starts it. Keep the PowerShell window open. A successful start should report that Express is listening on the configured control port.

## 4. Connect Render to the PC host

The PC host needs three separate network paths:

- **Game-server control (HTTP):** the `ip` field in `game-servers.json` should use a secure hostname that forwards to the PC's local control port (example: `3188`). Configure a named Cloudflare Tunnel route to `http://localhost:3188`. The backend calls this as HTTPS on port 443.
- **Rendering (WebSocket):** add the Render environment variable `Render__BaseUrl` with a secure WebSocket URL (for example, `wss://your-render-tunnel-hostname`) that forwards to the PC's local WebSocket port `3040`. This is a separate tunnel hostname/route from the HTTP control service. The WebSocket authenticates using the same `GameServerAuthorization` value as the PC host's `authorization`.
- **Game traffic:** the `domain` field is the public hostname or public IP that clients can use to reach the actual game network ports.

The checked-in `services/Roblox/Roblox.Website/game-servers.example.json` shows the expected control/game address shape. The production `game-servers.json` must contain your real control hostname and public game endpoint before the backend can discover the PC host.

**Important:** the HTTP and WebSocket tunnel routes do not automatically expose the game network ports. The current backend allocates game ports 53640–53649. Those client game ports must be reachable from players through your network/router and Windows firewall. Check the exact protocol requirements for the client/network build before choosing TCP or UDP forwarding. If your ISP uses CGNAT, ordinary router port-forwarding may not be possible; you would need a network host/tunnel that supports the required game traffic.

Do not expose the PC's RCC SOAP port or the Node control port directly to the public internet. The Node control API checks the shared authorization header; keep the tunnel configuration private and use HTTPS/WSS from Render.

## 5. Deploy the backend configuration

After the PC host is reachable:

1. Add the real control hostname and public game endpoint to `services/Roblox/Roblox.Website/game-servers.json`.
2. Set Render's `Render__BaseUrl` environment variable to the PC rendering WebSocket URL (for example, `wss://your-render-tunnel-hostname`). The double underscore maps to the .NET `Render:BaseUrl` configuration key.
3. Ensure the Render `GameServerAuthorization` environment variable is the same one in the PC's local `config.json`.
4. Commit the backend game-host configuration and deploy the backend on Render.

No frontend change is required just to register the game host.

## Troubleshooting

- `RCCService.exe was not found`: correct the `rcc` folder path.
- `content folder was not found`: correct the `content` path.
- Render reports no PC game host: verify the Node service is running, the tunnel routes to port 3188, the `ip` entry uses the tunnel hostname and port 443, and the authorization value matches Render.
- Players cannot connect after a server starts: check that the public `domain` is correct and that the game network ports are reachable; the HTTP control tunnel alone is not enough.
