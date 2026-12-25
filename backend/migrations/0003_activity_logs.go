package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

func init() {
	register(Migration{
		ID: "0003_activity_logs",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			_, err := tx.Exec(ctx, queryCreateActivityLogs)
			return err
		},
	})
}

