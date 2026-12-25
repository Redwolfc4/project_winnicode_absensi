package migrations

// 🏢 Tabel departemen organisasi.
const queryCreateDepartments = `
CREATE TABLE IF NOT EXISTS departments (
    id   TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    name TEXT NOT NULL UNIQUE
);`
