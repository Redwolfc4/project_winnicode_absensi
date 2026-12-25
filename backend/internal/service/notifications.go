package service

import (
	"context"
	"encoding/json"
	"log/slog"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/repository"
)

const (
	NotifExchange = "notifications"
	NotifJobQueue = "notifications.jobs"
)

type NotifyJob struct {
	UserID string `json:"user_id"`
	Title  string `json:"title"`
	Body   string `json:"body"`
}

func RoutingKey(userID string) string {
	return "user." + userID
}

func declareTopology(ch *amqp.Channel) error {
	if err := ch.ExchangeDeclare(NotifExchange, "topic", true, false, false, false, nil); err != nil {
		return err
	}
	_, err := ch.QueueDeclare(NotifJobQueue, true, false, false, false, nil)
	return err
}

func EnqueueNotification(conn *amqp.Connection, job NotifyJob) error {
	ch, err := conn.Channel()
	if err != nil {
		return apperror.Internal(err)
	}
	defer ch.Close()

	if err := declareTopology(ch); err != nil {
		return apperror.Internal(err)
	}
	payload, err := json.Marshal(job)
	if err != nil {
		return apperror.Internal(err)
	}
	return ch.PublishWithContext(context.Background(), "", NotifJobQueue, false, false, amqp.Publishing{
		DeliveryMode: amqp.Persistent,
		ContentType:  "application/json",
		Body:         payload,
	})
}

func SubscribeNotifications(conn *amqp.Connection, userID string) (*amqp.Channel, <-chan amqp.Delivery, error) {
	ch, err := conn.Channel()
	if err != nil {
		return nil, nil, apperror.Internal(err)
	}
	if err := declareTopology(ch); err != nil {
		_ = ch.Close()
		return nil, nil, apperror.Internal(err)
	}
	q, err := ch.QueueDeclare("", false, true, true, false, nil)
	if err != nil {
		_ = ch.Close()
		return nil, nil, apperror.Internal(err)
	}
	if err := ch.QueueBind(q.Name, RoutingKey(userID), NotifExchange, false, nil); err != nil {
		_ = ch.Close()
		return nil, nil, apperror.Internal(err)
	}
	deliveries, err := ch.Consume(q.Name, "", true, false, false, false, nil)
	if err != nil {
		_ = ch.Close()
		return nil, nil, apperror.Internal(err)
	}
	return ch, deliveries, nil
}

func RunNotificationWorker(ctx context.Context, repo *repository.NotificationRepo, amqpURL string, hub *RealtimeHub) {
	for {
		if ctx.Err() != nil {
			return
		}
		if err := workerLoop(ctx, repo, amqpURL, hub); err != nil {
			slog.Warn("⚠️ worker notifikasi terputus, mencoba lagi", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

func workerLoop(ctx context.Context, repo *repository.NotificationRepo, amqpURL string, hub *RealtimeHub) error {
	conn, err := amqp.Dial(amqpURL)
	if err != nil {
		return err
	}
	defer conn.Close()

	ch, err := conn.Channel()
	if err != nil {
		return err
	}
	defer ch.Close()

	if err := declareTopology(ch); err != nil {
		return err
	}
	if err := ch.Qos(10, 0, false); err != nil {
		return err
	}
	deliveries, err := ch.Consume(NotifJobQueue, "notif-worker", false, false, false, false, nil)
	if err != nil {
		return err
	}

	for {
		select {
		case <-ctx.Done():
			return nil
		case d, ok := <-deliveries:
			if !ok {
				return nil
			}
			var job NotifyJob
			if err := json.Unmarshal(d.Body, &job); err != nil || !core.IsValidObjectID(job.UserID) {
				slog.Warn("⚠️ job notifikasi tidak valid, dibuang", "error", err)
				_ = d.Nack(false, false)
				continue
			}
			doc := domain.Notification{
				UserID:    job.UserID,
				Title:     job.Title,
				Body:      job.Body,
				Read:      false,
				CreatedAt: time.Now().UTC(),
			}
			id, err := repo.Insert(ctx, doc)
			if err != nil {
				slog.Warn("⚠️ gagal menyimpan notifikasi, dicoba ulang", "error", err)
				time.Sleep(1 * time.Second)
				_ = d.Nack(false, true)
				continue
			}
			doc.ID = id
			if payload, err := json.Marshal(dto.NotificationFromDoc(doc)); err == nil {
				if err := ch.PublishWithContext(ctx, NotifExchange, RoutingKey(job.UserID), false, false, amqp.Publishing{
					ContentType: "application/json",
					Body:        payload,
				}); err != nil {
					slog.Warn("⚠️ publish live notifikasi gagal", "error", err)
				}
			}
			hub.SendToUser(job.UserID, RealtimeEvent{
				Type:   "notification",
				Action: "created",
			})
			_ = d.Ack(false)
		}
	}
}
