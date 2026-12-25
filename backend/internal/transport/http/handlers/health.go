package handlers

import (
	"fmt"
	"html"
	"net/http"
	"strings"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/core"
	"absensiku/internal/dto"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
)

type HealthHandler struct {
	State *httptransport.AppState
}

func (h HealthHandler) evaluateHealth(c *fiber.Ctx) (dto.HealthResponse, int) {
	var storage *service.Storage
	if h.State.Services != nil {
		storage = h.State.Services.Storage
	}
	checks := service.CheckServices(
		c.UserContext(),
		h.State.Config,
		h.State.DB,
		h.State.Redis,
		h.State.CurrentAMQP(),
		storage,
		h.State.InitErrors,
	)

	dbOK := checks["postgres"].Healthy
	anyUnhealthy := false
	for _, st := range checks {
		if !st.Healthy {
			anyUnhealthy = true
			break
		}
	}

	status := http.StatusOK
	resStr := "success"
	stateStr := "ok"
	dbStr := "connected"
	if !dbOK {
		status = http.StatusServiceUnavailable
		resStr = "error"
		stateStr = "degraded"
		dbStr = "disconnected"
	} else if anyUnhealthy {
		stateStr = "degraded"
	}

	return dto.HealthResponse{
		Result:   resStr,
		Status:   stateStr,
		Database: dbStr,
		Env:      string(h.State.Config.AppEnv),
		TimeWIB:  core.NowJakarta().Format("2006-01-02 15:04:05"),
		Services: checks,
	}, status
}

func (h HealthHandler) Health(c *fiber.Ctx) error {
	payload, status := h.evaluateHealth(c)
	return c.Status(status).JSON(payload)
}

func (h HealthHandler) WaktuJakarta(c *fiber.Ctx) error {
	return c.JSON(dto.TimeResponse{
		Result:   "success",
		DateTime: core.NowJakarta().Format("2006-01-02 15:04:05"),
	})
}

func (h HealthHandler) Landing(c *fiber.Ctx) error {
	if strings.Contains(c.Get(fiber.HeaderAccept), "application/json") &&
		!strings.Contains(c.Get(fiber.HeaderAccept), "text/html") {
		payload, status := h.evaluateHealth(c)
		return c.Status(status).JSON(payload)
	}

	payload, _ := h.evaluateHealth(c)

	var cards strings.Builder
	for _, name := range service.ServiceOrder {
		st := payload.Services[name]
		badgeCls := "badge-off"
		badgeText := strings.ToUpper(st.Status)
		switch st.Status {
		case "healthy":
			badgeCls = "badge-ok"
		case "unhealthy":
			badgeCls = "badge-err"
		}
		errHTML := ""
		if st.Error != "" {
			errHTML = fmt.Sprintf(`<p class="svc-err">%s</p>`, html.EscapeString(st.Error))
		}
		cards.WriteString(fmt.Sprintf(`
      <div class="svc-card">
        <div class="svc-head">
          <span class="svc-name">%s</span>
          <span class="badge %s">%s</span>
        </div>
        <p class="svc-msg">%s</p>
        %s
      </div>`,
			html.EscapeString(strings.ToUpper(name)),
			badgeCls,
			html.EscapeString(badgeText),
			html.EscapeString(st.Msg),
			errHTML,
		))
	}

	docsAction := `<span class="btn btn-disabled">API Docs Disabled</span>`
	if h.State.Config.EnableAPIDocs {
		docsAction = `<a class="btn btn-primary" href="/apidocs">🔐 Open API Docs</a>`
	}
	docsKeyState := "Superuser Login + Env Key"
	if strings.TrimSpace(h.State.Config.DocsAccessKey) == "" {
		if h.State.Config.AppEnv == "development" {
			docsKeyState = "Superuser Login (DOCS_ACCESS_KEY optional in dev)"
		} else {
			docsKeyState = "DOCS_ACCESS_KEY required"
		}
	}

	c.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
	c.Set(fiber.HeaderContentType, fiber.MIMETextHTMLCharsetUTF8)
	return c.Status(http.StatusOK).SendString(fmt.Sprintf(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AbsensiKu Go Fiber API</title>
  <style>
    :root { color-scheme: dark; --bg:#090d16; --card:#111827; --border:#1f2937; --text:#f3f4f6; --muted:#9ca3af; --accent:#10b981; --warn:#f59e0b; --err:#ef4444; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: radial-gradient(circle at top, #132238 0%%, var(--bg) 55%%); color: var(--text); min-height: 100vh; padding: 32px 16px; }
    .wrap { max-width: 920px; margin: 0 auto; }
    .hero { background: rgba(17,24,39,.88); border: 1px solid var(--border); border-radius: 18px; padding: 28px; margin-bottom: 20px; backdrop-filter: blur(8px); }
    .top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
    h1 { font-size: 1.55rem; font-weight: 700; letter-spacing: -0.02em; }
    .sub { color: var(--muted); font-size: 0.95rem; line-height: 1.5; }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
    .pill { background: #0f172a; border: 1px solid var(--border); padding: 6px 12px; border-radius: 999px; font-size: 0.8rem; color: var(--muted); }
    .pill strong { color: var(--text); }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
    .btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 10px; text-decoration: none; font-size: 0.88rem; font-weight: 600; border: 1px solid var(--border); color: var(--text); background: #1f2937; }
    .btn-primary { background: var(--accent); color: #052e16; border-color: #34d399; }
    .btn-disabled { opacity: 0.5; cursor: not-allowed; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; }
    .svc-card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 18px; }
    .svc-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .svc-name { font-weight: 700; font-size: 0.85rem; letter-spacing: 0.04em; color: #e5e7eb; }
    .badge { font-size: 0.7rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; }
    .badge-ok { background: rgba(16,185,129,.16); color: #34d399; border: 1px solid rgba(52,211,153,.35); }
    .badge-err { background: rgba(239,68,68,.16); color: #fca5a5; border: 1px solid rgba(248,113,113,.35); }
    .badge-off { background: rgba(156,163,175,.14); color: #d1d5db; border: 1px solid rgba(156,163,175,.3); }
    .svc-msg { color: var(--muted); font-size: 0.84rem; line-height: 1.4; }
    .svc-err { color: #fca5a5; font-size: 0.78rem; margin-top: 8px; font-family: ui-monospace, monospace; word-break: break-word; }
  </style>
</head>
<body>
  <main class="wrap">
    <section class="hero">
      <div class="top">
        <h1>AbsensiKu Go Fiber API</h1>
        <span class="badge %s">API STATUS: %s</span>
      </div>
      <p class="sub">Backend layanan absensi, tugas, RBAC, notifikasi, dan dokumentasi terproteksi (CSRF Guard + JWT + Superuser Auth).</p>
      <p class="sub" style="margin-top:8px;font-size:0.85rem;">AbsensiKu dikembangkan bersama PT. Winnicode Garuda Teknologi dan S-TechX sebagai kolaborator.</p>
      <div class="pills">
        <span class="pill">Env: <strong>%s</strong></span>
        <span class="pill">Waktu WIB: <strong>%s</strong></span>
        <span class="pill">CSRF Guard: <strong>HMAC + Origin</strong></span>
        <span class="pill">Docs Gate: <strong>%s</strong></span>
      </div>
      <div class="actions">
        %s
        <a class="btn" href="/health">🩺 Health JSON</a>
        <a class="btn" href="/waktu-jakarta">🕒 Waktu WIB JSON</a>
      </div>
    </section>
    <section class="grid">%s
    </section>
  </main>
</body>
</html>`,
		func() string {
			if payload.Status == "ok" {
				return "badge-ok"
			}
			return "badge-err"
		}(),
		html.EscapeString(strings.ToUpper(payload.Status)),
		html.EscapeString(payload.Env),
		html.EscapeString(payload.TimeWIB),
		html.EscapeString(docsKeyState),
		docsAction,
		cards.String(),
	))
}
