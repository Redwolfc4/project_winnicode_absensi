package handlers

import (
	"time"

	"github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"

	"absensiku/internal/core"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type RealtimeHandler struct {
	State *httptransport.AppState
}

func (h RealtimeHandler) RealtimeSocketPreCheck(c *fiber.Ctx) error {
	if !websocket.IsWebSocketUpgrade(c) {
		return fiber.ErrUpgradeRequired
	}
	claims := middleware.GetClaims(c)
	userID, err := core.ParseObjectID(claims.UserID, "label.user")
	if err != nil {
		return err
	}
	c.Locals("ws_user_id", userID)
	c.Locals("ws_role", claims.Role)
	return c.Next()
}

func (h RealtimeHandler) RealtimeSocket(conn *websocket.Conn) {
	defer conn.Close()
	hub := h.State.Services.Realtime
	if hub == nil {
		return
	}

	userID, _ := conn.Locals("ws_user_id").(string)
	role, _ := conn.Locals("ws_role").(int32)
	client, ch := hub.Register(userID, role)
	defer hub.Unregister(client)

	doneCh := make(chan struct{})
	go func() {
		defer close(doneCh)
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}()

	keepAlive := time.NewTicker(25 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-doneCh:
			return
		case payload, ok := <-ch:
			if !ok {
				return
			}
			if err := conn.WriteMessage(websocket.TextMessage, payload); err != nil {
				return
			}
		case <-keepAlive.C:
			if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

