package migrations

// 🔑 Tabel katalog permission RBAC.
const queryCreatePermissions = `
CREATE TABLE IF NOT EXISTS permissions (
    id            TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    key           TEXT NOT NULL UNIQUE,
    module        TEXT NOT NULL,
    department_id TEXT REFERENCES departments (id),
    admin_only    BOOLEAN NOT NULL DEFAULT FALSE
);`
