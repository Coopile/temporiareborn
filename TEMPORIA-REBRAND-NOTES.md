# Temporia-branded Economy Simulator source

This archive is a branded working copy of the uploaded Economy-Simulator source.

## Branding changes
- Added a green Temporia header and text wordmark to the 2016 website frontend.
- Added Temporia green accent colors for links, primary buttons and focus states.
- Updated key website page titles and visible headings to Temporia.
- Replaced the old footer trademark paragraph with an independent-project disclaimer.
- Rebranded the admin header, navigation return links, sidebar and primary accent colors.
- Updated the compiled admin bundle styles/text as well as the Svelte source, so the current checked-in admin bundle shows the branding before a rebuild.
- Added a Temporia SVG favicon and updated the admin PNG favicon.
- Replaced credential-looking values in the local appsettings.json with placeholders. Configure real secrets through environment variables before running.

## Important limitations
This is a visual rebrand only. It does NOT complete the .NET upgrade, Neon migration, Redis setup, Linux path conversion, asset-storage migration, or game/RCC rendering integration. The source remains dependent on its original backend and service architecture. Do not point it at the live Temporia database.

## Rebuild frontend/admin assets
- Website frontend: run `npm install` and `npm run build` inside `services/2016-roblox-main` after creating its `config.json` from `config.example.json` and setting the API addresses.
- Admin: run `npm install` and `npm run build` inside `services/admin` to regenerate the bundled admin assets from the Svelte source.

## Secrets
The checked-in appsettings file contains placeholders such as `SET_IN_RENDER_ENVIRONMENT`. Set equivalent ASP.NET Core environment variables before running, for example `Postgres`, `Redis`, `Authorization`, `AssetValidation__Authorization`, `Render__Authorization`, and `Jwt__Sessions`. Use newly generated secrets; do not reuse credentials from the original archive.

The original LICENSE and LICENSE.TXT files are retained. Review them before redistributing the source.


## Login mode
The frontend example config sets `requireLoginThroughCookie` to `false`, so its login UI uses username/password rather than asking visitors for a Roblox browser cookie. The actual signup/login endpoints still depend on the included backend and its database being configured and running.
