# Temporia

## Run it (Windows, cmd)
1. Node.js LTS (nodejs.org). `node -v` should say 18 or newer.
2. Run `npm start` (or `node server.js`).
3. Open http://localhost:3000; admin panel: http://localhost:3000/admin; health check: http://localhost:3000/healthz.

### Render deployment
Set the Web Service Start Command to `npm start` and Health Check Path to `/healthz`. Configure private secrets as Render environment variables (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_BASE_URL`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`). The repo config no longer embeds private tokens. This codebase stores state in `data/db.json` and uploads under `data/`; it does **not** use Supabase. Set `TEMPORIA_DATA_DIR` to a persistent disk mount (for example `/var/data` if you attach a Render disk) or redeploys can lose data. Check Render deploy/runtime logs if the health check still returns 502; that cannot be diagnosed fully from a local ZIP.

Update an existing install by extracting this zip over your folder. It deliberately excludes `data/` so user and item records are not overwritten; the included `config.json` has private credential fields blanked and should use Render environment variables for secrets. Keep a backup of your existing configuration before replacing files. Old databases are upgraded automatically.

## URLs
`/user/12` profile by user ID  -  `/item/7` item page  -  `/search?q=12` (people are searchable by name or ID)
`/catalog` `/games` `/donate` `/events` `/avatar` `/inventory` `/friends` `/followers` `/following` ... Unknown pages show the 404 page. Item pages include limited/private resale listings and recorded sale-price history for Limited items, plus Recommendations and Commentary tabs.

## Avatars (public/avatar.js)
WebGL avatar renderer using the six-part legacy R6 model mesh (`public/avatar-model/BaseChar.obj`) and diffuse atlas
(`public/avatar-model/Rig1_diff.png`). Body-part colors are live tints, so the color picker updates the model. Classic
Shirt and Pants items must have a separate uploaded clothing texture/template; they are mapped using the official
585x559 R6 shirt/pants UV layout. Catalog thumbnail images are not stretched over classic clothing. T-shirts are
applied as a torso-front decal. If the model files cannot be loaded, the previous box rig is kept as a fallback.
The existing website theme and page layout are unchanged.
Making an accessory (Admin > Items & Accessories):
- thumbnail image + the mesh as an `.obj` (optional texture image, or a flat colour)
- the mesh is auto-centred and auto-scaled; hats sit on top of the head. Use **Placement** on the item for live
  offset / scale / rotation tuning.
- `samples/top_hat.obj` is a small example mesh; `samples/clothing_template_guide.png` shows the clothing layout.


## R6 avatar rendering and classic clothing

The renderer loads the supplied Roblox Studio R6 mesh from `public/avatar-model/BaseChar.obj` and its diffuse atlas from `public/avatar-model/Rig1_diff.png`. Skin-tone changes are applied live to the six R6 body parts. The editor uses a fixed three-quarter R6 view similar to `samples/r6-pose-reference.webp`; that sample is only a visual reference, not the live character.

Classic `Shirt` and `Pants` uploads must use the original **585 × 559 Roblox clothing template layout**. In **Admin → Items & Accessories**, the main image is the catalog thumbnail; upload the actual template in the optional texture/template field. If the main image itself is 585 × 559, it is also accepted as the template. The public **Develop** flow has the same separate template field. Shirt templates are applied only to the torso and arms; pants templates are applied only to the torso and legs. Upload a transparent official-format template, not a cropped preview thumbnail. Invalid-size templates are rejected, and catalog thumbnails are never stretched over an avatar. `T-Shirt` continues to be applied as a front-torso graphic.

For a face, choose type **Face** in Admin and upload a square PNG decal; a transparent background is recommended. The main image is used as the decal automatically unless a separate face decal is supplied in the texture field. After the item is available to a user, purchase/award it and equip it under **Avatar → Body → Face**. The WebGL preview composites the face on the actual head UV tile, preserves transparent pixels and RGB colours, and keeps skin tone visible behind transparent areas. The RCC appearance XML also includes the equipped face decal for native thumbnail jobs.

## Promo codes (Admin > Promo Codes)
Reward: Temps, Tix or an item. Optional max uses and a time limit in seconds/minutes/hours/days (counted from creation).
Each person can redeem a code once.

## Other admin tools
Give Temps / Tix / items (by username or user ID), Checkmarks (people with 100+ followers get one automatically),
Games page entries, account bans, IP bans, moderation, activity log. IP bans support IPv4 and IPv6, permanent or timed bans, reason/audit logging, and unban controls. Only full Administrators can manage IP bans; the server checks them on incoming requests. On hosted deployments with a `PORT` environment variable, Temporia trusts the platform proxy `X-Forwarded-For` client IP; direct/local runs use the socket address unless `trustProxy` is enabled in config.

## config.json
`admins` accepts usernames or emails, `emailWhitelist` limits sign-ups (empty = anyone), `host` / `port`.
Before going public: HTTPS, `"secureCookies": true`, back up `data/`.


## RCCService2018 (optional Windows native renderer)

This update adds a SOAP bridge and bundles the RCCService2018 runtime files under `RCCService2018/`.
See `rcc/README.md` for setup, limitations, and the `RCC_AVATAR_BASE_URL` requirement.
Start the native service with `RCCService2018_start.bat`; start Temporia separately as usual.
The legacy OBJ-based WebGL avatar editor remains interactive for live colors, clothing and accessories. RCC output still requires a compatible legacy avatar/content API and a working graphics runtime.


## RCCService2018 avatar renders (Windows only)

The site now tries the native RCCService2018 renderer for profile and home-page avatar thumbnails when the service is reachable. It falls back to the built-in WebGL renderer if RCC is offline or a render fails.

1. Start `RCCService2018_start.bat` in a compatible Windows environment. Keep its SOAP port bound to localhost.
2. Start Temporia with `start.bat`.
3. Open `/api/rcc/status` to confirm RCC answers `GetVersion` and `GetStatus`.
4. Set `RCC_PUBLIC_BASE_URL` if RCC cannot reach Temporia at `http://127.0.0.1:3000`.

The CharacterAppearance endpoint exports body colors and classic Shirt/Pants/T-Shirt instances from Temporia data. OBJ accessory files are not automatically converted into native Roblox mesh instances; they continue to render in the WebGL fallback until converted to supported Roblox assets. Actual RCC rendering must be tested on the target Windows machine because this build environment cannot execute the Windows RCC binary.


## RCCService2018 thumbnail rendering

The avatar editor and profile thumbnails try the native RCCService2018 thumbnail endpoint when the service is reachable, then fall back to the built-in WebGL renderer if it fails. Start `RCCService2018_start.bat` before testing. RCC failures are logged in the Node console with the operation and failure message. Check `http://127.0.0.1:3000/api/rcc/status` for service reachability; a reachable service does not by itself prove that a render job succeeds.


## Legacy R6 model rendering

Uses `public/avatar-model/BaseChar.obj` and `public/avatar-model/Rig1_diff.png`; body colors tint the atlas live, and classic shirts/pants use separate 585x559 clothing-template textures rather than catalog thumbnails.


## R6 gear pose and Package body replacements

Gear items with an OBJ mesh render at the raised right hand and activate an R6-style raised-arm pose. The camera backs out slightly while Gear is equipped so longer tools remain visible.

Admin **Package** items now require an `.obj` model. To replace individual parts, export the model as OBJ groups named `Head`, `Torso`, `LeftArm`, `RightArm`, `LeftLeg`, and/or `RightLeg`; aliases `Rig1` (right leg), `Rig2` (left leg), `Rig3` (right arm), `Rig4` (left arm), `Rig5` (torso), and `Rig6` (head) also work. Each named group is normalized to that R6 part's location and dimensions, and classic 585×559 shirt/pants UVs are projected onto the named limbs/torso. Any parts not present in the package keep the normal avatar mesh. If the OBJ has no recognized body-part group names, it is treated as one complete replacement body model; in that mode, the model's own texture/UVs should contain the appearance you want because the generic single mesh cannot reliably receive classic per-part clothing UVs. After you own a grouped Package, open **Avatar → Body → Head / Torso / Left Arms / Right Arms / Left Legs / Right Legs** to see the individual parts found in your owned packages. Use **Wear** on a part to replace only that slot; other body parts stay as they are. The Wearing chips let you remove a selected part independently. Wearing a Package from the **Packages** category equips the complete package instead. If a package is a single ungrouped mesh, its shape cannot be split into independently wearable parts; equipping an individual part from another grouped package switches back to the R6 rig so the chosen part can replace its slot.


## Advanced skin colors, community features and Limited U

- **Avatar > Body > Skin Tone:** choose **Apply color to** to target all body parts or an individual head, torso, arm or leg. The **Advanced** palette includes additional skin tones and extra color families; WebGL renders the selected hex color directly. The legacy RCC `BodyColors` format only supports BrickColor IDs, so native RCC thumbnails approximate unsupported custom colors to the nearest mapped legacy color.
- **Profiles:** go to Settings to update your username and description. Username duplicates and inappropriate text are checked on the server as well as while typing.
- **Chat:** signed-in members share the site chat. It has message length limits, rate limiting, immediate client warnings and matching server-side moderation.
- **User items:** Develop lets signed-in users submit clothing, square face decals and OBJ-backed 3D items for review. User submissions stay pending until an admin approves them. Shirt/Pants use the 585×559 classic template; Faces retain their image thumbnail; other renderable item types use a viewport preview.
- **Transactions:** purchases and creator sales are recorded and shown under `/money` → Transaction History.
- **Limited U:** Admin → Items & Accessories has a **Limited U item** checkbox and a toggle on existing catalog items. The supplied badge appears over the bottom-left of the catalog/item preview.
- **CAPTCHA:** sign-up uses a short-lived, one-use math challenge. The profanity filter is rules-based with normalization for leetspeak, punctuation, repeated letters, and common confusable characters. It is not AI and cannot guarantee detection of every possible phrase, so review user uploads.

## Discord OAuth sign-in (requires your own Discord application)

Discord login is implemented as a real OAuth2 flow, but it remains disabled until the site owner supplies private Discord credentials. Start Temporia once to generate `config.json`, then fill in its `discord` section:

```json
"discord": {
  "clientId": "YOUR_DISCORD_APPLICATION_CLIENT_ID",
  "clientSecret": "YOUR_DISCORD_APPLICATION_CLIENT_SECRET",
  "redirectUri": "http://localhost:3000/auth/discord/callback",
  "guildId": "YOUR_TEMPORIA_DISCORD_SERVER_ID",
  "botToken": "YOUR_PRIVATE_BOT_TOKEN",
  "inviteUrl": "https://discord.gg/YOUR_INVITE_CODE"
}
```

In the Discord Developer Portal, add the exact callback URL under OAuth2 redirects. The flow requests `identify` and `guilds.join`; the bot must already be a member of the configured guild and must be allowed to add members. A successful Discord authorization attempts to join the user to that guild. New Discord-authenticated users then complete the Temporia signup form and CAPTCHA; already-linked users are signed in. Existing logged-in users can link Discord from Settings.

**Never share or commit the client secret or bot token.** For a public deployment use environment variables (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `DISCORD_GUILD_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_INVITE_URL`) and HTTPS. Do not expect the Discord button to authorize users until these server-owned settings are configured.

## UGC item creation and moderation

Develop now accepts classic Shirt/Pants templates (585×559), T-Shirt graphics, Face decals with a required thumbnail, and OBJ-backed 3D items such as accessories, Gear and Packages. All items are submitted to the moderation queue before they can be sold. The text filter reports likely profanity, slurs, threats and sexual terms while editing, with server-side checks repeated at submission. It is a rule-based filter, not an infallible AI moderation service, so admins should continue reviewing uploads.


## New profile, package, and badge behavior

- The email address `ryanscreationz@gmail.com` follows all existing non-banned accounts when a new account is created with that email. This is an explicit account-specific onboarding rule.
- Changing a username in Settings costs 1,000 R$ from the account's `balance`; the server records the charge in `/money` transaction history. If an account has less than 1,000 R$, the server rejects the rename. Description edits are free.
- Package OBJ files are rendered over a fallback R6 avatar so a malformed or incomplete package mesh cannot blank the whole character. Named OBJ groups (`Head`, `Torso`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`; `Rig1`–`Rig6` aliases) can replace individual parts. Character-shaped, ungrouped OBJ assets are split into approximate R6 regions for individual Body-part choices. Correctly named groups produce the best result.
- The Administrator badge is automatic for accounts with the admin role. The Bloxxer badge is earned at 250 combat kills and can also be granted in Admin > Badge Giver. Custom combat games should report kills server-to-server using `POST /api/game/combat/kill` with `x-combat-game-key`. Configure `combatGameSecret` in `config.json` or `TEMPORIA_COMBAT_GAME_SECRET` in the server environment; never expose this secret in browser JavaScript.

### Latest local testing fixes
- Added the classic green **LIMITED** item banner used for catalog/detail badges.
- Updated the browser cache key so localhost loads the patched avatar renderer.
- Package body-part meshes now render over a retained R6 fallback body, and invalid OBJ coordinates are ignored to reduce invisible-avatar failures from malformed uploads.


## Staff panel, email verification, friend requests, and maintenance

- Staff roles are assigned from `config.js`: `admins`, `ecoManagers`, and `assetModerators` accept usernames or emails. This ZIP lists `ryanscreationz@gmail.com` under `admins`, so no Render environment variable is required for the owner. `TEMPORIA_ADMINS` remains an optional compatibility override. The first public sign-up is **not** automatically an Administrator, and numeric UID/account ID never grants Administrator access. On startup, an old UID 1 account promoted automatically by an older version is demoted unless its username or email matches an explicit admin allowlist entry.
- Admin Panel access requires both an authorized staff role (`admin`, `eco_manager`, or `asset_moderator`) and a verified email address. Email verification uses the Resend email API: set `RESEND_API_KEY`, `EMAIL_FROM` (a sender address verified with Resend), and `APP_BASE_URL` (your public HTTPS site URL). On Render, `RENDER_EXTERNAL_URL` can be used as the base URL when no `APP_BASE_URL` is set.
- Visit `/admin-login` for the separate staff login page. Email verification links open `/verify-email`. Configure the mail service before using email verification on a public deployment. Local development prints verification links to the server console when mail credentials are absent; production does not expose those tokens in responses or logs.
- Maintenance mode is on the full Administrator dashboard and pauses new sign-ups. It does not disable login or existing users. Only the `admin` role can toggle it.
- Eco Manager can upload official catalog items and moderate user-submitted assets. Asset Moderator can moderate user-submitted assets only. Server API checks enforce these limits independent of the UI.
- User profiles support friend requests (send, accept, decline, cancel, and unfriend). Friend requests are separate from the older Follow feature.
- Develop accepts only Shirts, Pants, and T-Shirts. Classic Shirt/Pants templates must be transparent 585×559 PNG or WebP files; use the separate preview field for a catalog thumbnail. JPEG templates are rejected because their opaque background commonly creates solid blocks when worn.
- Usernames are 3–20 letters, numbers or underscores, with at most one single internal space.

### Recommended Render environment variables

`TEMPORIA_ADMINS=anothertrustedusername,anotheradmin@example.com` (optional compatibility override; staff lists in `config.js` work without it)
`RESEND_API_KEY=...`
`EMAIL_FROM=Temporia <verified-sender@example.com>`
`APP_BASE_URL=https://your-site.onrender.com`

Keep all secrets in the host's environment settings, not in source files or public repositories. If using `config.json`, add the admin usernames/emails to its `admins` array and keep the file private.


## Configuring staff, email, and Discord (`config.js`)

`config.js` is the staff-role source of truth and is loaded at server startup. Add account **usernames or email addresses** (case-insensitive) to the role arrays. The owner email is included in `admins` in this ZIP; no Render admin environment variable is required. The first configured role that matches wins, with `admins` taking priority over `ecoManagers`, then `assetModerators`.

```js
admins: ['ryanscreationz@gmail.com', 'another-admin@example.com'],
ecoManagers: ['eco.username', 'eco@example.com'],
assetModerators: ['moderator.username', 'moderator@example.com'],
```

Keep the actual keys and sections in the existing `module.exports` object; do not paste this snippet over the whole file. `admins` gets the full Administrator role, `ecoManagers` gets the restricted Eco Manager role, and `assetModerators` gets the restricted Asset Moderator role. Existing accounts are assigned their configured role on startup; new matching accounts receive that role during sign-up. Removing a person from a config list removes the role previously assigned by config on the next restart. UID/account ID never grants a role.

The sidebar button appears for configured staff roles as soon as the server returns the account role. **Opening the Admin Panel still requires a verified email**, as requested. The role list is not a substitute for email verification.

1. Open `config.js` in the project root. Staff lists can be edited there without setting `TEMPORIA_ADMINS` in Render.
2. For email verification, fill `email.resendApiKey` with a Resend API key and `email.from` with a sender address/domain verified in Resend. Keep `email.appBaseUrl` set to `https://www.temporia.fun`.
3. For Discord verification, fill `discord.clientId`, `discord.clientSecret`, `discord.guildId`, and `discord.botToken` with values from your Discord Developer Portal/server. Set `discord.redirectUri` to exactly `https://www.temporia.fun/auth/discord/callback` and add the same URL to OAuth2 > Redirects in Discord Developer Portal. The Discord app needs the `identify` and `guilds.join` OAuth scopes, and the bot must already be in the target Discord server.
4. Redeploy/restart Temporia after edits so the config is re-read.

**Security:** Never put real API keys, client secrets, or bot tokens in a public GitHub repository. For public repos, use Render environment variables instead. Environment variable names are `RESEND_API_KEY`, `EMAIL_FROM`, `APP_BASE_URL`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `DISCORD_GUILD_ID`, `DISCORD_BOT_TOKEN`, and `DISCORD_INVITE_URL`.

The Discord `/api/discord/status` endpoint reports whether all required Discord configuration fields are present; it does not prove those credentials are valid. For failed joins, check the server log entry `[Discord guild join]` for the Discord API status.


## Present items and limited-time items

The admin Items & Accessories upload form now includes an `Is a present?` selector, an output item ID, and an optional duration (hours/minutes/seconds). Create and approve the reward item first, then create the present and set its reward ID. Each signed-in account can open each present once; opening grants the reward to inventory. Timer expiration is enforced by the server purchase/open routes, not just the page display.

This package is a code patch; run the checks in `TESTING-TEMPORIA-PRESENTS.md` before deploying.
