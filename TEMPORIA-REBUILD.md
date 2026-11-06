# Temporia Reborn — ECSR rebuild

This is a clean Temporia-branded rebuild based on the supplied Economy-Simulator ECSR source snapshot (December 2022). The original ECSR systems remain the functional foundation; the Next.js frontend receives a new Temporia landing page and a green/neon design layer.

## Project layout

- `services/2016-roblox-main`: ECSR Next.js 12 frontend, restyled for Temporia.
- `services/Roblox/Roblox.Website`: ECSR ASP.NET Core 6 website/API and account/session system.
- `services/Roblox/Roblox.*`: ECSR backend libraries and services.
- `services/api`: migrations and public files from the supplied archive. **The archive does not contain the Node API `src/` directory**, so this folder cannot be deployed as a standalone Node API from this source alone. Do not create a Render service for it until its source is recovered or the relevant endpoints are implemented in the .NET backend.
- `Dockerfile.temporia-frontend`: new frontend web service.
- `Dockerfile.ecsr-backend`: new .NET ECSR backend web service.

## Important auth behavior

The ECSR frontend is configured with `requireLoginThroughCookie: false`, so it uses the ECSR username/password auth endpoint. Temporia users must never be asked to paste a Roblox security cookie. The frontend proxies API requests through its same-origin `/api/proxy` route. The `/Auth/*` rewrite keeps the ECSR signup/login Razor pages on the frontend origin so the backend session cookie is first-party.

## Local setup

1. Install Node.js 20 and .NET 6 SDK. PostgreSQL 13+ and Redis are required by the ECSR backend.
2. Create the ECSR database and run the migrations only after the missing Node API migration runner/source has been reviewed. The archive README's `services/api` setup refers to source files not present in this archive.
3. Set `TEMPORIA_BACKEND_URL` to the .NET backend origin when building the frontend. For local development, copy `services/2016-roblox-main/config.example.json` to `config.json`, then run `npm install` and `npm run dev` in that directory.
4. Configure the backend `appsettings.json` with real PostgreSQL, Redis, storage, CDN, and internal authorization values. Never commit real credentials.

## Render deployment outline

Create two new Docker web services from the same repository:

- **temporia-web**: Dockerfile path `Dockerfile.temporia-frontend`, root directory `/`. Set build arg `TEMPORIA_BACKEND_URL` to the new .NET backend URL.
- **temporia-ecsr**: Dockerfile path `Dockerfile.ecsr-backend`, root directory `/`. Attach persistent storage at `/app/data`. Set the backend configuration using Render environment variables / a secure configuration file.

Provision PostgreSQL and Redis and configure the .NET service to use them. Do not point either service at the old broken deployment while testing. Use a separate test database first.

## Rendering boundary

RCCService is intentionally not part of either Docker build or the web service startup. The supplied RCCService binaries are not a Linux web-service dependency. Avatar/game rendering is not claimed to be operational in this rebuild; it must be implemented or hosted as a separate compatible worker later.

## Source limitations to resolve before production

- The supplied ECSR snapshot is dated December 2022 and targets .NET 6 / Next.js 12.
- `services/api/src` is absent from the archive although the original README expects it.
- The ECSR website requires PostgreSQL, Redis, storage directories, authorization secrets, and correct base URLs.
- The ASP.NET Core 6 runtime is end-of-support; this first rebuild preserves source compatibility rather than silently upgrading framework dependencies.
- The backend build has not been executed in this environment; validate it in CI before attaching a public domain.
