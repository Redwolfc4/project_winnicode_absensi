package migrations

// 📅 Tabel riwayat absensi harian (check-in/out, wajah, geofence).
const queryCreateAbsenMagang = `
CREATE TABLE IF NOT EXISTS absen_magang (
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
    location_name   TEXT NOT NULL DEFAULT '',
    UNIQUE (user_id, tanggal_hadir)
);`
