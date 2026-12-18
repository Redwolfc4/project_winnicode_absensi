use std::{collections::HashMap, net::SocketAddr};

use axum::{
    extract::{ConnectInfo, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::{
    domain::paging::PageQuery,
    error::AppError,
    http::{
        auth::{parse_object_id, AuthUser},
        client_ip::client_ip,
    },
    services::ratelimit::ASK_PER_IP,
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
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<AskReq>,
) -> Result<impl IntoResponse, AppError> {
    // Endpoint publik: kuota per IP agar tidak membanjiri tiket bantuan.
    let ip = client_ip(&headers, peer, state.config.trust_proxy);
    state
        .services
        .limiter
        .hit(&format!("ask-ip:{ip}"), ASK_PER_IP)
        .await?;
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
    Query(params): Query<HashMap<String, String>>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    let query = PageQuery::from_params(&params, &["status"]);
    let page = state.services.support.search(&query).await?;
    let items: Vec<_> = page
        .items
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
        Json(json!({
            "result": "success", "items": items,
            "total": page.total, "page": query.page, "per_page": query.per_page
        })),
    ))
}

pub async fn export_support_tickets(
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
    let query = PageQuery::from_params(&params, &["status"]);
    let table = state.services.export_support_table(&query, ids).await?;
    crate::services::export::export_response(&table, &format, "riwayat_bantuan")
}

pub async fn update_support_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<UpdateStatusSupportReq>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_admin()?;
    auth.require_permission(&state, "bantuan.manage").await?;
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
