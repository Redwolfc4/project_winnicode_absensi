# AbsensiKu Backend (Rust + Axum)

Backend REST API untuk sistem **AbsensiKu** dibangun menggunakan **Rust** (`axum`, `tokio`, `mongodb`, `jsonwebtoken`, `chrono-tz`).

## Struktur Workspace

- `app/src/absensi_core/` — Domain logic murni, hashing Argon2/SHA-256, JWT, codec UUID-like, helper waktu WIB (`Asia/Jakarta`).
- `app/` — Server HTTP Axum, konfigurasi environment, repository MongoDB (`absen`), handlers, background cron, dan dokumentasi OpenAPI.

## Prasyarat

- Rust & Cargo (`rustup` stable)
- MongoDB (Atlas atau lokal)

## Menjalankan Server

Pastikan `.env` sudah dikonfigurasi dari `.env_copy`, lalu jalankan:

```bash
cargo run -p app
```

Server berjalan di `http://127.0.0.1:8080`:
- Health check: `GET /health`
- Swagger UI: `http://127.0.0.1:8080/apidocs`
- OpenAPI JSON: `http://127.0.0.1:8080/api/docs/openapi.json`

## Pengujian

```bash
cargo test --workspace
```
