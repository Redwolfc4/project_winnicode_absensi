package migrations

// 🎫 Tabel tiket bantuan / FAQ.
const queryCreateFaq = `
CREATE TABLE IF NOT EXISTS faq (
    id         TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    no_ticket  TEXT NOT NULL DEFAULT '',
    name       TEXT NOT NULL DEFAULT '',
    email      TEXT NOT NULL DEFAULT '',
    message    TEXT NOT NULL DEFAULT '',
    status     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ''
);`
