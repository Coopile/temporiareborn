# Temporia + RCCService2018 bridge

This adds a SOAP client for native RCCService2018 and submits the bundled 2018 `Thumbnail` job format (`Type: Avatar`) rather than trying to run a custom Lua thumbnail script. Rendering still requires Windows, the bundled RCC content, and a reachable character-appearance endpoint.

## Windows setup

1. Run Temporia with Node.js 18+ as usual.
2. In a separate terminal, start `RCCService2018_start.bat` (or run `RCCService.exe -console -verbose` from its own directory).
3. Keep RCC bound to localhost. Do not expose its SOAP port to the public internet.
4. The bridge uses Temporia's `/api/rcc/character?userId=...` XML appearance endpoint. Keep `RCC_PUBLIC_BASE_URL` set to a URL RCC can reach (default `http://127.0.0.1:3000`). Uploaded clothing image URLs must be reachable by the RCC process.
5. Set `RCC_SERVICE_URL=http://127.0.0.1:64989` if your RCC port differs, then restart Temporia.

PowerShell example (in the Temporia folder):

```powershell
$env:RCC_SERVICE_URL = 'http://127.0.0.1:64989'
$env:RCC_PUBLIC_BASE_URL = 'http://127.0.0.1:3000'
node server.js
```

The `/api/rcc/character` and `/uploads/` endpoints are included in Temporia. The base URL must be reachable from the RCC process; `127.0.0.1` works when both processes run on the same Windows machine.

## Endpoints

- `GET /api/rcc/status` — uses RCC SOAP `GetVersion` as its required reachability probe and checks `GetStatus` on a best-effort basis.
- `GET /api/rcc/render-me.png` — requires a logged-in Temporia account and asks RCC to render that account's numeric ID.

The render endpoint can fail until all of the following are true: RCCService2018 starts successfully, its SOAP interface is reachable, graphics/DirectX acceleration works, and the configured avatar base URL provides the legacy endpoints/assets RCC expects. The interactive editor uses the legacy R6 OBJ mesh renderer; it remains available when RCC is offline or thumbnail jobs fail. When RCC fails, Temporia writes the specific RCC error to the Node console and the `/api/rcc/*` response includes an error message for diagnosis.

## Safety and compatibility notes

- This RCC build is Windows-native and may require legacy DirectX components / hardware acceleration.
- The included executable is not source code; it is a prebuilt native service plus its content bundle.
- This bridge does not patch the binary's embedded domain or keys. Keep the service local and review the package's original `AppSettings.xml` before running it.
- RCCService2018 is old software. Do not run it with elevated privileges unless required, do not expose its port publicly, and do not send secrets through its SOAP interface.


## 2016 frontend source note

The supplied `2016-roblox-main` archive contains legacy React website components and thumbnail API callers. It does not include the separate backend thumbnail service, so those components are not an RCC renderer by themselves. Temporia keeps its existing UI and uses the RCCService2018 native Thumbnail job pipeline for generated avatar PNGs.
