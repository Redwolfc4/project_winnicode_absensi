use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;

use crate::{
    domain::{models::TaskDoc, paging::PageQuery},
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::language::{canonical_job, canonical_task_status},
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct AddTaskReq {
    #[serde(rename = "taskName")]
    pub task_name: String,
    pub description_task: String,
    #[serde(default)]
    pub link_input: String,
    pub deadline: String,
    pub send_to_user: String,
    #[serde(default)]
    pub jobs: String,
    #[serde(default)]
    pub departement: String,
}

#[derive(Debug, Deserialize)]
pub struct EditTaskReq {
    pub id: String,
    pub status: Option<String>,
    pub task_name: Option<String>,
    pub description_task: Option<String>,
    pub deadline: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DeleteTaskReq {
    pub id: String,
}

#[derive(Debug, Deserialize)]
pub struct UserSubmitTaskReq {
    pub id: String,
    pub progress_link: String,
    #[serde(default)]
    pub progress_note: String,
}

pub async fn list_tasks(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(params): Query<HashMap<String, String>>,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let query = PageQuery::from_params(&params, &["status"]);
    let (items, total) = state.services.list_tasks(claims.role, oid, &query).await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success", "items": items,
            "total": total, "page": query.page, "per_page": query.per_page
        })),
    ))
}

pub async fn add_task(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<AddTaskReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    state
        .services
        .add_task(TaskDoc {
            id: None,
            user_id: None,
            email: body.send_to_user.trim().to_lowercase(),
            task_name: body.task_name.trim().to_string(),
            description_task: body.description_task.trim().to_string(),
            link_input: body.link_input.trim().to_string(),
            deadline: body.deadline.trim().to_string(),
            status: "Pending".to_string(),
            jobs: canonical_job(&body.jobs).to_string(),
            departement: body.departement,
            progress_link: String::new(),
            progress_note: String::new(),
        })
        .await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({ "result": "success", "msg": "Tugas berhasil dibuat" })),
    ))
}

pub async fn edit_task(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<EditTaskReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let oid = parse_object_id(&body.id, "ID tugas")?;
    let mut set_doc = bson::Document::new();
    if let Some(v) = body.status { set_doc.insert("status", canonical_task_status(&v).to_string()); }
    if let Some(v) = body.task_name { set_doc.insert("task_name", v); }
    if let Some(v) = body.description_task { set_doc.insert("description_task", v); }
    if let Some(v) = body.deadline { set_doc.insert("deadline", v); }

    state.services.edit_task(oid, set_doc).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Tugas berhasil diperbarui" })),
    ))
}

pub async fn delete_task(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<DeleteTaskReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let oid = parse_object_id(&body.id, "ID tugas")?;
    state.services.tasks.delete_by_id(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Tugas berhasil dihapus" })),
    ))
}

pub async fn user_submit_task(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<UserSubmitTaskReq>,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&body.id, "ID tugas")?;
    let caller_id = parse_object_id(&auth.0.user_id, "User ID")?;
    let task = state
        .services
        .tasks
        .find_by_id(oid)
        .await?
        .ok_or_else(|| AppError::bad_request("Tugas tidak ditemukan"))?;
    let caller_email = state
        .services
        .users
        .find_by_id(caller_id)
        .await?
        .map(|u| u.email)
        .unwrap_or_default();
    let is_owner = task.user_id == Some(caller_id)
        || (task.user_id.is_none() && !caller_email.is_empty() && task.email == caller_email);
    if !is_owner {
        return Err(AppError::forbidden("Anda tidak memiliki akses ke tugas ini"));
    }
    state
        .services
        .tasks
        .submit_progress(oid, body.progress_link.trim(), body.progress_note.trim())
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Progress tugas berhasil dikirim" })),
    ))
}
