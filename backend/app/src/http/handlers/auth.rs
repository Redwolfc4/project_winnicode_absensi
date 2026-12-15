use std::net::SocketAddr;

use axum::{
    extract::{ConnectInfo, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use serde::Deserialize;
use serde_json::json;

use crate::{
    error::AppError,
    http::{
        auth::{parse_object_id, AuthUser},
        client_ip::client_ip,
    },
    services::{
        auth::{ACCESS_TTL_MINUTES, SESSION_TTL_DAYS},
        ratelimit::IP_SIGNIN_MAX_FAILURES,
    },
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct SignInReq {
    pub email: String,
    pub password: String,
    pub jobs: String,
}

#[derive(Debug, Deserialize)]
pub struct ChangePasswordReq {
    pub password_lama: String,
    pub password_baru: String,
    pub konfirmasi_password: String,
}

#[derive(Debug, Deserialize)]
pub struct ForgetReq {
    pub email: String,
    pub jobs: String,
}

#[derive(Debug, Deserialize)]
pub struct ForgetOtpReq {
    pub token: String,
    pub otp: String,
    pub password_baru: String,
}

pub async fn sign_in(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    jar: CookieJar,
    Json(body): Json<SignInReq>,
) -> Result<impl IntoResponse, AppError> {
    // Dua lapis: per akun (email + jobs, 5 kegagalan) dan per IP (melawan password spraying).
    let ip = client_ip(&headers, peer, state.config.trust_proxy);
    let ip_key = format!("signin-ip:{ip}");
    let limit_key = format!(
        "signin:{}:{}",
        body.email.trim().to_lowercase(),
        body.jobs.trim()
    );
    state.services.limiter.ensure_allowed(&ip_key).await?;
    state.services.limiter.ensure_allowed(&limit_key).await?;
    let out = match state
        .services
        .sign_in(&body.email, &body.password, &body.jobs)
        .await
    {
        Ok(out) => out,
        Err(err) => {
            if matches!(err, AppError::Unauthorized(_)) {
                state.services.limiter.record_failure(&limit_key).await;
                state
                    .services
                    .limiter
                    .record_failure_max(&ip_key, IP_SIGNIN_MAX_FAILURES)
                    .await;
            }
            return Err(err);
        }
    };
    state.services.limiter.clear(&limit_key).await;

    let secure = state.config.is_https();
    let jar = set_session_cookies(jar, secure, out.uuid_token, out.refresh_raw);

    Ok((
        StatusCode::OK,
        jar,
        Json(json!({
            "result": "success",
            "redirect": "/dashboard",
            "msg": "Login berhasil!",
            "user": out.user,
        })),
    ))
}

/// Cookie refresh token hanya dikirim ke jalur /api/auth (tidak ikut ke endpoint lain).
pub const REFRESH_COOKIE: &str = "refresh_token";
const REFRESH_PATH: &str = "/api/auth";

/// Pasang cookie access token (`token_key`, 15 menit) dan refresh token (`refresh_token`, 7 hari).
fn set_session_cookies(jar: CookieJar, secure: bool, access: String, refresh: String) -> CookieJar {
    let access_cookie = Cookie::build(("token_key", access))
        .path("/")
        .http_only(true)
        .secure(secure)
        .same_site(SameSite::Lax)
        .max_age(time::Duration::minutes(ACCESS_TTL_MINUTES))
        .build();
    let refresh_cookie = Cookie::build((REFRESH_COOKIE, refresh))
        .path(REFRESH_PATH)
        .http_only(true)
        .secure(secure)
        .same_site(SameSite::Strict)
        .max_age(time::Duration::days(SESSION_TTL_DAYS))
        .build();
    jar.add(access_cookie).add(refresh_cookie)
}

fn cookie_is_secure(state: &AppState) -> bool {
    state.config.is_https()
}

/// Menerbitkan access token baru dari refresh token (dirotasi). Dipanggil frontend saat access token habis.
pub async fn refresh(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<impl IntoResponse, AppError> {
    let raw = jar
        .get(REFRESH_COOKIE)
        .map(|c| c.value().to_string())
        .ok_or_else(|| AppError::unauthorized("Sesi tidak ditemukan, silakan login"))?;
    let out = state.services.refresh_session(&raw).await?;
    let secure = cookie_is_secure(&state);
    Ok((
        StatusCode::OK,
        set_session_cookies(jar, secure, out.uuid_token, out.refresh_raw),
        Json(json!({ "result": "success", "msg": "Sesi diperbarui" })),
    ))
}

pub async fn logout(State(state): State<AppState>, jar: CookieJar) -> impl IntoResponse {
    if let Some(raw) = jar.get(REFRESH_COOKIE).map(|c| c.value().to_string()) {
        // Gagal mencabut di database tidak boleh menggagalkan logout di sisi klien.
        if let Err(err) = state.services.revoke_session(&raw).await {
            tracing::warn!(error = %err.to_string(), "gagal mencabut sesi saat logout");
        }
    }
    let refresh_removal = Cookie::build((REFRESH_COOKIE, ""))
        .path(REFRESH_PATH)
        .build();
    // `csrf_token` tidak lagi diterbitkan; penghapusan ini hanya membersihkan cookie lama di browser.
    let jar = jar
        .remove(Cookie::from("token_key"))
        .remove(Cookie::from("csrf_token"))
        .remove(refresh_removal);
    (
        StatusCode::OK,
        jar,
        Json(json!({ "result": "success", "redirect": "/sign-in", "msg": "Logout berhasil" })),
    )
}

pub async fn me(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let user = state.services.get_user_profile(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "user": user })),
    ))
}

pub async fn change_password(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<ChangePasswordReq>,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    state
        .services
        .change_password(
            oid,
            &body.password_lama,
            &body.password_baru,
            &body.konfirmasi_password,
        )
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Password berhasil diubah" })),
    ))
}

pub async fn forget_password(
    State(state): State<AppState>,
    Json(body): Json<ForgetReq>,
) -> Result<impl IntoResponse, AppError> {
    // The OTP itself is never returned in the response; it must reach the user out-of-band (e.g. email).
    let token = state
        .services
        .request_forget_otp(&body.email, &body.jobs)
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "msg": "Kode OTP sudah dikirim ke email Anda (berlaku 15 menit)",
            "token": token,
        })),
    ))
}

pub async fn forget_password_otp(
    State(state): State<AppState>,
    Json(body): Json<ForgetOtpReq>,
) -> Result<impl IntoResponse, AppError> {
    state
        .services
        .reset_password_with_otp(&body.token, &body.otp, &body.password_baru)
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "msg": "Password berhasil direset",
            "redirect": "/sign-in"
        })),
    ))
}
