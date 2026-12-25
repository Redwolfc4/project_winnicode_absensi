package migrations

// 🕒 Tabel riwayat timeline aktivitas & perubahan status per entitas.
const queryCreateActivityLogs = `
CREATE TABLE IF NOT EXISTS activity_logs (
    id          TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('tasks', 'absen_magang', 'faq', 'users')),
    entity_id   TEXT NOT NULL CHECK (entity_id ~ '^[0-9a-f]{24}$'),
    action      TEXT NOT NULL,
    from_status TEXT NOT NULL DEFAULT '',
    to_status   TEXT NOT NULL DEFAULT '',
    actor_id    TEXT NOT NULL DEFAULT '',
    actor_name  TEXT NOT NULL DEFAULT '',
    actor_email TEXT NOT NULL DEFAULT '',
    actor_role  TEXT NOT NULL DEFAULT '',
    note        TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_logs_entity_idx ON activity_logs (entity_type, entity_id, created_at ASC, id ASC);`

