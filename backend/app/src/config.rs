use std::env;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub mongodb_url: String,
    pub db_name: String,
    pub secret_key: String,
    pub imgbb_api_key: String,
    pub port: u16,
    pub cors_origin: String,
    /// Akun login backoffice (terpisah dari akun aplikasi).
    pub backoffice_username: String,
    /// Hash password backoffice (Argon2 PHC atau SHA-256 hex lama). Kosong = backoffice nonaktif.
    pub backoffice_password_hash: String,
    /// Buat admin default saat startup. Hanya untuk development; default false.
    pub seed_default_admin: bool,
    /// Password admin default (wajib memenuhi kebijakan password jika seeding aktif).
    pub default_admin_password: String,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub smtp_user: String,
    pub smtp_password: String,
    /// Alamat pengirim, mis. "AbsensiKu <no-reply@example.com>".
    pub smtp_from: String,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let _ = dotenvy::dotenv();
        // Fail fast: a known/default JWT secret lets anyone forge admin tokens.
        let secret_key = env::var("SECRET_KEY").unwrap_or_default();
        assert!(
            !secret_key.trim().is_empty()
                && secret_key != "dev-secret-key-change-in-production"
                && !secret_key.starts_with("CHANGE-ME"),
            "SECRET_KEY wajib diisi dengan nilai acak (generate: openssl rand -hex 32)"
        );
        Self {
            mongodb_url: env::var("MONGODB_URL")
                .unwrap_or_else(|_| "mongodb://127.0.0.1:27017".to_string()),
            db_name: env::var("MONGODB_DB").unwrap_or_else(|_| "absen".to_string()),
            secret_key,
            imgbb_api_key: env::var("IMGBB_API_KEY").unwrap_or_default(),
            port: env::var("PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8080),
            cors_origin: env::var("CORS_ORIGIN")
                .unwrap_or_else(|_| "http://localhost:3000".to_string()),
            backoffice_username: env::var("BACKOFFICE_USERNAME")
                .unwrap_or_else(|_| "backoffice".to_string()),
            backoffice_password_hash: env::var("BACKOFFICE_PASSWORD_HASH")
                .or_else(|_| env::var("BACKOFFICE_PASSWORD_SHA256"))
                .unwrap_or_default()
                .trim()
                .to_string(),
            seed_default_admin: env::var("SEED_DEFAULT_ADMIN")
                .map(|v| v.trim().eq_ignore_ascii_case("true"))
                .unwrap_or(false),
            default_admin_password: env::var("DEFAULT_ADMIN_PASSWORD").unwrap_or_default(),
            smtp_host: env::var("SMTP_HOST").unwrap_or_default(),
            smtp_port: env::var("SMTP_PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(587),
            smtp_user: env::var("SMTP_USER").unwrap_or_default(),
            smtp_password: env::var("SMTP_PASSWORD").unwrap_or_default(),
            smtp_from: env::var("SMTP_FROM").unwrap_or_default(),
        }
    }
}

