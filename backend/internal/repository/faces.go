package repository

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
)

const userFaceColsSQL = `id, user_id, label, photo_key, embedding, created_at`

// FaceRepo persists and queries registered face templates per user.
type FaceRepo struct {
	pool *pgxpool.Pool
}

func NewFaceRepo(pool *pgxpool.Pool) *FaceRepo {
	return &FaceRepo{pool: pool}
}

func scanUserFace(r pgx.Row) (domain.UserFace, error) {
	var f domain.UserFace
	err := r.Scan(&f.ID, &f.UserID, &f.Label, &f.PhotoKey, &f.Embedding, &f.CreatedAt)
	return f, err
}

func (r *FaceRepo) ListByUser(ctx context.Context, userID string) ([]domain.UserFace, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT `+userFaceColsSQL+` FROM user_faces WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
		userID,
	)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	defer rows.Close()

	out := make([]domain.UserFace, 0)
	for rows.Next() {
		f, err := scanUserFace(rows)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

func (r *FaceRepo) CountByUser(ctx context.Context, userID string) (int, error) {
	var cnt int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM user_faces WHERE user_id = $1`, userID).Scan(&cnt); err != nil {
		return 0, apperror.Internal(err)
	}
	return cnt, nil
}

func (r *FaceRepo) FindByID(ctx context.Context, userID, faceID string) (*domain.UserFace, error) {
	f, err := scanUserFace(r.pool.QueryRow(ctx,
		`SELECT `+userFaceColsSQL+` FROM user_faces WHERE id = $1 AND user_id = $2`,
		faceID, userID,
	))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperror.Internal(err)
	}
	return &f, nil
}

func (r *FaceRepo) Insert(ctx context.Context, face domain.UserFace) (string, error) {
	id := face.ID
	if id == "" {
		id = core.NewObjectIDHex()
	}
	createdAt := face.CreatedAt
	if createdAt.IsZero() {
		createdAt = time.Now().UTC()
	}
	if _, err := r.pool.Exec(ctx,
		`INSERT INTO user_faces (`+userFaceColsSQL+`) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, face.UserID, face.Label, face.PhotoKey, face.Embedding, createdAt,
	); err != nil {
		return "", apperror.Internal(err)
	}
	return id, nil
}

func (r *FaceRepo) DeleteByID(ctx context.Context, userID, faceID string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `DELETE FROM user_faces WHERE id = $1 AND user_id = $2`, faceID, userID)
	if err != nil {
		return false, apperror.Internal(err)
	}
	return tag.RowsAffected() > 0, nil
}

