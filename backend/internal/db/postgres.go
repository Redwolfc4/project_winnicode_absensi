package db

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/migrations"
)

var requiredTables = []string{
	"departments", "roles", "permissions", "users", "role_permissions", "user_permissions",
	"absen_magang", "tasks", "faq", "password_resets", "sessions", "notifications", "activity_logs", "user_faces",
}

func Connect(ctx context.Context, url string) (*pgxpool.Pool, error) {
	if strings.TrimSpace(url) == "" {
		return nil, apperror.InternalMsg("DATABASE_URL belum diisi (contoh: postgres://user:pass@127.0.0.1:5434/absensi)")
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	cfg.MaxConns = 10
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, apperror.Internal(err)
	}
	return pool, nil
}

func Migrate(ctx context.Context, pool *pgxpool.Pool, verbose bool) error {
	_, err := MigrateAndEnsure(ctx, pool, verbose)
	return err
}

// MigrateAndEnsure runs pending Go migrations, checks every required table in dependency order,
// recreates any missing table (while logging "already exist table" for intact ones),
// and returns the list of table names that had to be recreated.
func MigrateAndEnsure(ctx context.Context, pool *pgxpool.Pool, verbose bool) ([]string, error) {
	if _, err := pool.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (
		version TEXT PRIMARY KEY,
		applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
	)`); err != nil {
		return nil, apperror.Internal(err)
	}

	for _, m := range migrations.All() {
		var already bool
		if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version IN ($1, $1 || '.sql'))`, m.ID).Scan(&already); err != nil {
			return nil, apperror.Internal(err)
		}
		if already {
			if verbose {
				fmt.Printf("⏭️  [migrate] %s dilewati (sudah diterapkan)\n", m.ID)
			}
			continue
		}

		// Compatibility with databases previously migrated via sqlx.
		if isLegacyMigrationApplied(ctx, pool, m.ID) {
			if _, err := pool.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING`, m.ID); err != nil {
				return nil, apperror.Internal(err)
			}
			if verbose {
				fmt.Printf("⏭️  [migrate] %s dilewati (skema sudah ada)\n", m.ID)
			}
			continue
		}

		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		if err := m.Up(ctx, tx); err != nil {
			_ = tx.Rollback(ctx)
			return nil, apperror.Internal(fmt.Errorf("migrasi %s gagal: %w", m.ID, err))
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, m.ID); err != nil {
			_ = tx.Rollback(ctx)
			return nil, apperror.Internal(err)
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, apperror.Internal(err)
		}
		if verbose {
			fmt.Printf("🚀 [migrate] %s diterapkan\n", m.ID)
		}
	}

	recreated, err := ensureMissingTables(ctx, pool, verbose)
	if err != nil {
		return nil, err
	}

	if err := backfillAttendanceDates(ctx, pool, verbose); err != nil {
		return nil, err
	}
	if verbose {
		if err := validateSchema(ctx, pool); err != nil {
			return nil, err
		}
	}
	return recreated, nil
}

func tableExists(ctx context.Context, pool *pgxpool.Pool, tableName string) (bool, error) {
	var exists bool
	err := pool.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM information_schema.tables
		WHERE table_schema = current_schema() AND table_name = $1
	)`, tableName).Scan(&exists)
	if err != nil {
		return false, apperror.Internal(err)
	}
	return exists, nil
}

func ensureMissingTables(ctx context.Context, pool *pgxpool.Pool, verbose bool) ([]string, error) {
	var recreated []string
	for _, spec := range migrations.TableSpecs() {
		exists, err := tableExists(ctx, pool, spec.Name)
		if err != nil {
			return nil, err
		}
		if exists {
			if verbose {
				fmt.Printf("⏭️  [db] already exist table: %s\n", spec.Name)
			}
			continue
		}

		if verbose {
			fmt.Printf("⚠️  [db] tabel %s tidak ditemukan, membuat ulang (IF NOT EXISTS)...\n", spec.Name)
		}
		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, apperror.Internal(err)
		}
		for _, q := range spec.Queries {
			if _, err := tx.Exec(ctx, q); err != nil {
				_ = tx.Rollback(ctx)
				return nil, apperror.Internal(fmt.Errorf("buat tabel %s gagal: %w", spec.Name, err))
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, apperror.Internal(err)
		}
		if verbose {
			fmt.Printf("✅ [db] tabel %s berhasil dibuat ulang\n", spec.Name)
		}
		recreated = append(recreated, spec.Name)
	}
	return recreated, nil
}

// IsTableEmpty reports whether a whitelisted schema table has zero rows.
func IsTableEmpty(ctx context.Context, pool *pgxpool.Pool, tableName string) (bool, error) {
	allowed := false
	for _, t := range requiredTables {
		if t == tableName {
			allowed = true
			break
		}
	}
	if !allowed {
		return false, apperror.InternalMsg(fmt.Sprintf("tabel tidak dikenal: %s", tableName))
	}
	var hasRow bool
	if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM `+tableName+` LIMIT 1)`).Scan(&hasRow); err != nil {
		return false, apperror.Internal(err)
	}
	return !hasRow, nil
}

func isLegacyMigrationApplied(ctx context.Context, pool *pgxpool.Pool, name string) bool {
	if strings.HasPrefix(name, "0001_") {
		var exists bool
		_ = pool.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM information_schema.tables
			WHERE table_schema = current_schema() AND table_name = 'departments'
		)`).Scan(&exists)
		return exists
	}
	if strings.HasPrefix(name, "0002_") {
		var exists bool
		_ = pool.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = 'absen_magang' AND column_name = 'tanggal_iso'
		)`).Scan(&exists)
		return exists
	}
	return false
}

func backfillAttendanceDates(ctx context.Context, pool *pgxpool.Pool, verbose bool) error {
	rows, err := pool.Query(ctx, `SELECT id, tanggal_hadir FROM absen_magang WHERE tanggal_iso IS NULL`)
	if err != nil {
		return apperror.Internal(err)
	}
	defer rows.Close()

	type item struct {
		id      string
		tanggal string
	}
	var pending []item
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.id, &it.tanggal); err != nil {
			return apperror.Internal(err)
		}
		pending = append(pending, it)
	}
	if err := rows.Err(); err != nil {
		return apperror.Internal(err)
	}

	filled := 0
	for _, it := range pending {
		d, err := core.ParseTanggalIndoEn(it.tanggal)
		if err != nil {
			continue
		}
		if _, err := pool.Exec(ctx, `UPDATE absen_magang SET tanggal_iso = $1 WHERE id = $2`, d, it.id); err != nil {
			return apperror.Internal(err)
		}
		filled++
	}
	if verbose && filled > 0 {
		fmt.Printf("🗓️  [migrate] backfill tanggal_iso: %d baris\n", filled)
	}
	return nil
}

func validateSchema(ctx context.Context, pool *pgxpool.Pool) error {
	rows, err := pool.Query(ctx, `SELECT table_name::text FROM information_schema.tables WHERE table_schema = current_schema()`)
	if err != nil {
		return apperror.Internal(err)
	}
	defer rows.Close()

	present := make(map[string]bool)
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return apperror.Internal(err)
		}
		present[name] = true
	}
	var missing []string
	for _, t := range requiredTables {
		if !present[t] {
			missing = append(missing, t)
		}
	}
	if len(missing) > 0 {
		return apperror.InternalMsg(fmt.Sprintf("❌ tabel hilang setelah migrasi: %s", strings.Join(missing, ", ")))
	}
	fmt.Printf("✅ [migrate] validasi skema OK (%d tabel)\n", len(requiredTables))
	return nil
}

type SeedCount struct {
	Name  string
	Count int64
}

func SeedCounts(ctx context.Context, pool *pgxpool.Pool) ([]SeedCount, error) {
	queries := []struct {
		name string
		sql  string
	}{
		{"departments", "SELECT count(*) FROM departments"},
		{"roles", "SELECT count(*) FROM roles"},
		{"permissions", "SELECT count(*) FROM permissions"},
		{"role_permissions", "SELECT count(*) FROM role_permissions"},
		{"user_permissions", "SELECT count(*) FROM user_permissions"},
		{"users (punya role)", "SELECT count(*) FROM users WHERE role_id IS NOT NULL"},
		{"users (admin default)", "SELECT count(*) FROM users WHERE jobs = 'Admin' AND departement = 'Superuser' AND role = 1"},
		{"users (total)", "SELECT count(*) FROM users"},
		{"absen_magang", "SELECT count(*) FROM absen_magang"},
		{"tasks", "SELECT count(*) FROM tasks"},
		{"faq", "SELECT count(*) FROM faq"},
		{"notifications", "SELECT count(*) FROM notifications"},
		{"activity_logs", "SELECT count(*) FROM activity_logs"},
		{"user_faces", "SELECT count(*) FROM user_faces"},
	}
	out := make([]SeedCount, 0, len(queries))
	for _, q := range queries {
		var cnt int64
		if err := pool.QueryRow(ctx, q.sql).Scan(&cnt); err != nil {
			return nil, apperror.Internal(err)
		}
		out = append(out, SeedCount{Name: q.name, Count: cnt})
	}
	return out, nil
}
