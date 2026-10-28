'use strict';
/*
 * One-time migration from a previous Temporia Supabase REST/Storage setup to Neon.
 * This script never writes to Supabase. It refuses to guess when it cannot identify
 * a Temporia JSON state object or restore a file referenced by that state.
 */
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const DATABASE_URL = String(process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '').trim();
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
const BUCKET = String(process.env.SUPABASE_BUCKET || 'temporia-files');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS public.temporia_state (
    id INTEGER PRIMARY KEY CHECK (id = 1), state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS public.temporia_files (
    kind TEXT NOT NULL CHECK (kind IN ('uploads', 'assets')), name TEXT NOT NULL,
    content BYTEA NOT NULL, content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (kind, name))`,
  `CREATE TABLE IF NOT EXISTS public.temporia_meta (
    key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`
];
const recognized = ['users','items','sessions','settings','nextId','ads','places','transactions','friendRequests','chatMessages','directMessages','promoCodes','resaleListings'];
function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (_) { return value; }
}
function looksLikeState(value) {
  const v = parseMaybeJson(value);
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const hasCore = Array.isArray(v.users) || Array.isArray(v.items) || (v.settings && typeof v.settings === 'object') || typeof v.nextId === 'number';
  return hasCore && recognized.filter(k => Object.prototype.hasOwnProperty.call(v, k)).length >= 2;
}
function locateState(rows) {
  for (const row of rows || []) {
    if (looksLikeState(row)) return parseMaybeJson(row);
    for (const [column, value] of Object.entries(row || {})) {
      const candidate = parseMaybeJson(value);
      if (looksLikeState(candidate)) {
        console.log('[migration] Found Temporia state in legacy column:', column);
        return candidate;
      }
    }
  }
  return null;
}
function collectFiles(state) {
  const uploads = new Set(), assets = new Set();
  const imagePattern = /^[a-f0-9]{32}\.(?:png|jpe?g|gif|webp)$/i;
  const assetPattern = /^[a-f0-9]{32}\.(?:obj|mtl|mesh|rbxm|rbxmx|png|zip)$/i;
  function visit(v) {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(visit); return; }
    if (typeof v.image === 'string' && imagePattern.test(v.image)) uploads.add(v.image);
    if (typeof v.texture === 'string' && imagePattern.test(v.texture)) uploads.add(v.texture);
    if (v.assetFile && typeof v.assetFile.file === 'string' && assetPattern.test(v.assetFile.file)) assets.add(v.assetFile.file);
    Object.keys(v).forEach(k => { if (k !== 'assetFile') visit(v[k]); });
  }
  visit(state);
  return [...uploads].map(name => ({ kind:'uploads', name })).concat([...assets].map(name => ({ kind:'assets', name })));
}
function contentType(kind, name) {
  const ext = path.extname(name).toLowerCase();
  if (kind === 'uploads') return ({ '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp' }[ext] || 'application/octet-stream');
  return ext === '.png' ? 'image/png' : 'application/octet-stream';
}
async function main() {
  if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error('Set DATABASE_URL, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY in this terminal before running the migration.');
  }
  const pool = new Pool({ connectionString: DATABASE_URL, max: 3, connectionTimeoutMillis: 15000 });
  try {
    for (const sql of SCHEMA) await pool.query(sql);
    const existing = await pool.query('SELECT state FROM public.temporia_state WHERE id = 1');
    if (existing.rows.length) {
      const state = existing.rows[0].state;
      const hasData = state && ['users','items','ads','places','transactions','chatMessages','directMessages','friendRequests','promoCodes','resaleListings'].some(k => Array.isArray(state[k]) && state[k].length);
      if (hasData && process.env.NEON_IMPORT_OVERWRITE !== 'true') {
        throw new Error('Neon already contains users/items or other data. No changes were made. Back it up first; set NEON_IMPORT_OVERWRITE=true only if you intentionally want to replace that state.');
      }
    }

    const response = await fetch(`${SUPABASE_URL}/rest/v1/temporia_state?select=*`, {
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 500);
      throw new Error(`Could not read the legacy Supabase table (${response.status}): ${detail}`);
    }
    const rows = await response.json();
    const state = locateState(rows);
    if (!state) {
      const columns = rows && rows.length ? Object.keys(rows[0]).join(', ') : '(table returned no rows)';
      throw new Error(`Could not identify a saved Temporia JSON state in public.temporia_state. Returned columns: ${columns}. Nothing was imported; inspect the old table or provide a local data/db.json backup.`);
    }

    const files = collectFiles(state);
    console.log(`[migration] Found state with ${Array.isArray(state.users) ? state.users.length : 0} user(s), ${Array.isArray(state.items) ? state.items.length : 0} item(s), and ${files.length} referenced file(s).`);
    const cached = path.resolve(process.env.TEMPORIA_DATA_DIR || path.join(process.cwd(), 'data'));
    const stagedFiles = [];
    for (const f of files) {
      const localPath = path.join(cached, f.kind === 'uploads' ? 'uploads' : 'assets', f.name);
      let buf = null;
      if (fs.existsSync(localPath)) {
        buf = fs.readFileSync(localPath);
      } else {
        const fileUrl = `${SUPABASE_URL}/storage/v1/object/authenticated/${BUCKET}/${f.kind}/${encodeURIComponent(f.name)}`;
        const fileResponse = await fetch(fileUrl, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY } });
        if (!fileResponse.ok) {
          const detail = (await fileResponse.text().catch(() => '')).slice(0, 200);
          throw new Error(`Cannot restore ${f.kind}/${f.name} from legacy Supabase Storage (HTTP ${fileResponse.status}). Nothing was committed to Neon. ${detail}`);
        }
        buf = Buffer.from(await fileResponse.arrayBuffer());
      }
      stagedFiles.push({ ...f, buf, type: contentType(f.kind, f.name) });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const f of stagedFiles) {
        await client.query(
          `INSERT INTO public.temporia_files (kind, name, content, content_type, updated_at)
           VALUES ($1, $2, $3, $4, now())
           ON CONFLICT (kind, name) DO UPDATE SET content = EXCLUDED.content, content_type = EXCLUDED.content_type, updated_at = now()`,
          [f.kind, f.name, f.buf, f.type]
        );
      }
      await client.query(
        `INSERT INTO public.temporia_state (id, state, updated_at) VALUES (1, $1::jsonb, now())
         ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
        [JSON.stringify(state)]
      );
      await client.query(
        `INSERT INTO public.temporia_meta (key, value, updated_at) VALUES ('initialized', 'true', now())
         ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = now()`
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { client.release(); }
    console.log('[migration] Success. State and referenced files were imported into Neon. Keep the old Supabase project until you verify the live site.');
  } finally {
    await pool.end();
  }
}
main().catch(e => { console.error('[migration] FAILED:', e.message); process.exitCode = 1; });
