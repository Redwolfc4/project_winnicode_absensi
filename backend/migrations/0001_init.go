package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// 📦 Urutan eksekusi DDL skema awal (masing-masing tabel didefinisikan di file 0001_table_*.go).
var initSchemaQueries = []string{
	queryCreateDepartments,
	queryCreateRoles,
	queryCreatePermissions,
	queryCreateUsers,
	queryCreateRolePermissions,
	queryCreateUserPermissions,
	queryCreateAbsenMagang,
	queryCreateTasks,
	queryCreateFaq,
	queryCreatePasswordResets,
	queryCreateSessions,
	queryCreateNotifications,
}

func init() {
	register(Migration{
		ID: "0001_init",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			for _, q := range initSchemaQueries {
				if _, err := tx.Exec(ctx, q); err != nil {
					return err
				}
			}
			return nil
		},
	})
}
