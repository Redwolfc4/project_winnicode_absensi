use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use serde::Deserialize;
use serde_json::json;

use crate::{
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct AskReq {
    pub name: String,
    pub email: String,
    pub message: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateStatusSupportReq {
    pub id: String,
    pub status: String,
}

pub async fn ask(
    State(state): State<AppState>,
    Json(body): Json<AskReq>,
) -> Result<impl IntoResponse, AppError> {
    let ticket = state
        .services
        .ask_support(&body.name, &body.email, &body.message)
        .await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({
            "result": "success",
            "no_ticket": ticket,
            "msg": "Pertanyaan/bantuan berhasil dikirim"
        })),
    ))
}

pub async fn list_support_tickets(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let list = state.services.support.list_all().await?;
    let items: Vec<_> = list
        .into_iter()
        .map(|f| {
            json!({
                "id": f.id.map(|o| o.to_hex()),
                "no_ticket": f.no_ticket,
                "name": f.name,
                "email": f.email,
                "message": f.message,
                "status": f.status,
                "created_at": f.created_at,
            })
        })
        .collect();
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "items": items })),
    ))
}

pub async fn update_support_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<UpdateStatusSupportReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_superuser()?;
    let oid = parse_object_id(&body.id, "ID bantuan")?;
    let msg = state
        .services
        .update_support_status(oid, &body.status)
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": msg })),
    ))
}
