use async_trait::async_trait;
use bson::{oid::ObjectId, Bson, Document};

use crate::{
    domain::models::{AbsenDoc, FaqDoc, ResetDoc, SessionDoc, TaskDoc, UserDoc},
    error::AppError,
};

#[async_trait]
pub trait UserRepository: Send + Sync {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<UserDoc>, AppError>;
    async fn find_by_email(&self, email: &str) -> Result<Option<UserDoc>, AppError>;
    async fn find_by_email_and_jobs(
        &self,
        email: &str,
        jobs: &str,
    ) -> Result<Option<UserDoc>, AppError>;
    async fn find_default_admin(&self) -> Result<Option<UserDoc>, AppError>;
    async fn list_karyawan_magang(&self) -> Result<Vec<UserDoc>, AppError>;
    async fn list_admins(&self) -> Result<Vec<UserDoc>, AppError>;
    async fn list_by_role(&self, role: i32) -> Result<Vec<UserDoc>, AppError>;
    async fn list_all(&self) -> Result<Vec<UserDoc>, AppError>;
    async fn insert(&self, user: UserDoc) -> Result<Option<ObjectId>, AppError>;
    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError>;
    async fn update_password_by_email(
        &self,
        email: &str,
        password_hash: &str,
    ) -> Result<(), AppError>;
    async fn inc_absen(&self, id: ObjectId, field: &str) -> Result<(), AppError>;
    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError>;
}

#[async_trait]
pub trait AttendanceRepository: Send + Sync {
    async fn find_latest_by_user(&self, user_id: ObjectId) -> Result<Option<AbsenDoc>, AppError>;
    async fn list_by_user(&self, user_id: ObjectId) -> Result<Vec<AbsenDoc>, AppError>;
    async fn list_all(&self) -> Result<Vec<AbsenDoc>, AppError>;
    async fn insert(&self, doc: AbsenDoc) -> Result<(), AppError>;
    async fn update_checkout(
        &self,
        id: ObjectId,
        user_id: ObjectId,
        waktu_keluar: &str,
        ket_keluar: Bson,
        extra: Document,
    ) -> Result<(), AppError>;
    async fn update_status(&self, id: ObjectId, status_hadir: i32) -> Result<(), AppError>;
    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError>;
}

#[async_trait]
pub trait TaskRepository: Send + Sync {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<TaskDoc>, AppError>;
    async fn list_by_user_or_email(
        &self,
        user_id: ObjectId,
        email: &str,
    ) -> Result<Vec<TaskDoc>, AppError>;
    async fn list_all(&self) -> Result<Vec<TaskDoc>, AppError>;
    async fn insert(&self, task: TaskDoc) -> Result<(), AppError>;
    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError>;
    async fn submit_progress(
        &self,
        id: ObjectId,
        progress_link: &str,
        progress_note: &str,
    ) -> Result<(), AppError>;
    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError>;
}

#[async_trait]
pub trait SupportRepository: Send + Sync {
    async fn insert(&self, faq: FaqDoc) -> Result<(), AppError>;
    async fn list_all(&self) -> Result<Vec<FaqDoc>, AppError>;
    async fn update_status(&self, id: ObjectId, status: &str) -> Result<(), AppError>;
    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError>;
}


#[async_trait]
pub trait ResetRepository: Send + Sync {
    async fn insert(&self, doc: ResetDoc) -> Result<(), AppError>;
    async fn find_by_jti(&self, jti: &str) -> Result<Option<ResetDoc>, AppError>;
    async fn increment_attempts(&self, jti: &str) -> Result<i32, AppError>;
    /// Menandai token terpakai. Mengembalikan true hanya untuk pemanggil yang benar-benar mengubahnya.
    async fn mark_used(&self, jti: &str) -> Result<bool, AppError>;
}

#[async_trait]
pub trait SessionRepository: Send + Sync {
    async fn insert(&self, doc: SessionDoc) -> Result<(), AppError>;
    async fn find_by_hash(&self, token_hash: &str) -> Result<Option<SessionDoc>, AppError>;
    /// Menandai refresh token terpakai. True hanya untuk pemanggil yang benar-benar mengubahnya.
    async fn mark_used(&self, token_hash: &str) -> Result<bool, AppError>;
    /// Mencabut seluruh keluarga sesi (logout, atau dugaan pencurian token).
    async fn delete_family(&self, family_id: &str) -> Result<(), AppError>;
}
