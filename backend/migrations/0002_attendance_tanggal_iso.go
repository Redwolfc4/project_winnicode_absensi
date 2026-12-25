package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

func init() {
	register(Migration{
		ID: "0002_attendance_tanggal_iso",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `
ALTER TABLE absen_magang ADD COLUMN tanggal_iso DATE;
ALTER TABLE absen_magang ADD COLUMN catatan_keluar TEXT NOT NULL DEFAULT '';
CREATE INDEX absen_tanggal_iso_idx ON absen_magang (tanggal_iso);
`)
			return err
		},
	})
}

