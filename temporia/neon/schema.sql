-- Temporia Neon schema. The server creates these tables automatically at startup,
-- but this file can also be run manually from Neon's SQL Editor.
CREATE TABLE IF NOT EXISTS public.temporia_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.temporia_files (
    kind TEXT NOT NULL CHECK (kind IN ('uploads', 'assets')),
    name TEXT NOT NULL,
    content BYTEA NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, name)
);

CREATE TABLE IF NOT EXISTS public.temporia_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
