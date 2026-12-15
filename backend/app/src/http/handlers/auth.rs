use absensi_core::{hash_password, validate_password_policy, validate_signup_profile};
use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use serde::Deserialize;
use serde_json::json;

use crate::{
    data::constants::{DEFAULT_AVATAR_URL, DEFAULT_WORK_END, DEFAULT_WORK_START},
    domain::models::{AbsenCounts, UserDoc},
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct SignInReq {
    pub email: String,
    pub password: String,
    pub jobs: String,
}

#[derive(Debug, Deserialize)]
pub struct SignUpReq {
    pub nama: String,
    pub email: String,
    pub password: String,
    pub jobs: String,
    #[serde(default)]
    pub departement: String,
    #[serde(default)]
    pub nik: String,
    #[serde(default)]
    pub no_hp: String,
    #[serde(default)]
    pub alamat: String,
    #[serde(default)]
    pub asal_sekolah: String,
    #[serde(default)]
    pub mulai_kerja: String,
    #[serde(default)]
    pub akhir_kerja: String,
    #[serde(default = "default_start_time")]
    pub waktu_awal_kerja: String,
    #[serde(default = "default_end_time")]
    pub waktu_akhir_kerja: String,
}

fn default_start_time() -> String {
    DEFAULT_WORK_START.to_string()
}
fn default_end_time() -> String {
    DEFAULT_WORK_END.to_string()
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
    jar: CookieJar,
    Json(body): Json<SignInReq>,
) -> Result<impl IntoResponse, AppError> {
    let out = state
        .services
        .sign_in(&body.email, &body.password, &body.jobs)
        .await?;

    let token_cookie = Cookie::build(("token_key", out.uuid_token.clone()))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .build();
    let csrf_cookie = Cookie::build(("csrf_token", out.csrf_cookie_val))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .build();

    Ok((
        StatusCode::OK,
        jar.add(token_cookie).add(csrf_cookie),
        Json(json!({
            "result": "success",
            "redirect": "/dashboard",
            "msg": "Login berhasil!",
            "token": out.uuid_token,
            "csrf": out.csrf_raw,
            "user": out.user,
        })),
    ))
}

pub async fn sign_up(
    State(state): State<AppState>,
    Json(body): Json<SignUpReq>,
) -> Result<impl IntoResponse, AppError> {
    // Policy is checked on the plaintext before it is hashed for storage.
    validate_password_policy(&body.password)
        .map_err(|e| AppError::bad_request(e.to_string()))?;
    validate_signup_profile(&body.departement, &body.nik, &body.no_hp, &body.asal_sekolah)
        .map_err(|e| AppError::bad_request(e.to_string()))?;
    let inserted_id = state
        .services
        .sign_up(UserDoc {
            id: None,
            nama: body.nama.trim().to_string(),
            email: body.email.trim().to_lowercase(),
            password: hash_password(&body.password),
            departement: body.departement.trim().to_string(),
            jobs: body.jobs.trim().to_string(),
            role: 3,
            photo_profile: DEFAULT_AVATAR_URL.to_string(),
            nik: body.nik.trim().to_string(),
            no_hp: body.no_hp.trim().to_string(),
            alamat: body.alamat,
            asal_sekolah: body.asal_sekolah.trim().to_string(),
            mulai_kerja: body.mulai_kerja,
            akhir_kerja: body.akhir_kerja,
            waktu_awal_kerja: body.waktu_awal_kerja,
            waktu_akhir_kerja: body.waktu_akhir_kerja,
            absen: AbsenCounts::default(),
        })
        .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "result": "success",
            "msg": "Pendaftaran berhasil! Tunggu aktivasi admin.",
            "id": inserted_id.map(|o| o.to_hex())
        })),
    ))
}

pub async fn logout(jar: CookieJar) -> impl IntoResponse {
    let jar = jar
        .remove(Cookie::from("token_key"))
        .remove(Cookie::from("csrf_token"));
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
    let (token, otp_str) = state
        .services
        .request_forget_otp(&body.email, &body.jobs)
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "msg": "OTP reset password berhasil dibuat (berlaku 15 menit)",
            "token": token,
            "otp_preview": otp_str,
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
