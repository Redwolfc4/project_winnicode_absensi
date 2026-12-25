package handlers

import (
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/core"
	"absensiku/internal/dto"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
)

type HealthHandler struct {
	State *httptransport.AppState
}

func (h HealthHandler) Health(c *fiber.Ctx) error {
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

	return c.Status(status).JSON(dto.HealthResponse{
		Result:   resStr,
		Status:   stateStr,
		Database: dbStr,
		Env:      string(h.State.Config.AppEnv),
		TimeWIB:  core.NowJakarta().Format("2006-01-02 15:04:05"),
		Services: checks,
	})
}

func (h HealthHandler) WaktuJakarta(c *fiber.Ctx) error {
	return c.JSON(dto.TimeResponse{
		Result:   "success",
		DateTime: core.NowJakarta().Format("2006-01-02 15:04:05"),
	})
}
