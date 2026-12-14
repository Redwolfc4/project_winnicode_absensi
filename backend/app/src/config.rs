use std::env;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub mongodb_url: String,
    pub db_name: String,
    pub secret_key: String,
    pub imgbb_api_key: String,
    pub port: u16,
    pub cors_origin: String,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let _ = dotenvy::dotenv();
        Self {
            mongodb_url: env::var("MONGODB_URL")
                .unwrap_or_else(|_| "mongodb://127.0.0.1:27017".to_string()),
            db_name: env::var("MONGODB_DB").unwrap_or_else(|_| "absen".to_string()),
            secret_key: env::var("SECRET_KEY")
                .unwrap_or_else(|_| "dev-secret-key-change-in-production".to_string()),
            imgbb_api_key: env::var("IMGBB_API_KEY").unwrap_or_default(),
            port: env::var("PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8080),
            cors_origin: env::var("CORS_ORIGIN")
                .unwrap_or_else(|_| "http://localhost:3000".to_string()),
        }
    }
}

