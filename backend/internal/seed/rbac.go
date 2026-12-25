package seed

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
	"absensiku/internal/repository"
	"absensiku/internal/service"
)

// 🔐 Query tambah override izin personal user.
const queryInsertUserPermissionGrant = `
INSERT INTO user_permissions (user_id, permission_id, effect)
VALUES ($1, $2, 'grant')
ON CONFLICT DO NOTHING`

// 🔐 seedRbac ensures department roles exist and adds a sample personal override for /rbac.
func seedRbac(ctx context.Context, pool *pgxpool.Pool, rbac *repository.RbacRepo, userByEmail map[string]domain.User) (int, error) {
	if err := service.SeedRbacDefaults(ctx, rbac); err != nil {
		return 0, err
	}
	created := 0
	if andi, ok := userByEmail["andi.karyawan@absensiku.test"]; ok {
		perm, err := rbac.FindPermissionByKey(ctx, "export.csv")
		if err != nil {
			return 0, err
		}
		if perm != nil {
			tag, err := pool.Exec(ctx, queryInsertUserPermissionGrant, andi.ID, perm.ID)
			if err != nil {
				return 0, apperror.Internal(err)
			}
			if tag.RowsAffected() > 0 {
				created++
				rbac.Cache().Bump(ctx, "rbac")
			}
		}
	}
	return created, nil
}
