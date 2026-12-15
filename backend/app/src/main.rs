#[allow(dead_code)]
mod absensi_core;
mod backoffice;
mod config;
mod data;
mod docs;
mod domain;
mod error;
mod http;
mod landing;
mod repositories;
mod services;
mod telemetry;

use config::AppConfig;
use mongodb::{Client, Database};
use repositories::mongo::{
    MongoAttendanceRepo, MongoResetRepo, MongoSessionRepo, MongoSupportRepo, MongoTaskRepo,
    MongoUserRepo,
};
use repositories::notifications::NotificationRepo;
use repositories::rbac::RbacRepo;
use services::AppServices;
use std::{net::SocketAddr, sync::Arc};

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub config: AppConfig,
    pub services: AppServices,
    pub backoffice: backoffice::Sessions,
    pub rbac: RbacRepo,
    pub notifications: NotificationRepo,
    /// Koneksi Redis untuk publish/antrean notifikasi; None bila REDIS_URL tidak terjangkau.
    pub redis: Option<redis::aio::ConnectionManager>,
}

#[tokio::main]
async fn main() {
    let cfg = AppConfig::from_env();
    error::init_app_env(cfg.app_env);
    // Guard harus hidup sampai akhir main agar span terakhir ikut terkirim.
    let _telemetry = telemetry::init(cfg.app_env);
    let redis_conn = build_redis(&cfg).await;
    let client = Client::with_uri_str(&cfg.mongodb_url)
        .await
        .expect("Failed to initialize MongoDB client");
    let db = client.database(&cfg.db_name);

    let resets = MongoResetRepo::new(db.clone());
    if let Err(err) = resets.ensure_indexes().await {
        tracing::warn!(error = %err, "gagal membuat indeks password_resets");
    }
    let sessions = MongoSessionRepo::new(db.clone());
    if let Err(err) = sessions.ensure_indexes().await {
        tracing::warn!(error = %err, "gagal membuat indeks sessions");
    }
    // Gagal di sini biasanya karena data lama sudah duplikat; bersihkan dulu lalu restart.
    if let Err(err) = MongoUserRepo::new(db.clone()).ensure_indexes().await {
        tracing::warn!(error = %err, "gagal membuat indeks unik users.email");
    }
    if let Err(err) = MongoAttendanceRepo::new(db.clone()).ensure_indexes().await {
        tracing::warn!(error = %err, "gagal membuat indeks unik absen_magang (user_id, tanggal_hadir)");
    }

    // RBAC: indeks, lalu seeder idempotent (katalog, role default, backfill user lama).
    let rbac = RbacRepo::new(db.clone());
    if let Err(err) = rbac.ensure_indexes().await {
        tracing::warn!(error = %err, "gagal membuat indeks RBAC");
    }
    if let Err(err) = services::rbac::seed_defaults(&rbac).await {
        tracing::error!(error = %err, "gagal menjalankan seeder RBAC");
    }

    let notifications = NotificationRepo::new(db.clone());
    if let Err(err) = notifications.ensure_indexes().await {
        tracing::warn!(error = %err, "gagal membuat indeks notifikasi");
    }
    // Worker antrean notifikasi hanya jalan bila Redis dikonfigurasi.
    if !cfg.redis_url.trim().is_empty() {
        tokio::spawn(services::notifications::run_worker(
            notifications.clone(),
            cfg.redis_url.clone(),
        ));
    }

    let services = AppServices {
        users: Arc::new(MongoUserRepo::new(db.clone())),
        attendance: Arc::new(MongoAttendanceRepo::new(db.clone())),
        tasks: Arc::new(MongoTaskRepo::new(db.clone())),
        support: Arc::new(MongoSupportRepo::new(db.clone())),
        resets: Arc::new(resets),
        sessions: Arc::new(sessions),
        limiter: Arc::new(services::ratelimit::RateLimiter::for_env(
            &cfg.app_env,
            redis_conn.clone(),
        )),
        storage: Arc::new(services::storage::Storage::from_config(&cfg)),
        config: cfg.clone(),
        http: reqwest::Client::new(),
    };

    let state = AppState {
        db,
        config: cfg.clone(),
        services,
        redis: redis_conn.clone(),
        backoffice: backoffice::Sessions::with_redis(redis_conn),
        rbac,
        notifications,
    };

    let app = http::routes::build_routes(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!(
        env = %cfg.app_env.as_str(),
        "AbsensiKu Rust API listening on http://{addr} (APP_ENV={})",
        cfg.app_env.as_str()
    );
    tracing::info!("Swagger UI available at http://{addr}/apidocs");
    tracing::info!("Backoffice available at http://{addr}/backoffice");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind port");
    // ConnectInfo menyediakan IP koneksi untuk limiter per IP.
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .expect("serve axum");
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
