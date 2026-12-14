mod config;
mod data;
mod docs;
mod domain;
mod error;
mod http;
mod repositories;
mod services;

use config::AppConfig;
use mongodb::{Client, Database};
use repositories::mongo::{
    MongoAttendanceRepo, MongoSupportRepo, MongoTaskRepo, MongoUserRepo,
};
use services::AppServices;
use std::{net::SocketAddr, sync::Arc};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub config: AppConfig,
    pub services: AppServices,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "app=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let cfg = AppConfig::from_env();
    let client = Client::with_uri_str(&cfg.mongodb_url)
        .await
        .expect("Failed to initialize MongoDB client");
    let db = client.database(&cfg.db_name);

    let services = AppServices {
        users: Arc::new(MongoUserRepo::new(db.clone())),
        attendance: Arc::new(MongoAttendanceRepo::new(db.clone())),
        tasks: Arc::new(MongoTaskRepo::new(db.clone())),
        support: Arc::new(MongoSupportRepo::new(db.clone())),
        config: cfg.clone(),
        http: reqwest::Client::new(),
    };

    let state = AppState {
        db,
        config: cfg.clone(),
        services,
    };

    let app = http::routes::build_routes(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!("AbsensiKu Rust API listening on http://{addr}");
    tracing::info!("Swagger UI available at http://{addr}/apidocs");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind port");
    axum::serve(listener, app).await.expect("serve axum");
}
