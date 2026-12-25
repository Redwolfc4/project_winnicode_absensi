package middleware

import (
	"strings"

	"github.com/gofiber/fiber/v2"
)

func ClientIP(c *fiber.Ctx, trustProxy bool) string {
	if trustProxy {
		if xff := c.Get("X-Forwarded-For"); xff != "" {
			first := strings.TrimSpace(strings.SplitN(xff, ",", 2)[0])
			if first != "" {
				return first
			}
		}
	}
	return c.Context().RemoteIP().String()
}

