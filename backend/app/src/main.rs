#[allow(dead_code)]
mod absensi_core;
mod backoffice;
mod cli;
mod config;
mod data;
mod db;
mod docs;
mod domain;
mod error;
mod http;
mod landing;
mod repositories;
mod services;
mod telemetry;

use config::AppConfig;
use error::AppError;
use repositories::cached::{CachedSupportRepo, CachedTaskRepo};
use repositories::notifications::NotificationRepo;
use repositories::postgres::{
    PgAttendanceRepo, PgResetRepo, PgSessionRepo, PgSupportRepo, PgTaskRepo, PgUserRepo,
};
use repositories::rbac::RbacRepo;
use services::{cache::Cache, AppServices};
use sqlx::PgPool;
use std::{net::SocketAddr, sync::Arc, time::Duration};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    /// Cache Redis (cache-aside); versi dinaikkan pada setiap create/update/delete.
    pub cache: Cache,
    pub config: AppConfig,
    pub services: AppServices,
    pub backoffice: backoffice::Sessions,
    pub rbac: RbacRepo,
    pub notifications: NotificationRepo,
    /// Koneksi RabbitMQ untuk antrean & pub/sub notifikasi; None bila AMQP_URL kosong/tidak terjangkau.
    pub amqp: Option<std::sync::Arc<lapin::Connection>>,
}

#[tokio::main]
async fn main() {
    let cfg = AppConfig::from_env();
    error::init_app_env(cfg.app_env);
    // Guard harus hidup sampai akhir main agar span terakhir ikut terkirim.
    let _telemetry = telemetry::init(cfg.app_env);

    let mut args = std::env::args().skip(1);
    let command = args.next().unwrap_or_else(|| "serve".to_string());
    let result = match command.as_str() {
        "serve" => serve(cfg).await,
        "migrate" => cli::migrate(&cfg).await,
        "seed" => cli::seed(&cfg).await,
        "migrate-mongo" => cli::migrate_mongo(&cfg, args.any(|a| a == "--dry-run")).await,
        other => Err(AppError::bad_request(format!(
            "perintah tidak dikenal: {other} (serve | migrate | seed | migrate-mongo [--dry-run])"
        ))),
    };
    if let Err(err) = result {
        eprintln!("gagal: {err}");
        std::process::exit(1);
    }
}

/// Menyiapkan semua dependensi: PostgreSQL (+ migrasi skema), Redis, repository, dan seeder RBAC.
async fn build_state(cfg: &AppConfig) -> Result<AppState, AppError> {
    let redis_conn = build_redis(cfg).await;
    let cache = Cache::new(redis_conn.clone());
    let db = db::connect(&cfg.database_url).await?;
    db::migrate(&db, false).await?;

    // RBAC: seeder idempoten (katalog, role default, backfill user lama).
    let rbac = RbacRepo::new(db.clone(), cache.clone());
    if let Err(err) = services::rbac::seed_defaults(&rbac).await {
        tracing::error!(error = %err, "gagal menjalankan seeder RBAC");
    }

    let notifications = NotificationRepo::new(db.clone());
    let amqp = build_amqp(cfg).await;

    let services = AppServices {
        users: Arc::new(PgUserRepo::new(db.clone())),
        attendance: Arc::new(PgAttendanceRepo::new(db.clone())),
        tasks: Arc::new(CachedTaskRepo::new(
            Arc::new(PgTaskRepo::new(db.clone())),
            cache.clone(),
        )),
        support: Arc::new(CachedSupportRepo::new(
            Arc::new(PgSupportRepo::new(db.clone())),
            cache.clone(),
        )),
        resets: Arc::new(PgResetRepo::new(db.clone())),
        sessions: Arc::new(PgSessionRepo::new(db.clone())),
        limiter: Arc::new(services::ratelimit::RateLimiter::for_env(
            &cfg.app_env,
            redis_conn.clone(),
        )),
        storage: Arc::new(services::storage::Storage::from_config(cfg)),
        config: cfg.clone(),
        http: reqwest::Client::new(),
    };

    services.storage.ensure_documents_bucket(cfg).await;

    Ok(AppState {
        db,
        cache,
        config: cfg.clone(),
        services,
        amqp,
        backoffice: backoffice::Sessions::with_redis(redis_conn),
        rbac,
        notifications,
    })
}

async fn serve(cfg: AppConfig) -> Result<(), AppError> {
    let state = build_state(&cfg).await?;

    // Pengganti TTL index MongoDB: buang sesi dan token reset yang sudah kedaluwarsa.
    let pool = state.db.clone();
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(600));
        loop {
            tick.tick().await;
            match repositories::postgres::purge_expired(&pool).await {
                Ok(0) => {}
                Ok(n) => tracing::info!(deleted = n, "sesi/token reset kedaluwarsa dibersihkan"),
                Err(err) => tracing::warn!(error = %err, "gagal membersihkan sesi kedaluwarsa"),
            }
        }
    });

    // Notifikasi lewat RabbitMQ: worker hanya jalan bila AMQP_URL dikonfigurasi.
    if !cfg.amqp_url.trim().is_empty() {
        tokio::spawn(services::notifications::run_worker(
            state.notifications.clone(),
            cfg.amqp_url.clone(),
        ));
    }

    let app = http::routes::build_routes(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!(
        env = %cfg.app_env.as_str(),
        "AbsensiKu Rust API listening on http://{addr} (APP_ENV={})",
        cfg.app_env.as_str()
    );
    tracing::info!("Swagger UI available at http://{addr}/apidocs");
    tracing::info!("Backoffice available at http://{addr}/backoffice");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| AppError::internal(format!("bind port gagal: {e}")))?;
    // ConnectInfo menyediakan IP koneksi untuk limiter per IP.
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .map_err(AppError::internal)
}

/// Koneksi RabbitMQ untuk publish/stream notifikasi. Gagal konek hanya dicatat; fitur notifikasi nonaktif.
async fn build_amqp(cfg: &AppConfig) -> Option<std::sync::Arc<lapin::Connection>> {
    if cfg.amqp_url.trim().is_empty() {
        return None;
    }
    match services::notifications::connect(&cfg.amqp_url).await {
        Ok(conn) => Some(std::sync::Arc::new(conn)),
        Err(err) => {
            tracing::warn!(error = %err, "RabbitMQ tidak terjangkau, notifikasi nonaktif");
            None
        }
    }
}

/// Membangun koneksi Redis bila `REDIS_URL` terisi. Production gagal startup
/// bila Redis yang dikonfigurasi tidak terjangkau; lingkungan lain jatuh
/// kembali ke penyimpanan in-memory dengan warning.
async fn build_redis(cfg: &AppConfig) -> Option<redis::aio::ConnectionManager> {
    if cfg.redis_url.trim().is_empty() {
        return None;
    }
    let attempt = async {
        let client = redis::Client::open(cfg.redis_url.as_str())?;
        let conn = redis::aio::ConnectionManager::new(client).await?;
        let mut probe = conn.clone();
        let _: () = redis::AsyncCommands::ping(&mut probe).await?;
        Ok::<_, redis::RedisError>(conn)
    }
    .await;
    match attempt {
        Ok(conn) => Some(conn),
        Err(err) => {
            if cfg.app_env.is_production() {
                panic!("REDIS_URL tidak terjangkau: {err}");
            }
            tracing::warn!(error = %err, "Redis tidak terjangkau, fallback ke penyimpanan in-memory");
            None
        }
    }
}
