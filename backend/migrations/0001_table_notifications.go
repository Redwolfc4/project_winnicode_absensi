package migrations

// 🔔 Tabel notifikasi pengguna.
const queryCreateNotifications = `
CREATE TABLE IF NOT EXISTS notifications (
    id         TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    read       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, id DESC);`
