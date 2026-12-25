package migrations

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// TableSpec defines a single table's DDL statements in dependency order.
type TableSpec struct {
	Name    string
	Queries []string
}

var baseTableSpecs = []struct {
	name    string
	initSQL string
	extra   []string
}{
	{name: "departments", initSQL: queryCreateDepartments},
	{name: "roles", initSQL: queryCreateRoles},
	{name: "permissions", initSQL: queryCreatePermissions},
	{name: "users", initSQL: queryCreateUsers},
	{name: "role_permissions", initSQL: queryCreateRolePermissions},
	{name: "user_permissions", initSQL: queryCreateUserPermissions},
	{name: "absen_magang", initSQL: queryCreateAbsenMagang, extra: []string{queryAddAttendanceTanggalISO}},
	{name: "tasks", initSQL: queryCreateTasks},
	{name: "faq", initSQL: queryCreateFaq},
	{name: "password_resets", initSQL: queryCreatePasswordResets},
	{name: "sessions", initSQL: queryCreateSessions},
	{name: "notifications", initSQL: queryCreateNotifications},
	{name: "activity_logs", initSQL: queryCreateActivityLogs},
	{name: "user_faces", initSQL: queryCreateUserFaces},
}

// TableSpecs returns every required table and the full idempotent DDL needed to recreate it if missing.
func TableSpecs() []TableSpec {
	out := make([]TableSpec, 0, len(baseTableSpecs))
	for _, spec := range baseTableSpecs {
		queries := make([]string, 0, 1+len(spec.extra))
		queries = append(queries, spec.initSQL)
		queries = append(queries, spec.extra...)
		out = append(out, TableSpec{
			Name:    spec.name,
			Queries: queries,
		})
	}
	return out
}

func init() {
	register(Migration{
		ID: "0001_init",
		Up: func(ctx context.Context, tx pgx.Tx) error {
			for _, spec := range baseTableSpecs {
				if _, err := tx.Exec(ctx, spec.initSQL); err != nil {
					return err
				}
			}
			return nil
		},
	})
}
