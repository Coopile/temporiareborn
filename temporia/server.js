'use strict';
/*
 * Temporia server - zero dependencies, just Node.js 18+.
 * Run:  node server.js     (or double-click start.bat)
 */
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const { Pool } = require('pg');
const scrypt = promisify(crypto.scrypt);
const { getRccStatus, renderAvatar } = require('./rcc-service');

async function main() {
  // A tiny .env reader keeps local setup dependency-free; deployment env vars take precedence.
  try {
    const envFile = path.join(__dirname, '.env');
    if (fs.existsSync(envFile)) fs.readFileSync(envFile, 'utf8').split(/\r?\n/).forEach(line => {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !Object.prototype.hasOwnProperty.call(process.env, m[1])) process.env[m[1]] = m[2].replace(/^(?:\"(.*)\"|'(.*)')$/, (_, a, b) => a === undefined ? b : a);
    });
  } catch (e) { console.warn('[env] Could not read .env:', e.message); }

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.resolve(process.env.TEMPORIA_DATA_DIR || path.join(ROOT, 'data')); // Set to a persistent disk mount on Render to keep JSON data across deploys.
const UPLOADS = path.join(DATA, 'uploads');   // item / asset thumbnails + textures
const FILES = path.join(DATA, 'assets');      // raw asset files (.obj meshes etc.)
[DATA, UPLOADS, FILES].forEach(d => fs.mkdirSync(d, { recursive: true }));

/* ------------------------------------------------------------------ config */
const CONFIG_FILE = path.join(ROOT, 'config.json');
const JS_CONFIG_FILE = path.join(ROOT, 'config.js');
const DEFAULTS = { port: 3000, host: '127.0.0.1', secureCookies: false, trustProxy: false, admins: [], emailWhitelist: [], combatGameSecret: '', email: { resendApiKey: '', from: '', appBaseUrl: '' }, discord: { clientId: '', clientSecret: '', redirectUri: 'http://localhost:3000/auth/discord/callback', guildId: '', botToken: '', inviteUrl: '' } };
if (!fs.existsSync(CONFIG_FILE)) fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULTS, null, 2));
let config = Object.assign({}, DEFAULTS);
try { Object.assign(config, JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))); }
catch (e) { throw new Error('config.json is invalid JSON. Fix its quotes/commas before starting Temporia: ' + e.message); }
// config.js is the primary editable config, with config.json as a compatibility
// fallback. Non-empty config.js section values override config.json; an empty
// placeholder (for example a secret sourced from process.env) does not erase a
// value explicitly configured in the server-only config.json. Environment
// variables are applied by the relevant settings readers and take highest priority.
if (fs.existsSync(JS_CONFIG_FILE)) {
  try {
    const jsConfig = require(JS_CONFIG_FILE);
    if (jsConfig && typeof jsConfig === 'object' && !Array.isArray(jsConfig)) {
      const jsonConfig = config;
      Object.keys(jsConfig).forEach(key => {
        if (key === 'email' || key === 'discord') {
          const merged = Object.assign({}, jsonConfig[key] || {});
          const section = jsConfig[key] && typeof jsConfig[key] === 'object' ? jsConfig[key] : {};
          Object.keys(section).forEach(field => {
            const value = section[field];
            if (value !== '' && value !== null && value !== undefined) merged[field] = value;
            else if (!Object.prototype.hasOwnProperty.call(merged, field)) merged[field] = value;
          });
          config[key] = merged;
        } else {
          config[key] = jsConfig[key];
        }
      });
    } else console.error('config.js must export a configuration object.');
  } catch (e) {
    console.error('config.js could not be loaded:', e.message);
  }
}
// Render provides PORT at runtime. Override local defaults and bind publicly there.
if (Number(process.env.PORT) > 0) {
  config.port = Number(process.env.PORT);
  config.host = process.env.HOST || '0.0.0.0';
  // A PORT env var normally indicates deployment behind a platform reverse proxy (e.g. Render).
  // Honor its forwarded client IP for IP-ban checks; direct/local mode defaults to socket IP.
  config.trustProxy = true;
} else if (process.env.HOST) {
  config.host = process.env.HOST;
}
config.discord = Object.assign({}, DEFAULTS.discord, config.discord || {});
process.env.RCC_PUBLIC_BASE_URL = process.env.RCC_PUBLIC_BASE_URL || `http://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${config.port}`;
const WHITELIST = (config.emailWhitelist || []).map(s => String(s).trim().toLowerCase()).filter(Boolean);
const normalizeStaffList = values => (Array.isArray(values) ? values : []).map(s => String(s).trim().toLowerCase()).filter(Boolean);
// config.js is the source of truth for named staff. TEMPORIA_ADMINS remains an
// optional backward-compatible override, but is not required for built-in admins.
const CONFIG_ADMINS = [...normalizeStaffList(config.admins), ...(process.env.TEMPORIA_ADMINS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)];
const CONFIG_ECO_MANAGERS = normalizeStaffList(config.ecoManagers);
const CONFIG_ASSET_MODERATORS = normalizeStaffList(config.assetModerators || config.assetManagers);
const configuredStaffRole = u => {
  const keys = [String(u.usernameLower || u.username || '').toLowerCase().trim(), String(u.email || '').toLowerCase().trim()].filter(Boolean);
  if (keys.some(k => CONFIG_ADMINS.includes(k))) return 'admin';
  if (keys.some(k => CONFIG_ECO_MANAGERS.includes(k))) return 'eco_manager';
  if (keys.some(k => CONFIG_ASSET_MODERATORS.includes(k))) return 'asset_moderator';
  return null;
};
const isConfigAdmin = u => configuredStaffRole(u) === 'admin';
const RESEND_API_KEY = process.env.RESEND_API_KEY || (config.email && config.email.resendApiKey) || '';
const EMAIL_FROM = process.env.EMAIL_FROM || (config.email && config.email.from) || '';
const APP_BASE_URL = String(process.env.APP_BASE_URL || (config.email && config.email.appBaseUrl) || process.env.RENDER_EXTERNAL_URL || `http://localhost:${config.port}`).replace(/\/$/, '');

/* ---------------------------------------------------------- persistent storage */
// Neon PostgreSQL is the durable source of truth. The legacy app model remains a
// single JSONB state row, and uploaded images/textures/OBJ files are stored as BYTEA
// rows in Neon too. This avoids relying on Render's ephemeral filesystem or a second
// object-storage provider. Monitor database storage if uploads grow substantially.
const DATABASE_URL = String(process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '').trim();
const NEON_CONFIGURED = !!DATABASE_URL;
const NEON_STATE_TABLE = 'temporia_state';
const NEON_FILES_TABLE = 'temporia_files';
const NEON_META_TABLE = 'temporia_meta';
const HOSTED_RUNTIME = process.env.RENDER === 'true' || !!process.env.RENDER_EXTERNAL_URL || !!process.env.RAILWAY_ENVIRONMENT || !!process.env.FLY_APP_NAME || process.env.NODE_ENV === 'production';
const EXPLICIT_LOCAL_PERSISTENCE = !!String(process.env.TEMPORIA_DATA_DIR || '').trim();
const pool = NEON_CONFIGURED ? new Pool({
  connectionString: DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 30000,
  keepAlive: true
}) : null;
if (pool) pool.on('error', err => console.error('[Neon] Idle database connection error:', err.message));
let remoteReady = false;
let remoteStateExists = false;
let neonInitialized = false;
let pendingStorageUploads = Promise.resolve();
const failedStorageUploads = new Map();
let pendingRemoteSave = Promise.resolve();
let remoteSaveTimer = null;
let remoteSaveError = null;
let remoteBootState = null;

const NEON_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS public.temporia_state (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     state JSONB NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS public.temporia_files (
     kind TEXT NOT NULL CHECK (kind IN ('uploads', 'assets')),
     name TEXT NOT NULL,
     content BYTEA NOT NULL,
     content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (kind, name)
   )`,
  `CREATE TABLE IF NOT EXISTS public.temporia_meta (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`
];
async function ensureNeonSchema() {
  for (const sql of NEON_SCHEMA_SQL) await pool.query(sql);
}
async function loadNeonState() {
  if (!NEON_CONFIGURED) return null;
  try {
    await pool.query('SELECT 1');
    await ensureNeonSchema();
    const meta = await pool.query(`SELECT value FROM public.${NEON_META_TABLE} WHERE key = 'initialized'`);
    neonInitialized = !!(meta.rows[0] && meta.rows[0].value === 'true');
    const result = await pool.query(`SELECT state FROM public.${NEON_STATE_TABLE} WHERE id = 1`);
    remoteReady = true;
    remoteStateExists = result.rows.length > 0;
    if (remoteStateExists) {
      const state = result.rows[0].state;
      if (!state || typeof state !== 'object' || Array.isArray(state)) {
        throw new Error('The temporia_state row exists but state is not a JSON object. Refusing to start with empty data.');
      }
      console.log('[Neon] Loaded persisted application state.');
      return state;
    }
    console.log('[Neon] Database is reachable; no application state row exists yet.');
    return null;
  } catch (e) {
    remoteReady = false;
    console.error('[Neon] Persistent state could not be loaded:', e.message);
    return null;
  }
}
function fileContentType(kind, name) {
  const ext = path.extname(name).toLowerCase();
  if (kind === 'uploads') return ({ '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp' }[ext] || 'application/octet-stream');
  return ext === '.png' ? 'image/png' : 'application/octet-stream';
}
async function putNeonFile(kind, name, buf, onlyIfAbsent = false) {
  if (!NEON_CONFIGURED || !remoteReady) return;
  const conflict = onlyIfAbsent ? 'ON CONFLICT (kind, name) DO NOTHING' :
    'ON CONFLICT (kind, name) DO UPDATE SET content = EXCLUDED.content, content_type = EXCLUDED.content_type, updated_at = now()';
  await pool.query(
    `INSERT INTO public.${NEON_FILES_TABLE} (kind, name, content, content_type) VALUES ($1, $2, $3, $4) ${conflict}`,
    [kind, path.basename(name), buf, fileContentType(kind, name)]
  );
}
function queueNeonFile(kind, name, buf, onlyIfAbsent = false) {
  if (!NEON_CONFIGURED || !remoteReady) return;
  const fileKey = kind + '/' + path.basename(name);
  pendingStorageUploads = pendingStorageUploads.catch(() => {}).then(() => putNeonFile(kind, name, buf, onlyIfAbsent))
    .then(() => { failedStorageUploads.delete(fileKey); })
    .catch(e => {
      failedStorageUploads.set(fileKey, e);
      console.error('[Neon] Could not save file ' + fileKey + ':', e.message);
    });
}
function queueNeonFileDelete(kind, name) {
  if (!NEON_CONFIGURED || !remoteReady || !name) return;
  const fileKey = kind + '/' + path.basename(name);
  pendingStorageUploads = pendingStorageUploads.catch(() => {}).then(() => pool.query(
    `DELETE FROM public.${NEON_FILES_TABLE} WHERE kind = $1 AND name = $2`, [kind, path.basename(name)]
  )).then(() => { failedStorageUploads.delete(fileKey); })
    .catch(e => {
      failedStorageUploads.set(fileKey, e);
      console.error('[Neon] Could not delete stored file ' + fileKey + ':', e.message);
    });
}
async function writeNeonState(snapshot) {
  await pendingStorageUploads.catch(() => {});
  if (failedStorageUploads.size) {
    throw new Error('Refusing to save state while ' + failedStorageUploads.size + ' uploaded file(s) have not reached Neon. Check database quota/connectivity and retry.');
  }
  await pool.query(
    `INSERT INTO public.${NEON_STATE_TABLE} (id, state, updated_at) VALUES (1, $1::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
    [snapshot]
  );
  remoteStateExists = true;
  remoteSaveError = null;
}
function queueNeonStateSave() {
  if (!NEON_CONFIGURED || !remoteReady) return;
  if (remoteSaveTimer) clearTimeout(remoteSaveTimer);
  remoteSaveTimer = setTimeout(() => {
    remoteSaveTimer = null;
    const snapshot = JSON.stringify(db);
    pendingRemoteSave = pendingRemoteSave.catch(() => {}).then(() => writeNeonState(snapshot))
      .catch(e => { remoteSaveError = e; console.error('[Neon] Could not persist latest application state:', e.message); });
  }, 75);
}
async function flushRemoteSaves() {
  if (!NEON_CONFIGURED || !remoteReady) return;
  do {
    if (remoteSaveTimer) {
      clearTimeout(remoteSaveTimer); remoteSaveTimer = null;
      const snapshot = JSON.stringify(db);
      pendingRemoteSave = pendingRemoteSave.catch(() => {}).then(() => writeNeonState(snapshot))
        .catch(e => { remoteSaveError = e; console.error('[Neon] State save failed:', e.message); });
    }
    await Promise.all([pendingStorageUploads.catch(() => {}), pendingRemoteSave.catch(() => {})]);
  } while (remoteSaveTimer);
}
function collectStoredFiles(state) {
  const uploads = new Set(), assets = new Set();
  const imagePattern = /^[a-f0-9]{32}\.(?:png|jpe?g|gif|webp)$/i;
  const assetPattern = /^[a-f0-9]{32}\.(?:obj|mtl|mesh|rbxm|rbxmx|rbxl|png|zip)$/i;
  function visit(v) {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(visit); return; }
    if (typeof v.image === 'string' && imagePattern.test(v.image)) uploads.add(v.image);
    if (typeof v.texture === 'string' && imagePattern.test(v.texture)) uploads.add(v.texture);
    if (v.assetFile && typeof v.assetFile.file === 'string' && assetPattern.test(v.assetFile.file)) assets.add(v.assetFile.file);
    if (v.placeFile && typeof v.placeFile.file === 'string' && assetPattern.test(v.placeFile.file)) assets.add(v.placeFile.file);
    Object.keys(v).forEach(k => { if (k !== 'assetFile') visit(v[k]); });
  }
  visit(state);
  return { uploads: [...uploads], assets: [...assets] };
}
async function hydrateNeonFiles(state) {
  if (!NEON_CONFIGURED || !remoteReady) return { restored: 0, missing: 0 };
  const refs = collectStoredFiles(state);
  const all = refs.uploads.map(name => ['uploads', name]).concat(refs.assets.map(name => ['assets', name]));
  let at = 0, restored = 0, missing = 0;
  async function worker() {
    while (at < all.length) {
      const pair = all[at++], kind = pair[0], name = pair[1], dir = kind === 'uploads' ? UPLOADS : FILES;
      const target = path.join(dir, name);
      if (fs.existsSync(target)) continue;
      try {
        const result = await pool.query(`SELECT content FROM public.${NEON_FILES_TABLE} WHERE kind = $1 AND name = $2`, [kind, name]);
        if (!result.rows.length) { missing++; console.warn('[Neon] Missing persisted file ' + kind + '/' + name); continue; }
        fs.writeFileSync(target, result.rows[0].content);
        restored++;
      } catch (e) { missing++; console.warn('[Neon] Could not restore ' + kind + '/' + name + ':', e.message); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, all.length) }, worker));
  if (restored) console.log('[Neon] Restored ' + restored + ' uploaded file(s) from PostgreSQL.');
  return { restored, missing };
}
async function syncLocalFilesToNeon(state) {
  if (!NEON_CONFIGURED || !remoteReady) return;
  const refs = collectStoredFiles(state);
  let queued = 0;
  for (const pair of refs.uploads.map(name => ['uploads', name]).concat(refs.assets.map(name => ['assets', name]))) {
    const kind = pair[0], name = pair[1], dir = kind === 'uploads' ? UPLOADS : FILES;
    const fp = path.join(dir, name);
    if (!fs.existsSync(fp)) continue;
    queueNeonFile(kind, name, fs.readFileSync(fp), true);
    queued++;
  }
  await pendingStorageUploads.catch(() => {});
  if (queued) console.log('[Neon] Checked/synced ' + queued + ' existing local file(s) to PostgreSQL.');
}

/* ---------------------------------------------------------------- database */
const DB_FILE = path.join(DATA, 'db.json');
const EMPTY_DB = { users: [], items: [], sessions: {}, logs: [], transactions: [], chatMessages: [], directMessages: [], captchaChallenges: {}, friendRequests: [], emailVerificationTokens: [], passwordResetTokens: [], ads: [], resaleListings: [], itemComments: [], settings: { announcement: 'Welcome to Temporia!', maintenanceMode: false }, promoCodes: [], places: [], nextId: 1 };
remoteBootState = await loadNeonState();
// Read the local cache before choosing a source of truth. This lets us recover an older
// persistent/local copy if a remote row was accidentally initialized empty.
let localBackupState = null;
if (fs.existsSync(DB_FILE)) {
  try { localBackupState = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch (e) { throw new Error('Could not read data/db.json: ' + e.message); }
}
const stateHasUserData = state => !!state && ['users','items','ads','places','transactions','chatMessages','directMessages','friendRequests','promoCodes','resaleListings'].some(k => Array.isArray(state[k]) && state[k].length > 0);
if (remoteBootState && !stateHasUserData(remoteBootState) && stateHasUserData(localBackupState)) {
  console.warn('[Neon] Remote state is empty but the local backup has records; restoring from the local backup instead of overwriting it.');
  remoteBootState = null;
}
const allowEmptyNeonBoot = process.env.TEMPORIA_ALLOW_EMPTY_NEON_BOOT === 'true';
if (NEON_CONFIGURED && remoteReady && !neonInitialized && !stateHasUserData(remoteBootState) && !stateHasUserData(localBackupState) && !localBackupState && !allowEmptyNeonBoot) {
  throw new Error('Neon is reachable, but no Temporia state exists yet. If this is a genuinely new Neon database and there is no data to migrate, temporarily set TEMPORIA_ALLOW_EMPTY_NEON_BOOT=true for the first successful boot. Do not do this if you need to recover existing production data.');
}
if (NEON_CONFIGURED && remoteReady && neonInitialized && !remoteStateExists && !stateHasUserData(localBackupState)) {
  throw new Error('Neon was previously initialized, but the Temporia state row is now missing. Refusing to start with empty data. Check the Neon database/branch and restore the row or backup.');
}
if (NEON_CONFIGURED && !remoteReady) {
  throw new Error('DATABASE_URL is set but Neon PostgreSQL could not be reached or initialized. Copy the PostgreSQL connection string from Neon → Connect, check database credentials, and inspect the previous [Neon] error. Refusing to start in local-only mode.');
}
if (HOSTED_RUNTIME && !NEON_CONFIGURED && !EXPLICIT_LOCAL_PERSISTENCE) {
  throw new Error('Durable storage is not configured. Set DATABASE_URL to the Neon PostgreSQL connection string, or attach a persistent disk and set TEMPORIA_DATA_DIR to its mount path. Temporia will not start in production with temporary local storage.');
}
let db = Object.assign({}, EMPTY_DB, remoteBootState || localBackupState || {});
function save() {
  const tmp = DB_FILE + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE); }
  catch (e) { try { fs.writeFileSync(DB_FILE, JSON.stringify(db)); } catch (e2) { console.error('SAVE FAILED', e2.message); } }
  queueNeonStateSave();
}
const nid = () => db.nextId++;

/* migrations: older databases get the new fields */
db.promoCodes = db.promoCodes || []; db.places = db.places || []; db.passwordResetTokens = Array.isArray(db.passwordResetTokens) ? db.passwordResetTokens : []; db.ads = Array.isArray(db.ads) ? db.ads : []; db.ipBans = Array.isArray(db.ipBans) ? db.ipBans : []; db.settings = db.settings || {}; db.settings.maintenanceMode = !!db.settings.maintenanceMode; db.settings.ugcMode = !!db.settings.ugcMode; db.transactions = db.transactions || []; db.chatMessages = Array.isArray(db.chatMessages) ? db.chatMessages : []; db.directMessages = Array.isArray(db.directMessages) ? db.directMessages : []; db.captchaChallenges = db.captchaChallenges || {}; db.friendRequests = db.friendRequests || []; db.emailVerificationTokens = db.emailVerificationTokens || []; db.resaleListings = Array.isArray(db.resaleListings) ? db.resaleListings : []; db.itemComments = Array.isArray(db.itemComments) ? db.itemComments : []; db.migrations = db.migrations || {};
db.items.forEach(it => { if (typeof it.isLimited !== 'boolean') it.isLimited = false; if (!['none','limited','limited-u'].includes(it.limitedType)) it.limitedType = it.isLimited ? 'limited-u' : 'none'; if (!Number.isInteger(Number(it.copies)) || Number(it.copies) < 0) it.copies = 0; });
db.users.forEach(u => {
  if (!/^#[0-9a-f]{6}$/i.test(u.nameColor || '')) u.nameColor = null;
  u.nameGlow = !!u.nameGlow;
  if (!Array.isArray(u.wearing)) u.wearing = [];
  if (!u.wearingPackageParts || typeof u.wearingPackageParts !== 'object' || Array.isArray(u.wearingPackageParts)) u.wearingPackageParts = {};
  if (!u.colors || typeof u.colors !== 'object') u.colors = {};
  if (!Array.isArray(u.savedOutfits)) u.savedOutfits = [];
  if (!['R6','R15'].includes(String(u.rigType || '').toUpperCase())) u.rigType = 'R6';
  else u.rigType = String(u.rigType).toUpperCase();
  if (!Array.isArray(u.following)) u.following = [];
  if (!Array.isArray(u.inventory)) u.inventory = [];
  if (!Array.isArray(u.favorites)) u.favorites = [];
  u.favorites = Array.from(new Set(u.favorites.map(Number).filter(id => Number.isInteger(id) && id > 0)));
  if (!Array.isArray(u.badges)) u.badges = [];
  if (!Number.isFinite(Number(u.combatKills))) u.combatKills = Number(u.kills) || 0;
  if (typeof u.verified !== 'boolean') u.verified = false;
  if (typeof u.emailVerified !== 'boolean') u.emailVerified = false;
  // Configured staff roles are assigned from config.js by username/email; numeric UIDs never grant roles.
  const configuredRole = configuredStaffRole(u);
  if (configuredRole) { u.role = configuredRole; u.configStaffRole = configuredRole; }
  // Remove a role formerly assigned by config if that identity was taken out of its list.
  else if (u.configStaffRole) { u.role = 'user'; delete u.configStaffRole; }
  // One-time cleanup for old databases created by versions that promoted UID 1 automatically.
  else if (!db.migrations.removedUidOneAutoAdmin && Number(u.id) === 1 && u.role === 'admin') u.role = 'user';
});
db.migrations.removedUidOneAutoAdmin = true;
db.promoCodes.forEach(p => {
  if (p.rewardType === 'currency') p.rewardType = 'temps';
  if (p.active === undefined) p.active = true;
  if (!p.id) p.id = nid();
  if (!p.createdAt) p.createdAt = Date.now();
  if (!Array.isArray(p.claimedBy)) p.claimedBy = [];
});
if (NEON_CONFIGURED && remoteReady) {
  const hydration = await hydrateNeonFiles(db);
  if (hydration && hydration.missing) throw new Error('Neon state references ' + hydration.missing + ' uploaded file(s) that could not be restored. Refusing to start with broken images/clothing/OBJ assets; check public.temporia_files and database storage quota.');
  await syncLocalFilesToNeon(db);
  if (failedStorageUploads.size) throw new Error('Could not sync local uploads to Neon (' + failedStorageUploads.size + ' failed). Check the database connection and storage quota.');
  console.log('[Neon] Durable persistence is enabled. Database state + uploaded files are connected.');
} else {
  console.warn('[storage] Using local filesystem. On hosted services this is safe only when TEMPORIA_DATA_DIR points to a persistent disk.');
}
save();
// Persist the migrated/initial state before accepting requests so the first hosted boot
// does not depend on a debounce timer firing after the process becomes ready.
await flushRemoteSaves();
if (NEON_CONFIGURED && remoteReady && remoteSaveError) {
  throw new Error('The initial Temporia state could not be written to Neon: ' + remoteSaveError.message);
}
if (NEON_CONFIGURED && remoteReady) {
  await pool.query(`INSERT INTO public.${NEON_META_TABLE} (key, value, updated_at) VALUES ('initialized', 'true', now()) ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = now()`);
  neonInitialized = true;
}

/* ----------------------------------------------------------------- helpers */
const ITEM_TYPES = ['Hat', 'Hair', 'Face Accessory', 'Neck', 'Shoulder', 'Front', 'Back', 'Waist', 'Gear',
  'Head', 'Face', 'T-Shirt', 'Shirt', 'Pants', 'Torso', 'Package'];
const USER_TYPES = ['T-Shirt', 'Shirt', 'Pants'];          // classic clothing search category; preserved
const UGC_UPLOAD_TYPES = ['Hat', 'Hair', 'Face Accessory', 'Neck', 'Shoulder', 'Front', 'Back', 'Waist', 'Gear'];
const ACCESSORY_TYPES = ['Hat', 'Hair', 'Face Accessory', 'Neck', 'Shoulder', 'Front', 'Back', 'Waist'];
const MAX_ACCESSORIES = 3;
const ASSET_EXT = ['obj', 'mtl', 'mesh', 'rbxm', 'rbxmx', 'png', 'zip'];
const RESERVED = ['admin', 'administrator', 'moderator', 'mod', 'system', 'temporia', 'staff', 'support', 'owner'];
const BASIC_PALETTE = ['#f2f3f3', '#e5e4df', '#a3a2a5', '#635f62', '#1b2a35', '#c4281c', '#da8541', '#f5cd30', '#fdea8d', '#a4bd47', '#4b974b', '#287f47', '#0d69ac', '#6e99ca', '#04afec', '#203a56', '#6b327c', '#e8bac8', '#d7c59a', '#cc8e69', '#a05f35', '#694028', '#ffcc99', '#74869d'];
const ADVANCED_PALETTE = ['#fffaf5','#fff0e5','#fcebdc','#f8e2d0','#f5ddc3','#f1d5b5','#edcba8','#e7bf98','#e2b487','#dba779','#d59a6d','#cf9061','#c78355','#bf794d','#b77043','#b0693e','#a45f38','#995633','#8f4e2d','#85472b','#7a4028','#703b26','#663622','#5d311f','#542c1c','#4b281a','#422318','#3a2017','#321c15','#2b1913','#241510','#fff7f0','#fce4d6','#f8d5c2','#f0c5a6','#e8b58f','#dca477','#c88a5b','#b8794d','#9e623f','#824d35','#6b3f2c','#4f3024', '#f4d9c6','#e9c4a8','#d6a582','#c18a65','#a87351','#8b5c40','#71452f','#503325', '#f8d8df','#f1b9c7','#e999af','#d77e98','#b95b7a','#93415e','#71314b', '#f7e5ff','#e7c8f5','#d3a4e8','#b77bd4','#9357b8','#713f92','#4d2d69', '#d9f4ff','#aee5f7','#7acde9','#42abd0','#2286b0','#1b6288','#16465f', '#dcf7e8','#b9edcf','#8cddb0','#5cc68b','#36a46a','#247f50','#165638', '#f8f2c8','#f1e38d','#e4cc4c','#c9a72e','#a8871b','#806711', '#ffe0b2','#ffc27d','#f39a54','#dc783a','#b95825','#8e3f1b', '#e5e7eb','#cbd5e1','#94a3b8','#64748b','#475569','#334155','#1e293b', '#ffd5d5','#fca5a5','#f87171','#ef4444','#b91c1c','#7f1d1d', '#d1fae5','#6ee7b7','#34d399','#059669','#065f46', '#dbeafe','#93c5fd','#60a5fa','#2563eb','#1e40af', '#ede9fe','#c4b5fd','#a78bfa','#7c3aed','#4c1d95', '#f5f5f4','#d6d3d1','#a8a29e','#78716c','#57534e','#292524'];
const PALETTE = [...BASIC_PALETTE, ...ADVANCED_PALETTE];
const BODY_PARTS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const UNIT_MS = { second: 1000, seconds: 1000, minute: 60000, minutes: 60000, hour: 3600000, hours: 3600000, day: 86400000, days: 86400000 };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (s, m, x) => { throw new HttpError(s, m, x); };

function send(res, status, obj, headers) {
  const finish = (code, payload) => {
    if (res.writableEnded || res.destroyed) return;
    const body = JSON.stringify(payload);
    res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
    res.end(body);
  };
  // On configured cloud storage, wait for pending writes before telling the browser a
  // successful mutation succeeded. This avoids an API response racing a restart/deploy.
  if (status < 400 && NEON_CONFIGURED && remoteReady) {
    flushRemoteSaves().then(() => {
      if (remoteSaveError) {
        console.error('[Neon] Refusing to acknowledge API success because Neon persistence failed:', remoteSaveError.message);
        finish(503, { error: 'Temporia could not save to durable storage. Please retry shortly; the server logs contain the storage error.' });
      } else finish(status, obj);
    }).catch(e => {
      remoteSaveError = e;
      console.error('[Neon] Could not flush Neon before API response:', e.message);
      finish(503, { error: 'Temporia could not confirm durable storage. Please retry shortly.' });
    });
    return;
  }
  finish(status, obj);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Upload too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function normalizeIp(raw) {
  let value = String(raw == null ? '' : raw).trim();
  if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1);
  // Node may report IPv4 clients as IPv4-mapped IPv6 addresses.
  if (/^::ffff:/i.test(value) && net.isIP(value.slice(7)) === 4) value = value.slice(7);
  const version = net.isIP(value);
  if (!version) return null;
  return version === 4 ? value : value.toLowerCase();
}
function clientIp(req) {
  let raw = req.socket.remoteAddress || 'unknown';
  // Only trust forwarded addresses when explicitly enabled for a known reverse proxy (e.g. Render).
  if (config.trustProxy && req.headers['x-forwarded-for']) raw = String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return normalizeIp(raw) || 'unknown';
}
function activeIpBan(ip) {
  const normalized = normalizeIp(ip);
  if (!normalized) return null;
  const now = Date.now();
  const before = db.ipBans.length;
  db.ipBans = db.ipBans.filter(b => !(b.until && now > b.until));
  if (db.ipBans.length !== before) save();
  return db.ipBans.find(b => normalizeIp(b.ip) === normalized) || null;
}
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(); let h = hits.get(key);
  if (!h || now > h.reset) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
  h.n++; return h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now > v.reset) hits.delete(k); }, 60000).unref();

async function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(pw, salt, 64);
  return salt.toString('hex') + ':' + h.toString('hex');
}
async function checkPw(pw, stored) {
  const [s, h] = String(stored).split(':');
  const hh = await scrypt(pw, Buffer.from(s, 'hex'), 64);
  const hb = Buffer.from(h, 'hex');
  return hb.length === hh.length && crypto.timingSafeEqual(hh, hb);
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const cleanText = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

const xmlEscape = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const yellowBrickColor = () => 24, greenBrickColor = () => 119, pinkBrickColor = () => 6, tanBrickColor = () => 8, brownBrickColor = () => 101;

async function createAndSendVerification(user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.emailVerificationTokens = (db.emailVerificationTokens || []).filter(t => t.userId !== user.id && t.exp > Date.now());
  db.emailVerificationTokens.push({ userId: user.id, tokenHash: sha(token), exp: Date.now() + 24 * 3600000 });
  save();
  const url = APP_BASE_URL + '/verify-email?token=' + encodeURIComponent(token);
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    if (!process.env.RENDER && !process.env.RENDER_EXTERNAL_URL && process.env.NODE_ENV !== 'production') console.log('[Temporia local email verification] ' + user.email + ' -> ' + url);
    return false;
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: EMAIL_FROM, to: [user.email], subject: 'Verify your Temporia email',
        html: `<p>Hello ${xmlEscape(user.username)},</p><p>Confirm your email address to protect your Temporia account and enable eligible staff access.</p><p><a href="${xmlEscape(url)}">Verify my email</a></p><p>This link expires in 24 hours. If you did not create this account, you can ignore this email.</p>` })
    });
    if (!response.ok) { const detail = await response.text().catch(() => ''); console.error('[email verification]', response.status, detail.slice(0, 300)); return false; }
    return true;
  } catch (err) { console.error('[email verification]', err.message); return false; }
}


async function sendPasswordResetEmail(user, token) {
  const resetUrl = APP_BASE_URL + '/reset-password?token=' + encodeURIComponent(token);
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    if (!process.env.RENDER && !process.env.RENDER_EXTERNAL_URL && process.env.NODE_ENV !== 'production') {
      console.log('[Temporia local password reset] ' + user.email + ' -> ' + resetUrl);
    } else {
      console.error('[password reset] Email provider is not configured (RESEND_API_KEY / EMAIL_FROM).');
    }
    return false;
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [user.email],
        subject: 'Reset your Temporia password',
        html: `<p>Hello ${xmlEscape(user.username)},</p><p>We received a request to reset your Temporia password.</p><p><a href="${xmlEscape(resetUrl)}">Choose a new password</a></p><p>This link expires in 1 hour and can be used once. If you did not request a reset, you can ignore this email; your password will not change.</p>`
      })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('[password reset email]', response.status, detail.slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error('[password reset email]', err.message);
    return false;
  }
}


/* ---------------------------------------------------------------- sessions */
const SESSION_MS = 14 * 24 * 3600 * 1000;
function startSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[sha(token)] = { uid: user.id, exp: Date.now() + SESSION_MS };
  user.lastLogin = Date.now(); save();
  setCookie(res, token, SESSION_MS / 1000);
}
function setCookie(res, token, maxAge) {
  res.setHeader('Set-Cookie', `tsid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}` + (config.secureCookies ? '; Secure' : ''));
}
function killSessions(uid) { for (const k of Object.keys(db.sessions)) if (db.sessions[k].uid === uid) delete db.sessions[k]; }
function isBanned(u) {
  if (!u.banned) return false;
  if (u.banned.until && Date.now() > u.banned.until) { u.banned = null; save(); return false; }
  return true;
}
function getUser(req) {
  const tok = parseCookies(req).tsid; if (!tok) return null;
  const s = db.sessions[sha(tok)]; if (!s) return null;
  if (Date.now() > s.exp) { delete db.sessions[sha(tok)]; return null; }
  const u = db.users.find(x => x.id === s.uid);
  if (!u || isBanned(u)) return null;
  if (!u.lastSeen || Date.now() - u.lastSeen > 60000) { u.lastSeen = Date.now(); save(); }
  return u;
}
const needUser = req => getUser(req) || fail(401, 'Please log in');
function needAdmin(req) { const u = needUser(req); if (u.role !== 'admin') fail(403, 'Admins only'); return u; }
const ADMIN_PANEL_ROLES = new Set(['admin', 'eco_manager', 'asset_moderator']);
function needAdminPanel(req) {
  const u = needUser(req);
  if (!ADMIN_PANEL_ROLES.has(u.role)) fail(403, 'Admin panel access denied');
  if (!u.emailVerified) fail(403, 'Verify your email address before accessing the admin panel');
  return u;
}
const adminExists = () => db.users.some(u => u.role === 'admin');
function log(admin, action, target) {
  db.logs.unshift({ t: Date.now(), admin: admin.username, action, target });
  if (db.logs.length > 300) db.logs.length = 300; save();
}
/* find a user from "12", "#12" or "username" */
function findUser(ref) {
  const s = String(ref == null ? '' : ref).trim().replace(/^#/, ''); if (!s) return null;
  if (/^\d+$/.test(s)) { const byId = db.users.find(u => u.id === +s); if (byId) return byId; }
  return db.users.find(u => u.usernameLower === s.toLowerCase()) || null;
}

/* ----------------------------------------------------------- shape helpers */
const followersOf = id => db.users.reduce((n, x) => n + (x.following.includes(id) ? 1 : 0), 0);
const isVerified = u => !!u.verified || followersOf(u.id) >= 100;
const publicFriendUser = u => ({ id: u.id, username: u.username, nameColor: /^#[0-9a-f]{6}$/i.test(u.nameColor || '') ? u.nameColor : null, nameGlow: !!u.nameGlow, verified: isVerified(u), online: isOnline(u), badges: badgesForUser(u) });
function friendshipStatus(viewerId, targetId) {
  if (!viewerId || viewerId === targetId) return 'none';
  const rel = db.friendRequests.find(x => (x.fromId === viewerId && x.toId === targetId || x.fromId === targetId && x.toId === viewerId) && (x.status === 'pending' || x.status === 'accepted'));
  if (!rel) return 'none';
  if (rel.status === 'accepted') return 'friends';
  return rel.fromId === viewerId ? 'outgoing' : 'incoming';
}
const isOnline = u => !!u.lastSeen && Date.now() - u.lastSeen < 300000;
const BADGE_CATALOG = {
  admin: { id: 'admin', name: 'Administrator', imageUrl: '/img/badge-admin.svg', description: 'Temporia administrator' },
  bloxxer: { id: 'bloxxer', name: 'Bloxxer', imageUrl: '/img/badge-bloxxer.svg', description: '250 combat-game kills' }
};
function badgesForUser(u) {
  if (!u) return [];
  const ids = [];
  // The Admin badge is role-derived, not an editable cosmetic role badge.
  if (u.role === 'admin') ids.push('admin');
  if ((Array.isArray(u.badges) && u.badges.includes('bloxxer')) || Number(u.combatKills || u.kills || 0) >= 250) ids.push('bloxxer');
  return ids.map(id => Object.assign({}, BADGE_CATALOG[id]));
}
const ownUser = u => ({ id: u.id, username: u.username, rigType: ['R6','R15'].includes(String(u.rigType || '').toUpperCase()) ? String(u.rigType).toUpperCase() : 'R6', nameColor: /^#[0-9a-f]{6}$/i.test(u.nameColor || '') ? u.nameColor : null, nameGlow: !!u.nameGlow, email: u.email, emailVerified: !!u.emailVerified, role: u.role, balance: u.balance, tickets: u.tickets || 0,
  createdAt: u.createdAt, description: u.description || '', discordId: u.discordId, discordUsername: u.discordUsername, verified: isVerified(u),
  wearing: u.wearing, wearingPackageParts: u.wearingPackageParts || {}, colors: u.colors, favorites: Array.isArray(u.favorites) ? u.favorites.slice() : [], badges: badgesForUser(u), combatKills: Number(u.combatKills || 0), followers: followersOf(u.id), following: u.following.length });
const adminUser = u => ({ id: u.id, username: u.username, nameColor: /^#[0-9a-f]{6}$/i.test(u.nameColor || '') ? u.nameColor : null, nameGlow: !!u.nameGlow, email: u.email, emailVerified: !!u.emailVerified, discordId: u.discordId, discordUsername: u.discordUsername,
  role: u.role, createdAt: u.createdAt, lastLogin: u.lastLogin || null, lastSeen: u.lastSeen || null, balance: u.balance, tickets: u.tickets || 0,
  items: (u.inventory || []).length, banned: isBanned(u) ? u.banned : null, verified: isVerified(u), manualVerified: !!u.verified, badges: badgesForUser(u), combatKills: Number(u.combatKills || 0), followers: followersOf(u.id) });
function renderInfo(it) {
  return {
    meshUrl: it.assetFile && /\.obj$/i.test(it.assetFile.file) ? '/api/items/' + it.id + '/mesh' : null,
    textureUrl: it.texture ? '/uploads/' + it.texture : null,
    offset: it.offset || { x: 0, y: 0, z: 0 }, scale: it.scale || 0, rot: it.rot || 0, color: it.color || null
  };
}
const PACKAGE_PART_ALIASES = {
  head:'head', headmesh:'head', bodyhead:'head', rig6:'head',
  torso:'torso', torsomesh:'torso', bodytorso:'torso', uppertorso:'torso', lowertorso:'torso', rig5:'torso',
  rightarm:'rightArm', armright:'rightArm', rarm:'rightArm', rightarmmesh:'rightArm', rightupperarm:'rightArm', rightlowerarm:'rightArm', righthand:'rightArm', rig3:'rightArm',
  leftarm:'leftArm', armleft:'leftArm', larm:'leftArm', leftarmmesh:'leftArm', leftupperarm:'leftArm', leftlowerarm:'leftArm', lefthand:'leftArm', rig4:'leftArm',
  rightleg:'rightLeg', legright:'rightLeg', rleg:'rightLeg', rightlegmesh:'rightLeg', rightupperleg:'rightLeg', rightlowerleg:'rightLeg', rightfoot:'rightLeg', rig1:'rightLeg',
  leftleg:'leftLeg', legleft:'leftLeg', lleg:'leftLeg', leftlegmesh:'leftLeg', leftupperleg:'leftLeg', leftlowerleg:'leftLeg', leftfoot:'leftLeg', rig2:'leftLeg'
};
const PACKAGE_PART_LABELS = { head:'Head', torso:'Torso', leftArm:'Left Arm', rightArm:'Right Arm', leftLeg:'Left Leg', rightLeg:'Right Leg' };
const PACKAGE_PART_TYPES = { head:'Head', torso:'Torso', leftArm:'Left Arm', rightArm:'Right Arm', leftLeg:'Left Leg', rightLeg:'Right Leg' };
const packagePartsCache = new Map();
function packagePartsFor(it) {
  if (!it || it.type !== 'Package' || !it.assetFile || !/\.obj$/i.test(it.assetFile.file)) return [];
  const fp = path.join(FILES, path.basename(it.assetFile.file));
  try {
    const stat = fs.statSync(fp), cacheKey = it.id + ':' + stat.mtimeMs + ':' + stat.size;
    if (packagePartsCache.has(cacheKey)) return packagePartsCache.get(cacheKey);
    const lines = fs.readFileSync(fp, 'utf8').split(/\r?\n/);
    let active = null; const found = new Set(), vertices = []; let faceCount = 0;
    for (const line of lines) {
      const m = /^\s*(?:g|o)\s+(.+?)\s*$/.exec(line);
      if (m) { const normalized = m[1].toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^r15/, ''); active = PACKAGE_PART_ALIASES[normalized] || null; continue; }
      const v = /^\s*v\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)/.exec(line);
      if (v) { const xyz=[Number(v[1]),Number(v[2]),Number(v[3])]; if(xyz.every(Number.isFinite)) vertices.push(xyz); continue; }
      if (/^\s*f\s+/.test(line)) { faceCount++; if(active) found.add(active); }
    }
    // A full-body OBJ is sometimes exported as one generic object, so there are no
    // group names to map. Offer its six wearable slots if its dimensions look like R6.
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    vertices.forEach(v=>{for(let d=0;d<3;d++){min[d]=Math.min(min[d],v[d]);max[d]=Math.max(max[d],v[d]);}});
    const sx=max[0]-min[0], sy=max[1]-min[1], sz=max[2]-min[2], dep=Math.max(0.00001,Math.min(sx,sz)), wide=Math.max(sx,sz);
    const bodyLike=vertices.length>250 && faceCount>250 && sy/wide>1.10 && sy/wide<1.85 && sx>sz*1.45;
    if (bodyLike && found.size < 4) ['head','torso','leftArm','rightArm','leftLeg','rightLeg'].forEach(id=>found.add(id));
    const parts = ['head','torso','leftArm','rightArm','leftLeg','rightLeg'].filter(id => found.has(id)).map(id => ({ id, label: PACKAGE_PART_LABELS[id], type: PACKAGE_PART_TYPES[id] }));
    packagePartsCache.set(cacheKey, parts);
    // Keep the cache bounded when many catalog packages are added.
    if (packagePartsCache.size > 300) packagePartsCache.delete(packagePartsCache.keys().next().value);
    return parts;
  } catch (e) { return []; }
}
const creatorOf = it => it.creatorId ? db.users.find(u => u.id === it.creatorId) : null;
const pubItem = (it, owned, worn) => {
  const c = creatorOf(it);
  const result = { id: it.id, name: it.name, description: it.description, type: it.type, price: it.price,
    imageUrl: it.image ? '/uploads/' + it.image : '/img/avatar.png', creator: it.creatorName || 'Temporia', creatorId: it.creatorId || null, creatorVerified: c ? isVerified(c) : true,
    createdAt: it.createdAt, owned: !!owned, worn: !!worn, onSale: !!it.onSale, isLimited: !!it.isLimited, limitedType: it.limitedType || (it.isLimited ? 'limited-u' : 'none'), copies: Number(it.copies) || 0, copiesRemaining: Number(it.copies) > 0 ? Math.max(0, Number(it.copies) - Number(it.sales || 0)) : null, sales: it.sales || 0, render: renderInfo(it) };
  if (it.type === 'Package') result.packageParts = packagePartsFor(it);
  return result;
};
function wornPackagePartItems(u) {
  const selections = u && u.wearingPackageParts && typeof u.wearingPackageParts === 'object' ? u.wearingPackageParts : {};
  return Object.keys(selections).map(partId => {
    const itemId = Number(selections[partId]), it = db.items.find(x => x.id === itemId && x.type === 'Package');
    if (!it || !(u.inventory || []).includes(it.id) || !packagePartsFor(it).some(p => p.id === partId)) return null;
    const part = packagePartsFor(it).find(p => p.id === partId);
    return Object.assign({}, pubItem(it, true, true), { type: part.type, packagePart: part.id, name: it.name + ' — ' + part.label });
  }).filter(Boolean);
}

const adminItem = it => Object.assign(pubItem(it), { status: it.status, rejectReason: it.rejectReason || '',
  hasFile: !!it.assetFile, fileName: it.assetFile ? it.assetFile.orig : null });
function profileOf(u, viewer) {
  if (isBanned(u)) return { id: u.id, username: u.username, banned: true };
  return { id: u.id, username: u.username, nameColor: /^#[0-9a-f]{6}$/i.test(u.nameColor || '') ? u.nameColor : null, nameGlow: !!u.nameGlow, description: u.description || '', createdAt: u.createdAt, verified: isVerified(u), role: u.role === 'admin' ? 'admin' : 'user',
    followers: followersOf(u.id), following: u.following.length, isFollowing: !!(viewer && viewer.following.includes(u.id)), online: isOnline(u),
    colors: u.colors, rigType: ['R6','R15'].includes(String(u.rigType || '').toUpperCase()) ? String(u.rigType).toUpperCase() : 'R6', badges: badgesForUser(u), combatKills: Number(u.combatKills || 0), wearing: u.wearing.map(id => db.items.find(i => i.id === id)).filter(Boolean).map(i => pubItem(i, true, true)).concat(wornPackagePartItems(u)),
    itemsOwned: u.inventory.length, favoritesCount: (u.favorites || []).length, rap: (u.inventory || []).reduce((sum, itemId) => { const item = db.items.find(i => i.id === itemId && i.status === 'approved' && i.isLimited); return sum + (item ? Math.max(0, Number(item.price) || 0) : 0); }, 0), isMe: !!(viewer && viewer.id === u.id) };
}
const promoStatus = p => !p.active ? 'disabled' : (p.expiresAt && Date.now() > p.expiresAt) ? 'expired' : (p.maxUses > 0 && p.uses >= p.maxUses) ? 'used up' : 'active';
const adminPromo = p => ({ id: p.id, code: p.code, rewardType: p.rewardType, rewardValue: p.rewardValue, rewardName: p.rewardType === 'item' ? ((db.items.find(i => i.id === p.rewardValue) || {}).name || '(deleted item)') : null,
  maxUses: p.maxUses, uses: p.uses, createdAt: p.createdAt, expiresAt: p.expiresAt, status: promoStatus(p) });

/* ----------------------------------------------------------------- uploads */
function decodeImage(dataUrl, maxBytes) {
  if (typeof dataUrl !== 'string') fail(400, 'Image is required');
  const comma = dataUrl.indexOf(',');
  if (comma < 0 || !/^data:image\/(png|jpeg|gif|webp);base64$/.test(dataUrl.slice(0, comma))) fail(400, 'Image must be PNG, JPG, GIF or WEBP');
  const buf = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  if (!buf.length) fail(400, 'Image is empty');
  if (buf.length > maxBytes) fail(400, 'Image is too large (max ' + Math.round(maxBytes / 1048576) + ' MB)');
  let ext = null;
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') ext = 'png';
  else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ext = 'jpg';
  else if (buf.slice(0, 4).toString() === 'GIF8') ext = 'gif';
  else if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') ext = 'webp';
  if (!ext) fail(400, 'That file is not a real image');
  return { buf, ext };
}
function imageDimensions(dataUrl, maxBytes) {
  const { buf, ext } = decodeImage(dataUrl, maxBytes);
  if (ext === 'png' && buf.length >= 24) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), ext };
  if (ext === 'gif' && buf.length >= 10) return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8), ext };
  if (ext === 'jpg') {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      while (buf[i] === 0xff) i++;
      const marker = buf[i++];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (i + 1 >= buf.length) break;
      const len = buf.readUInt16BE(i); if (len < 2 || i + len > buf.length) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && len >= 7)
        return { width: buf.readUInt16BE(i + 5), height: buf.readUInt16BE(i + 3), ext };
      i += len;
    }
  }
  if (ext === 'webp' && buf.length >= 30) {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), ext };
    if (kind === 'VP8L' && buf[20] === 0x2f) {
      const b1=buf[21],b2=buf[22],b3=buf[23],b4=buf[24];
      return { width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)), ext };
    }
    if (kind === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a)
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, ext };
  }
  return { width: 0, height: 0, ext };
}
function requireClassicTemplate(dataUrl, maxBytes, label) {
  const d = imageDimensions(dataUrl, maxBytes);
  if (d.width !== 585 || d.height !== 559) fail(400, (label || 'Classic clothing') + ' must use the official 585×559 Roblox template (received ' + (d.width || 'unknown') + '×' + (d.height || 'unknown') + ').');
  if (!['png', 'webp'].includes(d.ext)) fail(400, (label || 'Classic clothing') + ' must be a transparent PNG or WebP template; JPEG templates create solid background patches on the avatar.');
  return d;
}
function storeImage(dataUrl, maxBytes) {
  const { buf, ext } = decodeImage(dataUrl, maxBytes);
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  queueNeonFile('uploads', name, buf);
  return name;
}
function storeAssetFile(f) {
  if (!f) return null;
  const orig = String(f.name || 'asset').replace(/[^\w.\- ]/g, '_').slice(0, 80);
  const ext = (orig.split('.').pop() || '').toLowerCase();
  if (!ASSET_EXT.includes(ext)) fail(400, 'Asset file type not allowed (' + ASSET_EXT.join(', ') + ')');
  const raw = String(f.data || ''); const buf = Buffer.from(raw.slice(raw.indexOf(',') + 1), 'base64');
  if (!buf.length) fail(400, 'Asset file is empty');
  if (buf.length > 5 * 1048576) fail(400, 'Asset file too large (max 5 MB)');
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(FILES, name), buf);
  queueNeonFile('assets', name, buf);
  return { file: name, orig };
}
function storePlaceFile(f) {
  if (!f || typeof f !== 'object') fail(400, 'Upload the game place file (.rbxl).');
  const orig = String(f.name || 'place.rbxl').replace(/[^\w.\- ]/g, '_').slice(0, 100);
  if (!/\.rbxl$/i.test(orig)) fail(400, 'Game place files must use the .rbxl extension.');
  const raw = String(f.data || '');
  const comma = raw.indexOf(',');
  const encoded = comma >= 0 ? raw.slice(comma + 1) : raw;
  if (!encoded || !/^[A-Za-z0-9+/=\r\n]+$/.test(encoded)) fail(400, 'The .rbxl file could not be read. Please choose it again.');
  const buf = Buffer.from(encoded, 'base64');
  if (!buf.length) fail(400, 'The .rbxl file is empty.');
  if (buf.length > 50 * 1048576) fail(400, 'The .rbxl file is too large (maximum 50 MB).');
  const name = crypto.randomBytes(16).toString('hex') + '.rbxl';
  fs.writeFileSync(path.join(FILES, name), buf);
  queueNeonFile('assets', name, buf);
  return { file: name, orig, size: buf.length };
}
function delItemFiles(it) {
  try { fs.unlinkSync(path.join(UPLOADS, it.image)); } catch (e) {}
  if (it.image) queueNeonFileDelete('uploads', it.image);
  if (it.texture) { try { fs.unlinkSync(path.join(UPLOADS, it.texture)); } catch (e) {} queueNeonFileDelete('uploads', it.texture); }
  if (it.assetFile) { try { fs.unlinkSync(path.join(FILES, it.assetFile.file)); } catch (e) {} queueNeonFileDelete('assets', it.assetFile.file); }
}
function readPlacement(body, it) {
  const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  if (body.offset && typeof body.offset === 'object') it.offset = { x: num(body.offset.x, 0, -20, 20), y: num(body.offset.y, 0, -20, 20), z: num(body.offset.z, 0, -20, 20) };
  if (body.scale !== undefined) it.scale = num(body.scale, 0, 0, 100);
  if (body.rot !== undefined) it.rot = num(body.rot, 0, -360, 360);
  if (body.color !== undefined) it.color = /^#[0-9a-fA-F]{6}$/.test(String(body.color)) ? String(body.color) : null;
}
function makePromo(body, admin) {
  let code = cleanText(body.code, 30).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) code = crypto.randomBytes(5).toString('hex').toUpperCase();
  if (code.length < 3) fail(400, 'Code must be at least 3 characters');
  if (db.promoCodes.some(p => p.code === code)) fail(409, 'That code already exists');
  let rewardType = String(body.rewardType || 'temps'); if (rewardType === 'currency') rewardType = 'temps';
  if (!['temps', 'tix', 'item'].includes(rewardType)) fail(400, 'Reward must be Temps, Tix or an item');
  const rewardValue = Math.floor(Number(body.rewardValue));
  if (!(rewardValue >= 1)) fail(400, rewardType === 'item' ? 'Enter the item ID' : 'Enter an amount of 1 or more');
  if (rewardType !== 'item' && rewardValue > 10000000) fail(400, 'Amount is too large');
  if (rewardType === 'item' && !db.items.some(i => i.id === rewardValue && i.status === 'approved')) fail(404, 'No approved item with that ID');
  const maxUses = Math.max(0, Math.floor(Number(body.maxUses || 0)));
  let ms = 0;
  if (body.activeSeconds) ms = Math.floor(Number(body.activeSeconds)) * 1000;            // older field name
  else if (Number(body.durationValue) > 0) {
    const u = UNIT_MS[String(body.durationUnit || 'hours').toLowerCase()]; if (!u) fail(400, 'Unit must be seconds, minutes, hours or days');
    ms = Math.floor(Number(body.durationValue)) * u;
  }
  if (ms < 0 || ms > 3650 * 86400000) fail(400, 'That time limit is out of range');
  const p = { id: nid(), code, rewardType, rewardValue, maxUses, uses: 0, createdAt: Date.now(), expiresAt: ms > 0 ? Date.now() + ms : null, active: true, claimedBy: [] };
  db.promoCodes.push(p); save(); log(admin, 'created promo code', code);
  return p;
}

/* ------------------------------------------------------------------- API */

const BAD_WORDS = [
  'fuck','fucking','motherfucker','shit','bullshit','bitch','bastard','cunt','asshole','dickhead','dick','pussy',
  'nigger','nigga','faggot','dyke','retard','tranny','kys','kill yourself','go die','i will kill you','rape','rapist',
  'porn','pornography','hentai','onlyfans','whore','slut'
];
function normalizeModerationText(value) {
  // Normalize accents, invisible separators, common Cyrillic/Greek lookalikes,
  // and common leetspeak. This is deterministic and needs no third-party API.
  return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    .replace(/[а]/g, 'a').replace(/[в]/g, 'b').replace(/[с]/g, 'c').replace(/[е]/g, 'e')
    .replace(/[н]/g, 'h').replace(/[іı]/g, 'i').replace(/[к]/g, 'k').replace(/[м]/g, 'm')
    .replace(/[о]/g, 'o').replace(/[р]/g, 'p').replace(/[т]/g, 't').replace(/[х]/g, 'x')
    .replace(/[у]/g, 'y').replace(/[ѕ]/g, 's').replace(/[ӏ]/g, 'l')
    .replace(/[α]/g, 'a').replace(/[β]/g, 'b').replace(/[ε]/g, 'e').replace(/[ι]/g, 'i')
    .replace(/[κ]/g, 'k').replace(/[ο]/g, 'o').replace(/[ρ]/g, 'p').replace(/[τ]/g, 't')
    .replace(/[χ]/g, 'x').replace(/[υ]/g, 'y')
    .replace(/[@4]/g, 'a').replace(/[3€]/g, 'e').replace(/[1!|]/g, 'i')
    .replace(/[0]/g, 'o').replace(/[5$]/g, 's').replace(/[7]/g, 't').replace(/8/g, 'b');
}
function containsInappropriateText(value) {
  const normalizedRaw = normalizeModerationText(value);
  // A second variant collapses repeated characters (e.g. fuuuck) to catch simple evasions.
  const variants = [normalizedRaw, normalizedRaw.replace(/([a-z])\1+/g, '$1')];
  for (const candidate of variants) {
    const normalized = candidate.replace(/[^a-z0-9]+/g, ' ').trim();
    const words = normalized.split(/\s+/).filter(Boolean), wordSet = new Set(words);
    if (BAD_WORDS.some(w => w.includes(' ') ? (' ' + normalized + ' ').includes(' ' + w + ' ') : wordSet.has(w))) return true;
    const chunks = candidate.split(/\s+/).map(x => x.replace(/[^a-z0-9]/g, '')).filter(Boolean);
    for (const chunk of chunks) if (BAD_WORDS.some(w => !w.includes(' ') && w.length >= 4 && chunk.includes(w))) return true;
    // Also catch words typed with spaces between each character (f u c k).
    let run = '';
    for (const token of chunks) {
      if (token.length === 1) { run += token; if (BAD_WORDS.some(w => !w.includes(' ') && w.length >= 4 && run.includes(w))) return true; }
      else run = '';
    }
  }
  return false;
}


function moderationMessage(value, kind) {
  if (!containsInappropriateText(value)) return null;
  return kind === 'username' ? 'That username may be inappropriate. Please choose another.' :
    kind === 'description' ? 'That description may be inappropriate. Please edit it before saving.' :
    kind === 'item' ? 'That item name or description may be inappropriate.' :
    kind === 'chat' ? 'That message may be inappropriate. Please rephrase it.' :
    'This text may be inappropriate. Please edit it.';
}

const discordOAuthStates = new Map();
const discordSignupTickets = new Map();
function discordConfig() {
  const d = config.discord || {};
  return {
    clientId: process.env.DISCORD_CLIENT_ID || d.clientId || '',
    clientSecret: process.env.DISCORD_CLIENT_SECRET || d.clientSecret || '',
    redirectUri: process.env.DISCORD_REDIRECT_URI || d.redirectUri || `http://localhost:${config.port}/auth/discord/callback`,
    guildId: process.env.DISCORD_GUILD_ID || d.guildId || '',
    botToken: process.env.DISCORD_BOT_TOKEN || d.botToken || '',
    inviteUrl: process.env.DISCORD_INVITE_URL || d.inviteUrl || ''
  };
}
function discordOAuthReady() { const d = discordConfig(); return !!(d.clientId && d.clientSecret && d.redirectUri); }
function discordGuildReady() { const d = discordConfig(); return !!(d.guildId && d.botToken); }
function discordReady() { return discordOAuthReady() && discordGuildReady(); }
function redirect(res, to) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); }
function redirectDiscordError(res, mode, code) { const page = mode === 'link' ? '/settings' : mode === 'signup' ? '/signup' : '/login'; redirect(res, page + '?discordError=' + encodeURIComponent(code)); }
async function handleDiscordAuth(req, res, url) {
  if (req.method !== 'GET') { sendError(res, 405); return true; }
  const d = discordConfig();
  if (url.pathname === '/auth/discord') {
    const requestedMode = url.searchParams.get('mode');
    const mode = requestedMode === 'link' ? 'link' : requestedMode === 'signup' ? 'signup' : 'login';
    let linkUser = null;
    if (mode === 'link') { linkUser = getUser(req); if (!linkUser) { redirect(res, '/login?discordError=login_required'); return true; } }
    if (!discordOAuthReady()) { redirectDiscordError(res, mode, 'discord_not_configured'); return true; }
    const state = crypto.randomBytes(24).toString('hex');
    discordOAuthStates.set(state, { mode, userId: linkUser && linkUser.id, exp: Date.now() + 10 * 60 * 1000 });
    for (const [key, item] of discordOAuthStates) if (item.exp < Date.now()) discordOAuthStates.delete(key);
    const q = new URLSearchParams({ client_id: d.clientId, redirect_uri: d.redirectUri, response_type: 'code', scope: 'identify email', state, prompt: 'consent' });
    redirect(res, 'https://discord.com/oauth2/authorize?' + q.toString()); return true;
  }
  if (url.pathname === '/auth/discord/callback') {
    const state = url.searchParams.get('state') || '', stateInfo = discordOAuthStates.get(state);
    discordOAuthStates.delete(state);
    if (url.searchParams.get('error')) { redirectDiscordError(res, stateInfo && stateInfo.mode, 'discord_authorization_denied'); return true; }
    if (!stateInfo || stateInfo.exp < Date.now() || !url.searchParams.get('code')) { redirectDiscordError(res, 'login', 'discord_state_invalid'); return true; }
    if (!discordOAuthReady()) { redirectDiscordError(res, stateInfo.mode, 'discord_not_configured'); return true; }
    try {
      const tokenResponse = await fetch('https://discord.com/api/v10/oauth2/token', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({ client_id:d.clientId, client_secret:d.clientSecret, grant_type:'authorization_code', code:url.searchParams.get('code'), redirect_uri:d.redirectUri }) });
      const tokenText = await tokenResponse.text();
      let token = {};
      try { token = JSON.parse(tokenText); } catch (_) {}
      if (!tokenResponse.ok || !token.access_token) {
        console.error('[Discord OAuth token exchange]', tokenResponse.status, String(token.error || ''), String(token.error_description || tokenText).slice(0, 250));
        redirectDiscordError(res, stateInfo.mode, 'discord_token_rejected'); return true;
      }
      const meResponse = await fetch('https://discord.com/api/v10/users/@me', { headers:{Authorization:'Bearer '+token.access_token} });
      const meText = await meResponse.text(); let dUser = {};
      try { dUser = JSON.parse(meText); } catch (_) {}
      if (!meResponse.ok || !/^\d{17,20}$/.test(String(dUser.id || ''))) {
        console.error('[Discord OAuth identity lookup]', meResponse.status, String(dUser.message || dUser.error || meText).slice(0, 250));
        redirectDiscordError(res, stateInfo.mode, 'discord_identity_rejected'); return true;
      }
      const discordEmail = String(dUser.email || '').trim().toLowerCase();
      if (dUser.verified !== true || !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(discordEmail)) {
        console.warn('[Discord OAuth] Account ID ' + String(dUser.id) + ' did not supply a verified email address.');
        redirectDiscordError(res, stateInfo.mode, 'discord_email_unverified'); return true;
      }
      const discordId = String(dUser.id);
      const discordUsername = cleanText((dUser.global_name || dUser.username || '') + (dUser.discriminator && dUser.discriminator !== '0' ? '#' + dUser.discriminator : ''), 37);
      const linked = db.users.find(u => String(u.discordId || '') === discordId);

      // Existing users already linked by Discord ID can sign in without a bot join.
      if (stateInfo.mode !== 'link' && linked) {
        if (isBanned(linked)) { redirect(res, '/login?discordError=account_banned'); return true; }
        startSession(res, linked); redirect(res, '/home?discord=connected'); return true;
      }

      // Recover an existing Temporia account whose email matches Discord's verified
      // email. This is an authenticated provider proof, not a public email-to-ID lookup.
      // Refuse automatic linking if that account is already linked to another Discord ID.
      if (stateInfo.mode !== 'link') {
        const emailAccount = db.users.find(u => String(u.email || '').trim().toLowerCase() === discordEmail);
        if (emailAccount) {
          if (isBanned(emailAccount)) {
            redirect(res, (stateInfo.mode === 'signup' ? '/signup' : '/login') + '?discordError=account_banned'); return true;
          }
          // Do not silently steal an existing account already connected to another Discord ID.
          if (emailAccount.discordId && String(emailAccount.discordId) !== discordId) {
            redirect(res, (stateInfo.mode === 'signup' ? '/signup' : '/login') + '?discordError=discord_email_link_conflict'); return true;
          }
          emailAccount.discordId = discordId;
          emailAccount.discordUsername = discordUsername;
          emailAccount.emailVerified = true;
          save();
          startSession(res, emailAccount);
          redirect(res, '/home?discord=connected'); return true;
        }
        // Discord login on the login page must match an existing Temporia account.
        // Signup mode falls through below and gets a verified-email signup ticket.
        if (stateInfo.mode === 'login') {
          redirect(res, '/login?discordError=discord_account_not_found'); return true;
        }
      }

      if (stateInfo.mode === 'link') {
        const user = db.users.find(u => u.id === stateInfo.userId), current = getUser(req);
        if (!user || !current || current.id !== stateInfo.userId) { redirect(res, '/login?discordError=link_session_expired'); return true; }
        if (linked && linked.id !== user.id) { redirect(res, '/settings?discordError=discord_already_linked'); return true; }
        if (String(user.email || '').trim().toLowerCase() !== discordEmail) { redirect(res, '/settings?discordError=discord_email_mismatch'); return true; }
        user.discordId = discordId; user.discordUsername = discordUsername; user.emailVerified = true; save();
        startSession(res, user); redirect(res, '/settings?discord=linked'); return true;
      }

      // Discord's verified email proves control of the email. No bot token, guild ID,
      // guild lookup, or guilds.join permission is required for this verification.
      const ticket = crypto.randomBytes(32).toString('hex');
      discordSignupTickets.set(ticket, { discordId, discordUsername, discordEmail, emailVerified:true, expiresAt:Date.now()+15*60*1000 });
      for (const [key, item] of discordSignupTickets) if (item.expiresAt < Date.now()) discordSignupTickets.delete(key);
      redirect(res, '/signup?discordVerified=1&discordTicket=' + encodeURIComponent(ticket)); return true;
    } catch (e) {
      console.error('[Discord OAuth]', e.message);
      redirectDiscordError(res, stateInfo.mode, 'discord_auth_failed'); return true;
    }
  }
  return false;
}

async function api(req, res, url) {
  const m = req.method, p = url.pathname;
  let body = {};
  if (m === 'POST') {
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) fail(415, 'JSON only');
    body = await readBody(req, 70 * 1048576);
  }
  let g;

  /* ---- public ---- */
  if (m === 'GET' && p === '/api/stats') return send(res, 200, { users: db.users.length, announcement: db.settings.announcement || '', maintenanceMode: !!db.settings.maintenanceMode, ugcMode: !!db.settings.ugcMode });
  if (m === 'GET' && p === '/api/discord/status') { return send(res,200,{enabled:discordOAuthReady(),method:'verified-discord-email'}); }
  if (m === 'POST' && p === '/api/password/forgot') {
    const identifier = cleanText(body.identifier || body.email || '', 254).toLowerCase();
    const genericMessage = 'If an account matches that username or email and can receive mail, a password reset link will be sent shortly.';
    const ipKey = 'pwforgot-ip:' + clientIp(req);
    const idKey = 'pwforgot-id:' + identifier;
    if (limited(ipKey, 5, 3600000) || limited(idKey, 3, 3600000)) {
      // Same outward response avoids creating an account-enumeration signal.
      return send(res, 200, { ok: true, message: genericMessage });
    }
    const user = identifier ? db.users.find(u => String(u.email || '').toLowerCase() === identifier || String(u.usernameLower || u.username || '').toLowerCase() === identifier) : null;
    if (!user || !user.email || isBanned(user)) return send(res, 200, { ok: true, message: genericMessage });
    const token = crypto.randomBytes(32).toString('hex');
    db.passwordResetTokens = (db.passwordResetTokens || []).filter(t => t.userId !== user.id && t.exp > Date.now());
    db.passwordResetTokens.push({ userId: user.id, tokenHash: sha(token), exp: Date.now() + 3600000 });
    save();
    const sent = await sendPasswordResetEmail(user, token);
    if (!sent) {
      db.passwordResetTokens = db.passwordResetTokens.filter(t => t.tokenHash !== sha(token));
      save();
    }
    return send(res, 200, { ok: true, message: genericMessage });
  }
  if (m === 'POST' && p === '/api/password/reset') {
    const token = String(body.token || '');
    const password = String(body.password || '');
    if (!/^[a-f0-9]{64}$/.test(token)) fail(400, 'This password reset link is invalid or expired. Request a new one and try again.');
    if (password.length < 8 || password.length > 128) fail(400, 'Password must be 8-128 characters.');
    const entry = (db.passwordResetTokens || []).find(t => t.tokenHash === sha(token) && t.exp > Date.now());
    if (!entry) fail(400, 'This password reset link is invalid or expired. Request a new one and try again.');
    const user = db.users.find(u => u.id === entry.userId);
    if (!user) fail(400, 'The account for this reset link no longer exists.');
    user.passHash = await hashPw(password);
    db.passwordResetTokens = db.passwordResetTokens.filter(t => t.userId !== user.id);
    killSessions(user.id);
    save();
    return send(res, 200, { ok: true, message: 'Password changed. You can now log in with your new password.' });
  }
  if (m === 'POST' && p === '/api/verify-email') {
    const token = String(body.token || '');
    if (!/^[a-f0-9]{64}$/.test(token)) fail(400, 'This verification link is invalid or expired.');
    const entry = db.emailVerificationTokens.find(t => t.tokenHash === sha(token) && t.exp > Date.now());
    if (!entry) fail(400, 'This verification link is invalid or expired. Please request a new one from Settings.');
    const user = db.users.find(u => u.id === entry.userId);
    if (!user) fail(400, 'The account for this verification link no longer exists.');
    user.emailVerified = true; user.emailVerifiedAt = Date.now();
    db.emailVerificationTokens = db.emailVerificationTokens.filter(t => t !== entry); save();
    return send(res, 200, { ok: true, emailVerified: true, userId: user.id });
  }
  if (m === 'POST' && p === '/api/email-verification/resend') {
    const user = needUser(req);
    if (user.emailVerified) return send(res, 200, { ok: true, alreadyVerified: true, message: 'Your email is already verified.' });
    if (limited('ev:' + user.id, 3, 3600000)) fail(429, 'Too many verification emails requested. Try again in an hour.');
    const sent = await createAndSendVerification(user);
    if (!sent) fail(503, 'Email could not be sent. Configure RESEND_API_KEY, EMAIL_FROM, and APP_BASE_URL on the server, then try again.');
    return send(res, 200, { ok: true, message: 'Verification email sent. Check your inbox and spam folder.' });
  }
  if (m === 'GET' && p === '/api/discord/pending') { const ticket=String(url.searchParams.get('ticket')||''), pending=discordSignupTickets.get(ticket); if(!pending||pending.expiresAt<Date.now()) fail(400,'Discord email verification expired. Connect Discord again.'); return send(res,200,{username:pending.discordUsername,id:pending.discordId,email:pending.discordEmail,emailVerified:pending.emailVerified===true,expiresAt:pending.expiresAt}); }
  if (m === 'POST' && p === '/api/moderate') { const text=cleanText(body.text,1000), kind=String(body.kind||'text'); const message=moderationMessage(text,kind); return send(res,200,{ok:!message,inappropriate:!!message,message:message||''}); }
  if (m === 'GET' && p === '/api/rcc/status') return send(res, 200, await getRccStatus());
  // Legacy RCC CharacterAppearance endpoint: RCCService2018 fetches this XML while loading a character.
  if (m === 'GET' && p === '/api/rcc/character') {
    const id = Number(url.searchParams.get('userId'));
    const u = db.users.find(x => x.id === id);
    if (!u) fail(404, 'User not found');
    const worn = (u.wearing || []).map(wid => db.items.find(it => it.id === wid)).filter(Boolean);
    const colorIds = { '#f2f3f3':194, '#e5e4df':208, '#a3a2a5':194, '#635f62':199, '#1b2a35':21, '#c4281c':21, '#da8541':125, '#f5cd30':24, '#fdea8d': yellowBrickColor(), '#a4bd47':119, '#4b974b': greenBrickColor(), '#287f47':28, '#0d69ac':23, '#6e99ca':102, '#04afec':45, '#203a56':26, '#6b327c':104, '#e8bac8': pinkBrickColor(), '#d7c59a': tanBrickColor(), '#cc8e69': tanBrickColor(), '#a05f35': brownBrickColor(), '#694028': brownBrickColor(), '#ffcc99': tanBrickColor(), '#74869d': 102 };
    const partNames = { head:'HeadColor', torso:'TorsoColor', leftArm:'LeftArmColor', rightArm:'RightArmColor', leftLeg:'LeftLegColor', rightLeg:'RightLegColor' };
    // RCC's legacy BodyColors accepts BrickColor IDs, not arbitrary RGB values.
    // Pick the nearest known palette color for custom Advanced swatches instead of
    // incorrectly turning every unsupported color yellow.
    function nearestBrickColor(hex) {
      hex = String(hex || '#f5cd30').toLowerCase();
      if (Object.prototype.hasOwnProperty.call(colorIds, hex)) return colorIds[hex];
      const m = /^#?([0-9a-f]{6})$/.exec(hex); if (!m) return 24;
      const rgb = [parseInt(m[1].slice(0,2),16), parseInt(m[1].slice(2,4),16), parseInt(m[1].slice(4,6),16)];
      let best = 24, dist = Infinity;
      for (const [known, id] of Object.entries(colorIds)) {
        const k = /^#?([0-9a-f]{6})$/i.exec(known); if (!k) continue;
        const c = [parseInt(k[1].slice(0,2),16), parseInt(k[1].slice(2,4),16), parseInt(k[1].slice(4,6),16)];
        const d = (rgb[0]-c[0])**2 + (rgb[1]-c[1])**2 + (rgb[2]-c[2])**2;
        if (d < dist) { dist = d; best = id; }
      }
      return best;
    }
    const props = Object.entries(partNames).map(([part,name]) => `<int name="${name}">${nearestBrickColor((u.colors||{})[part]||'#f5cd30')}</int>`).join('');
    const itemsXml = worn.filter(it => ['Shirt','Pants','T-Shirt'].includes(it.type) && (it.texture || it.image)).map(it => {
      const cls = it.type === 'Shirt' ? 'Shirt' : it.type === 'Pants' ? 'Pants' : 'ShirtGraphic';
      const prop = it.type === 'Shirt' ? 'ShirtTemplate' : it.type === 'Pants' ? 'PantsTemplate' : 'Graphic';
      // The catalog image is only a preview. Classic clothing must use its uploaded
      // template/texture file when one exists; fall back to the preview only for old items.
      const clothingFile = it.texture || it.image;
      if (!clothingFile) return '';
      const origin = String(process.env.RCC_PUBLIC_BASE_URL || `http://127.0.0.1:${config.port || 3000}`).replace(/\/$/, '');
      const value = `${origin}/uploads/${encodeURIComponent(clothingFile)}`;
      return `<Item class="${cls}" referent="RBX${it.id}"><Properties><string name="Name">${xmlEscape(it.name||it.type)}</string><Content name="${prop}"><url>${xmlEscape(value)}</url></Content></Properties></Item>`;
    }).join('');
    const faceXml = worn.filter(it => it.type === 'Face' && (it.texture || it.image)).map(it => {
      const faceFile = it.texture || it.image;
      const origin = String(process.env.RCC_PUBLIC_BASE_URL || `http://127.0.0.1:${config.port || 3000}`).replace(/\/$/, '');
      const value = `${origin}/uploads/${encodeURIComponent(faceFile)}`;
      // A legacy face item is a Decal named "face" on the front (NormalId.Front = 0).
      // The avatar appearance loader attaches it to the character's Head.
      return `<Item class="Decal" referent="RBXFACE${it.id}"><Properties><token name="Face">5</token><string name="Name">face</string><Content name="Texture"><url>${xmlEscape(value)}</url></Content></Properties></Item>`;
    }).join('');
    const xmlBody = `<?xml version="1.0" encoding="utf-8"?><roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" version="4"><Item class="Model" referent="RBX0"><Properties><string name="Name">CharacterAppearance</string></Properties><Item class="BodyColors" referent="RBX1"><Properties><string name="Name">Body Colors</string>${props}</Properties></Item>${itemsXml}${faceXml}</Item></roblox>`;
    res.writeHead(200, { 'Content-Type':'application/xml; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' }); return res.end(xmlBody);
  }
  if (m === 'GET' && p === '/api/rcc/render-me.png') {
    const user = needUser(req); let png;
    try { png = await renderAvatar(user.id); } catch (e) { console.error('[RCC render-me]', e.message); throw e; }
    res.writeHead(200, { 'Content-Type':'image/png', 'Content-Length':png.length, 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' }); return res.end(png);
  }
  const publicRender = p.match(/^\/api\/rcc\/render\/(\d+)\.png$/);
  if (m === 'GET' && publicRender) {
    const userId = Number(publicRender[1]); if (!db.users.some(u => u.id === userId)) fail(404, 'User not found');
    let png; try { png = await renderAvatar(userId); } catch (e) { console.error('[RCC render user ' + userId + ']', e.message); throw e; }
    res.writeHead(200, { 'Content-Type':'image/png', 'Content-Length':png.length, 'Cache-Control':'public, max-age=60', 'X-Content-Type-Options':'nosniff' }); return res.end(png);
  }
  if (m === 'GET' && p === '/api/me') { const u = getUser(req); return send(res, 200, { user: u ? ownUser(u) : null }); }
  if (m === 'GET' && p === '/api/places') return send(res, 200, { places: db.places.map(x => ({ id: x.id, name: x.name, imageUrl: '/uploads/' + x.image, creator: x.creator, playing: x.playing || 0, hasPlaceFile: !!(x.placeFile && x.placeFile.file), placeFileUrl: x.placeFile && x.placeFile.file ? '/api/places/' + x.id + '/file' : null })) });
  // Launch metadata for the Windows Temporia launcher. The place file itself remains
  // served by the existing /file route, with the same persistent storage and checks.
  if (m === 'GET' && (g = p.match(/^\/api\/places\/(\d+)\/launch-info$/))) {
    const place = db.places.find(x => x.id === Number(g[1]));
    if (!place) fail(404, 'Game not found.');
    if (!place.placeFile || !place.placeFile.file) fail(404, 'This game has no uploaded .rbxl place file.');
    const filePath = '/api/places/' + place.id + '/file';
    return send(res, 200, { ok: true, gameId: place.id, gameName: place.name, placeFileName: place.placeFile.orig || 'place.rbxl', placeFileUrl: filePath, protocol: 'temporia://play' });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/places\/(\d+)\/file$/))) {
    const place = db.places.find(x => x.id === Number(g[1]));
    if (!place || !place.placeFile || !place.placeFile.file) fail(404, 'This game has no uploaded .rbxl place file.');
    const fp = path.join(FILES, path.basename(place.placeFile.file));
    if (!fs.existsSync(fp)) fail(404, 'The uploaded place file is unavailable on this server.');
    res.writeHead(200, { 'Content-Type':'application/octet-stream', 'Content-Disposition':'attachment; filename="' + (String(place.name || 'TemporiaPlace').replace(/[^A-Za-z0-9_-]/g, '_').slice(0,60) || 'TemporiaPlace') + '.rbxl"', 'Content-Length':fs.statSync(fp).size, 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' });
    return fs.createReadStream(fp).pipe(res);
  }


  if (m === 'GET' && p === '/api/captcha') {
    const a = crypto.randomInt(2, 10), b = crypto.randomInt(1, 9), token = crypto.randomBytes(18).toString('hex');
    db.captchaChallenges[token] = { answer: String(a + b), exp: Date.now() + 5 * 60 * 1000 };
    for (const [k,v] of Object.entries(db.captchaChallenges)) if (v.exp < Date.now()) delete db.captchaChallenges[k];
    return send(res, 200, { token, question: `What is ${a} + ${b}?` });
  }
  if (m === 'GET' && p === '/api/money/transactions') {
    const u = needUser(req);
    return send(res, 200, { transactions: db.transactions.filter(t => t.userId === u.id || t.counterpartyId === u.id).slice(-100).reverse() });
  }
  // A trusted server-side combat game can report a single kill. Do not call this from the browser;
  // keep combatGameSecret private in config.json or TEMPORIA_COMBAT_GAME_SECRET.
  if (m === 'POST' && p === '/api/game/combat/kill') {
    const expected = String(process.env.TEMPORIA_COMBAT_GAME_SECRET || config.combatGameSecret || '');
    const supplied = String(req.headers['x-combat-game-key'] || '');
    if (!expected) fail(503, 'Combat kill reporting is disabled. Configure combatGameSecret on the server.');
    const eb = Buffer.from(expected), sb = Buffer.from(supplied);
    if (eb.length !== sb.length || !crypto.timingSafeEqual(eb, sb)) fail(403, 'Invalid combat game key');
    const killer = findUser(body.killerUserId || body.userId || body.username);
    const victim = body.victimUserId ? findUser(body.victimUserId) : null;
    if (!killer || isBanned(killer)) fail(404, 'Killer account not found');
    if (victim && victim.id === killer.id) fail(400, 'Self-eliminations do not count as combat kills');
    killer.combatKills = Math.max(0, Number(killer.combatKills || 0)) + 1;
    save();
    return send(res, 200, { ok:true, userId:killer.id, combatKills:killer.combatKills, awardedBloxxer:killer.combatKills >= 250, badges:badgesForUser(killer) });
  }
  if (m === 'POST' && p === '/api/profile') {
    const u = needUser(req);
    const username = cleanText(body.username, 20), description = cleanText(body.description, 500);
    if (username.length < 3 || username.length > 20 || !/^[A-Za-z0-9_]+(?: [A-Za-z0-9_]+)?$/.test(username)) fail(400, 'Username must be 3-20 letters, numbers or underscores, with at most one single space');
    if (RESERVED.includes(username.toLowerCase()) && u.role !== 'admin') fail(400, 'That username is reserved');
    if (db.users.some(x => x.id !== u.id && x.usernameLower === username.toLowerCase())) fail(409, 'That username is taken');
    if (containsInappropriateText(username) || containsInappropriateText(description)) fail(400, 'That text may be inappropriate. Please change it.');
    const nameChanged = username.toLowerCase() !== u.usernameLower;
    const usernameChangeCost = 1000;
    if (nameChanged && Number(u.balance || 0) < usernameChangeCost) fail(402, 'Changing your username costs 1,000 Robux (R$). You do not have enough balance.');
    const previousName = u.username;
    if (nameChanged) {
      u.balance -= usernameChangeCost;
      db.transactions.push({ id:nid(), userId:u.id, counterpartyId:null, counterpartyName:'Temporia', type:'username_change', amount:usernameChangeCost, currency:'R$', description:'Username change: ' + previousName + ' → ' + username, createdAt:Date.now() });
    }
    u.username = username; u.usernameLower = username.toLowerCase(); u.description = description; save();
    return send(res, 200, { user: ownUser(u), usernameChanged: nameChanged, charged: nameChanged ? usernameChangeCost : 0 });
  }
  if (m === 'GET' && p === '/api/chat') {
    needUser(req);
    return send(res, 200, { messages: db.chatMessages.slice(-100).map(x => ({...x})) });
  }
  if (m === 'POST' && p === '/api/chat') {
    const u = needUser(req), message = cleanText(body.message, 300);
    if (!message) fail(400, 'Write a message first');
    if (containsInappropriateText(message)) fail(400, 'That message may be inappropriate. Please rephrase it.');
    if (limited('chat:'+u.id, 8, 10000)) fail(429, 'You are sending messages too quickly');
    db.chatMessages.push({ id: nid(), userId: u.id, username: u.username, message, createdAt: Date.now() });
    if (db.chatMessages.length > 500) db.chatMessages.splice(0, db.chatMessages.length - 500);
    save(); return send(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/signup') {
    if (db.settings.maintenanceMode) fail(503, 'Sign-ups are temporarily closed while Temporia is in maintenance mode.');
    // Signup attempts are not rate-limited by IP. CAPTCHA and account validation remain enabled.
    const captcha = db.captchaChallenges[String(body.captchaToken || '')];
    if (!captcha || captcha.exp < Date.now() || String(body.captchaAnswer || '').trim() !== captcha.answer) fail(400, 'Complete the CAPTCHA correctly');
    delete db.captchaChallenges[String(body.captchaToken)];
    const username = cleanText(body.username, 20), email = cleanText(body.email, 254).toLowerCase();
    const password = String(body.password || '');
    const discordTicket = String(body.discordTicket || ''), pendingDiscord = discordTicket ? discordSignupTickets.get(discordTicket) : null;
    if (!discordOAuthReady()) fail(503, 'Discord verified-email signup is not configured. The administrator must configure the Discord application ID, client secret, and callback URL.');
    if (!pendingDiscord || pendingDiscord.expiresAt < Date.now() || pendingDiscord.emailVerified !== true) fail(403, 'Connect a Discord account with a verified email address before creating your Temporia account.');
    if (username.length && moderationMessage(username, 'username')) fail(400, moderationMessage(username, 'username'));
    const dUser = pendingDiscord.discordUsername, dId = pendingDiscord.discordId;
    const discordEmail = String(pendingDiscord.discordEmail || '').trim().toLowerCase();
    if (!discordEmail || email !== discordEmail) fail(403, 'The email you entered must exactly match the verified email on your connected Discord account. Click Verify email with Discord again to verify a different email.');
    if (username.length < 3 || username.length > 20 || !/^[A-Za-z0-9_]+(?: [A-Za-z0-9_]+)?$/.test(username)) fail(400, 'Username must be 3-20 letters, numbers or underscores, with at most one single space');
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) fail(400, 'Enter a valid email address');
    if (WHITELIST.length && !WHITELIST.some(w => w === email || (w[0] === '@' && email.endsWith(w)))) fail(403, 'Sign-ups are limited to approved email addresses');
    if (password.length < 8 || password.length > 128) fail(400, 'Password must be 8-128 characters');
    // Discord display names/global names may contain spaces and Unicode; do not
    // validate them using Temporia username rules. The ID is supplied by Discord OAuth.
    if (!dUser || String(dUser).length > 37) fail(400, 'Could not read your Discord display name. Connect Discord again.');
    if (!/^\d{17,20}$/.test(dId)) fail(400, 'Discord ID must be 17-20 digits');
    const lower = username.toLowerCase();
    const configuredRole = configuredStaffRole({ usernameLower: lower, email });
    const willBeAdmin = configuredRole === 'admin';
    if (RESERVED.includes(lower) && !willBeAdmin) fail(400, 'That username is reserved');
    if (db.users.some(u => u.usernameLower === lower)) fail(409, 'That username is taken');
    if (db.users.some(u => u.email === email)) fail(409, 'That email is already registered');
    if (db.users.some(u => u.discordId === dId)) fail(409, 'That Discord ID is already linked to an account');
    const user = { id: nid(), username, usernameLower: lower, email, emailVerified: true, passHash: await hashPw(password), discordId: dId, discordUsername: dUser,
      role: configuredRole || 'user', configStaffRole: configuredRole || undefined, balance: 100, tickets: 0, inventory: [], favorites: [], wearing: [], wearingPackageParts: {}, colors: {}, rigType: 'R6', savedOutfits: [], following: [], badges: [], combatKills: 0, verified: false,
      createdAt: Date.now(), banned: null };
    // Special onboarding rule explicitly requested for this email: follow every account already on the site.
    if (email === 'ryanscreationz@gmail.com') user.following = db.users.filter(existing => !isBanned(existing)).map(existing => existing.id);
    db.users.push(user); if (pendingDiscord) discordSignupTickets.delete(discordTicket); save();
    if (configuredRole) console.log('  * "' + username + '" has configured staff role ' + configuredRole + '; email verification is still required for panel access.');
    const emailVerificationSent = false; // Discord verified this exact email during OAuth.
    startSession(res, user);
    return send(res, 200, { user: ownUser(user), emailVerificationSent, emailVerifiedByDiscord: true });
  }

  if (m === 'POST' && p === '/api/login') {
    const id = cleanText(body.username, 254).toLowerCase(), password = String(body.password || '');
    const key = 'li:' + clientIp(req) + ':' + id;
    if (limited(key, 8, 600000)) fail(429, 'Too many attempts. Wait 10 minutes and try again.');
    const user = db.users.find(u => u.usernameLower === id || u.email === id);
    const ok = user && await checkPw(password, user.passHash);
    if (!ok) fail(401, 'Invalid username or password');
    if (isBanned(user)) fail(403, 'banned', { reason: user.banned.reason, until: user.banned.until });
    hits.delete(key); startSession(res, user);
    return send(res, 200, { user: ownUser(user) });
  }
  if (m === 'POST' && p === '/api/logout') {
    const tok = parseCookies(req).tsid; if (tok) { delete db.sessions[sha(tok)]; save(); }
    setCookie(res, '', 0); return send(res, 200, { ok: true });
  }

  /* ---- catalog / items ---- */
  if (m === 'GET' && p === '/api/items') {
    const u = getUser(req); const type = url.searchParams.get('type') || '', q = (url.searchParams.get('q') || '').toLowerCase();
    const items = db.items.filter(i => i.status === 'approved' && i.onSale && (!type || i.type === type) && (!q || i.name.toLowerCase().includes(q)))
      .sort((a, b) => b.createdAt - a.createdAt).map(i => pubItem(i, u && u.inventory.includes(i.id), u && u.wearing.includes(i.id)));
    return send(res, 200, { items });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/items\/(\d+)$/))) {
    const u = getUser(req); const it = db.items.find(i => i.id === +g[1]);
    const allowed = it && (it.status === 'approved' || (u && (u.role === 'admin' || u.id === it.creatorId)));
    if (!allowed) fail(404, 'Item not found');
    const c = creatorOf(it);
    return send(res, 200, { item: Object.assign(pubItem(it, u && u.inventory.includes(it.id), u && u.wearing.includes(it.id)),
      { status: it.status, creator: it.creatorName || 'Temporia', creatorUser: c ? { id: c.id, username: c.username, verified: isVerified(c) } : null }) });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/items\/(\d+)\/comments$/))) {
    const it = db.items.find(i => i.id === +g[1] && i.status === 'approved');
    if (!it) fail(404,'Item not found');
    const comments = db.itemComments.filter(c => c.itemId === it.id).slice(-100).reverse().map(c => {
      const author = db.users.find(u => u.id === c.userId);
      return { id:c.id, userId:c.userId, username:author && !isBanned(author) ? author.username : (c.username || 'Deleted user'), verified:!!(author && isVerified(author)), text:c.text, createdAt:c.createdAt };
    });
    return send(res,200,{comments});
  }
  if (m === 'GET' && (g = p.match(/^\/api\/items\/(\d+)\/market$/))) {
    const it = db.items.find(i => i.id === +g[1] && i.status === 'approved');
    if (!it) fail(404, 'Item not found');
    const listings = db.resaleListings.filter(l => l.itemId === it.id && l.status === 'open' && db.users.some(u => u.id === l.sellerId && (u.inventory || []).includes(it.id)))
      .sort((a,b) => a.price-b.price).slice(0,50).map(l => { const seller = db.users.find(u => u.id === l.sellerId); return { id:l.id, itemId:l.itemId, serial:l.serial || null, price:l.price, createdAt:l.createdAt, seller:{id:seller.id,username:seller.username,verified:isVerified(seller)} }; });
    const sales = db.transactions.filter(t => ['purchase','resale_buy'].includes(t.type) && t.itemId === it.id && Number(t.amount) >= 0).slice(-30).map(t => ({ price:Number(t.amount)||0, createdAt:t.createdAt, type:t.type }));
    const avg = sales.length ? Math.round(sales.reduce((sum,t) => sum+t.price,0)/sales.length) : null;
    return send(res,200,{listings,sales,recentAveragePrice:avg,totalSales:it.sales||0});
  }
  if (m === 'GET' && (g = p.match(/^\/api\/items\/(\d+)\/mesh$/))) {
    const u = getUser(req); const it = db.items.find(i => i.id === +g[1]);
    const isApproved = !!(it && it.status === 'approved');
    const isOwner = !!(u && it && (it.creatorId === u.id || (Array.isArray(u.inventory) && u.inventory.includes(it.id))));
    const isAdmin = !!(u && u.role === 'admin');
    if (!it || !it.assetFile || !/\.obj$/i.test(it.assetFile.file) || !(isApproved || isOwner || isAdmin)) fail(404, 'No mesh');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': isApproved ? 'public, max-age=300' : 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return fs.createReadStream(path.join(FILES, path.basename(it.assetFile.file))).pipe(res);
  }

  /* ---- search (people / catalog / clothes / games) ---- */
  if (m === 'GET' && p === '/api/search') {
    const q = (url.searchParams.get('q') || '').toLowerCase().trim();
    const type = url.searchParams.get('type') || 'people';
    if (!q) return send(res, 200, []);
    let out = [];
    if (type === 'all') {
      const idq = /^#?\d+$/.test(q) ? +q.replace('#', '') : null;
      const people = db.users.filter(x => !isBanned(x) && (x.usernameLower.includes(q) || x.id === idq)).slice(0, 4)
        .map(x => ({ id:x.id, username:x.username, online:isOnline(x), verified:isVerified(x), _kind:'user' }));
      const catalog = db.items.filter(i => i.status === 'approved' && i.name.toLowerCase().includes(q)).slice(0, 8)
        .map(i => Object.assign(pubItem(i, false, false), { _kind:'item' }));
      out = people.concat(catalog).slice(0, 8);
    } else if (type === 'people') {
      const idq = /^#?\d+$/.test(q) ? +q.replace('#', '') : null;
      out = db.users.filter(x => !isBanned(x) && (x.usernameLower.includes(q) || x.id === idq)).slice(0, 24)
        .map(x => ({ id: x.id, username: x.username, online: isOnline(x), verified: isVerified(x), badges: badgesForUser(x), followers: followersOf(x.id) }));
    } else if (type === 'catalog') {
      out = db.items.filter(i => i.status === 'approved' && (!USER_TYPES.includes(i.type) || UGC_UPLOAD_TYPES.includes(i.type) || i.type === 'Package') && i.name.toLowerCase().includes(q)).slice(0, 24)
        .map(i => pubItem(i, !!(getUser(req) && getUser(req).inventory.includes(i.id)), !!(getUser(req) && getUser(req).wearing.includes(i.id))));
    } else if (type === 'clothes') {
      out = db.items.filter(i => i.status === 'approved' && USER_TYPES.includes(i.type) && i.name.toLowerCase().includes(q)).slice(0, 24)
        .map(i => pubItem(i, !!(getUser(req) && getUser(req).inventory.includes(i.id)), !!(getUser(req) && getUser(req).wearing.includes(i.id))));
    } else if (type === 'games') {
      out = db.places.filter(x => x.name.toLowerCase().includes(q)).slice(0, 24).map(x => ({ id: x.id, name: x.name, imageUrl: '/uploads/' + x.image, creator: x.creator }));
    }
    return send(res, 200, out);
  }

  /* ---- friends / friend requests ---- */
  if (m === 'GET' && p === '/api/friends') {
    const u = needUser(req);
    const accepted = db.friendRequests.filter(x => x.status === 'accepted' && (x.fromId === u.id || x.toId === u.id));
    const incoming = db.friendRequests.filter(x => x.status === 'pending' && x.toId === u.id).map(x => ({ requestId: x.id, createdAt: x.createdAt, user: publicFriendUser(db.users.find(y => y.id === x.fromId)) })).filter(x => x.user);
    const outgoing = db.friendRequests.filter(x => x.status === 'pending' && x.fromId === u.id).map(x => ({ requestId: x.id, createdAt: x.createdAt, user: publicFriendUser(db.users.find(y => y.id === x.toId)) })).filter(x => x.user);
    const friends = accepted.map(x => publicFriendUser(db.users.find(y => y.id === (x.fromId === u.id ? x.toId : x.fromId)))).filter(Boolean).filter(x => !isBanned(db.users.find(y => y.id === x.id)));
    return send(res, 200, { friends, incoming, outgoing });
  }
  // Private, friend-only Roblox-style direct messages. The conversation list includes all
  // accepted friends, not just friends who already have a message history.
  if (m === 'GET' && p === '/api/messages') {
    const u = needUser(req);
    const accepted = db.friendRequests.filter(x => x.status === 'accepted' && (x.fromId === u.id || x.toId === u.id));
    const friendIds = [...new Set(accepted.map(x => x.fromId === u.id ? x.toId : x.fromId))];
    const conversations = friendIds.map(id => {
      const friend = db.users.find(x => x.id === id && !isBanned(x));
      if (!friend) return null;
      const thread = db.directMessages.filter(m => (m.fromId === u.id && m.toId === id) || (m.fromId === id && m.toId === u.id)).sort((a,b) => a.createdAt - b.createdAt);
      const last = thread.length ? thread[thread.length - 1] : null;
      const unread = thread.filter(m => m.toId === u.id && !m.readAt).length;
      return { user: publicFriendUser(friend), lastMessage: last ? last.message : '', lastMessageAt: last ? last.createdAt : 0, lastFromId: last ? last.fromId : null, unread };
    }).filter(Boolean).sort((a,b) => (b.lastMessageAt - a.lastMessageAt) || a.user.username.localeCompare(b.user.username));
    return send(res, 200, { conversations, totalUnread: conversations.reduce((n,c) => n + c.unread, 0) });
  }
  const dmThread = p.match(/^\/api\/messages\/(\d+)$/);
  if (dmThread && m === 'GET') {
    const u = needUser(req), otherId = Number(dmThread[1]);
    const friend = db.users.find(x => x.id === otherId && !isBanned(x));
    if (!friend) fail(404, 'Friend not found');
    const isFriend = db.friendRequests.some(x => x.status === 'accepted' && ((x.fromId === u.id && x.toId === otherId) || (x.fromId === otherId && x.toId === u.id)));
    if (!isFriend) fail(403, 'You can only message accepted friends.');
    let changed = false;
    const completeThread = db.directMessages.filter(msg => (msg.fromId === u.id && msg.toId === otherId) || (msg.fromId === otherId && msg.toId === u.id))
      .sort((a,b) => a.createdAt - b.createdAt);
    completeThread.forEach(msg => { if (msg.toId === u.id && !msg.readAt) { msg.readAt = Date.now(); changed = true; } });
    const messages = completeThread.slice(-300).map(msg => {
      const sender = db.users.find(x => x.id === msg.fromId);
      return { id:msg.id, fromId:msg.fromId, toId:msg.toId, username:sender ? sender.username : 'Deleted user', message:msg.message, createdAt:msg.createdAt, readAt:msg.readAt || null };
    });
    if (changed) save();
    return send(res, 200, { user: publicFriendUser(friend), messages });
  }
  if (dmThread && m === 'POST') {
    const u = needUser(req), otherId = Number(dmThread[1]);
    const friend = db.users.find(x => x.id === otherId && !isBanned(x));
    if (!friend) fail(404, 'Friend not found');
    const isFriend = db.friendRequests.some(x => x.status === 'accepted' && ((x.fromId === u.id && x.toId === otherId) || (x.fromId === otherId && x.toId === u.id)));
    if (!isFriend) fail(403, 'You can only message accepted friends.');
    if (limited('dm:' + u.id, 30, 60000)) fail(429, 'You are sending messages too quickly. Try again in a moment.');
    const message = cleanText(body.message, 1000);
    if (!message) fail(400, 'Write a message first.');
    if (containsInappropriateText(message)) fail(400, 'That message may be inappropriate. Please rephrase it.');
    const record = { id:nid(), fromId:u.id, toId:otherId, message, createdAt:Date.now(), readAt:null };
    db.directMessages.push(record);
    if (db.directMessages.length > 25000) db.directMessages.splice(0, db.directMessages.length - 25000);
    save();
    return send(res, 200, { ok:true, message:{ id:record.id, fromId:record.fromId, toId:record.toId, username:u.username, message:record.message, createdAt:record.createdAt, readAt:null } });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/users\/(\d+)\/friendship$/))) {
    const viewer = getUser(req), target = db.users.find(x => x.id === +g[1]);
    if (!target || isBanned(target)) fail(404, 'User not found');
    const status = friendshipStatus(viewer && viewer.id, target.id);
    const reqRecord = db.friendRequests.find(x => x.status === 'pending' && (x.fromId === target.id && viewer && x.toId === viewer.id || x.toId === target.id && viewer && x.fromId === viewer.id));
    return send(res, 200, { status, requestId: reqRecord ? reqRecord.id : null });
  }
  if (m === 'POST' && (g = p.match(/^\/api\/users\/(\d+)\/friend-request$/))) {
    const u = needUser(req), target = db.users.find(x => x.id === +g[1]);
    if (!target || isBanned(target)) fail(404, 'User not found');
    if (target.id === u.id) fail(400, "You can't friend yourself");
    if (limited('fr:' + u.id, 30, 60000)) fail(429, 'Too many friend-request actions. Try again shortly.');
    const action = String(body.action || 'send');
    let rel = db.friendRequests.find(x => (x.fromId === u.id && x.toId === target.id || x.fromId === target.id && x.toId === u.id) && (x.status === 'pending' || x.status === 'accepted'));
    if (action === 'send') {
      if (rel && rel.status === 'accepted') fail(409, 'You are already friends.');
      if (rel && rel.status === 'pending' && rel.toId === u.id) { rel.status = 'accepted'; rel.updatedAt = Date.now(); }
      else if (rel) fail(409, 'A friend request is already pending.');
      else { rel = { id: nid(), fromId: u.id, toId: target.id, status: 'pending', createdAt: Date.now(), updatedAt: Date.now() }; db.friendRequests.push(rel); }
    } else if (action === 'accept' || action === 'decline') {
      rel = db.friendRequests.find(x => x.fromId === target.id && x.toId === u.id && x.status === 'pending');
      if (!rel) fail(404, 'Incoming friend request not found');
      if (action === 'accept') { rel.status = 'accepted'; rel.updatedAt = Date.now(); }
      else db.friendRequests = db.friendRequests.filter(x => x !== rel);
    } else if (action === 'cancel') {
      if (!rel || rel.status !== 'pending' || rel.fromId !== u.id) fail(404, 'Outgoing friend request not found');
      db.friendRequests = db.friendRequests.filter(x => x !== rel);
    } else if (action === 'remove') {
      if (!rel || rel.status !== 'accepted') fail(404, 'Friend relationship not found');
      db.friendRequests = db.friendRequests.filter(x => x !== rel);
    } else fail(400, 'Invalid friend-request action');
    save(); return send(res, 200, { status: friendshipStatus(u.id, target.id) });
  }

  /* ---- user-created display ads ---- */
  if (m === 'GET' && p === '/api/ads/mine') { const u = needUser(req); return send(res, 200, { ads: db.ads.filter(a => a.creatorId === u.id).sort((a,b) => b.createdAt-a.createdAt) }); }
  if (m === 'POST' && p === '/api/ads') {
    const u = needUser(req);
    if (limited('ad:' + u.id, 5, 3600000)) fail(429, 'You can create up to 5 ad drafts per hour');
    const title = cleanText(body.title, 60), rawTarget = String(body.targetUrl || '').trim(), size = String(body.size || '300x250');
    if (title.length < 3) fail(400, 'Ad title must be at least 3 characters');
    if (!['728x90','300x250','160x600'].includes(size)) fail(400, 'Choose a supported banner size');
    let target; try { target = new URL(rawTarget); } catch (_) { fail(400, 'Enter a valid destination URL'); }
    if (!['http:','https:'].includes(target.protocol)) fail(400, 'Destination must be an http or https URL');
    if (!body.image) fail(400, 'Upload a banner image');
    const dims = imageDimensions(body.image, 2*1048576);
    const required = size.split('x').map(Number);
    if (dims.width !== required[0] || dims.height !== required[1]) fail(400, 'Banner must be exactly ' + size + ' pixels to match the selected classic banner slot');
    const image = storeImage(body.image, 2*1048576);
    const ad = { id:nid(), creatorId:u.id, creatorName:u.username, title, targetUrl:target.href, size, image, status:'pending', createdAt:Date.now(), reviewedAt:null, rejectReason:'' };
    db.ads.push(ad); save(); return send(res, 200, { ad:Object.assign({}, ad, { imageUrl:'/uploads/'+image }), message:'Ad submitted for review. It will not display until approved.' });
  }
  if (m === 'GET' && p === '/api/ads/active') {
    const size = String(url.searchParams.get('size') || '300x250');
    return send(res, 200, { ads:db.ads.filter(a => a.status === 'approved' && a.size === size).sort((a,b) => b.createdAt-a.createdAt).slice(0,6).map(a => ({id:a.id,title:a.title,size:a.size,imageUrl:'/uploads/'+a.image,targetUrl:a.targetUrl})) });
  }

  /* ---- profiles / follow ---- */
  if (m === 'GET' && (g = p.match(/^\/api\/users\/(\d+)$/))) {
    const t = db.users.find(x => x.id === +g[1]); if (!t) fail(404, 'User not found');
    return send(res, 200, { user: profileOf(t, getUser(req)) });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/users\/(\d+)\/inventory$/))) {
    const t = db.users.find(x => x.id === +g[1]); if (!t || isBanned(t)) fail(404, 'User not found');
    const owned = new Set((t.inventory || []).map(Number));
    const items = (t.inventory || []).map(id => db.items.find(it => it.id === Number(id) && it.status === 'approved'))
      .filter(Boolean).map(it => pubItem(it, true, (t.wearing || []).includes(it.id)));
    return send(res, 200, { items, count: owned.size });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/users\/(\d+)\/favorites$/))) {
    const t = db.users.find(x => x.id === +g[1]); if (!t || isBanned(t)) fail(404, 'User not found');
    const ids = Array.from(new Set((t.favorites || []).map(Number)));
    const items = ids.map(id => db.items.find(it => it.id === id && it.status === 'approved'))
      .filter(Boolean).map(it => pubItem(it, (t.inventory || []).includes(it.id), (t.wearing || []).includes(it.id)));
    return send(res, 200, { items, count: ids.length });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/users\/(\d+)\/(followers|following)$/))) {
    const t = db.users.find(x => x.id === +g[1]); if (!t) fail(404, 'User not found');
    const list = g[2] === 'followers' ? db.users.filter(x => x.following.includes(t.id)) : t.following.map(id => db.users.find(x => x.id === id)).filter(Boolean);
    return send(res, 200, { users: list.filter(x => !isBanned(x)).slice(0, 200).map(x => ({ id: x.id, username: x.username, verified: isVerified(x), online: isOnline(x), badges: badgesForUser(x) })) });
  }
  if (m === 'GET' && (g = p.match(/^\/api\/users\/(\d+)\/creations$/))) {
    const t = db.users.find(x => x.id === +g[1]); if (!t || isBanned(t)) fail(404, 'User not found');
    return send(res, 200, { items: db.items.filter(i => i.creatorId === t.id && i.status === 'approved').sort((a, b) => b.createdAt - a.createdAt).map(i => pubItem(i)) });
  }
  if (m === 'POST' && (g = p.match(/^\/api\/users\/(\d+)\/follow$/))) {
    const u = needUser(req); const t = db.users.find(x => x.id === +g[1]);
    if (!t || isBanned(t)) fail(404, 'User not found');
    if (t.id === u.id) fail(400, "You can't follow yourself");
    const has = u.following.includes(t.id);
    if (body.follow !== false && !has) u.following.push(t.id);
    if (body.follow === false && has) u.following = u.following.filter(id => id !== t.id);
    save(); return send(res, 200, { isFollowing: u.following.includes(t.id), followers: followersOf(t.id), verified: isVerified(t) });
  }

  /* ---- logged-in ---- */
  if (m === 'POST' && (g = p.match(/^\/api\/items\/(\d+)\/favorite$/))) {
    const u = needUser(req), itemId = Number(g[1]);
    const it = db.items.find(x => x.id === itemId && x.status === 'approved');
    if (!it) fail(404, 'Item not found');
    if (!Array.isArray(u.favorites)) u.favorites = [];
    const has = u.favorites.includes(itemId);
    const favorite = body.favorite === undefined ? !has : body.favorite === true;
    if (favorite && !has) {
      if (u.favorites.length >= 500) fail(400, 'You can save up to 500 favorites. Remove one before adding another.');
      u.favorites.push(itemId);
    } else if (!favorite && has) u.favorites = u.favorites.filter(id => id !== itemId);
    save();
    return send(res, 200, { favorite: u.favorites.includes(itemId), favorites: u.favorites.slice(), count: u.favorites.length });
  }
  if (m === 'GET' && p === '/api/favorites') {
    const u = needUser(req), ids = Array.from(new Set((u.favorites || []).map(Number)));
    const items = ids.map(id => db.items.find(it => it.id === id && it.status === 'approved'))
      .filter(Boolean).map(it => pubItem(it, (u.inventory || []).includes(it.id), (u.wearing || []).includes(it.id)));
    return send(res, 200, { items, count: ids.length });
  }
  if (m === 'POST' && (g = p.match(/^\/api\/items\/(\d+)\/buy$/))) {
    const u = needUser(req); const it = db.items.find(i => i.id === +g[1]);
    if (!it || it.status !== 'approved' || !it.onSale) fail(404, 'Item not available');
    if (Number(it.copies) > 0 && Number(it.sales || 0) >= Number(it.copies)) { it.onSale = false; save(); fail(409, 'All copies of this limited item have sold out'); }
    if (u.inventory.includes(it.id)) fail(409, 'You already own this item');
    if (u.balance < it.price) fail(402, 'Not enough R$');
    const serial = (it.isLimited || Number(it.copies) > 0) ? Number(it.sales || 0) + 1 : null;
    u.balance -= it.price; u.inventory.push(it.id); it.sales = (it.sales || 0) + 1; if (Number(it.copies) > 0 && Number(it.sales) >= Number(it.copies)) it.onSale = false; const creator = it.creatorId ? db.users.find(x => x.id === it.creatorId) : null;
    db.transactions.push({ id:nid(), userId:u.id, counterpartyId:creator ? creator.id : null, counterpartyName:creator ? creator.username : 'Temporia', type:'purchase', amount:it.price, currency:'R$', description:'Purchased '+it.name, itemId:it.id, serial, createdAt:Date.now() });
    if (creator && creator.id !== u.id) { creator.balance = Number(creator.balance || 0) + Number(it.price || 0); db.transactions.push({ id:nid(), userId:creator.id, counterpartyId:u.id, counterpartyName:u.username, type:'sale', amount:it.price, currency:'R$', description:'Sold '+it.name+' to '+u.username, itemId:it.id, createdAt:Date.now() }); }   // creator receives the full price and both transaction views identify the other member
    save();
    return send(res, 200, { balance: u.balance, item: pubItem(it, true, u.wearing.includes(it.id)) });
  }
  if (m === 'POST' && (g = p.match(/^\/api\/items\/(\d+)\/comments$/))) {
    const u = needUser(req), it = db.items.find(i => i.id === +g[1] && i.status === 'approved');
    if (!it) fail(404,'Item not found');
    if (limited('item-comment:' + u.id, 8, 3600000)) fail(429,'You can post up to 8 item comments per hour.');
    const text = cleanText(body.text,500);
    if (text.length < 3) fail(400,'Comment must be at least 3 characters.');
    if (moderationMessage(text,'chat')) fail(400,'That comment may be inappropriate. Please rephrase it.');
    const comment = { id:nid(), itemId:it.id, userId:u.id, username:u.username, text, createdAt:Date.now() };
    db.itemComments.push(comment); if (db.itemComments.length > 10000) db.itemComments.splice(0,db.itemComments.length-10000); save();
    return send(res,200,{comment:{id:comment.id,userId:u.id,username:u.username,verified:isVerified(u),text,createdAt:comment.createdAt}});
  }
  if (m === 'POST' && (g = p.match(/^\/api\/items\/(\d+)\/list$/))) {
    const u = needUser(req), it = db.items.find(i => i.id === +g[1] && i.status === 'approved');
    if (!it) fail(404,'Item not found');
    if (!(it.isLimited || Number(it.copies) > 0)) fail(400,'Only Limited and Limited U items can be resold.');
    if (!(u.inventory || []).includes(it.id)) fail(403,'You must own this item to list it.');
    if (db.resaleListings.some(l => l.itemId === it.id && l.sellerId === u.id && l.status === 'open')) fail(409,'You already have a private sale listing for this item.');
    const price = Number(body.price);
    if (!Number.isInteger(price) || price < 1 || price > 1000000) fail(400,'Resale price must be a whole number from 1 to 1,000,000 Temps.');
    const ownBuy = db.transactions.slice().reverse().find(t => ['purchase','resale_buy'].includes(t.type) && t.itemId === it.id && t.userId === u.id);
    const listing = { id:nid(), itemId:it.id, sellerId:u.id, price, serial:ownBuy && ownBuy.serial || null, status:'open', createdAt:Date.now() };
    db.resaleListings.push(listing); save();
    return send(res,200,{ok:true,listing:{id:listing.id,itemId:it.id,serial:listing.serial,price,seller:{id:u.id,username:u.username},createdAt:listing.createdAt}});
  }
  if (m === 'POST' && (g = p.match(/^\/api\/items\/(\d+)\/buy-resale$/))) {
    const u = needUser(req), it = db.items.find(i => i.id === +g[1] && i.status === 'approved');
    if (!it) fail(404,'Item not found');
    const listing = db.resaleListings.find(l => l.id === Number(body.listingId) && l.itemId === it.id && l.status === 'open');
    if (!listing) fail(404,'Private sale is no longer available.');
    const seller = db.users.find(x => x.id === listing.sellerId);
    if (!seller || !(seller.inventory || []).includes(it.id)) { listing.status='closed'; save(); fail(409,'Seller no longer owns this item.'); }
    if (seller.id === u.id) fail(400,'You cannot buy your own listing.');
    if ((u.inventory || []).includes(it.id)) fail(409,'You already own this item.');
    if (Number(u.balance||0) < listing.price) fail(402,'Not enough Temps.');
    u.balance -= listing.price; seller.balance = Number(seller.balance||0) + listing.price;
    seller.inventory = seller.inventory.filter(id => id !== it.id); seller.wearing = (seller.wearing || []).filter(id => id !== it.id);
    if (seller.wearingPackageParts) Object.keys(seller.wearingPackageParts).forEach(k => { if (+seller.wearingPackageParts[k] === it.id) delete seller.wearingPackageParts[k]; });
    if (!u.inventory.includes(it.id)) u.inventory.push(it.id);
    listing.status='sold'; listing.buyerId=u.id; listing.soldAt=Date.now();
    const txnId=nid();
    db.transactions.push({id:txnId,userId:u.id,counterpartyId:seller.id,type:'resale_buy',amount:listing.price,currency:'Temps',description:'Bought resale: '+it.name,itemId:it.id,serial:listing.serial,originalTransactionId:null,createdAt:Date.now()});
    db.transactions.push({id:nid(),userId:seller.id,counterpartyId:u.id,type:'resale_sale',amount:listing.price,currency:'Temps',description:'Private sale: '+it.name,itemId:it.id,serial:listing.serial,originalTransactionId:txnId,createdAt:Date.now()});
    save(); return send(res,200,{ok:true,balance:u.balance,item:pubItem(it,true,u.wearing.includes(it.id))});
  }
  if (m === 'GET' && p === '/api/inventory') {
    const u = needUser(req);
    return send(res, 200, { items: u.inventory.map(id => db.items.find(i => i.id === id)).filter(Boolean).map(i => pubItem(i, true, u.wearing.includes(i.id))) });
  }
  if (m === 'POST' && p === '/api/wear') {
    const u = needUser(req); const it = db.items.find(i => i.id === +body.itemId);
    if (!it || !u.inventory.includes(it.id)) fail(404, 'You do not own that item');
    if (it.status !== 'approved') fail(400, 'That item is not available');
    if (!u.wearingPackageParts || typeof u.wearingPackageParts !== 'object') u.wearingPackageParts = {};
    const on = body.wear !== false;
    if (body.packagePart !== undefined && body.packagePart !== null && body.packagePart !== '') {
      const partId = String(body.packagePart);
      if (it.type !== 'Package') fail(400, 'Body-part selections must come from an owned Package.');
      if (!['head','torso','leftArm','rightArm','leftLeg','rightLeg'].includes(partId) || !packagePartsFor(it).some(part => part.id === partId)) fail(400, 'That Package does not contain this body part. Use an OBJ group named Head, Torso, LeftArm, RightArm, LeftLeg, or RightLeg (Rig1–Rig6 aliases are supported).');
      if (on) u.wearingPackageParts[partId] = it.id;
      else if (+u.wearingPackageParts[partId] === it.id) delete u.wearingPackageParts[partId];
      save(); return send(res, 200, { wearing: u.wearing, wearingPackageParts: u.wearingPackageParts });
    }
    u.wearing = u.wearing.filter(id => id !== it.id);
    if (on) {
      if (it.type === 'Package') u.wearingPackageParts = {}; // wearing an entire package replaces all individual package-part selections
      if (ACCESSORY_TYPES.includes(it.type)) {
        const count = u.wearing.map(id => db.items.find(i => i.id === id)).filter(i => i && ACCESSORY_TYPES.includes(i.type)).length;
        if (count >= MAX_ACCESSORIES) fail(400, 'You can wear up to ' + MAX_ACCESSORIES + ' accessories - take one off first');
      } else {
        u.wearing = u.wearing.filter(id => { const o = db.items.find(i => i.id === id); return o && o.type !== it.type; });   // one per slot
      }
      u.wearing.push(it.id);
    }
    save(); return send(res, 200, { wearing: u.wearing, wearingPackageParts: u.wearingPackageParts });
  }
  if (m === 'POST' && p === '/api/avatar') {
    const u = needUser(req); const c = body.colors || {};
    BODY_PARTS.forEach(part => { if (c[part] !== undefined) { if (!PALETTE.includes(String(c[part]).toLowerCase())) fail(400, 'Unknown colour'); u.colors[part] = String(c[part]).toLowerCase(); } });
    if (body.rigType !== undefined) {
      const rigType = String(body.rigType).toUpperCase();
      if (!['R6','R15'].includes(rigType)) fail(400, 'Rig type must be R6 or R15');
      u.rigType = rigType;
    }
    save(); return send(res, 200, { colors: u.colors, rigType: u.rigType || 'R6' });
  }
  /* ---- saved avatar outfits ---- */
  if (m === 'GET' && p === '/api/outfits') {
    const u = needUser(req);
    if (!Array.isArray(u.savedOutfits)) u.savedOutfits = [];
    return send(res, 200, { outfits: u.savedOutfits.map(o => ({ id:o.id, name:o.name, createdAt:o.createdAt,
      rigType:o.rigType === 'R15' ? 'R15' : 'R6', colors:o.colors || {}, wearing:o.wearing || [],
      wearingPackageParts:o.wearingPackageParts || {}, scale:o.scale || {h:1,w:1,head:1} })) });
  }
  if (m === 'POST' && p === '/api/outfits') {
    const u = needUser(req);
    if (!Array.isArray(u.savedOutfits)) u.savedOutfits = [];
    if (u.savedOutfits.length >= 30) fail(400, 'You can save up to 30 outfits. Delete one before saving another.');
    const name = cleanText(body.name, 36).trim();
    if (name.length < 1) fail(400, 'Enter a name for this outfit.');
    const rigType = String(body.rigType || u.rigType || 'R6').toUpperCase();
    if (!['R6','R15'].includes(rigType)) fail(400, 'Outfit body type must be R6 or R15.');
    const colors = {};
    const colorParts = ['head','torso','leftArm','rightArm','leftLeg','rightLeg'];
    const inputColors = body.colors && typeof body.colors === 'object' ? body.colors : u.colors || {};
    colorParts.forEach(part => {
      const value = String(inputColors[part] || '').toLowerCase();
      if (PALETTE.includes(value)) colors[part] = value;
    });
    const wearing = Array.from(new Set((Array.isArray(body.wearing) ? body.wearing : u.wearing || []).map(Number)))
      .filter(id => u.inventory.includes(id) && db.items.some(it => it.id === id && it.status === 'approved'));
    const selectedParts = body.wearingPackageParts && typeof body.wearingPackageParts === 'object' ? body.wearingPackageParts : u.wearingPackageParts || {};
    const wearingPackageParts = {};
    ['head','torso','leftArm','rightArm','leftLeg','rightLeg'].forEach(part => {
      const id = Number(selectedParts[part]);
      const it = db.items.find(x => x.id === id && x.type === 'Package' && x.status === 'approved' && u.inventory.includes(id));
      if (it && packagePartsFor(it).some(x => x.id === part)) wearingPackageParts[part] = id;
    });
    const sourceScale = body.scale && typeof body.scale === 'object' ? body.scale : {};
    const scale = {
      h: Math.min(1.05, Math.max(0.90, Number(sourceScale.h) || 1)),
      w: Math.min(1, Math.max(0.70, Number(sourceScale.w) || 1)),
      head: Math.min(1, Math.max(0.95, Number(sourceScale.head) || 1))
    };
    const outfit = { id:nid(), name, createdAt:Date.now(), rigType, colors, wearing, wearingPackageParts, scale };
    u.savedOutfits.push(outfit); save();
    return send(res, 200, { ok:true, outfit });
  }
  const outfitDeleteMatch = p.match(/^\/api\/outfits\/(\d+)$/);
  if (m === 'DELETE' && outfitDeleteMatch) {
    const u = needUser(req), id = Number(outfitDeleteMatch[1]);
    if (!Array.isArray(u.savedOutfits)) u.savedOutfits = [];
    const before = u.savedOutfits.length;
    u.savedOutfits = u.savedOutfits.filter(o => Number(o.id) !== id);
    if (u.savedOutfits.length === before) fail(404, 'Saved outfit not found.');
    save(); return send(res, 200, { ok:true, outfits:u.savedOutfits });
  }
  const outfitWearMatch = p.match(/^\/api\/outfits\/(\d+)\/wear$/);
  if (m === 'POST' && outfitWearMatch) {
    const u = needUser(req), id = Number(outfitWearMatch[1]);
    const outfit = (Array.isArray(u.savedOutfits) ? u.savedOutfits : []).find(o => Number(o.id) === id);
    if (!outfit) fail(404, 'Saved outfit not found.');
    u.wearing = Array.from(new Set((outfit.wearing || []).map(Number)))
      .filter(itemId => u.inventory.includes(itemId) && db.items.some(it => it.id === itemId && it.status === 'approved'));
    u.wearingPackageParts = {};
    Object.keys(outfit.wearingPackageParts || {}).forEach(part => {
      const itemId = Number(outfit.wearingPackageParts[part]);
      const it = db.items.find(x => x.id === itemId && x.type === 'Package' && x.status === 'approved' && u.inventory.includes(itemId));
      if (it && packagePartsFor(it).some(x => x.id === part)) u.wearingPackageParts[part] = itemId;
    });
    u.colors = Object.assign({}, outfit.colors || {});
    u.rigType = outfit.rigType === 'R15' ? 'R15' : 'R6';
    save();
    return send(res, 200, { ok:true, outfit, user:ownUser(u) });
  }

  if (m === 'POST' && p === '/api/assets') {
    const u = needUser(req);
    if (limited('as:' + u.id, 10, 3600000)) fail(429, 'Slow down - too many uploads this hour');
    if (db.items.filter(i => i.creatorId === u.id && i.status === 'pending').length >= 5) fail(400, 'You already have 5 assets waiting for review');
    const name = cleanText(body.name, 50), type = String(body.type || '');
    if (name.length < 2) fail(400, 'Give your asset a name');
    const moderationHit = moderationMessage(name + ' ' + cleanText(body.description, 300), 'item'); if (moderationHit) fail(400, moderationHit);
    const isUgcUpload = UGC_UPLOAD_TYPES.includes(type);
    if (!USER_TYPES.includes(type) && type !== 'Package' && !(db.settings.ugcMode && isUgcUpload)) {
      fail(400, db.settings.ugcMode
        ? 'Choose Shirts, Pants, T-Shirts, Packages, or an enabled UGC hat/accessory type.'
        : 'UGC uploads are disabled. An Administrator must enable UGC Mode to upload hats and accessories.');
    }
    if ((type === 'Package' || isUgcUpload) && (!body.assetFile || !/\.obj$/i.test(String(body.assetFile.name || '')))) {
      fail(400, type === 'Package' ? 'Packages require an OBJ mesh file.' : 'UGC hats and accessories require an OBJ mesh file.');
    }
    if (!['Package', ...UGC_UPLOAD_TYPES].includes(type) && body.assetFile) fail(400, '3D meshes can only be uploaded for Packages and UGC accessory types.');
    const imageDims = body.image ? imageDimensions(body.image, 2 * 1048576) : { width:0, height:0 };
    let textureData = body.texture || null;
    if (type === 'Shirt' || type === 'Pants') {
      if (!textureData && body.image && imageDims.width === 585 && imageDims.height === 559) textureData = body.image;
      if (!textureData) fail(400, 'Classic shirts and pants require a 585×559 Roblox clothing template. The preview thumbnail is optional.');
      requireClassicTemplate(textureData, 2 * 1048576, type);
    } else if (type === 'T-Shirt') {
      if (!textureData) textureData = body.image || null;
      if (!textureData) fail(400, 'T-Shirts need a graphic texture.');
    } else if (type === 'Face') {
      if (!body.image) fail(400, 'Faces need a square thumbnail/decal image.');
      if (imageDims.width !== imageDims.height) fail(400, 'Face thumbnails/decals must be square images.');
    } else if (type === 'Package' || isUgcUpload) {
      if (body.texture) imageDimensions(body.texture, 2 * 1048576);
    }
    const image = body.image ? storeImage(body.image, 2 * 1048576) : null;
    const texture = textureData ? (textureData === body.image ? image : storeImage(textureData, 2 * 1048576)) : (type === 'Face' ? image : null);
    const assetFile = storeAssetFile(body.assetFile);
    const it = { id: nid(), name, description: cleanText(body.description, 300), type, price: 0, image, texture, assetFile, creatorId: u.id,
      creatorName: u.username, status: 'pending', rejectReason: '', onSale: false, isLimited: false, createdAt: Date.now(), sales: 0 };
    db.items.push(it); if (!Array.isArray(u.inventory)) u.inventory = []; if (!u.inventory.includes(it.id)) u.inventory.push(it.id); save(); return send(res, 200, { item: adminItem(it), inventoryAdded: true });
  }
  if (m === 'POST' && (g = p.match(/^\/api\/my-assets\/(\d+)\/update$/))) {
    const u = needUser(req), it = db.items.find(x => x.id === +g[1] && x.creatorId === u.id);
    if (!it) fail(404, 'You can only edit your own creations');
    if (it.status !== 'approved') fail(400, 'Your item must be approved before you can sell it');
    if (body.price !== undefined) { const price = Math.floor(Number(body.price)); if (!Number.isFinite(price) || price < 0 || price > 1000000) fail(400, 'Price must be 0–1,000,000 Temps'); it.price = price; }
    if (body.onSale !== undefined) { if (body.onSale && Number(it.copies) > 0 && Number(it.sales || 0) >= Number(it.copies)) fail(400, 'All numbered copies have sold out'); it.onSale = !!body.onSale; }
    save(); return send(res, 200, { item: adminItem(it) });
  }
  if (m === 'GET' && p === '/api/my-assets') {
    const u = needUser(req);
    return send(res, 200, { items: db.items.filter(i => i.creatorId === u.id).sort((a, b) => b.createdAt - a.createdAt).map(adminItem) });
  }
  if (m === 'POST' && (p === '/api/promocodes/redeem' || p === '/api/promo/redeem')) {
    const u = needUser(req);
    if (limited('pr:' + u.id, 15, 600000)) fail(429, 'Too many tries. Wait a few minutes.');
    const code = cleanText(body.code, 30).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const promo = db.promoCodes.find(x => x.code === code);
    if (!code || !promo || !promo.active) fail(404, 'Invalid or unrecognized promo code');
    if (promo.claimedBy.includes(u.id)) fail(409, 'You have already redeemed this promo code');
    if (promo.expiresAt && Date.now() > promo.expiresAt) fail(410, 'This promo code has expired');
    if (promo.maxUses > 0 && promo.uses >= promo.maxUses) fail(410, 'This promo code has reached its usage limit');
    let message;
    if (promo.rewardType === 'item') {
      const it = db.items.find(i => i.id === promo.rewardValue);
      if (!it) fail(410, 'The reward for this code no longer exists');
      if (u.inventory.includes(it.id)) fail(409, 'You already own the reward item');
      u.inventory.push(it.id); message = 'You received the item "' + it.name + '"! Check your Inventory.';
    } else if (promo.rewardType === 'tix') { u.tickets = (u.tickets || 0) + promo.rewardValue; message = 'You received ' + promo.rewardValue + ' Tix!'; }
    else { u.balance += promo.rewardValue; message = 'You received ' + promo.rewardValue + ' T$!'; }
    promo.uses++; promo.claimedBy.push(u.id); save();
    return send(res, 200, { message, balance: u.balance, tickets: u.tickets || 0 });
  }
  if (m === 'POST' && p === '/api/change-password') {
    const u = needUser(req);
    if (!(await checkPw(String(body.current || ''), u.passHash))) fail(403, 'Current password is wrong');
    const np = String(body.password || ''); if (np.length < 8 || np.length > 128) fail(400, 'New password must be 8-128 characters');
    u.passHash = await hashPw(np);
    const keep = parseCookies(req).tsid; killSessions(u.id);
    if (keep) db.sessions[sha(keep)] = { uid: u.id, exp: Date.now() + SESSION_MS };
    save(); return send(res, 200, { ok: true });
  }

  /* ---- admin ---- */
  if (p.startsWith('/api/admin/')) {
    const admin = needAdminPanel(req);
    const isFullAdmin = admin.role === 'admin';
    const isEcoManager = admin.role === 'eco_manager';
    const isAssetModerator = admin.role === 'asset_moderator';
    const itemActionMatch = p.match(/^\/api\/admin\/items\/(\d+)\/(approve|reject|delete|update)$/);
    const itemFileMatch = p.match(/^\/api\/admin\/items\/(\d+)\/file$/);

    // Restricted roles receive only the endpoints they need. Hiding tabs alone is not security.
    if (!isFullAdmin) {
      const isStatsRead = m === 'GET' && p === '/api/admin/stats';
      const isItemListRead = m === 'GET' && p === '/api/admin/items';
      const isOfficialItemUpload = isEcoManager && m === 'POST' && p === '/api/admin/items';
      const isItemAction = m === 'POST' && !!itemActionMatch;
      const isItemFileRead = m === 'GET' && !!itemFileMatch;
      if (!(isStatsRead || isItemListRead || isOfficialItemUpload || isItemAction || isItemFileRead)) {
        fail(403, 'Your role cannot use this admin feature');
      }
      if (isItemAction || isItemFileRead) {
        const itemId = Number((itemActionMatch || itemFileMatch)[1]);
        const targetItem = db.items.find(it => it.id === itemId);
        if (!targetItem) fail(404, 'No such item');
        if (isAssetModerator && targetItem.creatorId == null) fail(403, 'Asset moderators can only moderate user-submitted assets');
        if (isAssetModerator && itemActionMatch && itemActionMatch[2] === 'update' &&
            (Object.keys(body).some(k => !['isLimited','limitedType'].includes(k)) || !Object.keys(body).length)) {
          fail(403, 'Asset moderators can only change the Limited U flag on submitted assets');
        }
      }
    }

    // IP-ban management is Administrator-only, enforced server-side.
    if (p === '/api/admin/ip-bans' && m === 'GET') {
      if (!isFullAdmin) fail(403, 'Only Administrators can manage IP bans');
      return send(res, 200, { bans: db.ipBans.slice().sort((a, b) => b.at - a.at) });
    }
    if (p === '/api/admin/ip-bans/ban' && m === 'POST') {
      if (!isFullAdmin) fail(403, 'Only Administrators can manage IP bans');
      const ip = normalizeIp(body.ip);
      if (!ip) fail(400, 'Enter a valid IPv4 or IPv6 address');
      if (ip === normalizeIp(clientIp(req))) fail(400, 'You cannot ban the IP address you are currently using');
      const rawDays = body.days === '' || body.days == null ? 0 : Number(body.days);
      if (!Number.isInteger(rawDays) || rawDays < 0 || rawDays > 36500) fail(400, 'Days must be a whole number from 0 to 36500 (0 means permanent)');
      const reason = cleanText(body.reason, 200) || 'No reason given';
      db.ipBans = db.ipBans.filter(b => normalizeIp(b.ip) !== ip);
      const ban = { id: crypto.randomBytes(8).toString('hex'), ip, reason, at: Date.now(), by: admin.username, until: rawDays > 0 ? Date.now() + rawDays * 86400000 : null };
      db.ipBans.push(ban); save(); log(admin, 'IP ban' + (rawDays > 0 ? ' (' + rawDays + 'd)' : ' (permanent)'), ip + ': ' + reason);
      return send(res, 200, { ok: true, ban });
    }
    if (p === '/api/admin/ip-bans/unban' && m === 'POST') {
      if (!isFullAdmin) fail(403, 'Only Administrators can manage IP bans');
      const id = String(body.id || '');
      const previous = db.ipBans.length;
      const ban = db.ipBans.find(b => b.id === id);
      if (!ban) fail(404, 'IP ban not found');
      db.ipBans = db.ipBans.filter(b => b.id !== id); save(); log(admin, 'IP unban', ban.ip);
      return send(res, 200, { ok: true, removed: previous - db.ipBans.length });
    }

    if (m === 'POST' && p === '/api/admin/maintenance') {
      if (!isFullAdmin) fail(403, 'Only Administrators can change maintenance mode');
      db.settings.maintenanceMode = body.enabled === true; save();
      log(admin, db.settings.maintenanceMode ? 'enabled maintenance mode (sign-ups paused)' : 'disabled maintenance mode (sign-ups reopened)', 'maintenance');
      return send(res, 200, { ok: true, maintenanceMode: !!db.settings.maintenanceMode });
    }
    if (m === 'POST' && p === '/api/admin/ugc-mode') {
      if (!isFullAdmin) fail(403, 'Only Administrators can change UGC mode');
      db.settings.ugcMode = body.enabled === true; save();
      log(admin, db.settings.ugcMode ? 'enabled UGC mode (user hat/accessory uploads)' : 'disabled UGC mode (classic uploads only)', 'ugc-mode');
      return send(res, 200, { ok: true, ugcMode: !!db.settings.ugcMode });
    }
    if (m === 'GET' && p === '/api/admin/stats') {
      if (!isFullAdmin) {
        return send(res, 200, {
          pending: db.items.filter(i => i.creatorId != null && i.status === 'pending').length,
          types: ITEM_TYPES
        });
      }
      const now = Date.now(), day = 86400000;
      return send(res, 200, {
        users: db.users.length, admins: db.users.filter(u => u.role === 'admin').length,
        banned: db.users.filter(isBanned).length, online: db.users.filter(u => u.lastSeen && now - u.lastSeen < 300000).length,
        newToday: db.users.filter(u => now - u.createdAt < day).length,
        pending: db.items.filter(i => i.status === 'pending').length, approved: db.items.filter(i => i.status === 'approved').length,
        rejected: db.items.filter(i => i.status === 'rejected').length, announcement: db.settings.announcement || '', maintenanceMode: !!db.settings.maintenanceMode, ugcMode: !!db.settings.ugcMode, types: ITEM_TYPES,
        promos: db.promoCodes.filter(x => promoStatus(x) === 'active').length
      });
    }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/users\/(\d+)\/refund$/))) {
      if (!isFullAdmin) fail(403, 'Only Administrators can issue refunds');
      const buyer = db.users.find(x => x.id === +g[1]); if (!buyer) fail(404, 'User not found');
      const purchase = db.transactions.slice().reverse().find(t => ['purchase','resale_buy'].includes(t.type) && t.userId === buyer.id && (buyer.inventory || []).includes(t.itemId) && !db.transactions.some(r => r.type === 'refund' && r.originalTransactionId === t.id));
      if (!purchase) fail(404, 'No refundable purchase found for this user');
      const item = db.items.find(x => x.id === purchase.itemId);
      const sellerId = purchase.counterpartyId != null ? purchase.counterpartyId : (item && item.creatorId); const seller = sellerId ? db.users.find(x => x.id === sellerId) : null;
      if (seller && seller.balance < purchase.amount) fail(409, 'Refund blocked: creator no longer has enough Temps to reverse this sale. Resolve the balance manually first.');
      buyer.balance = Number(buyer.balance || 0) + Number(purchase.amount || 0);
      if (item) { buyer.inventory = (buyer.inventory || []).filter(id => id !== item.id); buyer.wearing = (buyer.wearing || []).filter(id => id !== item.id); if (buyer.wearingPackageParts) Object.keys(buyer.wearingPackageParts).forEach(k => { if (+buyer.wearingPackageParts[k] === item.id) delete buyer.wearingPackageParts[k]; }); if (purchase.type === 'resale_buy' && seller && !seller.inventory.includes(item.id)) seller.inventory.push(item.id); db.resaleListings.filter(l => l.itemId === item.id && l.sellerId === buyer.id && l.status === 'open').forEach(l => l.status = 'closed'); }
      if (seller) { seller.balance -= Number(purchase.amount || 0); db.transactions.push({ id:nid(), userId:seller.id, counterpartyId:buyer.id, type:'refund_debit', amount:Number(purchase.amount || 0), currency:'Temps', description:'Refund reversal: '+(item ? item.name : 'deleted item'), itemId:purchase.itemId, originalTransactionId:purchase.id, createdAt:Date.now() }); }
      db.transactions.push({ id:nid(), userId:buyer.id, counterpartyId:seller ? seller.id : null, counterpartyName:seller ? seller.username : 'Temporia', type:'refund', amount:Number(purchase.amount || 0), currency:'Temps', description:'Refund: '+(item ? item.name : purchase.description), itemId:purchase.itemId, originalTransactionId:purchase.id, createdAt:Date.now() });
      save(); log(admin, 'refunded purchase', 'user '+buyer.id+' transaction '+purchase.id);
      return send(res, 200, { ok:true, amount:Number(purchase.amount || 0), itemName:item ? item.name : purchase.description, balance:buyer.balance });
    }
    if (m === 'GET' && p === '/api/admin/ads') { if (!isFullAdmin) fail(403, 'Only Administrators can review ads'); return send(res,200,{ads:db.ads.slice().sort((a,b)=>b.createdAt-a.createdAt).map(a=>Object.assign({},a,{imageUrl:'/uploads/'+a.image}))}); }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/ads\/(\d+)\/(approve|reject)$/))) {
      if (!isFullAdmin) fail(403, 'Only Administrators can review ads');
      const ad=db.ads.find(a=>a.id===+g[1]); if(!ad) fail(404,'Ad not found');
      ad.status=g[2]==='approve'?'approved':'rejected'; ad.reviewedAt=Date.now(); ad.rejectReason=ad.status==='rejected'?(cleanText(body.reason,200)||'Does not meet the ad rules'):''; save(); log(admin,ad.status+' ad campaign',ad.title); return send(res,200,{ad});
    }
    if (m === 'GET' && p === '/api/admin/users') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const users = db.users.filter(u => !q || [u.username, u.email, u.discordId, u.discordUsername, String(u.id)].some(v => String(v).toLowerCase().includes(q)))
        .sort((a, b) => b.createdAt - a.createdAt).map(adminUser);
      return send(res, 200, { users, total: db.users.length });
    }
    if (m === 'GET' && p === '/api/admin/badges') {
      const q = String(url.searchParams.get('q') || '').toLowerCase();
      const users = db.users.filter(u => (!q || [u.username,u.email,String(u.id)].some(v => String(v).toLowerCase().includes(q))) && (badgesForUser(u).length || Number(u.combatKills || 0) > 0))
        .sort((a,b) => Number(b.combatKills||0)-Number(a.combatKills||0)).slice(0,300).map(adminUser);
      return send(res,200,{ users, availableBadges:Object.values(BADGE_CATALOG) });
    }
    if (m === 'POST' && p === '/api/admin/badges') {
      const target = findUser(body.user); if (!target) fail(404,'No user found for "' + cleanText(body.user,40) + '"');
      const badge = String(body.badge || ''), grant = body.grant !== false;
      if (!Object.prototype.hasOwnProperty.call(BADGE_CATALOG,badge)) fail(400,'Unknown badge');
      if (badge === 'admin') {
        if (target.role !== 'admin') fail(400,'The Admin badge is only assigned to accounts with the admin role.');
        if (!grant) fail(400,'The Admin badge is automatic and cannot be removed while the account is an admin.');
      } else {
        if (!Array.isArray(target.badges)) target.badges = [];
        if (grant && !target.badges.includes(badge)) target.badges.push(badge);
        if (!grant) target.badges = target.badges.filter(id => id !== badge);
      }
      save(); log(admin,(grant?'gave ':'removed ') + badge + ' badge',target.username + ' (#' + target.id + ')');
      return send(res,200,{user:adminUser(target),automaticBloxxer:Number(target.combatKills||0)>=250});
    }
    if (m === 'POST' && p === '/api/admin/combat-kills') {
      const target = findUser(body.user); if (!target) fail(404,'No user found for "' + cleanText(body.user,40) + '"');
      const kills = Number(body.kills);
      if (!Number.isInteger(kills) || kills < 0 || kills > 100000000) fail(400,'Kills must be a whole number between 0 and 100000000');
      target.combatKills = kills; save(); log(admin,'set combat kills',target.username + ' (#' + target.id + ') -> ' + kills);
      return send(res,200,{user:adminUser(target),badges:badgesForUser(target)});
    }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/users\/(\d+)\/name-style$/))) {
      if (!isFullAdmin) fail(403, 'Only Administrators can change username styling');
      const target = db.users.find(x => x.id === +g[1]); if (!target) fail(404, 'No such user');
      const rawColor = String(body.nameColor || '').trim();
      if (rawColor && !/^#[0-9a-f]{6}$/i.test(rawColor)) fail(400, 'Name color must be a six-digit hex colour such as #7c4dff');
      target.nameColor = rawColor ? rawColor.toLowerCase() : null;
      target.nameGlow = body.nameGlow === true || body.nameGlow === 'true';
      save(); log(admin, 'changed username style', target.username + ' (#' + target.id + '): ' + (target.nameColor || 'default') + (target.nameGlow ? ' with glow' : ''));
      return send(res, 200, { user: adminUser(target) });
    }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/users\/(\d+)\/(ban|unban|role|reset-password)$/))) {
      const u = db.users.find(x => x.id === +g[1]); if (!u) fail(404, 'No such user');
      const act = g[2];
      if (act === 'ban') {
        if (u.id === admin.id) fail(400, "You can't ban yourself");
        if (u.role === 'admin') fail(400, 'Remove admin rights first');
        const days = Number(body.days) || 0;
        u.banned = { reason: cleanText(body.reason, 200) || 'No reason given', at: Date.now(), by: admin.username, until: days > 0 ? Date.now() + days * 86400000 : null };
        killSessions(u.id); save(); log(admin, 'ban' + (days > 0 ? ' (' + days + 'd)' : ' (permanent)'), u.username + ': ' + u.banned.reason);
      } else if (act === 'unban') {
        u.banned = null; save(); log(admin, 'unban', u.username);
      } else if (act === 'role') {
        const allowedRoles = ['user', 'admin', 'eco_manager', 'asset_moderator'];
        const role = String(body.role || 'user');
        if (!allowedRoles.includes(role)) fail(400, 'Invalid role');
        if (u.id === admin.id && role !== 'admin') fail(400, "You can't remove your own admin rights");
        if (role !== 'user' && isBanned(u)) fail(400, 'Unban this user first');
        u.role = role; save(); log(admin, 'role -> ' + role, u.username);
      } else {
        const temp = crypto.randomBytes(8).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 10) + crypto.randomInt(10, 99);
        u.passHash = await hashPw(temp); killSessions(u.id); save(); log(admin, 'reset password', u.username);
        return send(res, 200, { tempPassword: temp });
      }
      return send(res, 200, { user: adminUser(u) });
    }
    if (m === 'POST' && p === '/api/admin/announcement') {
      db.settings.announcement = cleanText(body.text, 160); save(); log(admin, 'announcement', db.settings.announcement);
      return send(res, 200, { ok: true });
    }

    /* give currency / items */
    if (m === 'POST' && p === '/api/admin/give') {
      const u = findUser(body.user); if (!u) fail(404, 'No user found for "' + cleanText(body.user, 40) + '"');
      const temps = Math.floor(Number(body.temps || 0)), tix = Math.floor(Number(body.tix || 0)), itemId = body.itemId ? Math.floor(Number(body.itemId)) : 0;
      if (!temps && !tix && !itemId) fail(400, 'Enter an amount of Temps, Tix or an item ID');
      if (Math.abs(temps) > 10000000 || Math.abs(tix) > 10000000) fail(400, 'Amount is too large');
      if (u.balance + temps < 0 || (u.tickets || 0) + tix < 0) fail(400, 'That would make the balance negative');
      let item = null;
      if (itemId) { item = db.items.find(i => i.id === itemId); if (!item) fail(404, 'No item with that ID'); if (u.inventory.includes(itemId)) fail(409, 'They already own that item'); }
      u.balance += temps; u.tickets = (u.tickets || 0) + tix; if (item) u.inventory.push(item.id);
      save(); log(admin, 'gave', u.username + ' (#' + u.id + '): ' + [temps && temps + ' T$', tix && tix + ' Tix', item && 'item ' + item.name].filter(Boolean).join(', '));
      return send(res, 200, { user: adminUser(u) });
    }

    /* verified checkmarks */
    if (m === 'GET' && p === '/api/admin/verified') {
      return send(res, 200, { users: db.users.filter(u => u.verified).map(adminUser) });
    }
    if (m === 'POST' && p === '/api/admin/verify') {
      const u = findUser(body.user); if (!u) fail(404, 'No user found for "' + cleanText(body.user, 40) + '"');
      u.verified = body.verified !== false; save(); log(admin, u.verified ? 'gave checkmark' : 'removed checkmark', u.username);
      return send(res, 200, { user: adminUser(u) });
    }

    /* promo codes */
    if (m === 'GET' && p === '/api/admin/promos') return send(res, 200, { promos: db.promoCodes.slice().sort((a, b) => b.createdAt - a.createdAt).map(adminPromo) });
    if (m === 'POST' && (p === '/api/admin/promos' || p === '/api/admin/promocodes')) { const pr = makePromo(body, admin); return send(res, 200, { ok: true, promo: adminPromo(pr), code: pr.code }); }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/promos\/(\d+)\/(toggle|delete)$/))) {
      const pr = db.promoCodes.find(x => x.id === +g[1]); if (!pr) fail(404, 'No such code');
      if (g[2] === 'toggle') { pr.active = !pr.active; log(admin, pr.active ? 'enabled promo' : 'disabled promo', pr.code); }
      else { db.promoCodes = db.promoCodes.filter(x => x !== pr); log(admin, 'deleted promo', pr.code); }
      save(); return send(res, 200, { ok: true });
    }

    /* games (places shown on the Games page) */
    if (m === 'GET' && p === '/api/admin/places') return send(res, 200, { places: db.places.map(x => ({ id: x.id, name: x.name, imageUrl: '/uploads/' + x.image, creator: x.creator, playing: x.playing || 0, hasPlaceFile: !!(x.placeFile && x.placeFile.file), placeFileName: x.placeFile && x.placeFile.orig || '' })) });
    if (m === 'POST' && p === '/api/admin/places') {
      const name = cleanText(body.name, 50); if (name.length < 2) fail(400, 'Name is required');
      if (!body.placeFile) fail(400, 'Upload the .rbxl game place file; games cannot be added without it.');
      const image = storeImage(body.image, 3 * 1048576);
      let placeFile;
      try { placeFile = storePlaceFile(body.placeFile); } catch (e) { try { fs.unlinkSync(path.join(UPLOADS, image)); } catch (_) {} queueNeonFileDelete('uploads', image); throw e; }
      const pl = { id: nid(), name, image, placeFile, creator: cleanText(body.creator, 30) || 'Temporia', playing: Math.max(0, Math.floor(Number(body.playing) || 0)) };
      db.places.push(pl); save(); log(admin, 'added game with .rbxl place file', name); return send(res, 200, { ok: true });
    }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/places\/(\d+)\/delete$/))) {
      const pl = db.places.find(x => x.id === +g[1]); if (!pl) fail(404, 'No such game');
      try { fs.unlinkSync(path.join(UPLOADS, pl.image)); } catch (e) {}
      queueNeonFileDelete('uploads', pl.image);
      if (pl.placeFile && pl.placeFile.file) { try { fs.unlinkSync(path.join(FILES, path.basename(pl.placeFile.file))); } catch (e) {} queueNeonFileDelete('assets', path.basename(pl.placeFile.file)); }
      db.places = db.places.filter(x => x !== pl); save(); log(admin, 'deleted game and place file', pl.name); return send(res, 200, { ok: true });
    }

    /* items / moderation */
    if (m === 'GET' && p === '/api/admin/items') {
      const st = url.searchParams.get('status') || '';
      const items = db.items.filter(i => (!isAssetModerator || i.creatorId != null) && (!st || i.status === st))
        .sort((a, b) => b.createdAt - a.createdAt).map(adminItem);
      return send(res, 200, { items });
    }
    if (m === 'POST' && p === '/api/admin/items') {           // official item / accessory upload
      const name = cleanText(body.name, 50), type = String(body.type || ''), price = Math.floor(Number(body.price));
      if (name.length < 2) fail(400, 'Name is required');
      const moderationHit = moderationMessage(name + ' ' + cleanText(body.description, 300), 'item'); if (moderationHit) fail(400, moderationHit);
      if (!ITEM_TYPES.includes(type)) fail(400, 'Pick a valid type');
      if (type === 'Package' && (!body.assetFile || !/\.obj$/i.test(String(body.assetFile.name || '')))) fail(400, 'Packages need an OBJ model. Name body-part groups Head, Torso, LeftArm, RightArm, LeftLeg and RightLeg to replace individual parts.');
      if (!(price >= 0 && price <= 1000000)) fail(400, 'Price must be 0 - 1,000,000');
      if (type === 'Face' && !body.image) fail(400, 'Faces need a thumbnail image; it is also used as the face decal.');
      if (type === 'Face' && body.image) { const faceDims = imageDimensions(body.image, 3 * 1048576); if (faceDims.width !== faceDims.height) fail(400, 'Face thumbnails/decals must be square images.'); }
      if (type === 'T-Shirt' && !body.image && !body.texture) fail(400, 'T-Shirts need a graphic texture.');
      if (!['Shirt','Pants','T-Shirt','Face'].includes(type) && !(body.assetFile && /\.obj$/i.test(String(body.assetFile.name || '')))) fail(400, 'This item type needs an OBJ mesh for viewport rendering. Faces require a thumbnail/decal image.');
      const imageDims = body.image ? imageDimensions(body.image, 3 * 1048576) : {width:0,height:0};
      let textureData = body.texture || null;
      if (type === 'Shirt' || type === 'Pants') {
        if (!textureData && body.image && imageDims.width === 585 && imageDims.height === 559) textureData = body.image;
        if (!textureData) fail(400, 'Classic shirts and pants require a 585×559 Roblox clothing template. Upload it in the template field or use it as the main image.');
        requireClassicTemplate(textureData, 3 * 1048576, type);
      }
      // Non-face catalog entries are rendered through the avatar viewport; only Faces require a supplied thumbnail.
      const image = body.image ? storeImage(body.image, 3 * 1048576) : null;
      const texture = textureData ? (textureData === body.image ? image : storeImage(textureData, 3 * 1048576)) : (type === 'Face' ? image : null);
      const assetFile = storeAssetFile(body.assetFile);
      const it = { id: nid(), name, description: cleanText(body.description, 300), type, price, image, texture, assetFile, creatorId: null,
        creatorName: 'Temporia', status: 'approved', rejectReason: '', onSale: body.onSale !== false, isLimited: ['limited','limited-u'].includes(String(body.limitedType || '')) ? true : !!body.isLimited, limitedType: ['limited','limited-u'].includes(String(body.limitedType || '')) ? String(body.limitedType) : (body.isLimited ? 'limited-u' : 'none'), copies: Math.max(0, Math.floor(Number(body.copies) || 0)), createdAt: Date.now(), sales: 0 };
      readPlacement(body, it);
      db.items.push(it); save(); log(admin, 'uploaded item', it.name + ' (' + type + ')');
      return send(res, 200, { item: adminItem(it) });
    }
    if (m === 'POST' && (g = p.match(/^\/api\/admin\/items\/(\d+)\/(approve|reject|delete|update)$/))) {
      const it = db.items.find(i => i.id === +g[1]); if (!it) fail(404, 'No such item');
      const act = g[2];
      if (act === 'approve') {
        const price = body.price === undefined ? it.price : Math.floor(Number(body.price));
        if (!(price >= 0 && price <= 1000000)) fail(400, 'Bad price');
        it.status = 'approved'; it.rejectReason = ''; it.price = price; it.onSale = true; save(); log(admin, 'approved asset', it.name + ' by ' + it.creatorName);
      } else if (act === 'reject') {
        it.status = 'rejected'; it.onSale = false; it.rejectReason = cleanText(body.reason, 200) || 'Does not meet the rules'; save();
        db.users.forEach(u => { u.wearing = u.wearing.filter(id => id !== it.id); if (u.wearingPackageParts) Object.keys(u.wearingPackageParts).forEach(part => { if (u.wearingPackageParts[part] === it.id) delete u.wearingPackageParts[part]; }); });
        log(admin, 'rejected asset', it.name + ' by ' + it.creatorName + ': ' + it.rejectReason);
      } else if (act === 'update') {
        if (body.price !== undefined) { const pr = Math.floor(Number(body.price)); if (!(pr >= 0 && pr <= 1000000)) fail(400, 'Bad price'); it.price = pr; }
        if (body.onSale !== undefined) it.onSale = !!body.onSale;
        if (body.limitedType !== undefined) { const lt = String(body.limitedType); if (!['none','limited','limited-u'].includes(lt)) fail(400, 'Limited type must be none, limited, or limited-u'); it.limitedType = lt; it.isLimited = lt !== 'none'; }
        else if (body.isLimited !== undefined) { it.isLimited = !!body.isLimited; if (!it.isLimited) it.limitedType = 'none'; else if (!it.limitedType || it.limitedType === 'none') it.limitedType = 'limited-u'; }
        if (body.copies !== undefined) { const cp = Number(body.copies); if (!Number.isInteger(cp) || cp < 0 || cp > 1000000) fail(400, 'Copies must be an integer from 0 to 1,000,000'); if (cp > 0 && cp < Number(it.sales || 0)) fail(400, 'Copies cannot be below the number already sold'); it.copies = cp; if (cp > 0 && Number(it.sales || 0) >= cp) it.onSale = false; }
        if (body.name !== undefined) { const n = cleanText(body.name, 50); if (n.length < 2) fail(400, 'Bad name'); const hit=moderationMessage(n, 'item'); if(hit) fail(400, hit); it.name = n; }
        readPlacement(body, it);
        save(); log(admin, 'edited item', it.name);
      } else {
        db.items = db.items.filter(i => i !== it);
        db.users.forEach(u => { u.inventory = (u.inventory || []).filter(id => id !== it.id); u.wearing = (u.wearing || []).filter(id => id !== it.id); if (u.wearingPackageParts) Object.keys(u.wearingPackageParts).forEach(part => { if (u.wearingPackageParts[part] === it.id) delete u.wearingPackageParts[part]; }); });
        db.promoCodes = db.promoCodes.filter(x => !(x.rewardType === 'item' && x.rewardValue === it.id));
        delItemFiles(it); save(); log(admin, 'deleted item', it.name);
        return send(res, 200, { ok: true });
      }
      return send(res, 200, { item: adminItem(it) });
    }
    if (m === 'GET' && (g = p.match(/^\/api\/admin\/items\/(\d+)\/file$/))) {
      const it = db.items.find(i => i.id === +g[1]);
      if (!it || !it.assetFile) fail(404, 'No file');
      const fp = path.join(FILES, it.assetFile.file);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + it.assetFile.orig + '"', 'X-Content-Type-Options': 'nosniff' });
      return fs.createReadStream(fp).pipe(res);
    }
    if (m === 'GET' && p === '/api/admin/logs') return send(res, 200, { logs: db.logs.slice(0, 100) });
  }
  fail(404, 'Not found');
}

/* ---------------------------------------------------------------- static / error pages */
const ERROR_TEXT = { 400: 'Bad request', 403: 'Access denied', 404: 'Page Not Found', 405: 'Method not allowed', 500: 'Server error' };
const ERROR_TITLE = { 400: 'That request was not valid', 403: 'You do not have access to this page', 404: 'Page cannot be found or no longer exists', 405: 'That is not allowed here', 500: 'Something went wrong on our side' };
function sendError(res, code) {
  let html;
  try { html = fs.readFileSync(path.join(PUBLIC, 'error.html'), 'utf8'); } catch (e) { html = '<h1>{{CODE}} {{TEXT}}</h1>'; }
  html = html.replace(/\{\{CODE\}\}/g, String(code)).replace(/\{\{TEXT\}\}/g, ERROR_TEXT[code] || 'Error').replace(/\{\{TITLE\}\}/g, ERROR_TITLE[code] || 'Something went wrong');
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
}
function sendFile(res, fp, extra) {
  fs.stat(fp, (err, st) => {
    if (err || !st.isFile()) return sendError(res, 404);
    res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff' }, extra || {}));
    fs.createReadStream(fp).pipe(res);
  });
}
const spaPage = res => sendFile(res, path.join(PUBLIC, 'index.html'), { 'Cache-Control': 'no-store' });
function serveStatic(req, res, url) {
  let p; try { p = decodeURIComponent(url.pathname); } catch (e) { return sendError(res, 400); }
  // Legacy .html links should resolve to the SPA routes instead of returning 404.
  // Keep these as redirects so navigation, refreshes, and bookmarks all work.
  const legacyPageRoutes = {
    '/forums.html': '/forums', '/forum.html': '/forums',
    '/groups.html': '/groups', '/group.html': '/groups',
    '/help.html': '/help', '/events.html': '/events',
    '/upgrade.html': '/upgrade'
  };
  if (legacyPageRoutes[p]) {
    res.writeHead(302, { Location: legacyPageRoutes[p], 'Cache-Control': 'no-store' });
    return res.end();
  }
  // Email links use /verify-email?token=...; url.pathname excludes the query string.
  // Serve the dedicated page before any app/SPA fallback.
  if (p === '/verify-email' || p === '/verify-email/') {
    return sendFile(res, path.join(PUBLIC, 'verify-email.html'), { 'Cache-Control': 'no-store' });
  }
  if (p === '/') return spaPage(res);
  if (p === '/admin-login' || p === '/admin-login/') return sendFile(res, path.join(PUBLIC, 'admin-login.html'), { 'Cache-Control': 'no-store' });
  if (p === '/admin' || p === '/admin/') {
    const u = getUser(req);
    if (!u) { res.writeHead(302, { Location: '/admin-login' }); return res.end(); }
    if (!ADMIN_PANEL_ROLES.has(u.role)) { res.writeHead(302, { Location: '/admin-login?reason=no-access' }); return res.end(); }
    if (!u.emailVerified) { res.writeHead(302, { Location: '/admin-login?reason=verify-email' }); return res.end(); }
    return sendFile(res, path.join(PUBLIC, 'admin.html'), { 'Cache-Control': 'no-store' });
  }
  if (p === '/admin.html' || p === '/error.html' || p === '/index.html') { res.writeHead(302, { Location: p === '/admin.html' ? '/admin' : '/' }); return res.end(); }
  if (p.startsWith('/uploads/')) {
    const f = p.slice(9); if (!/^[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(f)) return sendError(res, 404);
    return sendFile(res, path.join(UPLOADS, f), { 'Cache-Control': 'public, max-age=86400' });
  }
  /* pretty URLs handled by the app: /user/12, /item/7, /catalog, /games ... (the page shows its own 404 if the thing doesn't exist) */
  if (!path.extname(p)) return spaPage(res);
  const fp = path.normalize(path.join(PUBLIC, p));
  if (!fp.startsWith(PUBLIC + path.sep)) return sendError(res, 403);
  sendFile(res, fp, { 'Cache-Control': (p.endsWith('.html') || p === '/avatar.js' || p.startsWith('/avatar-model/')) ? 'no-store' : 'public, max-age=300' });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/healthz') { const healthy = !(NEON_CONFIGURED && remoteReady && remoteSaveError); res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ ok: healthy, service: 'temporia', storage: NEON_CONFIGURED && remoteReady ? (remoteSaveError ? 'error' : 'neon') : (EXPLICIT_LOCAL_PERSISTENCE ? 'local-persistent-disk' : 'local'), uptimeSeconds: Math.floor(process.uptime()) })); }
    const ipBan = activeIpBan(clientIp(req));
    if (ipBan) {
      // Leave a narrow recovery route for a logged-in, verified full Administrator.
      // Banning the currently-used IP is blocked above, but this also prevents lockout from stale/shared-IP entries.
      const recoveryPath = url.pathname === '/api/admin/ip-bans' || url.pathname === '/api/admin/ip-bans/unban';
      const recoveryUser = recoveryPath ? getUser(req) : null;
      const canRecover = recoveryUser && recoveryUser.role === 'admin' && !!recoveryUser.emailVerified &&
        (url.pathname === '/api/admin/ip-bans' ? req.method === 'GET' : req.method === 'POST');
      if (!canRecover) return send(res, 403, { error: 'This IP address is banned', reason: ipBan.reason, until: ipBan.until || null });
    }
    if (url.pathname.startsWith('/auth/discord')) { const handled = await handleDiscordAuth(req, res, url); if (handled) return; }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(res, 405);
    serveStatic(req, res, url);
  } catch (e) {
    if (e instanceof HttpError) { if (!res.headersSent) send(res, e.status, Object.assign({ error: e.message }, e.extra || {})); }
    else {
      console.error(e);
      if (!res.headersSent) {
        // Return actionable details for local RCC debugging; keep unrelated server errors generic.
        const route = String(req.url || '').split('?')[0];
        if (route.startsWith('/api/rcc/')) send(res, 500, { error: 'RCC rendering failed', message: e.message || 'Unknown RCC error' });
        else send(res, 500, { error: 'Server error' });
      }
    }
  }
});
server.listen(config.port, config.host, () => {
  console.log('\n  Temporia is running:  http://localhost:' + config.port);
  if (!adminExists()) console.log('  No Administrator account exists yet. The built-in owner email/admin allowlist is active; sign-up no longer grants admin by UID.');
  if (WHITELIST.length) console.log('  Email whitelist ON (' + WHITELIST.length + ' entries) - only those emails can sign up.');
  console.log('  Health check:         http://localhost:' + config.port + '/healthz');
  console.log('  Admin panel:          http://localhost:' + config.port + '/admin');
  console.log('  Press Ctrl+C to stop.\n');
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error('Port ' + config.port + ' is already in use. Change "port" in config.json.');
  else console.error(e);
  process.exit(1);
});
process.on('SIGTERM', () => {
  console.log('[shutdown] Flushing pending Neon writes...');
  flushRemoteSaves().finally(async () => { if (pool) { try { await pool.end(); } catch (e) {} } process.exit(0); });
});
process.on('SIGINT', () => {
  flushRemoteSaves().finally(async () => { if (pool) { try { await pool.end(); } catch (e) {} } process.exit(0); });
});
}
main().catch(err => { console.error('[startup] Temporia failed to start:', err); process.exit(1); });
