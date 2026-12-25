package seed

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
)

// 🪪 Query jaga aturan 1 akun maksimal 1 wajah terdaftar (hapus duplikat lama jika ada).
const queryEnforceSingleFacePerUser = `
DELETE FROM user_faces f
USING (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC, id DESC) AS rn
    FROM user_faces
) ranked
WHERE f.id = ranked.id AND ranked.rn > 1`

// 🪪 seedFaces enforces the single-face-per-user invariant without forging fake biometric vectors.
func seedFaces(ctx context.Context, pool *pgxpool.Pool) error {
	if _, err := pool.Exec(ctx, queryEnforceSingleFacePerUser); err != nil {
		return apperror.Internal(err)
	}
	return nil
}

