use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::language::attendance_status_code,
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct EditAttendanceReq {
    pub id: String,
    pub status_hadir: Value,
}

#[derive(Debug, Deserialize)]
pub struct DeleteAttendanceReq {
    pub id: String,
}

pub async fn list_attendance(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let items = state.services.list_attendance(claims.role, oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "items": items })),
    ))
}

pub async fn edit_attendance(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<EditAttendanceReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let oid = parse_object_id(&body.id, "ID riwayat")?;
    let status = attendance_status_code(&body.status_hadir).ok_or_else(|| {
        AppError::bad_request(
            "status_hadir harus 1-4 atau Hadir/Telat/Tidak Hadir/Libur (id/en/zh)",
        )
    })?;
    state
        .services
        .attendance
        .update_status(oid, status)
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Riwayat absen berhasil diperbarui" })),
    ))
}

pub async fn delete_attendance(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<DeleteAttendanceReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let oid = parse_object_id(&body.id, "ID riwayat")?;
    state.services.attendance.delete_by_id(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Riwayat absen berhasil dihapus" })),
    ))
}
