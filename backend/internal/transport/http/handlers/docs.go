package handlers

import (
	"fmt"
	"html"
	"net/http"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

const (
	DocsCookieName = "docs_token"
	docsTTLMinutes = 120
)

type DocsHandler struct {
	State *httptransport.AppState
}

func (h DocsHandler) checkAccess(c *fiber.Ctx) error {
	cfg := h.State.Config
	requiresKey := strings.TrimSpace(cfg.DocsAccessKey) != ""
	if !cfg.AppEnv.SeedAllowed() && !requiresKey {
		return apperror.ForbiddenKey("common.docs_invalid_key")
	}

	// 1) Dedicated signed docs_token cookie minted by POST /apidocs/login.
	if rawDocs := c.Cookies(DocsCookieName); rawDocs != "" {
		if claims, err := core.DecodeDocsToken(rawDocs, cfg.SecretKey); err == nil && claims.Role == 1 {
			if !requiresKey || claims.KeyVerified {
				return nil
			}
		}
	}

	// 2) API client fallback: Superuser JWT (+ X-Docs-Key when DOCS_ACCESS_KEY is configured).
	claims := middleware.OptionalAuth(cfg, c)
	if claims == nil {
		return apperror.UnauthorizedKey("common.docs_login_required")
	}
	if err := middleware.RequireSuperuser(claims); err != nil {
		return err
	}
	if requiresKey {
		givenKey := strings.TrimSpace(c.Get("X-Docs-Key"))
		if givenKey == "" || !core.ConstantTimeEq([]byte(core.SHA256Hex(givenKey)), []byte(core.SHA256Hex(cfg.DocsAccessKey))) {
			return apperror.UnauthorizedKey("common.docs_invalid_key")
		}
	}
	return nil
}

func (h DocsHandler) OpenAPIJSON(c *fiber.Ctx) error {
	if err := h.checkAccess(c); err != nil {
		return err
	}
	c.Set(fiber.HeaderCacheControl, "no-store, private")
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
			"/api/tasks/advance":                  fiber.Map{"post": fiber.Map{"summary": "Advance task workflow +1 step"}},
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
			"/api/notifications":                  fiber.Map{"get": fiber.Map{"summary": "List notifications"}, "post": fiber.Map{"summary": "Send notification (single, multi-user, or all)"}},
			"/api/notifications/read-all":         fiber.Map{"post": fiber.Map{"summary": "Mark all notifications read"}},
			"/api/notifications/{id}/read":        fiber.Map{"post": fiber.Map{"summary": "Mark notification read"}},
			"/api/notifications/stream":           fiber.Map{"get": fiber.Map{"summary": "SSE notification stream"}},
			"/api/cron_task":                      fiber.Map{"get": fiber.Map{"summary": "Run absent cron task"}},
		},
	})
}

func (h DocsHandler) LoginPage(c *fiber.Ctx) error {
	if err := h.checkAccess(c); err == nil {
		return c.Redirect("/apidocs", http.StatusSeeOther)
	}

	csrfToken := middleware.EnsureCSRFCookie(c, h.State.Config)
	keyConfigured := strings.TrimSpace(h.State.Config.DocsAccessKey) != ""
	keyHint := "Opsional di development jika DOCS_ACCESS_KEY kosong di .env"
	keyRequiredAttr := ""
	if keyConfigured {
		keyHint = "Wajib sesuai DOCS_ACCESS_KEY di file .env"
		keyRequiredAttr = "required"
	} else if !h.State.Config.AppEnv.SeedAllowed() {
		keyHint = "DOCS_ACCESS_KEY wajib disetel pada environment ini"
		keyRequiredAttr = "required"
	}

	errMsg := ""
	switch c.Query("err") {
	case "creds":
		errMsg = "Email atau password Superuser salah."
	case "role":
		errMsg = "Hanya akun Admin Superuser yang dapat membuka API Docs."
	case "key":
		errMsg = "Kunci akses API Docs (DOCS_ACCESS_KEY) tidak valid."
	case "rate":
		errMsg = "Terlalu banyak percobaan login. Coba lagi nanti."
	case "unconfigured":
		errMsg = "DOCS_ACCESS_KEY belum dikonfigurasi pada environment non-development."
	}

	errHTML := ""
	if errMsg != "" {
		errHTML = fmt.Sprintf(`<div class="err-box" role="alert">%s</div>`, html.EscapeString(errMsg))
	}

	c.Set(fiber.HeaderCacheControl, "no-store, private")
	c.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
	c.Set(fiber.HeaderContentType, fiber.MIMETextHTMLCharsetUTF8)
	return c.Status(http.StatusOK).SendString(fmt.Sprintf(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Login API Docs — AbsensiKu</title>
  <style>
    :root { color-scheme: dark; --bg:#090d16; --card:#111827; --border:#1f2937; --text:#f3f4f6; --muted:#9ca3af; --accent:#10b981; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: radial-gradient(circle at top, #132238 0%%, var(--bg) 55%%); color: var(--text); min-height: 100vh; display: grid; place-items: center; padding: 20px; }
    .card { width: 100%%; max-width: 420px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 28px; }
    h1 { font-size: 1.3rem; margin-bottom: 6px; }
    .sub { color: var(--muted); font-size: 0.86rem; line-height: 1.45; margin-bottom: 18px; }
    label { display: block; font-size: 0.82rem; font-weight: 600; margin-bottom: 6px; color: #e5e7eb; }
    input[type="email"], input[type="password"] { width: 100%%; padding: 10px 12px; border-radius: 10px; border: 1px solid #374151; background: #0f172a; color: var(--text); margin-bottom: 14px; font-size: 0.9rem; }
    .hint { color: var(--muted); font-size: 0.76rem; margin: -8px 0 14px; }
    .err-box { background: rgba(239,68,68,.15); border: 1px solid rgba(248,113,113,.4); color: #fca5a5; padding: 10px 12px; border-radius: 10px; font-size: 0.84rem; margin-bottom: 14px; }
    button { width: 100%%; padding: 11px 16px; border-radius: 10px; border: none; background: var(--accent); color: #052e16; font-weight: 700; cursor: pointer; font-size: 0.92rem; }
    .back { display: block; text-align: center; margin-top: 14px; color: var(--muted); text-decoration: none; font-size: 0.84rem; }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/apidocs/login">
    <h1>🔐 API Docs Sign In</h1>
    <p class="sub">Masuk dengan akun <strong>Admin Superuser</strong> dan kunci <code>DOCS_ACCESS_KEY</code> dari <code>.env</code>.</p>
    %s
    <input type="hidden" name="_csrf" value="%s" />
    <label for="email">Email Superuser</label>
    <input id="email" name="email" type="email" autocomplete="username" required placeholder="admin@gmail.com" />
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required />
    <label for="docs_key">Kunci API Docs (.env)</label>
    <input id="docs_key" name="docs_key" type="password" autocomplete="off" %s placeholder="DOCS_ACCESS_KEY" />
    <p class="hint">%s</p>
    <button type="submit">Masuk ke API Docs</button>
    <a class="back" href="/">← Kembali ke Halaman Utama API</a>
  </form>
</body>
</html>`, errHTML, html.EscapeString(csrfToken), keyRequiredAttr, html.EscapeString(keyHint)))
}

func (h DocsHandler) LoginSubmit(c *fiber.Ctx) error {
	cfg := h.State.Config
	isHTML := strings.Contains(c.Get(fiber.HeaderAccept), "text/html") && !strings.Contains(c.Get(fiber.HeaderContentType), "application/json")
	fail := func(code string, err error) error {
		if isHTML {
			return c.Redirect("/apidocs/login?err="+code, http.StatusSeeOther)
		}
		return err
	}

	if !cfg.AppEnv.SeedAllowed() && strings.TrimSpace(cfg.DocsAccessKey) == "" {
		return fail("unconfigured", apperror.ForbiddenKey("common.docs_invalid_key"))
	}

	var email, password, docsKey string
	if strings.Contains(c.Get(fiber.HeaderContentType), "application/json") {
		var body struct {
			Email    string `json:"email"`
			Password string `json:"password"`
			DocsKey  string `json:"docs_key"`
		}
		if err := c.BodyParser(&body); err != nil {
			return apperror.BadRequestKey("common.invalid_payload")
		}
		email, password, docsKey = body.Email, body.Password, body.DocsKey
	} else {
		email = c.FormValue("email")
		password = c.FormValue("password")
		docsKey = c.FormValue("docs_key")
	}

	emailNorm := strings.ToLower(strings.TrimSpace(email))
	ip := middleware.ClientIP(c, cfg.TrustProxy)
	ipKey := "docs-ip:" + ip
	limitKey := "docs:" + emailNorm
	ctx := c.UserContext()

	if h.State.Services != nil && h.State.Services.Limiter != nil {
		if err := h.State.Services.Limiter.EnsureAllowed(ctx, ipKey); err != nil {
			return fail("rate", err)
		}
		if err := h.State.Services.Limiter.EnsureAllowed(ctx, limitKey); err != nil {
			return fail("rate", err)
		}
	}

	keyRequired := strings.TrimSpace(cfg.DocsAccessKey) != ""
	if keyRequired {
		given := strings.TrimSpace(docsKey)
		if given == "" || !core.ConstantTimeEq([]byte(core.SHA256Hex(given)), []byte(core.SHA256Hex(cfg.DocsAccessKey))) {
			if h.State.Services != nil && h.State.Services.Limiter != nil {
				h.State.Services.Limiter.RecordFailure(ctx, limitKey)
				h.State.Services.Limiter.RecordFailureMax(ctx, ipKey, service.IPSignInMaxFailures)
			}
			return fail("key", apperror.UnauthorizedKey("common.docs_invalid_key"))
		}
	}

	if h.State.Services == nil || h.State.Services.Users == nil || emailNorm == "" || password == "" {
		return fail("creds", apperror.UnauthorizedKey("auth.invalid_credentials"))
	}

	user, err := h.State.Services.Users.FindByEmail(ctx, emailNorm)
	if err != nil {
		return err
	}
	if user == nil || !core.VerifyPassword(password, user.Password) {
		if h.State.Services.Limiter != nil {
			h.State.Services.Limiter.RecordFailure(ctx, limitKey)
			h.State.Services.Limiter.RecordFailureMax(ctx, ipKey, service.IPSignInMaxFailures)
		}
		return fail("creds", apperror.UnauthorizedKey("auth.invalid_credentials"))
	}
	if user.Role != 1 {
		return fail("role", apperror.ForbiddenKey("common.superuser_only"))
	}

	if h.State.Services.Limiter != nil {
		h.State.Services.Limiter.Clear(ctx, limitKey)
	}

	docsJWT, err := core.CreateDocsToken(user.ID, user.Role, keyRequired, cfg.SecretKey, docsTTLMinutes)
	if err != nil {
		return apperror.Internal(err)
	}
	c.Cookie(&fiber.Cookie{
		Name:     DocsCookieName,
		Value:    docsJWT,
		Path:     "/",
		HTTPOnly: true,
		Secure:   cfg.IsHTTPS(),
		SameSite: "Lax",
		MaxAge:   docsTTLMinutes * 60,
	})
	middleware.EnsureCSRFCookie(c, cfg)

	if isHTML {
		return c.Redirect("/apidocs", http.StatusSeeOther)
	}
	return c.Status(http.StatusOK).JSON(fiber.Map{
		"result":   "success",
		"redirect": "/apidocs",
	})
}

func (h DocsHandler) Logout(c *fiber.Ctx) error {
	c.Cookie(&fiber.Cookie{
		Name:     DocsCookieName,
		Value:    "",
		Path:     "/",
		Expires:  time.Unix(1, 0),
		MaxAge:   -1,
		HTTPOnly: true,
		SameSite: "Lax",
	})
	if strings.Contains(c.Get(fiber.HeaderAccept), "text/html") {
		return c.Redirect("/apidocs/login", http.StatusSeeOther)
	}
	return c.Status(http.StatusOK).JSON(fiber.Map{
		"result":   "success",
		"redirect": "/apidocs/login",
	})
}

func (h DocsHandler) SwaggerUI(c *fiber.Ctx) error {
	if err := h.checkAccess(c); err != nil {
		if strings.Contains(c.Get(fiber.HeaderAccept), "application/json") {
			return err
		}
		return c.Redirect("/apidocs/login", http.StatusFound)
	}
	csrfToken := middleware.EnsureCSRFCookie(c, h.State.Config)
	c.Set(fiber.HeaderCacheControl, "no-store, private")
	c.Set(fiber.HeaderContentType, fiber.MIMETextHTMLCharsetUTF8)
	return c.SendString(fmt.Sprintf(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AbsensiKu API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    .docs-bar { display:flex; justify-content:space-between; align-items:center; padding:10px 18px; background:#0f172a; color:#f3f4f6; font-family: ui-sans-serif, system-ui, sans-serif; font-size:13px; }
    .docs-bar a { color:#34d399; text-decoration:none; font-weight:600; }
    .docs-bar button { background:#ef4444; color:#fff; border:none; padding:6px 12px; border-radius:8px; cursor:pointer; font-weight:600; }
  </style>
</head>
<body>
  <div class="docs-bar">
    <a href="/">← AbsensiKu API Home</a>
    <form method="POST" action="/apidocs/logout" style="margin:0">
      <input type="hidden" name="_csrf" value="%s" />
      <button type="submit">Lock / Logout Docs</button>
    </form>
  </div>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    function getCookie(name) {
      var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    }
    window.ui = SwaggerUIBundle({
      url: "/api/docs/openapi.json",
      dom_id: "#swagger-ui",
      requestInterceptor: function (req) {
        var csrf = getCookie("csrf_token");
        if (csrf) req.headers["X-CSRF-Token"] = csrf;
        return req;
      }
    });
  </script>
</body>
</html>`, html.EscapeString(csrfToken)))
}
