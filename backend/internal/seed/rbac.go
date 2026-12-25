package seed

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
	"absensiku/internal/repository"
	"absensiku/internal/service"
)

// 🔐 Query bersihkan override izin khusus admin yang terlanjur menempel pada akun selain admin (role > 2).
const queryRevokeSeededNonAdminGrants = `
DELETE FROM user_permissions up
USING users u, permissions p
WHERE up.user_id = u.id
  AND up.permission_id = p.id
  AND u.role > 2
  AND p.admin_only = TRUE
  AND up.effect = 'grant'`

// 🔐 seedRbac ensures department roles exist without granting admin-only overrides to non-admin accounts.
func seedRbac(ctx context.Context, pool *pgxpool.Pool, rbac *repository.RbacRepo, _ map[string]domain.User) (int, error) {
	if err := service.SeedRbacDefaults(ctx, rbac); err != nil {
		return 0, err
	}
	tag, err := pool.Exec(ctx, queryRevokeSeededNonAdminGrants)
	if err != nil {
		return 0, apperror.Internal(err)
	}
	if tag.RowsAffected() > 0 {
		rbac.Cache().Bump(ctx, "rbac")
	}
	return 0, nil
}
