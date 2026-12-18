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
        notifications::{enqueue, subscribe, NotificationView, NotifyJob},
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

#[derive(Debug, Deserialize)]
pub struct BroadcastReq {
    #[serde(default)]
    pub user_ids: Vec<String>,
    #[serde(default)]
    pub jobs: String,
    #[serde(default)]
    pub department: String,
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

    let conn = state
        .amqp
        .as_ref()
        .ok_or_else(|| AppError::internal("Publish notifikasi membutuhkan AMQP_URL"))?;
    let job = NotifyJob {
        user_id: target.to_hex(),
        title: title.to_string(),
        body: body.body,
    };
    enqueue(conn, &job).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "result": "success", "msg": "Notifikasi masuk antrean" }))))
}

/// Broadcast: kirim ke beberapa user sekaligus (`user_ids`) atau semua peserta
/// sesuai filter `jobs`/`department` (tanpa filter = semua Magang/Karyawan).
pub async fn broadcast(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<BroadcastReq>,
) -> Result<impl IntoResponse, AppError> {
    let caller = parse_object_id(&claims.user_id, "User")?;
    require_permission(state.services.users.as_ref(), &state.rbac, caller, ADMIN_MANAGE).await?;

    let title = body.title.trim();
    if title.is_empty() || title.chars().count() > MAX_TITLE_CHARS {
        return Err(AppError::bad_request("Judul wajib diisi, maksimal 120 karakter"));
    }
    if body.body.chars().count() > MAX_BODY_CHARS {
        return Err(AppError::bad_request("Isi maksimal 1000 karakter"));
    }
    let conn = state
        .amqp
        .as_ref()
        .ok_or_else(|| AppError::internal("Publish notifikasi membutuhkan AMQP_URL"))?;

    let mut targets: Vec<bson::oid::ObjectId> = Vec::new();
    if !body.user_ids.is_empty() {
        for raw in &body.user_ids {
            let id = parse_object_id(raw, "User tujuan")?;
            if state.services.users.find_by_id(id).await?.is_none() {
                return Err(AppError::bad_request("User tujuan tidak ditemukan"));
            }
            if !targets.contains(&id) {
                targets.push(id);
            }
        }
    } else {
        let jobs = crate::services::language::canonical_job(body.jobs.trim()).to_string();
        let dept = body.department.trim();
        for user in state.services.users.list_all().await? {
            let Some(uid) = user.id else { continue };
            if user.role != 3 {
                continue;
            }
            if !body.jobs.trim().is_empty() && user.jobs != jobs {
                continue;
            }
            if !dept.is_empty() && user.departement != dept {
                continue;
            }
            targets.push(uid);
        }
    }
    if targets.is_empty() {
        return Err(AppError::bad_request("Tidak ada user tujuan"));
    }
    if targets.len() > 1000 {
        return Err(AppError::bad_request("User tujuan maksimal 1000"));
    }

    let mut queued = 0usize;
    for target in targets {
        let job = NotifyJob {
            user_id: target.to_hex(),
            title: title.to_string(),
            body: body.body.clone(),
        };
        enqueue(conn, &job).await?;
        queued += 1;
    }
    Ok((
        StatusCode::ACCEPTED,
        Json(json!({ "result": "success", "msg": "Notifikasi broadcast masuk antrean", "queued": queued })),
    ))
}

/// Subscriber: user mendaftar ke routing key miliknya, lalu menerima setiap notifikasi yang dipublish.
pub async fn stream(State(state): State<AppState>, AuthUser(claims): AuthUser) -> Result<impl IntoResponse, AppError> {
    let user_id = parse_object_id(&claims.user_id, "User")?;
    let conn = state
        .amqp
        .as_ref()
        .ok_or_else(|| AppError::internal("Stream notifikasi membutuhkan AMQP_URL"))?;
    let (channel, consumer) = subscribe(conn, &user_id).await?;
    // Channel ikut dipegang stream; saat klien memutus koneksi stream di-drop dan channel ditutup.
    let guard = ChannelGuard(channel);
    let events = consumer.filter_map(move |delivery| {
        let _keep = &guard;
        async move {
            let delivery = delivery.ok()?;
            let data = String::from_utf8_lossy(&delivery.data).into_owned();
            Some(Ok::<_, Infallible>(Event::default().event("notification").data(data)))
        }
    });
    Ok(Sse::new(events).keep_alive(KeepAlive::default()))
}

struct ChannelGuard(lapin::Channel);

impl Drop for ChannelGuard {
    fn drop(&mut self) {
        let ch = self.0.clone();
        tokio::spawn(async move {
            let _ = ch.close(200, "stream selesai".into()).await;
        });
    }
}
