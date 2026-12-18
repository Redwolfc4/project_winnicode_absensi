use crate::absensi_core::{hash_password, validate_password_policy};
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Multipart, Path, Query, State,
    },
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;

use crate::{
    data::constants::{DEFAULT_AVATAR_URL, DEFAULT_WORK_END, DEFAULT_WORK_START},
    domain::{
        models::{AbsenCounts, UserDoc},
        paging::PageQuery,
    },
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::{language::canonical_job, rbac as svc},
    AppState,
};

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

pub async fn get_departments(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let items = state.services.users.list_departments().await?;
    Ok((StatusCode::OK, Json(json!({ "result": "success", "items": items }))))
}

pub async fn get_stats(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<HashMap<String, String>>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    Ok((StatusCode::OK, Json(state.services.dashboard_stats(&params).await?)))
}

/// WebSocket statistik dashboard. Tanpa pub/sub: tiap koneksi mengecek database berkala dan hanya
/// mengirim bila hasilnya berubah; klien juga bisa mengirim "refresh" untuk meminta saat itu juga.
pub async fn stats_socket(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<HashMap<String, String>>,
    ws: WebSocketUpgrade,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    Ok(ws.on_upgrade(move |socket| push_stats(socket, state, params)))
}

const STATS_POLL: std::time::Duration = std::time::Duration::from_secs(5);
/// Token akses bisa kedaluwarsa/dicabut; koneksi ditutup berkala supaya klien tersambung ulang
/// dan diautentikasi lagi.
const STATS_MAX_LIFETIME: std::time::Duration = std::time::Duration::from_secs(600);

async fn push_stats(mut socket: WebSocket, state: AppState, params: std::collections::HashMap<String, String>) {
    let deadline = tokio::time::Instant::now() + STATS_MAX_LIFETIME;
    let mut tick = tokio::time::interval(STATS_POLL);
    let mut last = String::new();
    let mut force = true;
    loop {
        tokio::select! {
            _ = tokio::time::sleep_until(deadline) => break,
            _ = tick.tick() => {}
            msg = socket.recv() => match msg {
                Some(Ok(Message::Text(t))) if t.as_str() == "refresh" => force = true,
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                _ => continue,
            },
        }
        let Ok(stats) = state.services.dashboard_stats(&params).await else { continue };
        let payload = stats.to_string();
        if force || payload != last {
            if socket.send(Message::Text(payload.clone().into())).await.is_err() {
                break;
            }
            last = payload;
            force = false;
        }
    }
}

pub async fn get_dashboard(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(params): Query<HashMap<String, String>>,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let query = PageQuery::from_params(&params, &["jobs", "department", "start", "end"]);
    let include_admins = params.get("scope").is_some_and(|s| s == "all");
    let payload = state.services.get_dashboard(oid, &query, include_admins).await?;
    Ok((StatusCode::OK, Json(payload)))
}

pub async fn post_absen(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    AuthUser(claims.clone()).require_permission(&state, "absensi.write").await?;
    let mut user_id_field: Option<String> = None;
    let mut status_hadir: Option<serde_json::Value> = None;
    let mut action = String::new();
    let mut evidence = crate::services::attendance::AbsenEvidence::default();

    while let Ok(Some(field)) = multipart.next_field().await {
        let bad_field = |e| AppError::bad_request(format!("Field tidak valid: {e}"));
        match field.name() {
            Some("user_id") => {
                user_id_field = Some(field.text().await.map_err(bad_field)?);
            }
            Some("status_hadir") => {
                let text = field.text().await.map_err(bad_field)?;
                status_hadir = Some(
                    serde_json::from_str(&text).unwrap_or(serde_json::Value::String(text)),
                );
            }
            Some("action") => {
                action = field.text().await.map_err(bad_field)?;
            }
            Some("catatan_keluar") => {
                evidence.note = field.text().await.map_err(bad_field)?;
            }
            Some("latitude") => {
                evidence.latitude = field
                    .text()
                    .await
                    .ok()
                    .and_then(|v| v.trim().parse().ok());
            }
            Some("longitude") => {
                evidence.longitude = field
                    .text()
                    .await
                    .ok()
                    .and_then(|v| v.trim().parse().ok());
            }
            Some("accuracy_m") => {
                evidence.accuracy_m = field
                    .text()
                    .await
                    .ok()
                    .and_then(|v| v.trim().parse().ok());
            }
            Some("descriptor") => {
                let text = field.text().await.map_err(bad_field)?;
                evidence.descriptor = serde_json::from_str::<Vec<f64>>(&text).ok();
            }
            Some("photo") => {
                evidence.photo_bytes = Some(
                    field
                        .bytes()
                        .await
                        .map_err(bad_field)?
                        .to_vec(),
                );
            }
            _ => {}
        }
    }

    let status_hadir =
        status_hadir.unwrap_or_else(|| serde_json::Value::String("1".to_string()));
    // Only admins may record attendance for someone else; everyone else is pinned to their own id.
    let target_id_str = match user_id_field {
        Some(id) if claims.role == 1 || claims.role == 2 => id,
        _ => claims.user_id.clone(),
    };
    let oid = parse_object_id(&target_id_str, "user_id")?;
    let payload = state
        .services
        .record_absen(oid, &status_hadir, &action, evidence)
        .await?;
    Ok((StatusCode::OK, Json(payload)))
}

/// Role yang ditetapkan dari `jobs`.
fn role_for_jobs(jobs: &str) -> i32 {
    match jobs {
        "Admin" => 1,
        "Sub Admin" => 2,
        _ => 3,
    }
}

/// Mencegah superuser terakhir diturunkan atau dihapus (kalau tidak, sistem terkunci).
async fn ensure_superuser_remains(state: &AppState) -> Result<(), AppError> {
    if state.services.users.list_by_role(1).await?.len() <= 1 {
        return Err(AppError::forbidden(
            "Superuser terakhir tidak bisa diturunkan atau dihapus",
        ));
    }
    Ok(())
}

pub async fn admin_add_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<AdminAddUserReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    auth.require_permission(&state, "users.manage").await?;
    validate_password_policy(&body.password)
        .map_err(|e| AppError::bad_request(e.to_string()))?;
    let jobs = canonical_job(&body.jobs).to_string();
    let role = role_for_jobs(&jobs);
    if role < auth.0.role || (role < 3 && auth.0.role != 1) {
        return Err(AppError::forbidden(
            "Anda tidak bisa membuat akun dengan role lebih tinggi dari role Anda",
        ));
    }
    let email_lower = body.email.trim().to_lowercase();
    if state.services.users.find_by_email(&email_lower).await?.is_some() {
        return Err(AppError::bad_request("Email sudah terdaftar"));
    }
    let mut new_user = UserDoc {
        id: None,
        nama: body.nama.trim().to_string(),
        email: email_lower,
        password: hash_password(&body.password),
        departement: body.departement.trim().to_string(),
        jobs,
        role,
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
        role_id: None,
        department_id: None,
        face_embedding: Vec::new(),
        face_enrolled_at: None,
    };
    svc::assign_new_user(&state.rbac, &mut new_user).await?;
    state.services.users.insert(new_user).await?;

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
    auth.require_permission(&state, "users.manage").await?;
    let oid = parse_object_id(&body.id, "ID user")?;
    let target = state
        .services
        .users
        .find_by_id(oid)
        .await?
        .ok_or_else(|| AppError::bad_request("User tidak ditemukan"))?;
    // Akun target dan role hasil edit tidak boleh melampaui role pemanggil.
    if target.role < auth.0.role {
        return Err(AppError::forbidden(
            "Anda tidak bisa mengubah akun dengan role lebih tinggi",
        ));
    }
    let new_role = match body.jobs.as_deref() {
        Some(j) => role_for_jobs(canonical_job(j)),
        None => target.role,
    };
    if new_role < auth.0.role || (new_role < 3 && auth.0.role != 1) {
        return Err(AppError::forbidden(
            "Anda tidak bisa menaikkan akun ke role lebih tinggi",
        ));
    }
    if target.role == 1 && new_role != 1 {
        ensure_superuser_remains(&state).await?;
    }
    let mut set_doc = bson::Document::new();
    if new_role != target.role {
        // Role ikut jobs; tanpa ini akun tampil sebagai admin tetapi tidak punya hak admin.
        set_doc.insert("role", new_role);
    }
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

    // Sinkronkan role RBAC: jobs/departement berubah harus diikuti role_id/department_id,
    // kalau tidak permission akun tetap dari departemen lama.
    let mut mutated = target.clone();
    mutated.role = new_role;
    mutated.departement = set_doc
        .get_str("departement")
        .unwrap_or(&target.departement)
        .to_string();
    mutated.jobs = set_doc.get_str("jobs").unwrap_or(&target.jobs).to_string();
    svc::sync_user_rbac(&state.rbac, &mut mutated).await?;
    if let Some(v) = mutated.role_id {
        set_doc.insert("role_id", v.to_hex());
    }
    if let Some(v) = mutated.department_id {
        set_doc.insert("department_id", v.to_hex());
    }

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
    auth.require_permission(&state, "users.manage").await?;
    let oid = parse_object_id(&id, "ID user")?;
    if parse_object_id(&auth.0.user_id, "User ID")? == oid {
        return Err(AppError::forbidden("Tidak bisa menghapus akun sendiri"));
    }
    let target = state
        .services
        .users
        .find_by_id(oid)
        .await?
        .ok_or_else(|| AppError::bad_request("User tidak ditemukan"))?;
    if target.role < auth.0.role {
        return Err(AppError::forbidden(
            "Anda tidak bisa menghapus akun dengan role lebih tinggi",
        ));
    }
    if target.role == 1 {
        ensure_superuser_remains(&state).await?;
    }
    state.services.users.delete_by_id(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "User berhasil dihapus" })),
    ))
}

pub async fn export_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<HashMap<String, String>>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    auth.require_permission(&state, "export.csv").await?;
    let format = params
        .get("format")
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_else(|| "csv".to_string());
    let ids = crate::services::export::parse_export_ids(params.get("ids"))?;
    let query = crate::domain::paging::PageQuery::from_params(
        &params,
        &["jobs", "department", "start", "end"],
    );
    let include_admins = params.get("scope").is_some_and(|s| s == "all");
    let table = state
        .services
        .export_user_table(auth.0.role, include_admins, &query, ids)
        .await?;
    crate::services::export::export_response(&table, &format, "data_karyawan_magang")
}

#[derive(Debug, Deserialize)]
pub struct BulkDeleteReq {
    pub ids: Vec<String>,
}

pub async fn bulk_delete_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<BulkDeleteReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let requested = crate::services::export::parse_bulk_ids(&body.ids)?;
    let caller_id = parse_object_id(&auth.0.user_id, "User ID")?;
    let targets = state.services.users.find_by_ids(&requested).await?;
    let mut eligible: Vec<bson::oid::ObjectId> = Vec::new();
    let mut super_eligible: Vec<bson::oid::ObjectId> = Vec::new();
    for target in &targets {
        let Some(tid) = target.id else { continue };
        if tid == caller_id || target.role < auth.0.role {
            continue;
        }
        if target.role == 1 {
            super_eligible.push(tid);
        } else {
            eligible.push(tid);
        }
    }
    if !super_eligible.is_empty() {
        let total_super = state.services.users.list_by_role(1).await?.len();
        let deletable = total_super.saturating_sub(1).min(super_eligible.len());
        eligible.extend(super_eligible.into_iter().take(deletable));
    }
    let deleted = state.services.users.delete_by_ids(&eligible).await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "msg": format!("{deleted} pengguna dihapus"),
            "deleted": deleted,
            "requested": requested.len(),
        })),
    ))
}
