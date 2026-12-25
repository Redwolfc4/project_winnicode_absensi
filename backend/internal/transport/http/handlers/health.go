package handlers

import (
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/core"
	"absensiku/internal/dto"
	httptransport "absensiku/internal/transport/http"
)

type HealthHandler struct {
	State *httptransport.AppState
}

func (h HealthHandler) Health(c *fiber.Ctx) error {
	err := h.State.DB.Ping(c.UserContext())
	dbOK := err == nil
	status := http.StatusOK
	resStr := "success"
	stateStr := "ok"
	dbStr := "connected"
	if !dbOK {
		status = http.StatusServiceUnavailable
		resStr = "error"
		stateStr = "degraded"
		dbStr = "disconnected"
	}
	return c.Status(status).JSON(dto.HealthResponse{
		Result:   resStr,
		Status:   stateStr,
		Database: dbStr,
		Env:      string(h.State.Config.AppEnv),
		TimeWIB:  core.NowJakarta().Format("2006-01-02 15:04:05"),
	})
}

func (h HealthHandler) WaktuJakarta(c *fiber.Ctx) error {
	return c.JSON(dto.TimeResponse{
		Result:   "success",
		DateTime: core.NowJakarta().Format("2006-01-02 15:04:05"),
	})
}
