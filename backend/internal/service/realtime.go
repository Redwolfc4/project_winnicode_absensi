package service

import (
	"context"
	"encoding/json"
	"log/slog"
	"strings"
	"sync"

	"absensiku/internal/domain"
)

// RealtimeEvent represents a live WebSocket payload pushed to authenticated clients.
type RealtimeEvent struct {
	Type       string `json:"type"`
	EntityType string `json:"entity_type,omitempty"`
	EntityID   string `json:"entity_id,omitempty"`
	Action     string `json:"action,omitempty"`
}

// RealtimeClient represents one active WebSocket subscriber.
type RealtimeClient struct {
	userID string
	role   int32
	ch     chan []byte
}

// RealtimeHub manages authenticated WebSocket subscribers per user and role.
type RealtimeHub struct {
	mu      sync.RWMutex
	clients map[*RealtimeClient]struct{}
}

func NewRealtimeHub() *RealtimeHub {
	return &RealtimeHub{
		clients: make(map[*RealtimeClient]struct{}),
	}
}

func (h *RealtimeHub) Register(userID string, role int32) (*RealtimeClient, <-chan []byte) {
	c := &RealtimeClient{
		userID: userID,
		role:   role,
		ch:     make(chan []byte, 32),
	}
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
	return c, c.ch
}

func (h *RealtimeHub) Unregister(c *RealtimeClient) {
	if h == nil || c == nil {
		return
	}
	h.mu.Lock()
	if _, ok := h.clients[c]; ok {
		delete(h.clients, c)
		close(c.ch)
	}
	h.mu.Unlock()
}

func (h *RealtimeHub) sendMatching(ev RealtimeEvent, match func(c *RealtimeClient) bool) {
	if h == nil {
		return
	}
	raw, err := json.Marshal(ev)
	if err != nil {
		return
	}
	h.mu.RLock()
	for c := range h.clients {
		if !match(c) {
			continue
		}
		select {
		case c.ch <- raw:
		default:
		}
	}
	h.mu.RUnlock()
}

// SendToUser pushes an event to all active WebSocket connections belonging to userID.
func (h *RealtimeHub) SendToUser(userID string, ev RealtimeEvent) {
	if strings.TrimSpace(userID) == "" {
		return
	}
	h.sendMatching(ev, func(c *RealtimeClient) bool {
		return c.userID == userID
	})
}

// BroadcastToAdmins pushes an event to all active Admin / Sub Admin sessions.
func (h *RealtimeHub) BroadcastToAdmins(ev RealtimeEvent) {
	h.sendMatching(ev, func(c *RealtimeClient) bool {
		return c.role <= 2
	})
}

// BroadcastToAll pushes an event to every connected client (e.g. global role permission update).
func (h *RealtimeHub) BroadcastToAll(ev RealtimeEvent) {
	h.sendMatching(ev, func(_ *RealtimeClient) bool {
		return true
	})
}

// PublishEntityChange notifies authorized WebSocket clients when a table record is created/updated/deleted.
func (h *RealtimeHub) PublishEntityChange(entityType, entityID, action, targetUserID string) {
	if h == nil {
		return
	}
	ev := RealtimeEvent{
		Type:       "entity_changed",
		EntityType: entityType,
		EntityID:   entityID,
		Action:     action,
	}
	if entityType == domain.ActivityEntitySupport {
		h.BroadcastToAdmins(ev)
		return
	}
	h.sendMatching(ev, func(c *RealtimeClient) bool {
		return c.role <= 2 || (targetUserID != "" && c.userID == targetUserID)
	})
}

// EnqueueUserNotification puts a notification job onto RabbitMQ notifications.jobs without blocking callers on broker downtime.
func (s *AppServices) EnqueueUserNotification(userID, title, body string) {
	if s == nil || s.AMQP == nil || strings.TrimSpace(userID) == "" || strings.TrimSpace(title) == "" {
		return
	}
	conn := s.AMQP()
	if conn == nil {
		return
	}
	if err := EnqueueNotification(conn, NotifyJob{
		UserID: userID,
		Title:  sanitizeNote(title, 120),
		Body:   sanitizeNote(body, 1000),
	}); err != nil {
		slog.Warn("⚠️ gagal mengirim notifikasi ke queue", "user_id", userID, "error", err)
	}
}

// EnqueueAdminNotification notifies Admin & Sub Admin users via RabbitMQ notifications.jobs (excluding optional actorID).
func (s *AppServices) EnqueueAdminNotification(ctx context.Context, excludeUserID, title, body string) {
	if s == nil || s.AMQP == nil || s.Users == nil || strings.TrimSpace(title) == "" {
		return
	}
	conn := s.AMQP()
	if conn == nil {
		return
	}
	seen := map[string]bool{}
	for _, role := range []int32{1, 2} {
		admins, err := s.Users.ListByRole(ctx, role)
		if err != nil {
			continue
		}
		for _, a := range admins {
			if a.ID == "" || a.ID == excludeUserID || seen[a.ID] {
				continue
			}
			seen[a.ID] = true
			if err := EnqueueNotification(conn, NotifyJob{
				UserID: a.ID,
				Title:  sanitizeNote(title, 120),
				Body:   sanitizeNote(body, 1000),
			}); err != nil {
				slog.Warn("⚠️ gagal mengirim notifikasi admin ke queue", "user_id", a.ID, "error", err)
			}
		}
	}
}

