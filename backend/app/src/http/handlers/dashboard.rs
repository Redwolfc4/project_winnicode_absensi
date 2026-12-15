use absensi_core::{hash_password, validate_password_policy};
use axum::{
    extract::{Path, State},
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::{
    data::constants::{DEFAULT_AVATAR_URL, DEFAULT_WORK_END, DEFAULT_WORK_START},
    domain::models::{AbsenCounts, UserDoc},
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::language::canonical_job,
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct AbsenReq {
    pub user_id: Option<String>,
    pub status_hadir: serde_json::Value,
    #[serde(default)]
    pub action: String,
}

#[derive(Debug, Deserialize)]
pub struct AdminAddUserReq {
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
pub struct AdminEditUserReq {
    pub id: String,
    pub nama: Option<String>,
    pub departement: Option<String>,
    pub jobs: Option<String>,
    pub nik: Option<String>,
    pub no_hp: Option<String>,
    pub alamat: Option<String>,
    pub asal_sekolah: Option<String>,
    pub mulai_kerja: Option<String>,
    pub akhir_kerja: Option<String>,
    pub waktu_awal_kerja: Option<String>,
    pub waktu_akhir_kerja: Option<String>,
}

pub async fn get_dashboard(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let payload = state.services.get_dashboard(oid).await?;
    Ok((StatusCode::OK, Json(payload)))
}

pub async fn post_absen(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<AbsenReq>,
) -> Result<impl IntoResponse, AppError> {
    // Only admins may record attendance for someone else; everyone else is pinned to their own id.
    let target_id_str = match body.user_id {
        Some(id) if claims.role == 1 || claims.role == 2 => id,
        _ => claims.user_id.clone(),
    };
    let oid = parse_object_id(&target_id_str, "user_id")?;
    let payload = state
        .services
        .record_absen(oid, &body.status_hadir, &body.action)
        .await?;
    Ok((StatusCode::OK, Json(payload)))
}

pub async fn admin_add_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<AdminAddUserReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    validate_password_policy(&body.password)
        .map_err(|e| AppError::bad_request(e.to_string()))?;
    let email_lower = body.email.trim().to_lowercase();
    if state.services.users.find_by_email(&email_lower).await?.is_some() {
        return Err(AppError::bad_request("Email sudah terdaftar"));
    }
    state
        .services
        .users
        .insert(UserDoc {
            id: None,
            nama: body.nama.trim().to_string(),
            email: email_lower,
            password: hash_password(&body.password),
            departement: body.departement.trim().to_string(),
            jobs: canonical_job(&body.jobs).to_string(),
            role: 3,
            photo_profile: DEFAULT_AVATAR_URL.to_string(),
            nik: body.nik,
            no_hp: body.no_hp,
            alamat: body.alamat,
            asal_sekolah: body.asal_sekolah,
            mulai_kerja: body.mulai_kerja,
            akhir_kerja: body.akhir_kerja,
            waktu_awal_kerja: body.waktu_awal_kerja,
            waktu_akhir_kerja: body.waktu_akhir_kerja,
            absen: AbsenCounts::default(),
        })
        .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({ "result": "success", "msg": "Akun berhasil ditambahkan" })),
    ))
}

pub async fn admin_edit_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<AdminEditUserReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let oid = parse_object_id(&body.id, "ID user")?;
    let mut set_doc = bson::Document::new();
    if let Some(v) = body.nama { set_doc.insert("nama", v); }
    if let Some(v) = body.departement { set_doc.insert("departement", v); }
    if let Some(v) = body.jobs { set_doc.insert("jobs", canonical_job(&v).to_string()); }
    if let Some(v) = body.nik { set_doc.insert("nik", v); }
    if let Some(v) = body.no_hp { set_doc.insert("no_hp", v); }
    if let Some(v) = body.alamat { set_doc.insert("alamat", v); }
    if let Some(v) = body.asal_sekolah { set_doc.insert("asal_sekolah", v); }
    if let Some(v) = body.mulai_kerja { set_doc.insert("mulai_kerja", v); }
    if let Some(v) = body.akhir_kerja { set_doc.insert("akhir_kerja", v); }
    if let Some(v) = body.waktu_awal_kerja { set_doc.insert("waktu_awal_kerja", v); }
    if let Some(v) = body.waktu_akhir_kerja { set_doc.insert("waktu_akhir_kerja", v); }

    state.services.users.update_fields(oid, set_doc).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Data user berhasil diperbarui" })),
    ))
}

pub async fn admin_delete_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let oid = parse_object_id(&id, "ID user")?;
    state.services.users.delete_by_id(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "User berhasil dihapus" })),
    ))
}

pub async fn export_csv(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let csv = state.services.export_csv().await?;
    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"data_karyawan_magang.csv\"",
            ),
        ],
        csv,
    ))
}
