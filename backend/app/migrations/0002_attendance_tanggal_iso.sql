-- Kolom tanggal ISO (WIB) untuk filter rentang, dan catatan keluar bebas teks.
-- `tanggal_hadir` tetap disimpan sebagai teks lama; `tanggal_iso` di-backfill oleh aplikasi
-- dari nilai tersebut, lalu diisi dari tanggal WIB saat absen baru.
ALTER TABLE absen_magang ADD COLUMN tanggal_iso DATE;
ALTER TABLE absen_magang ADD COLUMN catatan_keluar TEXT NOT NULL DEFAULT '';
CREATE INDEX absen_tanggal_iso_idx ON absen_magang (tanggal_iso);
