package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// 🗓️ Tambah kolom tanggal ISO (WIB) untuk filter rentang dan catatan keluar teks bebas.
const queryAddAttendanceTanggalISO = `
ALTER TABLE absen_magang ADD COLUMN IF NOT EXISTS tanggal_iso DATE;
ALTER TABLE absen_magang ADD COLUMN IF NOT EXISTS catatan_keluar TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS absen_tanggal_iso_idx ON absen_magang (tanggal_iso);`

func init() {
	register(Migration{
		ID: "0002_attendance_tanggal_iso",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			_, err := tx.Exec(ctx, queryAddAttendanceTanggalISO)
			return err
		},
	})
}
