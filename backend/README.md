# AbsensiKu Backend (Go + Fiber)

Backend REST API, WebSocket, dan SSE untuk sistem **AbsensiKu** dibangun menggunakan **Go** (`gofiber/fiber/v2`, `pgx/v5`, `golang-jwt/jwt/v5`, `go-redis/v9`, `amqp091-go`, `minio-go/v7`, `excelize/v2`).

## Struktur Arsitektur

- `cmd/api/` — Entrypoint server Fiber & subcommand CLI (`serve`, `migrate`, `seed`).
- `migrations/` — Skema migrasi PostgreSQL versi Go (`*.go`).
- `internal/config/` — Konfigurasi environment dari `.env` root atau environment sistem.
- `internal/apperror/` — Penanganan error terpusat ke format JSON `{ "result": "error", "msg": ... }`.
- `internal/core/` — Domain logic murni: ObjectID hex generator, Argon2id/SHA-256 hashing, JWT, codec UUID-like, helper WIB (`Asia/Jakarta`), Haversine geofence, dan face distance.
- `internal/domain/` — Model entitas, RBAC, validasi profil, dan parameter paginasi.
- `internal/repository/` — Repository PostgreSQL (`pgx/v5`), cache Redis berversi, notifikasi, dan RBAC.
- `internal/service/` — Business logic (auth, absensi, tugas, bantuan, RBAC, export CSV/XLSX, MinIO, RabbitMQ, SMTP, rate limiter).
- `internal/transport/http/` — Router GoFiber, middleware auth/security, WebSocket (`/api/dashboard/ws`), SSE (`/api/notifications/stream`), dan handlers.

## Prasyarat

- **Go** (1.24+)
- **Air** (`go install github.com/air-verse/air@latest`) — untuk hot reload development
- **PostgreSQL** — database utama

## Menjalankan Server

Pastikan `.env` sudah dikonfigurasi dari `.env.example`, lalu jalankan:

### Development (Hot Reload dengan Air)

```bash
air -c .air.toml
```

atau dari root proyek:

```bash
./scripts/dev-backend.sh        # bash/zsh
./scripts/dev-backend.fish      # fish shell
```

### Tanpa Air

```bash
go run ./cmd/api
```

### Subcommand Operasional

```bash
go run cmd/migrate/main.go   # atau: go run ./cmd/api migrate
go run cmd/seed/main.go      # atau: go run ./cmd/api seed
```

Server berjalan di `http://127.0.0.1:8080`:
- Health check: `GET /health` atau `GET /api/health`
- Swagger UI: `GET /apidocs` atau `GET /api/docs`
- OpenAPI JSON: `GET /api/docs/openapi.json`

## Pengujian

```bash
go test ./...
```
