package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/redis/go-redis/v9"

	"absensiku/internal/config"
	"absensiku/internal/dto"
)

// ServiceOrder defines the canonical display and check sequence for backend dependencies.
var ServiceOrder = []string{"postgres", "redis", "rabbitmq", "minio"}

// CheckServices inspects PostgreSQL, Redis, RabbitMQ, and MinIO individually and returns
// each service's health state, human-readable message, and error detail when unhealthy.
func CheckServices(
	ctx context.Context,
	cfg config.AppConfig,
	db *pgxpool.Pool,
	redisClient *redis.Client,
	amqpConn *amqp.Connection,
	storage *Storage,
	initErrors map[string]string,
) map[string]dto.ServiceHealth {
	out := make(map[string]dto.ServiceHealth, len(ServiceOrder))

	out["postgres"] = checkPostgres(ctx, db, initErrors["postgres"])
	out["redis"] = checkRedis(ctx, cfg, redisClient, initErrors["redis"])
	out["rabbitmq"] = checkRabbitMQ(cfg, amqpConn, initErrors["rabbitmq"])
	out["minio"] = checkMinio(ctx, cfg, storage)

	return out
}

func checkPostgres(ctx context.Context, db *pgxpool.Pool, initErr string) dto.ServiceHealth {
	if db == nil {
		msg := "pool belum diinisialisasi"
		if initErr != "" {
			msg = initErr
		}
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "PostgreSQL gagal terhubung",
			Error:   msg,
		}
	}
	pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if err := db.Ping(pingCtx); err != nil {
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "PostgreSQL gagal merespons ping",
			Error:   err.Error(),
		}
	}
	return dto.ServiceHealth{
		Healthy: true,
		Status:  "healthy",
		Msg:     "PostgreSQL sehat dan terhubung",
	}
}

func checkRedis(ctx context.Context, cfg config.AppConfig, client *redis.Client, initErr string) dto.ServiceHealth {
	if strings.TrimSpace(cfg.RedisURL) == "" {
		return dto.ServiceHealth{
			Healthy: true,
			Status:  "disabled",
			Msg:     "Redis dilewati (REDIS_URL belum diisi, mode in-memory aktif)",
		}
	}
	if client == nil {
		errMsg := initErr
		if errMsg == "" {
			errMsg = "redis client tidak tersedia"
		}
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "Redis gagal terhubung, lanjut dengan fallback in-memory",
			Error:   errMsg,
		}
	}
	pingCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx).Err(); err != nil {
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "Redis gagal ping, lanjut dengan fallback in-memory",
			Error:   err.Error(),
		}
	}
	return dto.ServiceHealth{
		Healthy: true,
		Status:  "healthy",
		Msg:     "Redis sehat (PONG)",
	}
}

func checkRabbitMQ(cfg config.AppConfig, conn *amqp.Connection, initErr string) dto.ServiceHealth {
	if strings.TrimSpace(cfg.AMQPURL) == "" {
		return dto.ServiceHealth{
			Healthy: true,
			Status:  "disabled",
			Msg:     "RabbitMQ dilewati (AMQP_URL belum diisi, stream notifikasi nonaktif)",
		}
	}
	if conn == nil || conn.IsClosed() {
		errMsg := initErr
		if errMsg == "" {
			errMsg = "koneksi AMQP tertutup atau tidak terjangkau"
		}
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "RabbitMQ gagal terhubung, server tetap lanjut tanpa worker notifikasi",
			Error:   errMsg,
		}
	}
	return dto.ServiceHealth{
		Healthy: true,
		Status:  "healthy",
		Msg:     "RabbitMQ sehat (koneksi AMQP aktif)",
	}
}

func checkMinio(ctx context.Context, cfg config.AppConfig, storage *Storage) dto.ServiceHealth {
	if strings.TrimSpace(cfg.MinioEndpoint) == "" {
		return dto.ServiceHealth{
			Healthy: true,
			Status:  "disabled",
			Msg:     "MinIO dilewati (MINIO_ENDPOINT belum diisi, upload nonaktif)",
		}
	}
	if !storage.Enabled() {
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "Konfigurasi MinIO tidak valid, upload sementara nonaktif",
			Error:   "endpoint atau kredensial MinIO tidak valid",
		}
	}
	if err := storage.CheckHealth(ctx); err != nil {
		return dto.ServiceHealth{
			Healthy: false,
			Status:  "unhealthy",
			Msg:     "MinIO tidak terjangkau / error bucket, server tetap lanjut",
			Error:   err.Error(),
		}
	}
	return dto.ServiceHealth{
		Healthy: true,
		Status:  "healthy",
		Msg:     "MinIO sehat dan bucket siap",
	}
}

// PrintServiceHealthReport logs each service's status line-by-line during CLI/Air startup.
func PrintServiceHealthReport(services map[string]dto.ServiceHealth) {
	fmt.Println("🔎 [service] Pemeriksaan status service:")
	for _, name := range ServiceOrder {
		st := services[name]
		switch st.Status {
		case "healthy":
			fmt.Printf("   ✅ %-9s : %-9s — %s\n", name, st.Status, st.Msg)
		case "disabled":
			fmt.Printf("   ⏭️  %-9s : %-9s — %s\n", name, st.Status, st.Msg)
		default:
			if st.Error != "" {
				fmt.Printf("   ⚠️  %-9s : %-9s — %s (error: %s)\n", name, st.Status, st.Msg, st.Error)
			} else {
				fmt.Printf("   ⚠️  %-9s : %-9s — %s\n", name, st.Status, st.Msg)
			}
		}
	}
}

