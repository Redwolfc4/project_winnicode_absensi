package cli

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/redis/go-redis/v9"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
	"absensiku/internal/db"
	"absensiku/internal/domain"
	"absensiku/internal/repository"
	"absensiku/internal/seed"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/router"
)

func Init() (config.AppConfig, context.Context, context.CancelFunc) {
	cfg := config.Load()
	apperror.SetProduction(cfg.AppEnv.IsProduction())
	initLogger(cfg.AppEnv)
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	return cfg, ctx, stop
}

func initLogger(env config.AppEnv) {
	level := slog.LevelInfo
	switch env {
	case config.EnvDevelopment:
		level = slog.LevelDebug
	case config.EnvProduction:
		level = slog.LevelWarn
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: level})))
}

func RunMigrate(ctx context.Context, cfg config.AppConfig) error {
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool, true); err != nil {
		return err
	}
	fmt.Println("✅ migrasi selesai")
	return nil
}

func RunSeed(ctx context.Context, cfg config.AppConfig) error {
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool, true); err != nil {
		return err
	}
	before, err := db.SeedCounts(ctx, pool)
	if err != nil {
		return err
	}

	state, cleanup, err := BuildState(ctx, cfg, pool)
	if err != nil {
		return err
	}
	defer cleanup()

	if err := state.Services.EnsureDefaultAdmin(ctx); err != nil {
		return err
	}
	if cfg.AppEnv.SeedAllowed() {
		demoSummary, err := seed.Run(ctx, pool, state.Services, state.Rbac)
		if err != nil {
			return err
		}
		fmt.Printf("🌱 [seed] demo menu data: 👤users=+%d, 📅absen=+%d, 📋tasks=+%d, 🎫faq=+%d, 🔔notifications=+%d, 🔐overrides=+%d, 🕒timeline=+%d\n",
			demoSummary.UsersCreated,
			demoSummary.AttendanceCreated,
			demoSummary.TasksCreated,
			demoSummary.SupportCreated,
			demoSummary.NotificationsCreated,
			demoSummary.OverridesCreated,
			demoSummary.ActivityLogsCreated,
		)
	}

	after, err := db.SeedCounts(ctx, pool)
	if err != nil {
		return err
	}
	for i := range before {
		if after[i].Count > before[i].Count {
			fmt.Printf("🌱 [seed] %-24s dibuat %d (total %d)\n", before[i].Name, after[i].Count-before[i].Count, after[i].Count)
		} else {
			fmt.Printf("⏭️  [seed] %-24s dilewati, sudah ada (%d)\n", before[i].Name, after[i].Count)
		}
	}

	var orphans int64
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM users WHERE role_id IS NULL`).Scan(&orphans); err != nil {
		return err
	}
	expected := int64(len(domain.Catalog))
	var have int64
	for _, s := range after {
		if s.Name == "permissions" {
			have = s.Count
		}
	}
	if orphans > 0 || have < expected {
		return fmt.Errorf("❌ validasi seed gagal: user tanpa role=%d, permission=%d/%d; jalankan `seed` lagi", orphans, have, expected)
	}
	fmt.Printf("✅ [seed] validasi OK (permission %d/%d, semua user punya role)\n", have, expected)
	return nil
}

func buildRedis(ctx context.Context, cfg config.AppConfig) (*redis.Client, string) {
	if strings.TrimSpace(cfg.RedisURL) == "" {
		return nil, ""
	}
	opts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		if cfg.AppEnv.IsProduction() {
			panic(fmt.Sprintf("REDIS_URL tidak valid: %v", err))
		}
		slog.Warn("⚠️ REDIS_URL tidak valid, fallback ke penyimpanan in-memory", "error", err)
		return nil, err.Error()
	}
	client := redis.NewClient(opts)
	pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx).Err(); err != nil {
		_ = client.Close()
		if cfg.AppEnv.IsProduction() {
			panic(fmt.Sprintf("REDIS_URL tidak terjangkau: %v", err))
		}
		slog.Warn("⚠️ Redis tidak terjangkau, fallback ke penyimpanan in-memory", "error", err)
		return nil, err.Error()
	}
	return client, ""
}

func buildAMQP(cfg config.AppConfig) (*amqp.Connection, string) {
	if strings.TrimSpace(cfg.AMQPURL) == "" {
		return nil, ""
	}
	conn, err := amqp.Dial(cfg.AMQPURL)
	if err != nil {
		slog.Warn("⚠️ RabbitMQ tidak terjangkau, notifikasi nonaktif", "error", err)
		return nil, err.Error()
	}
	return conn, ""
}

func BuildState(ctx context.Context, cfg config.AppConfig, pool *pgxpool.Pool) (*httptransport.AppState, func(), error) {
	initErrors := make(map[string]string)
	redisClient, redisErr := buildRedis(ctx, cfg)
	if redisErr != "" {
		initErrors["redis"] = redisErr
	}
	cache := repository.NewCache(redisClient)
	recreated, err := db.MigrateAndEnsure(ctx, pool, true)
	if err != nil {
		if redisClient != nil {
			_ = redisClient.Close()
		}
		return nil, nil, err
	}

	rbacRepo := repository.NewRbacRepo(pool, cache)
	if err := service.SeedRbacDefaults(ctx, rbacRepo); err != nil {
		slog.Error("❌ gagal menjalankan seeder RBAC", "error", err)
	}

	notifRepo := repository.NewNotificationRepo(pool)
	amqpConn, amqpErr := buildAMQP(cfg)
	if amqpErr != "" {
		initErrors["rabbitmq"] = amqpErr
	}
	storage := service.NewStorage(cfg)
	storage.EnsureBuckets(ctx)

	services := &service.AppServices{
		Users:      repository.NewUserRepo(pool),
		Faces:      repository.NewFaceRepo(pool),
		Attendance: repository.NewAttendanceRepo(pool),
		Tasks:      repository.NewCachedTaskRepo(repository.NewTaskRepo(pool), cache),
		Support:    repository.NewCachedSupportRepo(repository.NewSupportRepo(pool), cache),
		Activity:   repository.NewActivityRepo(pool),
		Realtime:   service.NewRealtimeHub(),
		Resets:     repository.NewResetRepo(pool),
		Sessions:   repository.NewSessionRepo(pool),
		Rbac:       rbacRepo,
		Limiter:    service.NewRateLimiter(cfg.AppEnv, redisClient),
		Storage:    storage,
		Config:     cfg,
	}

	state := &httptransport.AppState{
		DB:            pool,
		Redis:         redisClient,
		Cache:         cache,
		Config:        cfg,
		Services:      services,
		Rbac:          rbacRepo,
		Notifications: notifRepo,
		InitErrors:    initErrors,
	}
	state.SetAMQP(amqpConn)
	services.AMQP = state.EnsureAMQP

	if err := ensureBootSeed(ctx, cfg, pool, services, rbacRepo, recreated); err != nil {
		slog.Warn("⚠️ auto-seed startup gagal", "error", err)
	}

	serviceReport := service.CheckServices(ctx, cfg, pool, redisClient, amqpConn, storage, initErrors)
	service.PrintServiceHealthReport(serviceReport)

	cleanup := func() {
		if amqpConn != nil && !amqpConn.IsClosed() {
			_ = amqpConn.Close()
		}
		if redisClient != nil {
			_ = redisClient.Close()
		}
	}
	return state, cleanup, nil
}

func ensureBootSeed(
	ctx context.Context,
	cfg config.AppConfig,
	pool *pgxpool.Pool,
	services *service.AppServices,
	rbacRepo *repository.RbacRepo,
	recreated []string,
) error {
	usersEmpty := false
	activityEmpty := false
	if len(recreated) == 0 && cfg.AppEnv.SeedAllowed() {
		empty, err := db.IsTableEmpty(ctx, pool, "users")
		if err != nil {
			return err
		}
		usersEmpty = empty
		actEmpty, err := db.IsTableEmpty(ctx, pool, "activity_logs")
		if err != nil {
			return err
		}
		activityEmpty = actEmpty
	}
	if len(recreated) == 0 && !usersEmpty && !activityEmpty {
		return nil
	}
	if err := services.EnsureDefaultAdmin(ctx); err != nil {
		return err
	}
	if !cfg.AppEnv.SeedAllowed() {
		return nil
	}
	summary, err := seed.Run(ctx, pool, services, rbacRepo)
	if err != nil {
		return err
	}
	fmt.Printf("🌱 [db/seed] auto-seed dijalankan (recreated=%v, usersEmpty=%v, activityEmpty=%v): 👤users=+%d, 📅absen=+%d, 📋tasks=+%d, 🎫faq=+%d, 🔔notifications=+%d, 🔐overrides=+%d, 🕒timeline=+%d\n",
		recreated,
		usersEmpty,
		activityEmpty,
		summary.UsersCreated,
		summary.AttendanceCreated,
		summary.TasksCreated,
		summary.SupportCreated,
		summary.NotificationsCreated,
		summary.OverridesCreated,
		summary.ActivityLogsCreated,
	)
	return nil
}

func RunServe(ctx context.Context, cfg config.AppConfig) error {
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Printf("❌ [service] postgres : error — gagal terhubung (%v)\n", err)
		return err
	}
	defer pool.Close()

	state, cleanup, err := BuildState(ctx, cfg, pool)
	if err != nil {
		return err
	}
	defer cleanup()

	go func() {
		ticker := time.NewTicker(10 * time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				n, err := repository.PurgeExpired(ctx, pool)
				if err != nil {
					slog.Warn("⚠️ gagal membersihkan sesi kedaluwarsa", "error", err)
				} else if n > 0 {
					slog.Info("✅ sesi/token reset kedaluwarsa dibersihkan", "deleted", n)
				}
			}
		}
	}()

	if strings.TrimSpace(cfg.AMQPURL) != "" {
		go service.RunNotificationWorker(ctx, state.Notifications, cfg.AMQPURL, state.Services.Realtime)
	}

	app := router.NewApp(state)
	addr := fmt.Sprintf("0.0.0.0:%d", cfg.Port)
	slog.Info("🚀 AbsensiKu Go Fiber API listening", "addr", "http://"+addr, "env", cfg.AppEnv)
	if cfg.EnableAPIDocs {
		slog.Info("📘 Swagger UI available", "url", fmt.Sprintf("http://%s/apidocs", addr))
	}

	errCh := make(chan error, 1)
	go func() {
		errCh <- app.Listen(addr)
	}()

	select {
	case <-ctx.Done():
		slog.Info("mematikan server dengan aman...")
		_ = app.ShutdownWithTimeout(5 * time.Second)
		return nil
	case err := <-errCh:
		return err
	}
}
