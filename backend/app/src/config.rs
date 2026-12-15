use std::env;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub mongodb_url: String,
    pub db_name: String,
    pub secret_key: String,
    /// MinIO (S3-compatible) untuk foto profil. Kosong = upload foto nonaktif.
    /// `minio_endpoint` = URL internal yang dijangkau backend (container/host).
    pub minio_endpoint: String,
    /// Endpoint publik yang dipakai browser; presigned URL ditandatangani terhadap host ini.
    pub minio_public_endpoint: String,
    pub minio_bucket: String,
    pub minio_access_key: String,
    pub minio_secret_key: String,
    pub minio_region: String,
    /// Masa berlaku presigned URL foto profil (detik, maks 604800).
    pub photo_url_ttl_secs: u32,
    pub port: u16,
    pub cors_origin: String,
    /// Origin publik frontend (dev/staging/production). Tanpa path, tanpa trailing slash.
    pub base_url: String,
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
    /// Percaya header `X-Forwarded-For` untuk IP klien (hanya bila reverse proxy menimpanya).
    /// Default false: IP diambil dari koneksi langsung agar header palsu tidak bisa melewati limiter.
    pub trust_proxy: bool,
    /// Mengaktifkan Swagger UI dan OpenAPI JSON. Default: aktif hanya jika origin publik HTTP (dev).
    pub enable_api_docs: bool,
}

/// Resolves the public frontend origin and the CORS origin from env values.
/// `BASE_URL` is the single knob adjusted per environment (dev/staging/prod);
/// an explicit `CORS_ORIGIN` overrides it for CORS. Each falls back to the
/// other, then to the local dev origin.
fn resolve_origin(base_url: Option<String>, cors_origin: Option<String>) -> (String, String) {
    let clean = |value: Option<String>| {
        value
            .map(|v| v.trim().trim_end_matches('/').to_string())
            .filter(|v| !v.is_empty())
    };
    let cors = clean(cors_origin);
    let base = clean(base_url)
        .or_else(|| cors.clone())
        .unwrap_or_else(|| "http://localhost:3000".to_string());
    let cors_origin = cors.unwrap_or_else(|| base.clone());
    (base, cors_origin)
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
        let (base_url, cors_origin) = resolve_origin(
            env::var("BASE_URL").ok(),
            env::var("CORS_ORIGIN").ok(),
        );
        let https = base_url.starts_with("https://") || cors_origin.starts_with("https://");
        let enable_api_docs = env::var("ENABLE_API_DOCS")
            .ok()
            .map(|v| v.trim().eq_ignore_ascii_case("true"))
            .unwrap_or(!https);
        Self {
            enable_api_docs,
            trust_proxy: env::var("TRUST_PROXY")
                .map(|v| v.trim().eq_ignore_ascii_case("true"))
                .unwrap_or(false),
            mongodb_url: env::var("MONGODB_URL")
                .unwrap_or_else(|_| "mongodb://127.0.0.1:27017".to_string()),
            db_name: env::var("MONGODB_DB").unwrap_or_else(|_| "absen".to_string()),
            secret_key,
            minio_endpoint: env::var("MINIO_ENDPOINT")
                .map(|v| v.trim().trim_end_matches('/').to_string())
                .unwrap_or_default(),
            minio_public_endpoint: env::var("MINIO_PUBLIC_ENDPOINT")
                .map(|v| v.trim().trim_end_matches('/').to_string())
                .unwrap_or_default(),
            minio_bucket: env::var("MINIO_BUCKET").unwrap_or_else(|_| "absensiku".to_string()),
            minio_access_key: env::var("MINIO_ACCESS_KEY").unwrap_or_default(),
            minio_secret_key: env::var("MINIO_SECRET_KEY").unwrap_or_default(),
            minio_region: env::var("MINIO_REGION").unwrap_or_else(|_| "us-east-1".to_string()),
            photo_url_ttl_secs: env::var("PHOTO_URL_TTL_SECS")
                .ok()
                .and_then(|v| v.trim().parse().ok())
                .filter(|v: &u32| *v > 0)
                .map(|v: u32| v.min(604_800))
                .unwrap_or(3600),
            port: env::var("PORT")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8080),
            cors_origin,
            base_url,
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

    /// True when the public origin uses HTTPS, so cookies must carry `Secure`.
    pub fn is_https(&self) -> bool {
        self.base_url.starts_with("https://") || self.cors_origin.starts_with("https://")
    }
}

#[cfg(test)]
mod tests {
    use super::resolve_origin;

    #[test]
    fn origin_precedence_and_fallbacks() {
        let base = Some("https://staging.example.com/".to_string());
        let cors = Some("https://lain.example.com".to_string());

        // Ekspisit keduanya: masing-masing menang di perannya.
        assert_eq!(
            resolve_origin(base.clone(), cors.clone()),
            (
                "https://staging.example.com".to_string(),
                "https://lain.example.com".to_string()
            )
        );
        // CORS kosong -> ikut BASE_URL.
        assert_eq!(
            resolve_origin(base.clone(), None),
            (
                "https://staging.example.com".to_string(),
                "https://staging.example.com".to_string()
            )
        );
        // BASE_URL kosong -> ikut CORS_ORIGIN.
        assert_eq!(
            resolve_origin(None, cors.clone()),
            (
                "https://lain.example.com".to_string(),
                "https://lain.example.com".to_string()
            )
        );
        // String kosong dianggap tidak diisi.
        assert_eq!(
            resolve_origin(Some("  ".to_string()), Some(String::new())),
            (
                "http://localhost:3000".to_string(),
                "http://localhost:3000".to_string()
            )
        );
    }
}

