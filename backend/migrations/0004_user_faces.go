package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

func init() {
	register(Migration{
		ID: "0004_user_faces",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			_, err := tx.Exec(ctx, queryCreateUserFaces)
			return err
		},
	})
}

