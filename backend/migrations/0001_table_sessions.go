package migrations

// 🪪 Tabel sesi refresh token login.
const queryCreateSessions = `
CREATE TABLE sessions (
    token_hash         TEXT PRIMARY KEY,
    family_id          TEXT NOT NULL,
    user_id            TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_expires_at TIMESTAMPTZ NOT NULL,
    used               BOOLEAN NOT NULL DEFAULT FALSE,
    used_at            TIMESTAMPTZ
);
CREATE INDEX sessions_family_idx ON sessions (family_id);
CREATE INDEX sessions_expires_idx ON sessions (session_expires_at);`

