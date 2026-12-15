use bson::{doc, oid::ObjectId};
use futures_util::TryStreamExt;
use mongodb::{Collection, Database, IndexModel};

use crate::{domain::models::NotificationDoc, error::AppError};

/// Penyimpanan notifikasi (koleksi `notifications`).
#[derive(Clone)]
pub struct NotificationRepo {
    db: Database,
}

impl NotificationRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> Collection<NotificationDoc> {
        self.db.collection("notifications")
    }

    pub async fn ensure_indexes(&self) -> Result<(), AppError> {
        let index = IndexModel::builder().keys(doc! { "user_id": 1, "_id": -1 }).build();
        self.col().create_index(index).await?;
        Ok(())
    }

    pub async fn insert(&self, notif: NotificationDoc) -> Result<ObjectId, AppError> {
        let res = self.col().insert_one(notif).await?;
        res.inserted_id
            .as_object_id()
            .ok_or_else(|| AppError::internal("id notifikasi tidak valid"))
    }

    /// 50 notifikasi terbaru milik user.
    pub async fn list_for_user(&self, user_id: ObjectId) -> Result<Vec<NotificationDoc>, AppError> {
        let cursor = self
            .col()
            .find(doc! { "user_id": user_id })
            .sort(doc! { "_id": -1 })
            .limit(50)
            .await?;
        Ok(cursor.try_collect().await?)
    }

    pub async fn unread_count(&self, user_id: ObjectId) -> Result<u64, AppError> {
        Ok(self
            .col()
            .count_documents(doc! { "user_id": user_id, "read": false })
            .await?)
    }

    /// `false` bila notifikasi tidak ada atau bukan milik user ini.
    pub async fn mark_read(&self, user_id: ObjectId, id: ObjectId) -> Result<bool, AppError> {
        let res = self
            .col()
            .update_one(
                doc! { "_id": id, "user_id": user_id },
                doc! { "$set": { "read": true } },
            )
            .await?;
        Ok(res.matched_count > 0)
    }

    pub async fn mark_all_read(&self, user_id: ObjectId) -> Result<(), AppError> {
        self.col()
            .update_many(
                doc! { "user_id": user_id, "read": false },
                doc! { "$set": { "read": true } },
            )
            .await?;
        Ok(())
    }
}
