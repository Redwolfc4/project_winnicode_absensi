package middleware

import (
	"github.com/gofiber/fiber/v2"

	"absensiku/internal/config"
)

func SecurityHeaders(cfg config.AppConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		err := c.Next()
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("X-Frame-Options", "DENY")
		c.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)")
		c.Set("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
		if cfg.IsHTTPS() {
			c.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		return err
	}
}

