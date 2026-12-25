package migrations

// 📋 Tabel tugas & progres kerja.
const queryCreateTasks = `
CREATE TABLE tasks (
    id               TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    user_id          TEXT CHECK (user_id ~ '^[0-9a-f]{24}$'),
    email            TEXT NOT NULL DEFAULT '',
    task_name        TEXT NOT NULL DEFAULT '',
    description_task TEXT NOT NULL DEFAULT '',
    link_input       TEXT NOT NULL DEFAULT '',
    deadline         TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT '',
    jobs             TEXT NOT NULL DEFAULT '',
    departement      TEXT NOT NULL DEFAULT '',
    progress_link    TEXT NOT NULL DEFAULT '',
    progress_note    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX tasks_user_id_idx ON tasks (user_id);
CREATE INDEX tasks_email_idx ON tasks (email);`

