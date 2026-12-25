package middleware

import (
	"github.com/gofiber/fiber/v2"

	"absensiku/internal/i18n"
)

const LocaleLocalKey = "locale"

// Locale resolves the request language from ?lang=, X-Lang, or Accept-Language,
// binds it into Fiber's UserContext and Locals, and sets Content-Language/Vary headers.
func Locale() fiber.Handler {
	return func(c *fiber.Ctx) error {
		lang := i18n.ResolveRequestLocale(
			c.Query("lang"),
			c.Get("X-Lang"),
			c.Get(fiber.HeaderAcceptLanguage),
		)
		c.Locals(LocaleLocalKey, lang)
		c.SetUserContext(i18n.WithLocale(c.UserContext(), lang))
		c.Set(fiber.HeaderContentLanguage, lang)
		c.Vary("X-Lang", fiber.HeaderAcceptLanguage)
		return c.Next()
	}
}
