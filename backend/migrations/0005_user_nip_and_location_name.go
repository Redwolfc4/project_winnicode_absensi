package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

const queryAddUserNIPAndLocationName = `
ALTER TABLE users ADD COLUMN IF NOT EXISTS nip TEXT NOT NULL DEFAULT '';
WITH missing AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM users
    WHERE nip = ''
)
UPDATE users u
SET nip = TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || LPAD(missing.rn::text, 4, '0')
FROM missing
WHERE u.id = missing.id;
CREATE UNIQUE INDEX IF NOT EXISTS users_nip_unique_idx ON users (nip) WHERE nip <> '';
ALTER TABLE absen_magang ADD COLUMN IF NOT EXISTS location_name TEXT NOT NULL DEFAULT '';
`

func init() {
	register(Migration{
		ID: "0005_user_nip_and_location_name",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			_, err := tx.Exec(ctx, queryAddUserNIPAndLocationName)
			return err
		},
	})
}

