package migrations

// 👤 Tabel akun pengguna (Admin, Sub Admin, Karyawan, Magang).
const queryCreateUsers = `
CREATE TABLE IF NOT EXISTS users (
    id                TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
    nama              TEXT NOT NULL,
    email             TEXT NOT NULL UNIQUE,
    password          TEXT NOT NULL DEFAULT '',
    departement       TEXT NOT NULL DEFAULT '',
    jobs              TEXT NOT NULL,
    role              INTEGER NOT NULL,
    photo_profile     TEXT NOT NULL DEFAULT '',
    nip               TEXT NOT NULL DEFAULT '',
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
CREATE INDEX IF NOT EXISTS users_jobs_idx ON users (jobs);
CREATE INDEX IF NOT EXISTS users_role_idx ON users (role);
CREATE INDEX IF NOT EXISTS users_role_id_idx ON users (role_id);`
