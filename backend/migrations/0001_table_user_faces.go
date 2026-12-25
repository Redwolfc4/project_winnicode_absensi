package migrations

// 🪪 Tabel daftar template wajah yang didaftarkan pengguna (maksimal beberapa template per akun).
const queryCreateUserFaces = `
CREATE TABLE IF NOT EXISTS user_faces (
    id          TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    label       TEXT NOT NULL DEFAULT '',
    photo_key   TEXT NOT NULL DEFAULT '',
    embedding   DOUBLE PRECISION[] NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_faces_user_idx ON user_faces (user_id, created_at DESC, id DESC);`

