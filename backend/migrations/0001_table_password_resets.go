package migrations

// 🔐 Tabel token OTP reset password.
const queryCreatePasswordResets = `
CREATE TABLE IF NOT EXISTS password_resets (
    jti        TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    otp_digest TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    used       BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS password_resets_expires_idx ON password_resets (expires_at);`
