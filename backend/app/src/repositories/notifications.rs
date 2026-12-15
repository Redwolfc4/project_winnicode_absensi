use bson::oid::ObjectId;
use sqlx::{postgres::PgRow, PgPool, Row};

use crate::{
    domain::models::NotificationDoc,
    error::AppError,
    repositories::postgres::parse_id,
};

/// Penyimpanan notifikasi (tabel `notifications`).
#[derive(Clone)]
pub struct NotificationRepo {
    pool: PgPool,
}

fn from_row(r: &PgRow) -> Result<NotificationDoc, AppError> {
    Ok(NotificationDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        user_id: parse_id(&r.try_get::<String, _>("user_id")?)?,
        title: r.try_get("title")?,
        body: r.try_get("body")?,
        read: r.try_get("read")?,
        created_at: bson::DateTime::from_chrono(r.try_get::<chrono::DateTime<chrono::Utc>, _>("created_at")?),
    })
}

impl NotificationRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn insert(&self, notif: NotificationDoc) -> Result<ObjectId, AppError> {
        let id = notif.id.unwrap_or_else(ObjectId::new);
        sqlx::query(
            "INSERT INTO notifications (id, user_id, title, body, read, created_at) \
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(id.to_hex())
        .bind(notif.user_id.to_hex())
        .bind(&notif.title)
        .bind(&notif.body)
        .bind(notif.read)
        .bind(notif.created_at.to_chrono())
        .execute(&self.pool)
        .await?;
        Ok(id)
    }

    /// 50 notifikasi terbaru milik user.
    pub async fn list_for_user(&self, user_id: ObjectId) -> Result<Vec<NotificationDoc>, AppError> {
        let rows = sqlx::query(
            "SELECT id, user_id, title, body, read, created_at FROM notifications \
             WHERE user_id = $1 ORDER BY id DESC LIMIT 50",
        )
        .bind(user_id.to_hex())
        .fetch_all(&self.pool)
        .await?;
        rows.iter().map(from_row).collect()
    }

    pub async fn unread_count(&self, user_id: ObjectId) -> Result<u64, AppError> {
        let count: i64 =
            sqlx::query_scalar("SELECT count(*) FROM notifications WHERE user_id = $1 AND read = FALSE")
                .bind(user_id.to_hex())
                .fetch_one(&self.pool)
                .await?;
        Ok(count as u64)
    }

    /// `false` bila notifikasi tidak ada atau bukan milik user ini.
    pub async fn mark_read(&self, user_id: ObjectId, id: ObjectId) -> Result<bool, AppError> {
        let res = sqlx::query("UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2")
            .bind(id.to_hex())
            .bind(user_id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn mark_all_read(&self, user_id: ObjectId) -> Result<(), AppError> {
        sqlx::query("UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE")
            .bind(user_id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}
