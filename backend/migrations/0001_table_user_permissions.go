package migrations

// 🎛️ Override permission personal per user (grant/revoke).
const queryCreateUserPermissions = `
CREATE TABLE IF NOT EXISTS user_permissions (
    user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
    effect        TEXT NOT NULL CHECK (effect IN ('grant', 'revoke')),
    PRIMARY KEY (user_id, permission_id)
);`
