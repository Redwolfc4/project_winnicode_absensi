package handlers

import (
	"bufio"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

const (
	adminManagePerm     = "admin.manage"
	maxNotifTitleChars  = 120
	maxNotifBodyChars   = 1000
	maxBroadcastTargets = 1000
)

type NotificationsHandler struct {
	State *httptransport.AppState
}

func (h NotificationsHandler) List(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	userID, err := core.ParseObjectID(claims.UserID, "label.user")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	docs, err := h.State.Notifications.ListForUser(ctx, userID)
	if err != nil {
		return err
	}
	unread, err := h.State.Notifications.UnreadCount(ctx, userID)
	if err != nil {
		return err
	}
	items := make([]dto.NotificationView, 0, len(docs))
	for _, d := range docs {
		items = append(items, dto.NotificationFromDoc(d))
	}
	return c.Status(http.StatusOK).JSON(dto.NotificationListResponse{
		Result: "success",
		Items:  items,
		Unread: unread,
	})
}

func (h NotificationsHandler) MarkRead(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	userID, err := core.ParseObjectID(claims.UserID, "label.user")
	if err != nil {
		return err
	}
	notifID, err := core.ParseObjectID(c.Params("id"), "label.notification")
	if err != nil {
		return err
	}
	ok, err := h.State.Notifications.MarkRead(c.UserContext(), userID, notifID)
	if err != nil {
		return err
	}
	if !ok {
		return apperror.BadRequestKey("notification.not_found")
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{Result: "success"})
}

func (h NotificationsHandler) MarkAllRead(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	userID, err := core.ParseObjectID(claims.UserID, "label.user")
	if err != nil {
		return err
	}
	if err := h.State.Notifications.MarkAllRead(c.UserContext(), userID); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{Result: "success"})
}

func validateNotificationContent(titleRaw, bodyRaw string) (string, error) {
	title := strings.TrimSpace(titleRaw)
	if title == "" || utf8.RuneCountInString(title) > maxNotifTitleChars {
		return "", apperror.BadRequestKey("notification.title_invalid")
	}
	if utf8.RuneCountInString(bodyRaw) > maxNotifBodyChars {
		return "", apperror.BadRequestKey("notification.body_too_long")
	}
	return title, nil
}

func (h NotificationsHandler) Publish(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, adminManagePerm); err != nil {
		return err
	}
	var body dto.PublishNotificationRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	target, err := core.ParseObjectID(body.UserID, "label.target_user")
	if err != nil {
		return err
	}
	u, err := h.State.Services.Users.FindByID(c.UserContext(), target)
	if err != nil {
		return err
	}
	if u == nil {
		return apperror.BadRequestKey("notification.target_not_found")
	}
	title, err := validateNotificationContent(body.Title, body.Body)
	if err != nil {
		return err
	}
	conn := h.State.EnsureAMQP()
	if conn == nil {
		return apperror.InternalKey("notification.publish_needs_amqp")
	}
	if err := service.EnqueueNotification(conn, service.NotifyJob{
		UserID: target,
		Title:  title,
		Body:   body.Body,
	}); err != nil {
		return err
	}
	return c.Status(http.StatusAccepted).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(c.UserContext(), "notification.queued"),
	})
}

func (h NotificationsHandler) Broadcast(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, adminManagePerm); err != nil {
		return err
	}
	var body dto.BroadcastNotificationRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	title, err := validateNotificationContent(body.Title, body.Body)
	if err != nil {
		return err
	}
	conn := h.State.EnsureAMQP()
	if conn == nil {
		return apperror.InternalKey("notification.publish_needs_amqp")
	}

	ctx := c.UserContext()
	var targets []string
	seen := make(map[string]bool)
	if len(body.UserIDs) > 0 {
		for _, raw := range body.UserIDs {
			id, err := core.ParseObjectID(raw, "label.target_user")
			if err != nil {
				return err
			}
			u, err := h.State.Services.Users.FindByID(ctx, id)
			if err != nil {
				return err
			}
			if u == nil {
				return apperror.BadRequestKey("notification.target_not_found")
			}
			if !seen[id] {
				seen[id] = true
				targets = append(targets, id)
			}
		}
	} else {
		canonJobs := service.CanonicalJob(body.Jobs)
		dept := strings.TrimSpace(body.Department)
		allUsers, err := h.State.Services.Users.ListAll(ctx)
		if err != nil {
			return err
		}
		for _, u := range allUsers {
			if u.Role != 3 {
				continue
			}
			if strings.TrimSpace(body.Jobs) != "" && u.Jobs != canonJobs {
				continue
			}
			if dept != "" && u.Departement != dept {
				continue
			}
			targets = append(targets, u.ID)
		}
	}
	if len(targets) == 0 {
		return apperror.BadRequestKey("notification.no_targets")
	}
	if len(targets) > maxBroadcastTargets {
		return apperror.BadRequestKey("notification.max_targets")
	}

	queued := 0
	for _, target := range targets {
		if err := service.EnqueueNotification(conn, service.NotifyJob{
			UserID: target,
			Title:  title,
			Body:   body.Body,
		}); err != nil {
			return err
		}
		queued++
	}
	return c.Status(http.StatusAccepted).JSON(dto.BroadcastNotificationResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "notification.broadcast_queued"),
		Queued: queued,
	})
}

func (h NotificationsHandler) Stream(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	userID, err := core.ParseObjectID(claims.UserID, "label.user")
	if err != nil {
		return err
	}
	conn := h.State.EnsureAMQP()
	if conn == nil {
		return apperror.InternalKey("notification.stream_needs_amqp")
	}
	ch, deliveries, err := service.SubscribeNotifications(conn, userID)
	if err != nil {
		return err
	}

	c.Set("Content-Type", "text/event-stream")
	c.Set("Cache-Control", "no-cache")
	c.Set("Connection", "keep-alive")
	c.Set("X-Accel-Buffering", "no")

	c.Context().SetBodyStreamWriter(func(w *bufio.Writer) {
		defer ch.Close()
		keepAlive := time.NewTicker(15 * time.Second)
		defer keepAlive.Stop()

		for {
			select {
			case d, ok := <-deliveries:
				if !ok {
					return
				}
				if _, err := fmt.Fprintf(w, "event: notification\ndata: %s\n\n", string(d.Body)); err != nil {
					return
				}
				if err := w.Flush(); err != nil {
					return
				}
			case <-keepAlive.C:
				if _, err := fmt.Fprint(w, ": keep-alive\n\n"); err != nil {
					return
				}
				if err := w.Flush(); err != nil {
					return
				}
			}
		}
	})
	return nil
}
