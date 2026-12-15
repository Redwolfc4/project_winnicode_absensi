-- Skema awal PostgreSQL (menggantikan koleksi MongoDB `absen`).
--
-- Konvensi:
--  * id = string hex 24 karakter (format ObjectId) agar id lama, JWT, dan URL tetap berlaku.
--  * Urutan "terbaru dulu" memakai `ORDER BY id DESC` (ObjectId naik seiring waktu).
--  * Kolom tanggal/jam aplikasi (tanggal_hadir, waktu_hadir, deadline, ...) tetap TEXT
--    karena formatnya ("15 december 2026", "08.30") dibaca dan dibandingkan sebagai string oleh aplikasi.
--  * status_hadir / ket_keluar JSONB: di data lama bertipe string ("1"), di alur baru angka (1).
--    JSONB menjaga tipe aslinya persis.
--  * absen_magang.user_id dan tasks.user_id SENGAJA tanpa FK: riwayat absen/tugas tetap ada
--    setelah akun dihapus (perilaku aplikasi sebelumnya).

CREATE TABLE departments (
    id   TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE roles (
    id            TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    name          TEXT NOT NULL,
    department_id TEXT NOT NULL REFERENCES departments (id),
    UNIQUE (department_id, name)
);

CREATE TABLE permissions (
    id            TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    key           TEXT NOT NULL UNIQUE,
    module        TEXT NOT NULL,
    department_id TEXT REFERENCES departments (id),
    admin_only    BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE users (
    id                TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    nama              TEXT NOT NULL,
    email             TEXT NOT NULL UNIQUE,
    password          TEXT NOT NULL DEFAULT '',
    departement       TEXT NOT NULL DEFAULT '',
    jobs              TEXT NOT NULL,
    role              INTEGER NOT NULL,
    photo_profile     TEXT NOT NULL DEFAULT '',
    nik               TEXT NOT NULL DEFAULT '',
    no_hp             TEXT NOT NULL DEFAULT '',
    alamat            TEXT NOT NULL DEFAULT '',
    asal_sekolah      TEXT NOT NULL DEFAULT '',
    mulai_kerja       TEXT NOT NULL DEFAULT '',
    akhir_kerja       TEXT NOT NULL DEFAULT '',
    waktu_awal_kerja  TEXT NOT NULL DEFAULT '',
    waktu_akhir_kerja TEXT NOT NULL DEFAULT '',
    absen_hadir       BIGINT NOT NULL DEFAULT 0,
    absen_telat       BIGINT NOT NULL DEFAULT 0,
    absen_tidak_hadir BIGINT NOT NULL DEFAULT 0,
    absen_libur       BIGINT NOT NULL DEFAULT 0,
    role_id           TEXT REFERENCES roles (id) ON DELETE SET NULL,
    department_id     TEXT REFERENCES departments (id) ON DELETE SET NULL,
    face_embedding    DOUBLE PRECISION[] NOT NULL DEFAULT '{}',
    face_enrolled_at  TEXT
);
CREATE INDEX users_jobs_idx ON users (jobs);
CREATE INDEX users_role_idx ON users (role);
CREATE INDEX users_role_id_idx ON users (role_id);

CREATE TABLE role_permissions (
    role_id       TEXT NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_permissions (
    user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
    effect        TEXT NOT NULL CHECK (effect IN ('grant', 'revoke')),
    PRIMARY KEY (user_id, permission_id)
);

CREATE TABLE absen_magang (
    id              TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    user_id         TEXT NOT NULL CHECK (user_id ~ '^[0-9a-f]{24}$'),
    status_hadir    JSONB NOT NULL,
    waktu_hadir     TEXT NOT NULL DEFAULT '',
    waktu_keluar    TEXT NOT NULL DEFAULT '',
    ket_keluar      JSONB NOT NULL DEFAULT 'null'::jsonb,
    tanggal_hadir   TEXT NOT NULL DEFAULT '',
    photo_key       TEXT NOT NULL DEFAULT '',
    face_score      DOUBLE PRECISION,
    face_verified   BOOLEAN NOT NULL DEFAULT FALSE,
    latitude        DOUBLE PRECISION,
    longitude       DOUBLE PRECISION,
    accuracy_m      DOUBLE PRECISION,
    distance_m      DOUBLE PRECISION,
    location_status TEXT NOT NULL DEFAULT '',
    -- Satu catatan per user per hari: dua "Masuk" paralel tidak bisa sama-sama tersimpan.
    UNIQUE (user_id, tanggal_hadir)
);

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
CREATE INDEX tasks_email_idx ON tasks (email);

CREATE TABLE faq (
    id         TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    no_ticket  TEXT NOT NULL DEFAULT '',
    name       TEXT NOT NULL DEFAULT '',
    email      TEXT NOT NULL DEFAULT '',
    message    TEXT NOT NULL DEFAULT '',
    status     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE password_resets (
    jti        TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    otp_digest TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    used       BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX password_resets_expires_idx ON password_resets (expires_at);

CREATE TABLE sessions (
    token_hash         TEXT PRIMARY KEY,
    family_id          TEXT NOT NULL,
    user_id            TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_expires_at TIMESTAMPTZ NOT NULL,
    used               BOOLEAN NOT NULL DEFAULT FALSE,
    used_at            TIMESTAMPTZ
);
CREATE INDEX sessions_family_idx ON sessions (family_id);
CREATE INDEX sessions_expires_idx ON sessions (session_expires_at);

CREATE TABLE notifications (
    id         TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    read       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX notifications_user_idx ON notifications (user_id, id DESC);
