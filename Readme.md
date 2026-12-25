![Logo](https://i.ibb.co.com/Nr4prRB/absensiku-logo.png)

[![GitHub Watchers](https://img.shields.io/github/watchers/RedwolfC4/project_winnicode_absensi?style=flat&logo=github)](https://github.com/RedwolfC4/project_winnicode_absensi/watchers)
[![GitHub Stars](https://img.shields.io/github/stars/RedwolfC4/project_winnicode_absensi?style=flat&logo=github)](https://github.com/RedwolfC4/project_winnicode_absensi/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/RedwolfC4/project_winnicode_absensi?style=flat&logo=github)](https://github.com/RedwolfC4/project_winnicode_absensi/network/members)
![Go](https://img.shields.io/badge/Go-Fiber_v2-00ADD8?style=flat&logo=go&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat&logo=next.js&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-1.x-fbf0df?style=flat&logo=bun&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-336791?style=flat&logo=postgresql&logoColor=white)

# AbsensiKu Project

**AbsensiKu** adalah aplikasi manajemen absensi, rekap kehadiran, dan pelaporan progres tugas karyawan & magang untuk **PT. Winnicode Garuda Teknologi**.

Arsitektur proyek:
- **Backend API:** **Go** + **Fiber v2** (`gofiber/fiber/v2`, `pgx/v5`, `golang-jwt/jwt/v5`, `go-redis/v9`, `amqp091-go`, `minio-go/v7`, `excelize/v2`) di folder `backend/`, dijalankan dengan **Air** saat development.
- **Frontend Web:** Next.js App Router (TypeScript + Tailwind CSS v4 + Bun) di folder `frontend/`.
- **Database & Infra:** **PostgreSQL** sebagai database utama (`absensi`), **Redis** (cache & rate limiter), **RabbitMQ** (antrean & SSE notifikasi), dan **MinIO** (foto profil & dokumen).

---

## Fitur Utama

- **Landing Page (`/`)**: Pengenalan sistem AbsensiKu.
- **Autentikasi (`/sign-in`, `/sign-in/forget`)**:
  - Login untuk **Admin**, **Sub Admin**, **Karyawan**, dan **Magang**.
  - Lupa password dengan verifikasi OTP.
  - Pengiriman tiket bantuan / FAQ (`/api/ask`).
- **Dashboard (`/dashboard`)**:
  - *Karyawan / Magang:* Absen masuk & keluar real-time WIB (`Asia/Jakarta`) serta ringkasan Hadir, Telat, Tidak Hadir, Libur.
  - *Admin / Sub Admin:* Manajemen akun Karyawan/Magang (Tambah, Edit, Hapus, Bulk Delete), WebSocket statistik real-time (`/api/dashboard/ws`), dan ekspor data ke CSV/XLSX (`/api/dashboard/export`).
- **Riwayat Kehadiran (`/riwayat-kehadiran`)**: Filter rentang tanggal (WIB), status, peran, dan departemen; detail bukti absensi (foto, wajah, geofence) serta edit/hapus status kehadiran.
- **Tugas & Progres (`/task`)**: Pemberian & persetujuan tugas oleh Admin/Sub Admin serta pengiriman progres oleh Karyawan/Magang.
- **Profil Saya (`/my-profiles`)**: Pembaruan data profil, enrollment wajah, dan upload foto profil via MinIO (`/api/profiles`).
- **Ubah Password (`/change-password`)**: Pembaruan password akun.
- **Kelola Pengguna (`/kelola-pengguna`)**: CRUD semua akun termasuk Admin / Sub Admin.
- **Kelola Akses (`/rbac`)**: Atur permission per role departemen dan override personal per akun (`rbac.manage`).
- **Riwayat Bantuan (`/riwayat-bantuan`)**: Pengelolaan tiket bantuan (`Diproses` / `Selesai`).

---

## Struktur Direktori

```text
.
├── backend/                   # Backend Go + Fiber v2 (Clean Architecture)
│   ├── go.mod
│   ├── .air.toml              # Konfigurasi hot reload Air
│   ├── Dockerfile
│   ├── cmd/api/main.go        # Entrypoint server & CLI (serve | migrate | seed)
│   ├── migrations/            # Skema migrasi PostgreSQL (*.go)
│   └── internal/
│       ├── config/            # Konfigurasi environment
│       ├── apperror/          # Error handling terpusat -> JSON { result: "error", msg }
│       ├── core/              # ObjectID hex, Argon2id/SHA-256, JWT, UUID-like, WIB, Haversine
│       ├── domain/            # Model domain, RBAC, validasi profil, paging
│       ├── repository/        # PostgreSQL (pgx), cache Redis berversi, notifikasi, RBAC
│       ├── service/           # Business logic, export CSV/XLSX, MinIO, RabbitMQ, SMTP
│       └── transport/http/    # Router Fiber, middleware, WebSocket, SSE, & handlers
├── frontend/                  # Frontend Next.js (Bun + TypeScript + Tailwind CSS)
│   ├── next.config.ts         # Proxy /api/* -> Go Fiber backend (GO_API_URL)
│   ├── public/                # Gambar, sitemap.xml, verifikasi Google
│   └── src/app/               # Halaman App Router
├── scripts/
│   ├── dev-backend.sh         # Jalankan backend Go dengan Air (bash/zsh)
│   └── dev-backend.fish       # Jalankan backend Go dengan Air (fish)
└── .env.example               # Template variabel environment
```

---

## Prasyarat Instalasi

- **Go** (1.24+) — untuk menjalankan dan membangun backend `backend/`
- **Air** (`go install github.com/air-verse/air@latest`) — untuk hot reload backend saat development
- **Bun** (v1.x+) — untuk menjalankan dan membangun frontend `frontend/`
- **Docker** — untuk menjalankan **PostgreSQL**, **Redis**, **RabbitMQ**, dan **MinIO** lokal via `docker-compose.dev.yml`

---

## Konfigurasi Environment

1. Salin `.env.example` menjadi `.env` di root proyek:

   ```bash
   cp .env.example .env
   ```

2. Pastikan variabel di `.env` terisi (terutama `POSTGRES_PASSWORD`, `DATABASE_URL`, `SECRET_KEY`, `REDIS_PASSWORD`, `REDIS_URL`, `RABBITMQ_PASSWORD`, `AMQP_URL`, `MINIO_*`, dan `GO_API_URL="http://127.0.0.1:8080"`).

---

## Cara Menjalankan Aplikasi

### 1. Jalankan Dependensi Lokal (PostgreSQL, Redis, RabbitMQ, MinIO)

```bash
docker compose -f docker-compose.dev.yml up -d
```

### 2. Jalankan Backend Go Fiber dengan Air (Terminal 1 — Port `8080`)

Hot reload menggunakan **Air** (rebuild + restart otomatis saat file `.go`, `.sql`, atau `.html` berubah):

```bash
./scripts/dev-backend.sh        # bash/zsh
./scripts/dev-backend.fish      # fish shell
```

Atau langsung dari folder `backend/`:

```bash
cd backend
air -c .air.toml
```

Tanpa Air (jalan biasa):

```bash
cd backend
go run ./cmd/api
```

Subcommand CLI opsional:

```bash
cd backend
go run cmd/migrate/main.go      # atau: go run ./cmd/api migrate
go run cmd/seed/main.go         # atau: go run ./cmd/api seed
```

Backend berjalan di `http://127.0.0.1:8080`:
- **Health Check:** `GET http://127.0.0.1:8080/health` atau `/api/health`
- **Swagger UI (API Docs):** `GET http://127.0.0.1:8080/apidocs` (atau `/api/docs`)
- **OpenAPI JSON Spec:** `GET http://127.0.0.1:8080/api/docs/openapi.json`

### 3. Jalankan Frontend Next.js dengan Bun (Terminal 2 — Port `3000`)

Mode development:

```bash
cd frontend
bun install
bun run dev
```

Atau mode production:

```bash
cd frontend
bun install
bun run build
bun run start
```

Buka browser di **`http://localhost:3000`**.
Semua request ke `/api/*` dari Next.js otomatis diteruskan ke backend Go Fiber (`GO_API_URL`, default `http://127.0.0.1:8080`) melalui `frontend/next.config.ts`.

---

## Pengujian (Testing)

Menjalankan unit test Go:

```bash
cd backend
go test ./...
```

Memverifikasi build produksi Next.js & TypeScript:

```bash
cd frontend
bun run build
```

---

## Color Reference

| Color | Hex |
| --- | --- |
| Primary Color | `#ff66c4` |
| Primary Color Hover | `#fa1fa6` |
