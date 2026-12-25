package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
)

type RbacRepo struct {
	pool  *pgxpool.Pool
	cache *Cache
}

func NewRbacRepo(pool *pgxpool.Pool, cache *Cache) *RbacRepo {
	return &RbacRepo{pool: pool, cache: cache}
}

func (r *RbacRepo) Cache() *Cache {
	return r.cache
}

func (r *RbacRepo) DepartmentsAll(ctx context.Context) ([]domain.Department, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name FROM departments ORDER BY id`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Department, 0)
	for rows.Next() {
		var d domain.Department
		if err := rows.Scan(&d.ID, &d.Name); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *RbacRepo) FindDepartmentByName(ctx context.Context, name string) (*domain.Department, error) {
	var d domain.Department
	err := r.pool.QueryRow(ctx, `SELECT id, name FROM departments WHERE name = $1`, name).Scan(&d.ID, &d.Name)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &d, nil
}

func (r *RbacRepo) InsertDepartment(ctx context.Context, name string) (string, error) {
	id := core.NewObjectIDHex()
	if _, err := r.pool.Exec(ctx, `INSERT INTO departments (id, name) VALUES ($1, $2)`, id, name); err != nil {
		return "", apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return id, nil
}

func (r *RbacRepo) RolesAll(ctx context.Context) ([]domain.Role, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, department_id FROM roles ORDER BY id`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Role, 0)
	for rows.Next() {
		var role domain.Role
		if err := rows.Scan(&role.ID, &role.Name, &role.DepartmentID); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, role)
	}
	return out, rows.Err()
}

func (r *RbacRepo) FindRole(ctx context.Context, id string) (*domain.Role, error) {
	var role domain.Role
	err := r.pool.QueryRow(ctx, `SELECT id, name, department_id FROM roles WHERE id = $1`, id).Scan(&role.ID, &role.Name, &role.DepartmentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &role, nil
}

func (r *RbacRepo) FindRoleByName(ctx context.Context, deptID, name string) (*domain.Role, error) {
	var role domain.Role
	err := r.pool.QueryRow(ctx, `SELECT id, name, department_id FROM roles WHERE department_id = $1 AND name = $2`, deptID, name).
		Scan(&role.ID, &role.Name, &role.DepartmentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &role, nil
}

func (r *RbacRepo) InsertRole(ctx context.Context, name, deptID string) (string, error) {
	id := core.NewObjectIDHex()
	if _, err := r.pool.Exec(ctx, `INSERT INTO roles (id, name, department_id) VALUES ($1, $2, $3)`, id, name, deptID); err != nil {
		return "", apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return id, nil
}

func (r *RbacRepo) PermissionsAll(ctx context.Context) ([]domain.Permission, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, key, module, department_id, admin_only FROM permissions ORDER BY id`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Permission, 0)
	for rows.Next() {
		var p domain.Permission
		if err := rows.Scan(&p.ID, &p.Key, &p.Module, &p.DepartmentID, &p.AdminOnly); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *RbacRepo) FindPermissionByKey(ctx context.Context, key string) (*domain.Permission, error) {
	var p domain.Permission
	err := r.pool.QueryRow(ctx, `SELECT id, key, module, department_id, admin_only FROM permissions WHERE key = $1`, key).
		Scan(&p.ID, &p.Key, &p.Module, &p.DepartmentID, &p.AdminOnly)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &p, nil
}

func (r *RbacRepo) InsertPermission(ctx context.Context, p domain.Permission) (string, error) {
	id := p.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO permissions (id, key, module, department_id, admin_only) VALUES ($1,$2,$3,$4,$5)`,
		id, p.Key, p.Module, p.DepartmentID, p.AdminOnly,
	); err != nil {
		return "", apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return id, nil
}

func (r *RbacRepo) RolePermissionIDs(ctx context.Context, roleID string) ([]string, error) {
	rows, err := r.pool.Query(ctx, `SELECT permission_id FROM role_permissions WHERE role_id = $1 ORDER BY permission_id`, roleID)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]string, 0)
	for rows.Next() {
		var pid string
		if err := rows.Scan(&pid); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, pid)
	}
	return out, rows.Err()
}

func (r *RbacRepo) ReplaceRolePermissions(ctx context.Context, roleID string, permissionIDs []string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return apperror.Internal(err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM role_permissions WHERE role_id = $1`, roleID); err != nil {
		_ = tx.Rollback(ctx)
		return apperror.Internal(err)
	}
	for _, pid := range permissionIDs {
		if _, err := tx.Exec(ctx, `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)`, roleID, pid); err != nil {
			_ = tx.Rollback(ctx)
			return apperror.Internal(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return nil
}

func (r *RbacRepo) AddRolePermissions(ctx context.Context, roleID string, permissionIDs []string) error {
	for _, pid := range permissionIDs {
		if _, err := r.pool.Exec(ctx,
			`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			roleID, pid,
		); err != nil {
			return apperror.Internal(err)
		}
	}
	r.cache.Bump(ctx, "rbac")
	return nil
}

func (r *RbacRepo) UserOverrides(ctx context.Context, userID string) ([]domain.UserPermission, error) {
	rows, err := r.pool.Query(ctx, `SELECT user_id, permission_id, effect FROM user_permissions WHERE user_id = $1`, userID)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.UserPermission, 0)
	for rows.Next() {
		var up domain.UserPermission
		if err := rows.Scan(&up.UserID, &up.PermissionID, &up.Effect); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, up)
	}
	return out, rows.Err()
}

func (r *RbacRepo) ReplaceUserOverrides(ctx context.Context, userID string, items []domain.UserPermission) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return apperror.Internal(err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM user_permissions WHERE user_id = $1`, userID); err != nil {
		_ = tx.Rollback(ctx)
		return apperror.Internal(err)
	}
	for _, item := range items {
		if _, err := tx.Exec(ctx,
			`INSERT INTO user_permissions (user_id, permission_id, effect) VALUES ($1,$2,$3)`,
			item.UserID, item.PermissionID, item.Effect,
		); err != nil {
			_ = tx.Rollback(ctx)
			return apperror.Internal(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return nil
}

func (r *RbacRepo) UsersWithoutRbac(ctx context.Context) ([]domain.User, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+userColsSQL+` FROM users WHERE role_id IS NULL ORDER BY id`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	return scanUsers(rows)
}

func (r *RbacRepo) UsersByRole(ctx context.Context, role int32) ([]domain.User, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+userColsSQL+` FROM users WHERE role = $1 ORDER BY id`, role)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	return scanUsers(rows)
}

func (r *RbacRepo) DeleteUserGrants(ctx context.Context, userID string, permissionIDs []string) error {
	if len(permissionIDs) == 0 {
		return nil
	}
	if _, err := r.pool.Exec(ctx,
		`DELETE FROM user_permissions WHERE user_id = $1 AND permission_id = ANY($2) AND effect = 'grant'`,
		userID, permissionIDs,
	); err != nil {
		return apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return nil
}

func (r *RbacRepo) SetUserRbac(ctx context.Context, userID, roleID, deptID string) error {
	if _, err := r.pool.Exec(ctx, `UPDATE users SET role_id = $1, department_id = $2 WHERE id = $3`, roleID, deptID, userID); err != nil {
		return apperror.Internal(err)
	}
	r.cache.Bump(ctx, "rbac")
	return nil
}

func (r *RbacRepo) DistinctUserDepartments(ctx context.Context) ([]string, error) {
	rows, err := r.pool.Query(ctx, `SELECT DISTINCT btrim(departement) FROM users WHERE btrim(departement) <> ''`)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]string, 0)
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

