//! Decorator cache Redis untuk repository. Pembacaan di-cache; SETIAP create/update/delete
//! menaikkan versi grup datanya (lihat `services::cache`), sehingga cache tidak pernah basi.
//!
//! Sengaja tidak men-cache users (memuat hash password) dan absensi (kolom `Bson` bertipe
//! campuran); keduanya selalu dibaca langsung dari PostgreSQL.

use std::sync::Arc;

use async_trait::async_trait;
use bson::{oid::ObjectId, Document};

use crate::{
    domain::{
        models::{FaqDoc, TaskDoc},
        paging::{Page, PageQuery},
        repositories::{SupportRepository, TaskRepository},
    },
    error::AppError,
    services::cache::Cache,
};

const TASKS: &str = "tasks";
const FAQ: &str = "faq";

pub struct CachedTaskRepo {
    inner: Arc<dyn TaskRepository>,
    cache: Cache,
}

impl CachedTaskRepo {
    pub fn new(inner: Arc<dyn TaskRepository>, cache: Cache) -> Self {
        Self { inner, cache }
    }
}

#[async_trait]
impl TaskRepository for CachedTaskRepo {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<TaskDoc>, AppError> {
        self.cache
            .cached(TASKS, &format!("id:{}", id.to_hex()), || self.inner.find_by_id(id))
            .await
    }

    async fn search(
        &self,
        query: &PageQuery,
        only_for: Option<(ObjectId, String)>,
    ) -> Result<Page<TaskDoc>, AppError> {
        let scope = only_for.as_ref().map_or(String::new(), |(id, email)| format!("{}:{email}", id.to_hex()));
        self.cache
            .cached(TASKS, &format!("search:{scope}:{}", query.cache_key()), || {
                self.inner.search(query, only_for.clone())
            })
            .await
    }

    async fn insert(&self, task: TaskDoc) -> Result<(), AppError> {
        self.inner.insert(task).await?;
        self.cache.bump(TASKS).await;
        Ok(())
    }

    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError> {
        self.inner.update_fields(id, fields).await?;
        self.cache.bump(TASKS).await;
        Ok(())
    }

    async fn submit_progress(
        &self,
        id: ObjectId,
        progress_link: &str,
        progress_note: &str,
    ) -> Result<(), AppError> {
        self.inner.submit_progress(id, progress_link, progress_note).await?;
        self.cache.bump(TASKS).await;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        self.inner.delete_by_id(id).await?;
        self.cache.bump(TASKS).await;
        Ok(())
    }

    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<TaskDoc>, AppError> {
        self.inner.find_by_ids(ids).await
    }

    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError> {
        let deleted = self.inner.delete_by_ids(ids).await?;
        self.cache.bump(TASKS).await;
        Ok(deleted)
    }
}

pub struct CachedSupportRepo {
    inner: Arc<dyn SupportRepository>,
    cache: Cache,
}

impl CachedSupportRepo {
    pub fn new(inner: Arc<dyn SupportRepository>, cache: Cache) -> Self {
        Self { inner, cache }
    }
}

#[async_trait]
impl SupportRepository for CachedSupportRepo {
    async fn insert(&self, faq: FaqDoc) -> Result<(), AppError> {
        self.inner.insert(faq).await?;
        self.cache.bump(FAQ).await;
        Ok(())
    }

    async fn search(&self, query: &PageQuery) -> Result<Page<FaqDoc>, AppError> {
        self.cache
            .cached(FAQ, &format!("search:{}", query.cache_key()), || self.inner.search(query))
            .await
    }

    async fn update_status(&self, id: ObjectId, status: &str) -> Result<(), AppError> {
        self.inner.update_status(id, status).await?;
        self.cache.bump(FAQ).await;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        self.inner.delete_by_id(id).await?;
        self.cache.bump(FAQ).await;
        Ok(())
    }

    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<FaqDoc>, AppError> {
        self.inner.find_by_ids(ids).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// ObjectId harus selamat dari bolak-balik JSON, karena itulah format entri cache.
    #[test]
    fn task_survives_json_round_trip_through_cache_format() {
        let task = TaskDoc {
            id: Some(ObjectId::new()),
            user_id: Some(ObjectId::new()),
            email: "a@b.c".into(),
            task_name: "Laporan".into(),
            description_task: String::new(),
            link_input: String::new(),
            deadline: "20 december 2026".into(),
            status: "Open".into(),
            jobs: "Magang".into(),
            departement: "IT".into(),
            progress_link: String::new(),
            progress_note: String::new(),
        };
        let json = serde_json::to_string(&vec![task.clone()]).unwrap();
        let back: Vec<TaskDoc> = serde_json::from_str(&json).unwrap();
        assert_eq!(back[0].id, task.id);
        assert_eq!(back[0].user_id, task.user_id);
        assert_eq!(back[0].task_name, "Laporan");
    }
}
