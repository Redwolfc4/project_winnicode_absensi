package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
)

const activityColsSQL = `id, entity_type, entity_id, action, from_status, to_status, actor_id, actor_name, actor_email, actor_role, note, created_at`

// ActivityRepo stores and queries per-entity timeline history events.
type ActivityRepo struct {
	pool *pgxpool.Pool
}

func NewActivityRepo(pool *pgxpool.Pool) *ActivityRepo {
	return &ActivityRepo{pool: pool}
}

func (r *ActivityRepo) Record(ctx context.Context, entry domain.ActivityLog) error {
	id := entry.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	createdAt := entry.CreatedAt
	if createdAt.IsZero() {
		createdAt = time.Now().UTC()
	}
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO activity_logs (`+activityColsSQL+`) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
		id,
		entry.EntityType,
		entry.EntityID,
		entry.Action,
		entry.FromStatus,
		entry.ToStatus,
		entry.ActorID,
		entry.ActorName,
		entry.ActorEmail,
		entry.ActorRole,
		entry.Note,
		createdAt,
	); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

func (r *ActivityRepo) ListByEntity(ctx context.Context, entityType, entityID string, limit int) ([]domain.ActivityLog, error) {
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := r.pool.Query(ctx,
		`SELECT `+activityColsSQL+`
		 FROM activity_logs
		 WHERE entity_type = $1 AND entity_id = $2
		 ORDER BY created_at DESC, id DESC
		 LIMIT $3`,
		entityType, entityID, limit,
	)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()

	out := make([]domain.ActivityLog, 0)
	for rows.Next() {
		var item domain.ActivityLog
		if err := rows.Scan(
			&item.ID,
			&item.EntityType,
			&item.EntityID,
			&item.Action,
			&item.FromStatus,
			&item.ToStatus,
			&item.ActorID,
			&item.ActorName,
			&item.ActorEmail,
			&item.ActorRole,
			&item.Note,
			&item.CreatedAt,
		); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *ActivityRepo) ExistsForEntity(ctx context.Context, entityType, entityID string) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM activity_logs WHERE entity_type = $1 AND entity_id = $2)`,
		entityType, entityID,
	).Scan(&exists)
	if err != nil {
		return false, apperror.Internal(err)
	}
	return exists, nil
}

