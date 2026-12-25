package handlers

import (
	"fmt"
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type RbacHandler struct {
	State *httptransport.AppState
}

func (h RbacHandler) requireManage(c *fiber.Ctx) error {
	return middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, middleware.GetClaims(c), domain.RbacManage)
}

func (h RbacHandler) MyPermissions(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	user, err := h.State.Services.Users.FindByID(ctx, oid)
	if err != nil {
		return err
	}
	if user == nil {
		return apperror.UnauthorizedKey("common.user_not_found")
	}
	effective, err := service.EffectiveForUser(ctx, h.State.Rbac, *user)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MyPermissionsResponse{
		Result:      "success",
		Permissions: effective.Effective,
	})
}

func (h RbacHandler) Catalog(c *fiber.Ctx) error {
	if err := h.requireManage(c); err != nil {
		return err
	}
	ctx := c.UserContext()
	permsAll, err := h.State.Rbac.PermissionsAll(ctx)
	if err != nil {
		return err
	}
	permissions := make([]dto.PermissionCatalogItem, 0, len(permsAll))
	for _, p := range permsAll {
		permissions = append(permissions, dto.PermissionCatalogItem{
			Key:       p.Key,
			Module:    p.Module,
			AdminOnly: p.AdminOnly,
		})
	}

	deptsAll, err := h.State.Rbac.DepartmentsAll(ctx)
	if err != nil {
		return err
	}
	departments := make([]dto.DepartmentCatalogItem, 0, len(deptsAll))
	for _, d := range deptsAll {
		departments = append(departments, dto.DepartmentCatalogItem{
			ID:   d.ID,
			Name: d.Name,
		})
	}

	rolesAll, err := h.State.Rbac.RolesAll(ctx)
	if err != nil {
		return err
	}
	roles := make([]dto.RoleCatalogItem, 0, len(rolesAll))
	for _, r := range rolesAll {
		keys, err := service.RoleKeys(ctx, h.State.Rbac, r.ID)
		if err != nil {
			return err
		}
		roles = append(roles, dto.RoleCatalogItem{
			ID:           r.ID,
			Name:         r.Name,
			DepartmentID: r.DepartmentID,
			Permissions:  keys,
		})
	}

	return c.Status(http.StatusOK).JSON(dto.RbacCatalogResponse{
		Result:      "success",
		Permissions: permissions,
		Departments: departments,
		Roles:       roles,
	})
}

func (h RbacHandler) SetRolePermissions(c *fiber.Ctx) error {
	if err := h.requireManage(c); err != nil {
		return err
	}
	roleID, err := core.ParseObjectID(c.Params("id"), "label.role_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	role, err := h.State.Rbac.FindRole(ctx, roleID)
	if err != nil {
		return err
	}
	if role == nil {
		return apperror.BadRequestKey("rbac.role_not_found")
	}
	if role.Name == domain.SuperuserRole {
		return apperror.ForbiddenKey("rbac.superuser_immutable")
	}
	var body dto.RolePermissionsRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	seen := make(map[string]bool)
	keys := make([]string, 0, len(body.Permissions))
	for _, k := range body.Permissions {
		if !seen[k] {
			seen[k] = true
			keys = append(keys, k)
		}
	}
	if err := service.SetRolePermissions(ctx, h.State.Rbac, roleID, keys); err != nil {
		return err
	}
	h.State.Services.Realtime.BroadcastToAll(service.RealtimeEvent{
		Type:   "rbac_changed",
		Action: "role_permissions_updated",
	})
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "rbac.role_updated"),
	})
}

func (h RbacHandler) GetUserPermissions(c *fiber.Ctx) error {
	if err := h.requireManage(c); err != nil {
		return err
	}
	userID, err := core.ParseObjectID(c.Params("id"), "label.user_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	user, err := h.State.Services.Users.FindByID(ctx, userID)
	if err != nil {
		return err
	}
	if user == nil {
		return apperror.BadRequestKey("common.user_not_found")
	}
	resolved, err := service.EffectiveForUser(ctx, h.State.Rbac, *user)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.UserPermissionsResponse{
		Result:    "success",
		RoleID:    user.RoleID,
		Role:      resolved.Role,
		Grants:    resolved.Grants,
		Revokes:   resolved.Revokes,
		Effective: resolved.Effective,
	})
}

func (h RbacHandler) SetUserOverrides(c *fiber.Ctx) error {
	if err := h.requireManage(c); err != nil {
		return err
	}
	userID, err := core.ParseObjectID(c.Params("id"), "label.user_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	user, err := h.State.Services.Users.FindByID(ctx, userID)
	if err != nil {
		return err
	}
	if user == nil {
		return apperror.BadRequestKey("common.user_not_found")
	}
	var body dto.UserOverridesRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	seen := make(map[string]bool)
	changes := make([]struct{ Permission, Effect string }, 0, len(body.Overrides))
	for _, item := range body.Overrides {
		if item.Effect != "grant" && item.Effect != "revoke" {
			return apperror.BadRequestKey("rbac.invalid_effect")
		}
		if item.Effect == "revoke" && item.Permission == domain.RbacManage {
			return apperror.ForbiddenKey("rbac.cannot_revoke_manage")
		}
		if seen[item.Permission] {
			return apperror.BadRequestKey("rbac.duplicate_permission")
		}
		seen[item.Permission] = true
		changes = append(changes, struct{ Permission, Effect string }{
			Permission: item.Permission,
			Effect:     item.Effect,
		})
	}
	if err := service.SetUserOverrides(ctx, h.State.Rbac, userID, changes); err != nil {
		return err
	}
	claims := middleware.GetClaims(c)
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	note := fmt.Sprintf("%d override permission", len(changes))
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, userID, "rbac_updated", "", "", actor, note)
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, userID, "rbac_updated", userID)
	h.State.Services.Realtime.SendToUser(userID, service.RealtimeEvent{
		Type:   "rbac_changed",
		Action: "user_overrides_updated",
	})
	if userID != claims.UserID {
		h.State.Services.EnqueueUserNotification(userID, "Hak Akses Diperbarui", note+" · oleh "+actor.Name)
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "rbac.user_override_updated"),
	})
}
