//! Backoffice: panel internal untuk melihat API, menjelajah database, dan CRUD koleksi.
//!
//! - Login terpisah (BACKOFFICE_USERNAME + BACKOFFICE_PASSWORD_SHA256), bukan akun aplikasi.
//! - Sesi disimpan di memori server dan dikirim sebagai cookie HttpOnly + SameSite=Strict.
//! - Setiap perubahan data wajib menyertakan header `X-Backoffice-Request: 1`
//!   (header kustom memaksa preflight CORS, sehingga form lintas-situs tidak bisa menulis).

pub mod db;

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use absensi_core::verify_password;
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::{delete, get, post, put},
    Json, Router,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{error::AppError, AppState};

const COOKIE: &str = "absensi_backoffice";
const COOKIE_PATH: &str = "/backoffice";
const SESSION_TTL: Duration = Duration::from_secs(8 * 60 * 60);
const UI_HTML: &str = include_str!("ui/backoffice.html");
const DOCS_HTML: &str = include_str!("ui/docs.html");

/// Penyimpanan sesi di memori: token -> waktu kedaluwarsa.
#[derive(Clone, Default)]
pub struct Sessions(Arc<Mutex<HashMap<String, Instant>>>);

impl Sessions {
    fn create(&self) -> String {
        let token = format!("{:032x}{:032x}", rand::random::<u128>(), rand::random::<u128>());
        let mut map = self.0.lock().expect("sessions lock");
        let now = Instant::now();
        map.retain(|_, exp| *exp > now);
        map.insert(token.clone(), now + SESSION_TTL);
        token
    }

    fn is_valid(&self, token: &str) -> bool {
        let mut map = self.0.lock().expect("sessions lock");
        match map.get(token) {
            Some(exp) if *exp > Instant::now() => true,
            Some(_) => {
                map.remove(token);
                false
            }
            None => false,
        }
    }

    fn remove(&self, token: &str) {
        self.0.lock().expect("sessions lock").remove(token);
    }
}

fn constant_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Dipanggil di setiap endpoint data; mengembalikan 401 jika belum login.
pub fn require_session(state: &AppState, jar: &CookieJar) -> Result<(), AppError> {
    match jar.get(COOKIE) {
        Some(cookie) if state.backoffice.is_valid(cookie.value()) => Ok(()),
        _ => Err(AppError::unauthorized("Sesi backoffice tidak valid atau sudah habis")),
    }
}

/// Dipanggil di setiap endpoint yang mengubah data.
pub fn require_write_header(headers: &HeaderMap) -> Result<(), AppError> {
    let ok = headers
        .get("x-backoffice-request")
        .and_then(|v| v.to_str().ok())
        == Some("1");
    if ok {
        Ok(())
    } else {
        Err(AppError::Forbidden(
            "Header X-Backoffice-Request: 1 wajib untuk perubahan data".to_string(),
        ))
    }
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/backoffice", get(ui))
        .route("/backoffice/docs", get(docs_page))
        .route("/backoffice/api/session", get(session))
        .route("/backoffice/api/login", post(login))
        .route("/backoffice/api/logout", post(logout))
        .route("/backoffice/api/database", get(db::database_info))
        .route(
            "/backoffice/api/collections",
            get(db::list_collections).post(db::create_collection),
        )
        .route("/backoffice/api/collections/{name}", delete(db::drop_collection))
        .route("/backoffice/api/collections/{name}/schema", get(db::schema))
        .route(
            "/backoffice/api/collections/{name}/documents",
            get(db::list_documents).post(db::insert_document),
        )
        .route(
            "/backoffice/api/collections/{name}/documents/{id}",
            put(db::replace_document).delete(db::delete_document),
        )
        .route("/backoffice/api/collections/{name}/export", get(db::export))
        .route("/backoffice/api/relations", get(db::relations))
}

async fn ui() -> Html<&'static str> {
    Html(UI_HTML)
}

async fn docs_page() -> Html<&'static str> {
    Html(DOCS_HTML)
}

async fn session(State(state): State<AppState>, jar: CookieJar) -> Json<Value> {
    let authenticated = jar
        .get(COOKIE)
        .map(|c| state.backoffice.is_valid(c.value()))
        .unwrap_or(false);
    Json(json!({
        "authenticated": authenticated,
        "configured": !state.config.backoffice_password_hash.is_empty(),
    }))
}

#[derive(Deserialize)]
pub struct LoginReq {
    pub username: String,
    pub password: String,
}

#[tracing::instrument(skip_all)]
async fn login(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<LoginReq>,
) -> Result<Response, AppError> {
    let cfg = &state.config;
    if cfg.backoffice_password_hash.is_empty() {
        return Ok((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({
                "result": "error",
                "msg": "Backoffice belum dikonfigurasi. Isi BACKOFFICE_PASSWORD_HASH di .env",
            })),
        )
            .into_response());
    }

    let limit_key = format!("backoffice:{}", body.username.trim().to_lowercase());
    state.services.limiter.ensure_allowed(&limit_key)?;

    let user_ok = constant_eq(body.username.trim().as_bytes(), cfg.backoffice_username.as_bytes());
    let pass_ok = verify_password(&body.password, &cfg.backoffice_password_hash);
    if !(user_ok && pass_ok) {
        // Perlambat percobaan salah dan hitung untuk penguncian sementara.
        state.services.limiter.record_failure(&limit_key);
        tokio::time::sleep(Duration::from_millis(600)).await;
        return Err(AppError::unauthorized("Username atau password salah"));
    }
    state.services.limiter.clear(&limit_key);

    let token = state.backoffice.create();
    let mut cookie = Cookie::new(COOKIE, token);
    cookie.set_http_only(true);
    cookie.set_secure(cfg.is_https());
    cookie.set_same_site(SameSite::Strict);
    cookie.set_path(COOKIE_PATH);
    cookie.set_max_age(time::Duration::hours(8));
    tracing::info!("backoffice login berhasil");
    Ok((
        jar.add(cookie),
        Json(json!({ "result": "success", "msg": "Login backoffice berhasil" })),
    )
        .into_response())
}

async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
) -> Result<impl IntoResponse, AppError> {
    require_write_header(&headers)?;
    if let Some(cookie) = jar.get(COOKIE) {
        state.backoffice.remove(cookie.value());
    }
    let mut expired = Cookie::new(COOKIE, "");
    expired.set_path(COOKIE_PATH);
    Ok((jar.remove(expired), Json(json!({ "result": "success" }))))
}

#[cfg(test)]
mod tests {
    use super::constant_eq;

    #[test]
    fn constant_eq_matches_only_identical_bytes() {
        assert!(constant_eq(b"abc", b"abc"));
        assert!(!constant_eq(b"abc", b"abd"));
        assert!(!constant_eq(b"abc", b"abcd"));
        assert!(constant_eq(b"", b""));
    }
}
