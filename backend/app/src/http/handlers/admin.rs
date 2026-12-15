use crate::absensi_core::{hash_password, validate_password_policy};
use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use serde::Deserialize;
use serde_json::json;

use crate::{
    data::constants::DEFAULT_AVATAR_URL,
    domain::models::{AbsenCounts, UserDoc},
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::{language::canonical_job, rbac as svc},
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct CreateAdminReq {
    pub nama: String,
    pub email: String,
    pub password: String,
    #[serde(default = "default_sub_admin")]
    pub jobs: String,
    #[serde(default)]
    pub departement: String,
}

fn default_sub_admin() -> String {
    "Sub Admin".to_string()
}

#[derive(Debug, Deserialize)]
pub struct DeleteAdminReq {
    pub id: String,
}

pub async fn list_admins(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<impl IntoResponse, AppError> {
    auth.require_superuser()?;
    let docs = state.services.users.list_admins().await?;
    let mut list = Vec::with_capacity(docs.len());
    for doc in docs {
        list.push(state.services.to_public_user(doc).await);
    }
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "admins": list })),
    ))
}

pub async fn create_admin(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<CreateAdminReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_superuser()?;
    validate_password_policy(&body.password)
        .map_err(|e| AppError::bad_request(e.to_string()))?;
    let jobs = canonical_job(&body.jobs).to_string();
    let role = if jobs == "Admin" { 1 } else { 2 };
    let mut new_user = UserDoc {
        id: None,
        nama: body.nama.trim().to_string(),
        email: body.email.trim().to_lowercase(),
        password: hash_password(&body.password),
        departement: body.departement.trim().to_string(),
        jobs,
        role,
        photo_profile: DEFAULT_AVATAR_URL.to_string(),
        nik: String::new(),
        no_hp: String::new(),
        alamat: String::new(),
        asal_sekolah: String::new(),
        mulai_kerja: String::new(),
        akhir_kerja: String::new(),
        waktu_awal_kerja: String::new(),
        waktu_akhir_kerja: String::new(),
        absen: AbsenCounts::default(),
        role_id: None,
        department_id: None,
        face_embedding: Vec::new(),
        face_enrolled_at: None,
    };
    svc::assign_new_user(&state.rbac, &mut new_user).await?;
    state.services.create_admin(new_user).await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({ "result": "success", "msg": "Akun admin berhasil dibuat" })),
    ))
}

pub async fn delete_admin(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<DeleteAdminReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_superuser()?;
    let oid = parse_object_id(&body.id, "ID admin")?;
    state.services.users.delete_by_id(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Akun admin berhasil dihapus" })),
    ))
}
