package handlers

import (
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/dto"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type CronHandler struct {
	State *httptransport.AppState
}

func (h CronHandler) CronTask(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequireSuperuser(claims); err != nil {
		return err
	}
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "admin.manage"); err != nil {
		return err
	}
	marked, err := h.State.Services.RunCronAbsent(c.UserContext())
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.CronResponse{
		Result:       "success",
		MarkedAbsent: marked,
	})
}
