package router

import (
	"time"

	"github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"

	"absensiku/internal/apperror"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/handlers"
	"absensiku/internal/transport/http/middleware"
)

func NewApp(state *httptransport.AppState) *fiber.App {
	app := fiber.New(fiber.Config{
		AppName:               "AbsensiKu Go Fiber API",
		DisableStartupMessage: true,
		BodyLimit:             8 * 1024 * 1024,
		ReadBufferSize:        16384,
		WriteBufferSize:       16384,
		IdleTimeout:           60 * time.Second,
		ErrorHandler:          apperror.FiberErrorHandler,
	})

	app.Use(recover.New())
	app.Use(logger.New())
	app.Use(cors.New(cors.Config{
		AllowOrigins:     state.Config.CorsOrigin,
		AllowMethods:     "GET,POST,PUT,DELETE,OPTIONS",
		AllowHeaders:     "Content-Type,Authorization,Accept,X-Lang,Accept-Language,X-CSRF-Token,X-Docs-Key",
		AllowCredentials: true,
	}))
	app.Use(middleware.SecurityHeaders(state.Config))
	app.Use(middleware.Locale())
	app.Use(middleware.CSRFGuard(state.Config))

	requireAuth := middleware.RequireAuth(state.Config)

	healthH := handlers.HealthHandler{State: state}
	authH := handlers.AuthHandler{State: state}
	dashH := handlers.DashboardHandler{State: state}
	attH := handlers.AttendanceHandler{State: state}
	tasksH := handlers.TasksHandler{State: state}
	profH := handlers.ProfilesHandler{State: state}
	upH := handlers.UploadsHandler{State: state}
	supH := handlers.SupportHandler{State: state}
	rbacH := handlers.RbacHandler{State: state}
	notifH := handlers.NotificationsHandler{State: state}
	actH := handlers.ActivityHandler{State: state}
	rtH := handlers.RealtimeHandler{State: state}
	cronH := handlers.CronHandler{State: state}
	docsH := handlers.DocsHandler{State: state}

	app.Get("/", healthH.Landing)

	// System
	app.Get("/health", healthH.Health)
	app.Get("/api/health", healthH.Health)
	app.Get("/waktu-jakarta", healthH.WaktuJakarta)
	app.Get("/api/waktu-jakarta", healthH.WaktuJakarta)

	// API Docs (protected by Superuser login + optional DOCS_ACCESS_KEY + CSRF)
	if state.Config.EnableAPIDocs {
		app.Get("/apidocs/login", docsH.LoginPage)
		app.Post("/apidocs/login", docsH.LoginSubmit)
		app.Post("/apidocs/logout", docsH.Logout)
		app.Get("/apidocs", docsH.SwaggerUI)
		app.Get("/api/docs", docsH.SwaggerUI)
		app.Get("/api/docs/openapi.json", docsH.OpenAPIJSON)
	}

	// Auth (public)
	app.Post("/api/auth/sign-in", authH.SignIn)
	app.Get("/api/auth/logout", authH.Logout)
	app.Post("/api/auth/logout", authH.Logout)
	app.Post("/api/auth/refresh", authH.Refresh)
	app.Post("/api/auth/forget", authH.ForgetPassword)
	app.Post("/api/auth/forget/otp", authH.ForgetPasswordOTP)

	// Auth (authenticated)
	app.Get("/api/auth/me", requireAuth, authH.Me)
	app.Post("/api/auth/change-password", requireAuth, authH.ChangePassword)

	// Support public endpoint
	app.Post("/api/ask", supH.Ask)

	// Protected API group
	api := app.Group("/api", requireAuth)

	// Dashboard & Attendance
	api.Get("/dashboard", dashH.GetDashboard)
	api.Get("/dashboard/stats", dashH.GetStats)
	api.Get("/dashboard/departments", dashH.GetDepartments)
	api.Get("/dashboard/ws", dashH.StatsSocketPreCheck, websocket.New(dashH.StatsSocket))
	api.Post("/dashboard/absen", dashH.PostAbsen)
	api.Post("/dashboard/admin/add", dashH.AdminAddUser)
	api.Post("/dashboard/admin/edit", dashH.AdminEditUser)
	api.Post("/dashboard/admin/delete/:id", dashH.AdminDeleteUser)
	api.Get("/dashboard/export", dashH.ExportUsers)
	api.Get("/dashboard/export/csv", dashH.ExportUsers)
	api.Post("/dashboard/admin/bulk-delete", dashH.BulkDeleteUsers)

	// Attendance History
	api.Get("/riwayat-kehadiran", attH.ListAttendance)
	api.Post("/riwayat-kehadiran/edit", attH.EditAttendance)
	api.Post("/riwayat-kehadiran/delete", attH.DeleteAttendance)
	api.Get("/riwayat-kehadiran/export", attH.ExportAttendance)
	api.Post("/riwayat-kehadiran/bulk-delete", attH.BulkDeleteAttendance)

	// Tasks
	api.Get("/tasks", tasksH.ListTasks)
	api.Post("/tasks/add", tasksH.AddTask)
	api.Post("/tasks/edit", tasksH.EditTask)
	api.Post("/tasks/advance", tasksH.AdvanceTask)
	api.Post("/tasks/delete", tasksH.DeleteTask)
	api.Get("/tasks/export", tasksH.ExportTasks)
	api.Post("/tasks/bulk-delete", tasksH.BulkDeleteTasks)
	api.Post("/tasks/user/update", tasksH.UserSubmitTask)

	// Profiles & Uploads
	api.Get("/profiles", profH.GetProfile)
	api.Post("/profiles", profH.UpdateProfile)
	api.Get("/profiles/faces", profH.ListFaces)
	api.Post("/profiles/face", profH.EnrollFace)
	api.Delete("/profiles/face/:id", profH.DeleteFace)
	api.Post("/uploads/document", upH.UploadDocument)
	api.Get("/uploads/document/:user/:file", upH.OpenDocument)

	// Support (Admin)
	api.Get("/riwayat-bantuan", supH.ListSupportTickets)
	api.Get("/riwayat-bantuan/export", supH.ExportSupportTickets)
	api.Post("/update-status-bantuan", supH.UpdateSupportStatus)

	// RBAC
	api.Get("/rbac/me/permissions", rbacH.MyPermissions)
	api.Get("/rbac/catalog", rbacH.Catalog)
	api.Post("/rbac/roles/:id/permissions", rbacH.SetRolePermissions)
	api.Get("/rbac/users/:id/permissions", rbacH.GetUserPermissions)
	api.Post("/rbac/users/:id/permissions", rbacH.SetUserOverrides)

	// Notifications
	api.Get("/notifications", notifH.List)
	api.Post("/notifications", notifH.Send)
	api.Post("/notifications/read-all", notifH.MarkAllRead)
	api.Get("/notifications/stream", notifH.Stream)
	api.Post("/notifications/:id/read", notifH.MarkRead)

	// Activity Timeline & Unified WebSocket
	api.Get("/activity/:entity/:id", actH.ListByEntity)
	api.Get("/ws", rtH.RealtimeSocketPreCheck, websocket.New(rtH.RealtimeSocket))

	// Cron
	api.Get("/cron_task", cronH.CronTask)

	return app
}
