package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
)

type NotificationRepo struct {
	pool *pgxpool.Pool
}

func NewNotificationRepo(pool *pgxpool.Pool) *NotificationRepo {
	return &NotificationRepo{pool: pool}
}

func (r *NotificationRepo) Insert(ctx context.Context, n domain.Notification) (string, error) {
	id := n.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO notifications (id, user_id, title, body, read, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, n.UserID, n.Title, n.Body, n.Read, n.CreatedAt,
	); err != nil {
		return "", apperror.Internal(err)
	}
	return id, nil
}

func (r *NotificationRepo) ListForUser(ctx context.Context, userID string) ([]domain.Notification, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, user_id, title, body, read, created_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 50`,
		userID,
	)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()
	out := make([]domain.Notification, 0)
	for rows.Next() {
		var n domain.Notification
		if err := rows.Scan(&n.ID, &n.UserID, &n.Title, &n.Body, &n.Read, &n.CreatedAt); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (r *NotificationRepo) UnreadCount(ctx context.Context, userID string) (uint64, error) {
	var count int64
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM notifications WHERE user_id = $1 AND read = FALSE`, userID).Scan(&count); err != nil {
		return 0, apperror.Internal(err)
	}
	if count < 0 {
		count = 0
	}
	return uint64(count), nil
}

func (r *NotificationRepo) MarkRead(ctx context.Context, userID, id string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return false, apperror.Internal(err)
	}
	return tag.RowsAffected() > 0, nil
}

func (r *NotificationRepo) MarkAllRead(ctx context.Context, userID string) error {
	if _, err := r.pool.Exec(ctx, `UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE`, userID); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

