![Logo](https://i.ibb.co.com/Nr4prRB/absensiku-logo.png)

[![GitHub Watchers](https://img.shields.io/github/watchers/RedwolfC4/project_winnicode_absensi?style=flat&logo=github)](https://github.com/RedwolfC4/project_winnicode_absensi/watchers)
[![GitHub Stars](https://img.shields.io/github/stars/RedwolfC4/project_winnicode_absensi?style=flat&logo=github)](https://github.com/RedwolfC4/project_winnicode_absensi/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/RedwolfC4/project_winnicode_absensi?style=flat&logo=github)](https://github.com/RedwolfC4/project_winnicode_absensi/network/members)
![Rust](https://img.shields.io/badge/Rust-Axum-000000?style=flat&logo=rust&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat&logo=next.js&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-1.x-fbf0df?style=flat&logo=bun&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-absen-47A248?style=flat&logo=mongodb&logoColor=white)

# AbsensiKu Project

**AbsensiKu** adalah aplikasi manajemen absensi, rekap kehadiran, dan pelaporan progres tugas karyawan & magang untuk **PT. Winnicode Garuda Teknologi**.

Proyek ini telah dimigrasikan dari monolith Python/Flask menjadi arsitektur modern:
- **Backend API:** Rust (`axum`, `tokio`, `mongodb`, `jsonwebtoken`, `chrono-tz`) di folder `backend/`
- **Frontend Web:** Next.js App Router (TypeScript + Tailwind CSS v4 + Bun) di folder `frontend/`
- **Database:** **PostgreSQL** sebagai database utama (`absensi` via sqlx); MongoDB hanya sumber data lama untuk perintah migrasi `migrate-mongo`. Hash password SHA-256 & token JWT lama tetap kompatibel.

---

## Fitur Utama

- **Landing Page (`/`)**: Pengenalan sistem AbsensiKu.
- **Autentikasi (`/sign-in`, `/sign-in/forget`)**:
  - Login untuk **Admin**, **Sub Admin**, **Karyawan**, dan **Magang**.
  - Lupa password dengan verifikasi OTP.
  - Pengiriman tiket bantuan / FAQ (`/api/ask`).
- **Dashboard (`/dashboard`)**:
  - *Karyawan / Magang:* Absen masuk & keluar real-time WIB (`Asia/Jakarta`) serta ringkasan Hadir, Telat, Tidak Hadir, Libur.
  - *Admin / Sub Admin:* Manajemen akun Karyawan/Magang (Tambah, Edit, Hapus) dan ekspor data ke CSV (`/api/dashboard/export/csv`).
- **Riwayat Kehadiran (`/riwayat-kehadiran`)**: Filter rentang tanggal (WIB), status, peran, dan departemen; detail bukti absensi (admin) serta edit/hapus status kehadiran (Admin/Sub Admin).
- **Tugas & Progres (`/task`)**: Pemberian & persetujuan tugas oleh Admin/Sub Admin serta pengiriman progres oleh Karyawan/Magang.
- **Profil Saya (`/my-profiles`)**: Pembaruan data profil dan upload foto profil via MinIO (`/api/profiles/upload`).
- **Ubah Password (`/change-password`)**: Pembaruan password akun.
- **Kelola Pengguna (`/kelola-pengguna`)**: CRUD semua akun termasuk Admin / Sub Admin (superuser mengelola semua tingkatan).
- **Kelola Akses (`/rbac`)**: Atur permission per role departemen dan override personal per akun (butuh permission `rbac.manage`).
- **Riwayat Bantuan (`/riwayat-bantuan`)**: Pengelolaan tiket bantuan (`Diproses` / `Selesai`).

---

## Struktur Direktori

```text
.
├── backend/               # Backend Rust Workspace (Clean Architecture)
│   ├── Cargo.toml
│   ├── app/src/absensi_core/ # Domain logic, hashing Argon2/SHA-256, JWT, codec UUID-like, helper WIB
│   ├── app/src/
│   │   ├── main.rs        # Entrypoint server Axum
│   │   ├── config.rs      # Konfigurasi environment
│   │   ├── error.rs       # AppError terpusat -> JSON { result: "error", msg }
│   │   ├── domain/        # Entitas & DTO (PostgreSQL)
│   │   ├── http/          # Router, AuthUser extractor, & handlers
│   │   └── docs/          # OpenAPI 3.0.3 spec & Swagger UI
│   ├── DECISIONS.md       # Architecture Decision Records
│   ├── GLOSSARY.md        # Pemetaan istilah domain Python -> Rust
│   └── MAP.md             # Peta migrasi unit
├── frontend/              # Frontend Next.js (Bun + TypeScript + Tailwind CSS)
│   ├── next.config.ts     # Proxy /api/* -> Rust backend
│   ├── public/            # Gambar, sitemap.xml, verifikasi Google
│   └── src/app/           # Halaman App Router
└── .env_copy              # Template variabel environment
```

---

## Prasyarat Instalasi

- **Rust & Cargo** (`rustup` stable) — untuk menjalankan dan membangun backend `backend/`
- **Bun** (v1.x+) — untuk menjalankan dan membangun frontend `frontend/`
- **PostgreSQL** — database utama (lihat `docker-compose.dev.yml`); MongoDB hanya untuk migrasi data lama
- **MongoDB** (Atlas atau lokal) — sumber data lama untuk `migrate-mongo`
- **MinIO** (Docker, opsional) — penyimpanan foto profil S3-compatible; jalankan lewat `docker compose -f docker-compose.dev.yml up -d`. Tanpa MinIO, upload foto profil nonaktif.

---

## Konfigurasi Environment

1. Salin `.env_copy` menjadi `.env` di root proyek (dan/atau di dalam `backend/`):

   ```bash
   cp .env_copy .env
   ```

2. Isi variabel yang diperlukan pada `.env`:

   ```env
   MONGODB_URL="mongodb+srv://<user>:<password>@<cluster>/"
   MONGODB_DB="absen"
   SECRET_KEY="your-secret-key"
   MINIO_ENDPOINT="http://localhost:9000"
   MINIO_PUBLIC_ENDPOINT="http://localhost:9000"
   MINIO_BUCKET="absensiku"
   MINIO_ACCESS_KEY="minioadmin"
   MINIO_SECRET_KEY="minioadmin123"
   PORT=8080
   CORS_ORIGIN="http://localhost:3000"
   ```

   > Catatan: Jika belum ada akun Admin Superuser di koleksi `users`, endpoint login otomatis membuatkan akun default `admin@gmail.com` dengan password `admin123` (role `Admin`).

---

## Cara Menjalankan Aplikasi

Jalankan **Backend Rust** dan **Frontend Next.js** di dua terminal terpisah:

### 1. Jalankan Backend Rust (Port `8080`)

Development (hot reload — rebuild + restart otomatis saat `backend/app/src` atau `backend/app/Cargo.toml` berubah; perubahan `.env` perlu restart manual dengan Ctrl-C):

```bash
# Sekali saja: install tool watcher (tidak mengubah dependency aplikasi)
cargo install cargo-watch --locked

./scripts/dev-backend.sh        # bash/zsh
./scripts/dev-backend.fish      # fish shell
```

Hot reload ini hanya tooling dev (`cargo-watch`); `APP_ENV=development` sendiri tidak mengaktifkan reload apa pun — mode dev hanya melonggarkan logging, multiplier rate-limit 3×, izin password seeder, dan docs API publik. Tanpa `cargo-watch`, jalankan sekali jalan seperti biasa:

```bash
cd backend
cargo run -p app
```

Backend akan berjalan di `http://127.0.0.1:8080`.
- **Health Check:** `GET http://127.0.0.1:8080/health`
- **Swagger UI (API Docs):** `http://127.0.0.1:8080/apidocs` (atau `/api/docs`)
- **OpenAPI JSON Spec:** `http://127.0.0.1:8080/api/docs/openapi.json`

### 2. Jalankan Frontend Next.js (Port `3000`)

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
Semua request ke `/api/*` dari Next.js otomatis diteruskan ke backend Rust (`RUST_API_URL`, default `http://127.0.0.1:8080`) melalui `frontend/next.config.ts`.

---

## Pengujian (Testing)

Menjalankan unit test Rust:

```bash
cd backend
cargo test --workspace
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
