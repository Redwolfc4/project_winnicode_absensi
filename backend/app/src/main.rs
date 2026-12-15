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
use services::AppServices;
use std::{net::SocketAddr, sync::Arc};

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub config: AppConfig,
    pub services: AppServices,
    pub backoffice: backoffice::Sessions,
}

#[tokio::main]
async fn main() {
    // Guard harus hidup sampai akhir main agar span terakhir ikut terkirim.
    let _telemetry = telemetry::init();

    let cfg = AppConfig::from_env();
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

    let services = AppServices {
        users: Arc::new(MongoUserRepo::new(db.clone())),
        attendance: Arc::new(MongoAttendanceRepo::new(db.clone())),
        tasks: Arc::new(MongoTaskRepo::new(db.clone())),
        support: Arc::new(MongoSupportRepo::new(db.clone())),
        resets: Arc::new(resets),
        sessions: Arc::new(sessions),
        limiter: Arc::new(services::ratelimit::RateLimiter::default()),
        storage: Arc::new(services::storage::Storage::from_config(&cfg)),
        config: cfg.clone(),
        http: reqwest::Client::new(),
    };

    let state = AppState {
        db,
        config: cfg.clone(),
        services,
        backoffice: backoffice::Sessions::default(),
    };

    let app = http::routes::build_routes(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!("AbsensiKu Rust API listening on http://{addr}");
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
