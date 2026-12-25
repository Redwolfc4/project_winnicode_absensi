package middleware

import (
	"net/url"
	"strings"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
	"absensiku/internal/core"
)

const CSRFCookieName = "csrf_token"

func SecurityHeaders(cfg config.AppConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		err := c.Next()
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("X-Frame-Options", "DENY")
		c.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)")
		if c.GetRespHeader("Content-Security-Policy") == "" {
			c.Set("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
		}
		if cfg.IsHTTPS() {
			c.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		return err
	}
}

// EnsureCSRFCookie returns the active valid CSRF cookie value or issues a fresh HMAC-signed one.
func EnsureCSRFCookie(c *fiber.Ctx, cfg config.AppConfig) string {
	if existing := c.Cookies(CSRFCookieName); core.VerifyCSRFToken(existing, cfg.SecretKey) {
		return existing
	}
	token := core.CreateCSRFToken(cfg.SecretKey)
	c.Cookie(&fiber.Cookie{
		Name:     CSRFCookieName,
		Value:    token,
		Path:     "/",
		HTTPOnly: false,
		Secure:   cfg.IsHTTPS(),
		SameSite: "Lax",
		MaxAge:   24 * 60 * 60,
	})
	return token
}

func isOriginAllowed(c *fiber.Ctx, cfg config.AppConfig, raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return false
	}
	origin := strings.ToLower(u.Scheme + "://" + u.Host)
	for _, allowed := range []string{cfg.CorsOrigin, cfg.BaseURL} {
		for _, part := range strings.Split(allowed, ",") {
			norm := strings.ToLower(strings.TrimRight(strings.TrimSpace(part), "/"))
			if norm != "" && origin == norm {
				return true
			}
		}
	}
	if host := strings.ToLower(strings.TrimSpace(c.Hostname())); host != "" {
		if origin == "http://"+host || origin == "https://"+host {
			return true
		}
	}
	return false
}

// CSRFGuard enforces origin/fetch-metadata checks on all state-changing requests
// and HMAC-signed double-submit cookie verification whenever session/docs cookies
// or Docs auth forms are used.
func CSRFGuard(cfg config.AppConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		method := c.Method()
		switch method {
		case fiber.MethodGet, fiber.MethodHead, fiber.MethodOptions:
			EnsureCSRFCookie(c, cfg)
			return c.Next()
		}

		if strings.EqualFold(c.Get("Sec-Fetch-Site"), "cross-site") {
			return apperror.ForbiddenKey("common.csrf_invalid")
		}
		if origin := c.Get(fiber.HeaderOrigin); origin != "" {
			if !isOriginAllowed(c, cfg, origin) {
				return apperror.ForbiddenKey("common.csrf_invalid")
			}
		} else if ref := c.Get(fiber.HeaderReferer); ref != "" {
			if !isOriginAllowed(c, cfg, ref) {
				return apperror.ForbiddenKey("common.csrf_invalid")
			}
		}

		hasSessionCookie := c.Cookies("token_key") != "" ||
			c.Cookies("refresh_token") != "" ||
			c.Cookies("docs_token") != ""
		isDocsMutation := strings.HasPrefix(c.Path(), "/apidocs/") || strings.HasPrefix(c.Path(), "/api/docs")

		if hasSessionCookie || isDocsMutation {
			cookieTok := c.Cookies(CSRFCookieName)
			headerTok := strings.TrimSpace(c.Get("X-CSRF-Token"))
			if headerTok == "" {
				headerTok = strings.TrimSpace(c.FormValue("_csrf"))
			}
			if !core.VerifyCSRFToken(cookieTok, cfg.SecretKey) ||
				!core.VerifyCSRFToken(headerTok, cfg.SecretKey) ||
				!core.ConstantTimeEq([]byte(cookieTok), []byte(headerTok)) {
				return apperror.ForbiddenKey("common.csrf_invalid")
			}
		}

		return c.Next()
	}
}
