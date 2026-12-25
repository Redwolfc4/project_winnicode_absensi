package middleware

import (
	"strings"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
	"absensiku/internal/core"
	"absensiku/internal/repository"
	"absensiku/internal/service"
)

const ClaimsLocalKey = "claims"

func extractRawJWT(c *fiber.Ctx) (string, error) {
	authHeader := c.Get(fiber.HeaderAuthorization)
	if strings.HasPrefix(authHeader, "Bearer ") {
		tok := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		if strings.Contains(tok, ".") {
			return tok, nil
		}
		decoded, err := core.UUIDLikeToString(tok)
		if err != nil {
			return "", apperror.UnauthorizedKey("common.invalid_token")
		}
		return decoded, nil
	}

	if ctok := c.Cookies("token_key"); ctok != "" {
		if strings.Contains(ctok, ".") {
			return ctok, nil
		}
		decoded, err := core.UUIDLikeToString(ctok)
		if err != nil {
			return "", apperror.UnauthorizedKey("common.invalid_cookie_token")
		}
		return decoded, nil
	}

	return "", apperror.UnauthorizedKey("common.logged_out")
}

func RequireAuth(cfg config.AppConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		rawJWT, err := extractRawJWT(c)
		if err != nil {
			return err
		}
		claims, err := core.DecodeJWT(rawJWT, cfg.SecretKey)
		if err != nil {
			return apperror.UnauthorizedKey("common.session_expired")
		}
		c.Locals(ClaimsLocalKey, claims)
		return c.Next()
	}
}

func OptionalAuth(cfg config.AppConfig, c *fiber.Ctx) *core.Claims {
	rawJWT, err := extractRawJWT(c)
	if err != nil {
		return nil
	}
	claims, err := core.DecodeJWT(rawJWT, cfg.SecretKey)
	if err != nil {
		return nil
	}
	return claims
}

func GetClaims(c *fiber.Ctx) *core.Claims {
	claims, _ := c.Locals(ClaimsLocalKey).(*core.Claims)
	return claims
}

func RequireAdmin(claims *core.Claims) error {
	if claims == nil {
		return apperror.UnauthorizedKey("common.logged_out")
	}
	if claims.Role != 1 && claims.Role != 2 {
		return apperror.ForbiddenKey("common.forbidden")
	}
	return nil
}

func RequireSuperuser(claims *core.Claims) error {
	if claims == nil {
		return apperror.UnauthorizedKey("common.logged_out")
	}
	if claims.Role != 1 {
		return apperror.ForbiddenKey("common.superuser_only")
	}
	return nil
}

func RequirePermission(c *fiber.Ctx, users *repository.UserRepo, rbac *repository.RbacRepo, claims *core.Claims, key string) error {
	if claims == nil {
		return apperror.UnauthorizedKey("common.logged_out")
	}
	uid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	_, err = service.RequirePermission(c.UserContext(), users, rbac, uid, key)
	return err
}
