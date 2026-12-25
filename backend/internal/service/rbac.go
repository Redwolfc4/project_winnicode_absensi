package service

import (
	"context"
	"fmt"
	"log/slog"
	"sort"
	"strings"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
	"absensiku/internal/repository"
)

func permissionIDs(ctx context.Context, repo *repository.RbacRepo, keys []string) ([]string, error) {
	all, err := repo.PermissionsAll(ctx)
	if err != nil {
		return nil, err
	}
	byKey := make(map[string]string, len(all))
	for _, p := range all {
		byKey[p.Key] = p.ID
	}
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		if id, ok := byKey[k]; ok {
			out = append(out, id)
		}
	}
	return out, nil
}

func permissionKeys(ctx context.Context, repo *repository.RbacRepo, ids []string) (map[string]struct{}, error) {
	all, err := repo.PermissionsAll(ctx)
	if err != nil {
		return nil, err
	}
	byID := make(map[string]string, len(all))
	for _, p := range all {
		byID[p.ID] = p.Key
	}
	out := make(map[string]struct{})
	for _, id := range ids {
		if k, ok := byID[id]; ok {
			out[k] = struct{}{}
		}
	}
	return out, nil
}

func SeedCatalog(ctx context.Context, repo *repository.RbacRepo) ([]string, error) {
	var created []string
	for _, def := range domain.Catalog {
		existing, err := repo.FindPermissionByKey(ctx, def.Key)
		if err != nil {
			return nil, err
		}
		if existing == nil {
			created = append(created, def.Key)
			if _, err := repo.InsertPermission(ctx, domain.Permission{
				Key:       def.Key,
				Module:    def.Module,
				AdminOnly: def.AdminOnly,
			}); err != nil {
				return nil, err
			}
		}
	}
	return created, nil
}

func EnsureSuperuserRbac(ctx context.Context, repo *repository.RbacRepo) (string, string, error) {
	dept, err := repo.FindDepartmentByName(ctx, domain.SuperuserDepartment)
	if err != nil {
		return "", "", err
	}
	var deptID, roleID string
	if dept != nil {
		deptID = dept.ID
		role, err := repo.FindRoleByName(ctx, deptID, domain.SuperuserRole)
		if err != nil {
			return "", "", err
		}
		if role != nil {
			roleID = role.ID
		} else {
			roleID, err = repo.InsertRole(ctx, domain.SuperuserRole, deptID)
			if err != nil {
				return "", "", err
			}
		}
	} else {
		deptID, err = repo.InsertDepartment(ctx, domain.SuperuserDepartment)
		if err != nil {
			return "", "", err
		}
		roleID, err = repo.InsertRole(ctx, domain.SuperuserRole, deptID)
		if err != nil {
			return "", "", err
		}
	}
	wanted, err := permissionIDs(ctx, repo, domain.SuperuserRoleKeys())
	if err != nil {
		return "", "", err
	}
	if err := repo.ReplaceRolePermissions(ctx, roleID, wanted); err != nil {
		return "", "", err
	}
	return deptID, roleID, nil
}

func EnsureDepartmentRbac(ctx context.Context, repo *repository.RbacRepo, name string) (string, string, error) {
	dept, err := repo.FindDepartmentByName(ctx, name)
	if err != nil {
		return "", "", err
	}
	var deptID string
	if dept != nil {
		deptID = dept.ID
	} else {
		deptID, err = repo.InsertDepartment(ctx, name)
		if err != nil {
			return "", "", err
		}
	}

	role, err := repo.FindRoleByName(ctx, deptID, domain.DefaultRole)
	if err != nil {
		return "", "", err
	}
	var roleID string
	if role != nil {
		roleID = role.ID
	} else {
		roleID, err = repo.InsertRole(ctx, domain.DefaultRole, deptID)
		if err != nil {
			return "", "", err
		}
		perms, err := permissionIDs(ctx, repo, domain.DefaultRoleKeys())
		if err != nil {
			return "", "", err
		}
		if err := repo.ReplaceRolePermissions(ctx, roleID, perms); err != nil {
			return "", "", err
		}
	}
	return deptID, roleID, nil
}

func EnsureSubAdminRole(ctx context.Context, repo *repository.RbacRepo, deptID string) (string, error) {
	role, err := repo.FindRoleByName(ctx, deptID, domain.SubAdminRole)
	if err != nil {
		return "", err
	}
	if role != nil {
		return role.ID, nil
	}
	roleID, err := repo.InsertRole(ctx, domain.SubAdminRole, deptID)
	if err != nil {
		return "", err
	}
	perms, err := permissionIDs(ctx, repo, domain.SubAdminRoleKeys())
	if err != nil {
		return "", err
	}
	if err := repo.ReplaceRolePermissions(ctx, roleID, perms); err != nil {
		return "", err
	}
	return roleID, nil
}

func ClearStandardAdminGrants(ctx context.Context, repo *repository.RbacRepo, userID string) error {
	ids, err := permissionIDs(ctx, repo, domain.SubAdminRoleKeys())
	if err != nil {
		return err
	}
	return repo.DeleteUserGrants(ctx, userID, ids)
}

func AssignNewUserRbac(ctx context.Context, repo *repository.RbacRepo, user *domain.User) error {
	var deptID, roleID string
	var err error
	if user.Role == 1 {
		deptID, roleID, err = EnsureSuperuserRbac(ctx, repo)
	} else {
		name := strings.TrimSpace(user.Departement)
		if name == "" {
			name = domain.DefaultDepartment
		}
		var defaultRoleID string
		deptID, defaultRoleID, err = EnsureDepartmentRbac(ctx, repo, name)
		if err == nil {
			if user.Role == 2 {
				roleID, err = EnsureSubAdminRole(ctx, repo, deptID)
			} else {
				roleID = defaultRoleID
			}
		}
	}
	if err != nil {
		return err
	}
	user.DepartmentID = &deptID
	user.RoleID = &roleID
	return nil
}

func SyncUserRbac(ctx context.Context, repo *repository.RbacRepo, user *domain.User) error {
	if err := AssignNewUserRbac(ctx, repo, user); err != nil {
		return err
	}
	if user.Role != 2 && user.ID != "" {
		return ClearStandardAdminGrants(ctx, repo, user.ID)
	}
	return nil
}

func SeedRbacDefaults(ctx context.Context, repo *repository.RbacRepo) error {
	created, err := SeedCatalog(ctx, repo)
	if err != nil {
		return err
	}
	if _, _, err := EnsureSuperuserRbac(ctx, repo); err != nil {
		return err
	}

	createdSet := make(map[string]bool, len(created))
	for _, k := range created {
		createdSet[k] = true
	}
	var wanted []string
	for _, k := range domain.DefaultRoleKeys() {
		if createdSet[k] {
			wanted = append(wanted, k)
		}
	}
	if len(created) > 0 {
		slog.Info("seed: permission baru dibuat", "permissions", created)
	}

	namesSet := map[string]struct{}{domain.DefaultDepartment: {}}
	depts, err := repo.DistinctUserDepartments(ctx)
	if err != nil {
		return err
	}
	for _, d := range depts {
		namesSet[d] = struct{}{}
	}
	names := make([]string, 0, len(namesSet))
	for n := range namesSet {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		if _, _, err := EnsureDepartmentRbac(ctx, repo, n); err != nil {
			return err
		}
	}

	if len(wanted) > 0 {
		ids, err := permissionIDs(ctx, repo, wanted)
		if err != nil {
			return err
		}
		roles, err := repo.RolesAll(ctx)
		if err != nil {
			return err
		}
		for _, role := range roles {
			if role.Name == domain.DefaultRole {
				if err := repo.AddRolePermissions(ctx, role.ID, ids); err != nil {
					return err
				}
			}
		}
	}

	orphans, err := repo.UsersWithoutRbac(ctx)
	if err != nil {
		return err
	}
	for _, u := range orphans {
		uCopy := u
		if err := AssignNewUserRbac(ctx, repo, &uCopy); err != nil {
			return err
		}
		if err := repo.SetUserRbac(ctx, u.ID, *uCopy.RoleID, *uCopy.DepartmentID); err != nil {
			return err
		}
	}

	subAdmins, err := repo.UsersByRole(ctx, 2)
	if err != nil {
		return err
	}
	for _, u := range subAdmins {
		name := strings.TrimSpace(u.Departement)
		if name == "" {
			name = domain.DefaultDepartment
		}
		deptID, _, err := EnsureDepartmentRbac(ctx, repo, name)
		if err != nil {
			return err
		}
		roleID, err := EnsureSubAdminRole(ctx, repo, deptID)
		if err != nil {
			return err
		}
		if u.RoleID == nil || *u.RoleID != roleID || u.DepartmentID == nil || *u.DepartmentID != deptID {
			if err := repo.SetUserRbac(ctx, u.ID, roleID, deptID); err != nil {
				return err
			}
		}
		if err := ClearStandardAdminGrants(ctx, repo, u.ID); err != nil {
			return err
		}
	}
	return nil
}

func EffectiveForUser(ctx context.Context, repo *repository.RbacRepo, user domain.User) (domain.ResolvedPermissions, error) {
	if user.ID == "" {
		return computeEffective(ctx, repo, user)
	}
	roleID := ""
	if user.RoleID != nil {
		roleID = *user.RoleID
	}
	return repository.CachedGet(ctx, repo.Cache(), "rbac", fmt.Sprintf("eff:%s:%s", user.ID, roleID), func() (domain.ResolvedPermissions, error) {
		return computeEffective(ctx, repo, user)
	})
}

func computeEffective(ctx context.Context, repo *repository.RbacRepo, user domain.User) (domain.ResolvedPermissions, error) {
	roleKeys := make(map[string]struct{})
	if user.RoleID != nil && *user.RoleID != "" {
		ids, err := repo.RolePermissionIDs(ctx, *user.RoleID)
		if err != nil {
			return domain.ResolvedPermissions{}, err
		}
		roleKeys, err = permissionKeys(ctx, repo, ids)
		if err != nil {
			return domain.ResolvedPermissions{}, err
		}
	}
	grants := make(map[string]struct{})
	revokes := make(map[string]struct{})
	if user.ID != "" {
		rows, err := repo.UserOverrides(ctx, user.ID)
		if err != nil {
			return domain.ResolvedPermissions{}, err
		}
		var grantIDs, revokeIDs []string
		for _, r := range rows {
			if r.Effect == "grant" {
				grantIDs = append(grantIDs, r.PermissionID)
			} else if r.Effect == "revoke" {
				revokeIDs = append(revokeIDs, r.PermissionID)
			}
		}
		if len(grantIDs) > 0 {
			grants, err = permissionKeys(ctx, repo, grantIDs)
			if err != nil {
				return domain.ResolvedPermissions{}, err
			}
		}
		if len(revokeIDs) > 0 {
			revokes, err = permissionKeys(ctx, repo, revokeIDs)
			if err != nil {
				return domain.ResolvedPermissions{}, err
			}
		}
	}
	return domain.ResolvePermissions(roleKeys, grants, revokes), nil
}

func RequirePermission(ctx context.Context, users *repository.UserRepo, repo *repository.RbacRepo, userID, key string) (*domain.User, error) {
	user, err := users.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}
	if user == nil {
		return nil, apperror.Unauthorized("User tidak ditemukan")
	}
	effective, err := EffectiveForUser(ctx, repo, *user)
	if err != nil {
		return nil, err
	}
	allowed := false
	for _, k := range effective.Effective {
		if k == key {
			allowed = true
			break
		}
	}
	if !allowed {
		return nil, apperror.Forbidden(fmt.Sprintf("Anda tidak memiliki izin: %s", key))
	}
	return user, nil
}

func SetUserOverrides(ctx context.Context, repo *repository.RbacRepo, userID string, changes []struct{ Permission, Effect string }) error {
	rows := make([]domain.UserPermission, 0, len(changes))
	for _, ch := range changes {
		perm, err := repo.FindPermissionByKey(ctx, ch.Permission)
		if err != nil {
			return err
		}
		if perm == nil {
			return apperror.BadRequest(fmt.Sprintf("Permission tidak dikenal: %s", ch.Permission))
		}
		rows = append(rows, domain.UserPermission{
			UserID:       userID,
			PermissionID: perm.ID,
			Effect:       ch.Effect,
		})
	}
	return repo.ReplaceUserOverrides(ctx, userID, rows)
}

func SetRolePermissions(ctx context.Context, repo *repository.RbacRepo, roleID string, keys []string) error {
	ids, err := permissionIDs(ctx, repo, keys)
	if err != nil {
		return err
	}
	if len(ids) != len(keys) {
		return apperror.BadRequest("Ada permission yang tidak dikenal")
	}
	return repo.ReplaceRolePermissions(ctx, roleID, ids)
}

func RoleKeys(ctx context.Context, repo *repository.RbacRepo, roleID string) ([]string, error) {
	ids, err := repo.RolePermissionIDs(ctx, roleID)
	if err != nil {
		return nil, err
	}
	keySet, err := permissionKeys(ctx, repo, ids)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(keySet))
	for k := range keySet {
		out = append(out, k)
	}
	sort.Strings(out)
	return out, nil
}

