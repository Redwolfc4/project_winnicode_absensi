//! Koneksi PostgreSQL dan migrasi skema (`migrations/*.sql`, ditanam saat compile).

use std::time::Duration;

use sqlx::{postgres::PgPoolOptions, PgPool};

use crate::error::AppError;

pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("./migrations");

pub async fn connect(url: &str) -> Result<PgPool, AppError> {
    if url.trim().is_empty() {
        return Err(AppError::internal(
            "DATABASE_URL belum diisi (contoh: postgres://user:pass@127.0.0.1:5434/absensi)",
        ));
    }
    Ok(PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .connect(url)
        .await?)
}

/// Menerapkan migrasi yang belum dijalankan dan mencetak statusnya per berkas.
/// Aman dipanggil berulang (idempoten): yang sudah ada dilewati.
pub async fn migrate(pool: &PgPool, verbose: bool) -> Result<(), AppError> {
    let applied: Vec<i64> = sqlx::query_scalar("SELECT version FROM _sqlx_migrations")
        .fetch_all(pool)
        .await
        .unwrap_or_default(); // tabel belum ada = belum ada migrasi yang jalan
    MIGRATOR.run(pool).await?;
    backfill_attendance_dates(pool).await?;
    if !verbose {
        return Ok(());
    }
    for m in MIGRATOR.iter() {
        if applied.contains(&m.version) {
            println!("[migrate] {:04}_{} dilewati (sudah diterapkan)", m.version, m.description);
        } else {
            println!("[migrate] {:04}_{} diterapkan", m.version, m.description);
        }
    }
    validate_schema(pool).await
}

/// Mengisi `tanggal_iso` dari teks `tanggal_hadir` lama yang masih kosong.
/// Tanggal yang gagal diparsing dibiarkan null (tidak ikut filter rentang).
async fn backfill_attendance_dates(pool: &PgPool) -> Result<(), AppError> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT id, tanggal_hadir FROM absen_magang WHERE tanggal_iso IS NULL")
            .fetch_all(pool)
            .await?;
    let mut filled = 0usize;
    for (id, tanggal) in rows {
        if let Ok(date) = crate::absensi_core::parse_tanggal_indo_en(&tanggal) {
            sqlx::query("UPDATE absen_magang SET tanggal_iso = $1 WHERE id = $2")
                .bind(date)
                .bind(&id)
                .execute(pool)
                .await?;
            filled += 1;
        }
    }
    if filled > 0 {
        println!("[migrate] backfill tanggal_iso: {filled} baris");
    }
    Ok(())
}

/// Tabel yang wajib ada setelah migrasi; kekurangan dilaporkan sebagai error.
const REQUIRED_TABLES: &[&str] = &[
    "departments", "roles", "permissions", "users", "role_permissions", "user_permissions",
    "absen_magang", "tasks", "faq", "password_resets", "sessions", "notifications",
];

async fn validate_schema(pool: &PgPool) -> Result<(), AppError> {
    let present: Vec<String> = sqlx::query_scalar(
        "SELECT table_name::text FROM information_schema.tables WHERE table_schema = current_schema()",
    )
    .fetch_all(pool)
    .await?;
    let missing: Vec<&str> = REQUIRED_TABLES.iter().copied().filter(|t| !present.iter().any(|p| p == t)).collect();
    if !missing.is_empty() {
        return Err(AppError::internal(format!("tabel hilang setelah migrasi: {}", missing.join(", "))));
    }
    println!("[migrate] validasi skema OK ({} tabel)", REQUIRED_TABLES.len());
    Ok(())
}

/// Jumlah baris tabel-tabel yang diisi seeder (nama tabel dari daftar tetap).
pub async fn seed_counts(pool: &PgPool) -> Result<Vec<(&'static str, i64)>, AppError> {
    let mut out = Vec::new();
    for (name, sql) in [
        ("departments", "SELECT count(*) FROM departments"),
        ("roles", "SELECT count(*) FROM roles"),
        ("permissions", "SELECT count(*) FROM permissions"),
        ("role_permissions", "SELECT count(*) FROM role_permissions"),
        ("user_permissions", "SELECT count(*) FROM user_permissions"),
        ("users (punya role)", "SELECT count(*) FROM users WHERE role_id IS NOT NULL"),
        ("users (admin default)", "SELECT count(*) FROM users WHERE jobs = 'Admin' AND departement = 'Superuser' AND role = 1"),
    ] {
        out.push((name, sqlx::query_scalar(sql).fetch_one(pool).await?));
    }
    Ok(out)
}
