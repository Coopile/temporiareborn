# Temporia 2016 Render Port — Phase 1

This is a separate staging project, not a replacement for the live Temporia app. It recreates the main 2016-era page structure in a Render-compatible Node.js application and includes selected CSS from the supplied website archive for reference.

## What works in this phase
- Native Node/Express app suitable for Render Linux services.
- 2016-inspired home, games, catalog, login, signup, and profile page shells.
- `/health` and `/health/db` diagnostics.
- Read-only check for the existing Neon `temporia_state` row. It does not create, update, or overwrite existing user data.
- Uses `DATABASE_URL` provided by Render.

## Important limits
- This is a migration foundation, not a complete port of the ASP.NET application.
- Login/signup forms are currently UI only; authentication must be connected to the existing Temporia user/session model before use.
- No database writes or schema migrations are performed.
- Keep the current Render service and Neon database untouched while testing this on a separate staging service.

## Local run
1. Install Node.js 20 or newer.
2. Open this folder in a terminal.
3. Run `npm install` then `npm start`.
4. Open `http://localhost:3000`.

## Render staging deploy
Create a new Web Service from a separate GitHub repository containing this folder. Use build command `npm install`, start command `npm start`, and add `DATABASE_URL` as a secret environment variable. Do not replace the production service until auth, data compatibility, uploads, and core pages are tested.
