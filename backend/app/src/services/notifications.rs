//! Notifikasi: API mendorong job ke antrean Redis (LPUSH), worker menyimpan ke Mongo
//! lalu mem-publish ke channel per user (Redis pub/sub). Subscriber = stream SSE milik user.

use std::time::Duration;

use bson::{oid::ObjectId, DateTime};
use redis::{aio::ConnectionManager, AsyncCommands};
use serde::{Deserialize, Serialize};

use crate::{domain::models::NotificationDoc, error::AppError, repositories::notifications::NotificationRepo};

/// Antrean job (LPUSH dari API, BRPOP dari worker).
pub const QUEUE: &str = "queue:notifications";

/// Channel pub/sub per user. Subscriber mendaftar dengan men-subscribe channel ini saat membuka stream.
pub fn channel_for(user_id: &ObjectId) -> String {
    format!("notif:user:{user_id}")
}

/// Bentuk notifikasi yang dikirim ke klien (JSON), dipakai list maupun stream.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
pub struct NotificationView {
    pub id: String,
    pub title: String,
    pub body: String,
    pub read: bool,
    pub created_at: String,
}

impl NotificationView {
    pub fn from_doc(doc: &NotificationDoc) -> Self {
        Self {
            id: doc.id.map(|id| id.to_hex()).unwrap_or_default(),
            title: doc.title.clone(),
            body: doc.body.clone(),
            read: doc.read,
            created_at: doc.created_at.to_chrono().to_rfc3339(),
        }
    }
}

/// Job yang masuk antrean.
#[derive(Debug, Serialize, Deserialize)]
pub struct NotifyJob {
    pub user_id: String,
    pub title: String,
    pub body: String,
}

pub async fn enqueue(redis: &mut ConnectionManager, job: &NotifyJob) -> Result<(), AppError> {
    let payload = serde_json::to_string(job).map_err(AppError::internal)?;
    redis
        .lpush::<_, _, ()>(QUEUE, payload)
        .await
        .map_err(AppError::internal)
}

/// Worker jalan selamanya; bila koneksi Redis putus, coba lagi setelah jeda.
pub async fn run_worker(repo: NotificationRepo, redis_url: String) {
    loop {
        if let Err(err) = worker_loop(&repo, &redis_url).await {
            tracing::warn!(error = %err, "worker notifikasi terputus, mencoba lagi");
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
    }
}

async fn worker_loop(repo: &NotificationRepo, redis_url: &str) -> redis::RedisResult<()> {
    let client = redis::Client::open(redis_url)?;
    // Koneksi khusus untuk BRPOP yang memblokir (tanpa response timeout), terpisah dari publisher.
    let config = redis::AsyncConnectionConfig::new().set_response_timeout(None);
    let mut consumer = client.get_multiplexed_async_connection_with_config(&config).await?;
    let mut publisher = ConnectionManager::new(client).await?;
    loop {
        // shortcut: job hilang bila worker crash setelah BRPOP, pakai Redis Streams bila perlu reliable.
        let popped: Option<[String; 2]> = consumer.brpop(QUEUE, 5.0).await?;
        if let Some([_, raw]) = popped {
            if let Err(err) = handle_job(repo, &mut publisher, &raw).await {
                tracing::warn!(error = %err, "job notifikasi dibuang");
            }
        }
    }
}

async fn handle_job(
    repo: &NotificationRepo,
    publisher: &mut ConnectionManager,
    raw: &str,
) -> Result<(), String> {
    let job: NotifyJob = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let user_id = ObjectId::parse_str(&job.user_id).map_err(|e| e.to_string())?;
    let mut doc = NotificationDoc {
        id: None,
        user_id,
        title: job.title,
        body: job.body,
        read: false,
        created_at: DateTime::now(),
    };
    doc.id = Some(repo.insert(doc.clone()).await.map_err(|e| e.to_string())?);
    let payload = serde_json::to_string(&NotificationView::from_doc(&doc)).map_err(|e| e.to_string())?;
    publisher
        .publish::<_, _, ()>(channel_for(&user_id), payload)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channel_is_scoped_per_user() {
        let id = ObjectId::parse_str("65a1b2c3d4e5f60718293a4b").unwrap();
        assert_eq!(channel_for(&id), "notif:user:65a1b2c3d4e5f60718293a4b");
    }

    #[test]
    fn job_round_trips_through_queue_format() {
        let job = NotifyJob {
            user_id: "65a1b2c3d4e5f60718293a4b".into(),
            title: "Judul".into(),
            body: "Isi".into(),
        };
        let back: NotifyJob = serde_json::from_str(&serde_json::to_string(&job).unwrap()).unwrap();
        assert_eq!(back.user_id, job.user_id);
        assert_eq!(back.title, "Judul");
    }
}
