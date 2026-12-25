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

func RequireAuth(cfg config.AppConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		var rawJWT string
		authHeader := c.Get(fiber.HeaderAuthorization)
		if strings.HasPrefix(authHeader, "Bearer ") {
			tok := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
			if strings.Contains(tok, ".") {
				rawJWT = tok
			} else {
				decoded, err := core.UUIDLikeToString(tok)
				if err != nil {
					return apperror.Unauthorized("Token tidak valid")
				}
				rawJWT = decoded
			}
		} else if ctok := c.Cookies("token_key"); ctok != "" {
			if strings.Contains(ctok, ".") {
				rawJWT = ctok
			} else {
				decoded, err := core.UUIDLikeToString(ctok)
				if err != nil {
					return apperror.Unauthorized("Cookie token tidak valid")
				}
				rawJWT = decoded
			}
		} else {
			return apperror.Unauthorized("Anda telah logout")
		}

		claims, err := core.DecodeJWT(rawJWT, cfg.SecretKey)
		if err != nil {
			return apperror.Unauthorized("Session kadaluarsa atau tidak valid")
		}
		c.Locals(ClaimsLocalKey, claims)
		return c.Next()
	}
}

func OptionalAuth(cfg config.AppConfig, c *fiber.Ctx) *core.Claims {
	var rawJWT string
	authHeader := c.Get(fiber.HeaderAuthorization)
	if strings.HasPrefix(authHeader, "Bearer ") {
		tok := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		if strings.Contains(tok, ".") {
			rawJWT = tok
		} else if decoded, err := core.UUIDLikeToString(tok); err == nil {
			rawJWT = decoded
		}
	} else if ctok := c.Cookies("token_key"); ctok != "" {
		if strings.Contains(ctok, ".") {
			rawJWT = ctok
		} else if decoded, err := core.UUIDLikeToString(ctok); err == nil {
			rawJWT = decoded
		}
	}
	if rawJWT == "" {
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
		return apperror.Unauthorized("Anda telah logout")
	}
	if claims.Role != 1 && claims.Role != 2 {
		return apperror.Forbidden("Anda tidak memiliki akses")
	}
	return nil
}

func RequireSuperuser(claims *core.Claims) error {
	if claims == nil {
		return apperror.Unauthorized("Anda telah logout")
	}
	if claims.Role != 1 {
		return apperror.Forbidden("Hanya Admin Superuser yang dapat mengakses fitur ini")
	}
	return nil
}

func RequirePermission(c *fiber.Ctx, users *repository.UserRepo, rbac *repository.RbacRepo, claims *core.Claims, key string) error {
	if claims == nil {
		return apperror.Unauthorized("Anda telah logout")
	}
	uid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	_, err = service.RequirePermission(c.UserContext(), users, rbac, uid, key)
	return err
}

