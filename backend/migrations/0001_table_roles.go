package migrations

// 🛡️ Tabel role per departemen.
const queryCreateRoles = `
CREATE TABLE roles (
    id            TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    name          TEXT NOT NULL,
    department_id TEXT NOT NULL REFERENCES departments (id),
    UNIQUE (department_id, name)
);`

