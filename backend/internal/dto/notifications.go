package dto

import (
	"time"

	"absensiku/internal/domain"
)

type PublishNotificationRequest struct {
	UserID string `json:"user_id"`
	Title  string `json:"title"`
	Body   string `json:"body"`
}

type BroadcastNotificationRequest struct {
	UserIDs    []string `json:"user_ids"`
	Jobs       string   `json:"jobs"`
	Department string   `json:"department"`
	Title      string   `json:"title"`
	Body       string   `json:"body"`
}

type NotificationView struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	Read      bool   `json:"read"`
	CreatedAt string `json:"created_at"`
}

func NotificationFromDoc(doc domain.Notification) NotificationView {
	return NotificationView{
		ID:        doc.ID,
		Title:     doc.Title,
		Body:      doc.Body,
		Read:      doc.Read,
		CreatedAt: doc.CreatedAt.UTC().Format(time.RFC3339),
	}
}

type NotificationListResponse struct {
	Result string             `json:"result"`
	Items  []NotificationView `json:"items"`
	Unread uint64             `json:"unread"`
}

type BroadcastNotificationResponse struct {
	Result string `json:"result"`
	Msg    string `json:"msg"`
	Queued int    `json:"queued"`
}

