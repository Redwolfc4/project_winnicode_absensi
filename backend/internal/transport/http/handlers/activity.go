package handlers

import (
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/core"
	"absensiku/internal/dto"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type ActivityHandler struct {
	State *httptransport.AppState
}

// ListByEntity returns the chronological timeline journey for one record in tasks/absen_magang/faq/users.
func (h ActivityHandler) ListByEntity(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	callerID, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	items, err := h.State.Services.ListEntityTimeline(
		c.UserContext(),
		callerID,
		claims.Role,
		c.Params("entity"),
		c.Params("id"),
	)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.ActivityListResponse{
		Result: "success",
		Items:  items,
	})
}

