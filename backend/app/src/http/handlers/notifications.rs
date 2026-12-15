use std::convert::Infallible;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::{sse::{Event, KeepAlive, Sse}, IntoResponse},
    Json,
};
use futures_util::StreamExt;
use serde::Deserialize;
use serde_json::json;

use crate::{
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::{
        notifications::{channel_for, enqueue, NotificationView, NotifyJob},
        rbac::require_permission,
    },
    AppState,
};

const ADMIN_MANAGE: &str = "admin.manage";
const MAX_TITLE_CHARS: usize = 120;
const MAX_BODY_CHARS: usize = 1000;

#[derive(Debug, Deserialize)]
pub struct PublishReq {
    pub user_id: String,
    pub title: String,
    pub body: String,
}

/// Daftar notifikasi milik user yang login beserta jumlah yang belum dibaca.
pub async fn list(State(state): State<AppState>, AuthUser(claims): AuthUser) -> Result<impl IntoResponse, AppError> {
    let user_id = parse_object_id(&claims.user_id, "User")?;
    let items = state.notifications.list_for_user(user_id).await?;
    let unread = state.notifications.unread_count(user_id).await?;
    let items: Vec<NotificationView> = items.iter().map(NotificationView::from_doc).collect();
    Ok(Json(json!({ "result": "success", "items": items, "unread": unread })))
}

pub async fn mark_read(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    let user_id = parse_object_id(&claims.user_id, "User")?;
    let notif_id = parse_object_id(&id, "Notifikasi")?;
    if !state.notifications.mark_read(user_id, notif_id).await? {
        return Err(AppError::bad_request("Notifikasi tidak ditemukan"));
    }
    Ok(Json(json!({ "result": "success" })))
}

pub async fn mark_all_read(State(state): State<AppState>, AuthUser(claims): AuthUser) -> Result<impl IntoResponse, AppError> {
    let user_id = parse_object_id(&claims.user_id, "User")?;
    state.notifications.mark_all_read(user_id).await?;
    Ok(Json(json!({ "result": "success" })))
}

/// Publisher: mendorong notifikasi ke antrean. Hanya untuk yang punya `admin.manage`.
pub async fn publish(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<PublishReq>,
) -> Result<impl IntoResponse, AppError> {
    let caller = parse_object_id(&claims.user_id, "User")?;
    require_permission(state.services.users.as_ref(), &state.rbac, caller, ADMIN_MANAGE).await?;

    let target = parse_object_id(&body.user_id, "User tujuan")?;
    if state.services.users.find_by_id(target).await?.is_none() {
        return Err(AppError::bad_request("User tujuan tidak ditemukan"));
    }
    let title = body.title.trim();
    if title.is_empty() || title.chars().count() > MAX_TITLE_CHARS {
        return Err(AppError::bad_request("Judul wajib diisi, maksimal 120 karakter"));
    }
    if body.body.chars().count() > MAX_BODY_CHARS {
        return Err(AppError::bad_request("Isi maksimal 1000 karakter"));
    }

    let mut redis = state
        .redis
        .clone()
        .ok_or_else(|| AppError::internal("Publish notifikasi membutuhkan REDIS_URL"))?;
    let job = NotifyJob {
        user_id: target.to_hex(),
        title: title.to_string(),
        body: body.body,
    };
    enqueue(&mut redis, &job).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "result": "success", "msg": "Notifikasi masuk antrean" }))))
}

/// Subscriber: user mendaftar ke channel miliknya, lalu menerima setiap notifikasi yang dipublish.
pub async fn stream(State(state): State<AppState>, AuthUser(claims): AuthUser) -> Result<impl IntoResponse, AppError> {
    let user_id = parse_object_id(&claims.user_id, "User")?;
    if state.redis.is_none() {
        return Err(AppError::internal("Stream notifikasi membutuhkan REDIS_URL"));
    }
    let client = redis::Client::open(state.config.redis_url.as_str()).map_err(AppError::internal)?;
    let mut pubsub = client.get_async_pubsub().await.map_err(AppError::internal)?;
    pubsub
        .subscribe(channel_for(&user_id))
        .await
        .map_err(AppError::internal)?;
    let events = pubsub.into_on_message().filter_map(|msg| async move {
        let data = msg.get_payload::<String>().ok()?;
        Some(Ok::<_, Infallible>(Event::default().event("notification").data(data)))
    });
    Ok(Sse::new(events).keep_alive(KeepAlive::default()))
}
