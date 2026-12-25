package handlers

import (
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type DocsHandler struct {
	State *httptransport.AppState
}

func (h DocsHandler) checkAccess(c *fiber.Ctx) error {
	if h.State.Config.AppEnv == config.EnvProduction {
		claims := middleware.OptionalAuth(h.State.Config, c)
		if claims == nil {
			return apperror.UnauthorizedKey("common.docs_superuser_only")
		}
		if err := middleware.RequireSuperuser(claims); err != nil {
			return err
		}
	}
	return nil
}

func (h DocsHandler) OpenAPIJSON(c *fiber.Ctx) error {
	if err := h.checkAccess(c); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(fiber.Map{
		"openapi": "3.0.3",
		"info": fiber.Map{
			"title":       "AbsensiKu Go Fiber API",
			"version":     "1.0.0",
			"description": "API backend AbsensiKu (Go + Fiber v2 + PostgreSQL).",
		},
		"servers": []fiber.Map{
			{"url": h.State.Config.BaseURL, "description": "Configured Base URL"},
		},
		"paths": fiber.Map{
			"/health":                             fiber.Map{"get": fiber.Map{"summary": "Health check"}},
			"/api/health":                         fiber.Map{"get": fiber.Map{"summary": "Health check"}},
			"/api/waktu-jakarta":                  fiber.Map{"get": fiber.Map{"summary": "Current WIB time"}},
			"/api/auth/sign-in":                   fiber.Map{"post": fiber.Map{"summary": "Sign in"}},
			"/api/auth/refresh":                   fiber.Map{"post": fiber.Map{"summary": "Refresh session"}},
			"/api/auth/logout":                    fiber.Map{"post": fiber.Map{"summary": "Logout"}},
			"/api/auth/me":                        fiber.Map{"get": fiber.Map{"summary": "Current user profile"}},
			"/api/auth/change-password":           fiber.Map{"post": fiber.Map{"summary": "Change password"}},
			"/api/auth/forget":                    fiber.Map{"post": fiber.Map{"summary": "Request OTP reset password"}},
			"/api/auth/forget/otp":                fiber.Map{"post": fiber.Map{"summary": "Verify OTP and reset password"}},
			"/api/dashboard":                      fiber.Map{"get": fiber.Map{"summary": "Dashboard payload"}},
			"/api/dashboard/stats":                fiber.Map{"get": fiber.Map{"summary": "Dashboard statistics"}},
			"/api/dashboard/departments":          fiber.Map{"get": fiber.Map{"summary": "List departments"}},
			"/api/dashboard/ws":                   fiber.Map{"get": fiber.Map{"summary": "Live stats WebSocket"}},
			"/api/dashboard/absen":                fiber.Map{"post": fiber.Map{"summary": "Record attendance"}},
			"/api/dashboard/admin/add":            fiber.Map{"post": fiber.Map{"summary": "Add user"}},
			"/api/dashboard/admin/edit":           fiber.Map{"post": fiber.Map{"summary": "Edit user"}},
			"/api/dashboard/admin/delete/{id}":    fiber.Map{"post": fiber.Map{"summary": "Delete user"}},
			"/api/dashboard/admin/bulk-delete":    fiber.Map{"post": fiber.Map{"summary": "Bulk delete users"}},
			"/api/dashboard/export":               fiber.Map{"get": fiber.Map{"summary": "Export users CSV/XLSX"}},
			"/api/riwayat-kehadiran":              fiber.Map{"get": fiber.Map{"summary": "List attendance history"}},
			"/api/riwayat-kehadiran/edit":         fiber.Map{"post": fiber.Map{"summary": "Edit attendance status"}},
			"/api/riwayat-kehadiran/delete":       fiber.Map{"post": fiber.Map{"summary": "Delete attendance record"}},
			"/api/riwayat-kehadiran/bulk-delete":  fiber.Map{"post": fiber.Map{"summary": "Bulk delete attendance"}},
			"/api/riwayat-kehadiran/export":       fiber.Map{"get": fiber.Map{"summary": "Export attendance CSV/XLSX"}},
			"/api/tasks":                          fiber.Map{"get": fiber.Map{"summary": "List tasks"}},
			"/api/tasks/add":                      fiber.Map{"post": fiber.Map{"summary": "Create task"}},
			"/api/tasks/edit":                     fiber.Map{"post": fiber.Map{"summary": "Update task"}},
			"/api/tasks/delete":                   fiber.Map{"post": fiber.Map{"summary": "Delete task"}},
			"/api/tasks/bulk-delete":              fiber.Map{"post": fiber.Map{"summary": "Bulk delete tasks"}},
			"/api/tasks/export":                   fiber.Map{"get": fiber.Map{"summary": "Export tasks CSV/XLSX"}},
			"/api/tasks/user/update":              fiber.Map{"post": fiber.Map{"summary": "Submit task progress"}},
			"/api/profiles":                       fiber.Map{"get": fiber.Map{"summary": "Get profile"}, "post": fiber.Map{"summary": "Update profile"}},
			"/api/profiles/face":                  fiber.Map{"post": fiber.Map{"summary": "Enroll face descriptor"}},
			"/api/uploads/document":               fiber.Map{"post": fiber.Map{"summary": "Upload document"}},
			"/api/uploads/document/{user}/{file}": fiber.Map{"get": fiber.Map{"summary": "Open document"}},
			"/api/ask":                            fiber.Map{"post": fiber.Map{"summary": "Submit support ticket"}},
			"/api/riwayat-bantuan":                fiber.Map{"get": fiber.Map{"summary": "List support tickets"}},
			"/api/riwayat-bantuan/export":         fiber.Map{"get": fiber.Map{"summary": "Export support tickets"}},
			"/api/update-status-bantuan":          fiber.Map{"post": fiber.Map{"summary": "Update support status"}},
			"/api/rbac/me/permissions":            fiber.Map{"get": fiber.Map{"summary": "Get effective permissions"}},
			"/api/rbac/catalog":                   fiber.Map{"get": fiber.Map{"summary": "Get RBAC catalog"}},
			"/api/rbac/roles/{id}/permissions":    fiber.Map{"post": fiber.Map{"summary": "Set role permissions"}},
			"/api/rbac/users/{id}/permissions":    fiber.Map{"get": fiber.Map{"summary": "Get user permissions"}, "post": fiber.Map{"summary": "Set user overrides"}},
			"/api/notifications":                  fiber.Map{"get": fiber.Map{"summary": "List notifications"}, "post": fiber.Map{"summary": "Publish notification"}},
			"/api/notifications/broadcast":        fiber.Map{"post": fiber.Map{"summary": "Broadcast notification"}},
			"/api/notifications/read-all":         fiber.Map{"post": fiber.Map{"summary": "Mark all notifications read"}},
			"/api/notifications/{id}/read":        fiber.Map{"post": fiber.Map{"summary": "Mark notification read"}},
			"/api/notifications/stream":           fiber.Map{"get": fiber.Map{"summary": "SSE notification stream"}},
			"/api/cron_task":                      fiber.Map{"get": fiber.Map{"summary": "Run absent cron task"}},
		},
	})
}

func (h DocsHandler) SwaggerUI(c *fiber.Ctx) error {
	if err := h.checkAccess(c); err != nil {
		return err
	}
	c.Set(fiber.HeaderContentType, fiber.MIMETextHTMLCharsetUTF8)
	return c.SendString(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AbsensiKu API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({ url: "/api/docs/openapi.json", dom_id: "#swagger-ui" });
  </script>
</body>
</html>`)
}
