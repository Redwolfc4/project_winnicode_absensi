use async_trait::async_trait;
use bson::{doc, oid::ObjectId, Bson, Document};
use futures_util::TryStreamExt;
use mongodb::Database;

use crate::{
    domain::{
        models::{AbsenDoc, FaqDoc, TaskDoc, UserDoc},
        repositories::{
            AttendanceRepository, SupportRepository, TaskRepository, UserRepository,
        },
    },
    error::AppError,
};

#[derive(Clone)]
pub struct MongoUserRepo {
    db: Database,
}

impl MongoUserRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> mongodb::Collection<UserDoc> {
        self.db.collection("users")
    }
}

#[async_trait]
impl UserRepository for MongoUserRepo {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<UserDoc>, AppError> {
        Ok(self.col().find_one(doc! { "_id": id }).await?)
    }

    async fn find_by_email(&self, email: &str) -> Result<Option<UserDoc>, AppError> {
        Ok(self.col().find_one(doc! { "email": email }).await?)
    }

    async fn find_by_email_and_jobs(
        &self,
        email: &str,
        jobs: &str,
    ) -> Result<Option<UserDoc>, AppError> {
        Ok(self
            .col()
            .find_one(doc! { "email": email, "jobs": jobs })
            .await?)
    }

    async fn find_default_admin(&self) -> Result<Option<UserDoc>, AppError> {
        Ok(self
            .col()
            .find_one(doc! { "jobs": "Admin", "departement": "Superuser", "role": 1 })
            .await?)
    }

    async fn list_karyawan_magang(&self) -> Result<Vec<UserDoc>, AppError> {
        let cursor = self
            .col()
            .find(doc! { "jobs": { "$in": ["Magang", "Karyawan"] } })
            .sort(doc! { "_id": -1 })
            .await?;
        Ok(cursor.try_collect().await?)
    }

    async fn list_admins(&self) -> Result<Vec<UserDoc>, AppError> {
        let cursor = self
            .col()
            .find(doc! { "jobs": { "$in": ["Admin", "Sub Admin"] } })
            .sort(doc! { "_id": -1 })
            .await?;
        Ok(cursor.try_collect().await?)
    }

    async fn list_by_role(&self, role: i32) -> Result<Vec<UserDoc>, AppError> {
        let cursor = self.col().find(doc! { "role": role }).await?;
        Ok(cursor.try_collect().await?)
    }

    async fn list_all(&self) -> Result<Vec<UserDoc>, AppError> {
        let cursor = self.col().find(doc! {}).await?;
        Ok(cursor.try_collect().await?)
    }

    async fn insert(&self, user: UserDoc) -> Result<Option<ObjectId>, AppError> {
        let res = self.col().insert_one(user).await?;
        Ok(res.inserted_id.as_object_id())
    }

    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError> {
        self.col()
            .update_one(doc! { "_id": id }, doc! { "$set": fields })
            .await?;
        Ok(())
    }

    async fn update_password_by_email(
        &self,
        email: &str,
        password_hash: &str,
    ) -> Result<(), AppError> {
        self.col()
            .update_one(
                doc! { "email": email },
                doc! { "$set": { "password": password_hash } },
            )
            .await?;
        Ok(())
    }

    async fn inc_absen(&self, id: ObjectId, field: &str) -> Result<(), AppError> {
        self.col()
            .update_one(doc! { "_id": id }, doc! { "$inc": { field: 1 } })
            .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        self.col().delete_one(doc! { "_id": id }).await?;
        Ok(())
    }
}

#[derive(Clone)]
pub struct MongoAttendanceRepo {
    db: Database,
}

impl MongoAttendanceRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> mongodb::Collection<AbsenDoc> {
        self.db.collection("absen_magang")
    }
}

#[async_trait]
impl AttendanceRepository for MongoAttendanceRepo {
    async fn find_latest_by_user(&self, user_id: ObjectId) -> Result<Option<AbsenDoc>, AppError> {
        Ok(self
            .col()
            .find_one(doc! { "user_id": user_id })
            .sort(doc! { "_id": -1 })
            .await?)
    }

    async fn list_by_user(&self, user_id: ObjectId) -> Result<Vec<AbsenDoc>, AppError> {
        let cursor = self
            .col()
            .find(doc! { "user_id": user_id })
            .sort(doc! { "_id": -1 })
            .await?;
        Ok(cursor.try_collect().await?)
    }

    async fn list_all(&self) -> Result<Vec<AbsenDoc>, AppError> {
        let cursor = self.col().find(doc! {}).sort(doc! { "_id": -1 }).await?;
        Ok(cursor.try_collect().await?)
    }

    async fn insert(&self, doc: AbsenDoc) -> Result<(), AppError> {
        self.col().insert_one(doc).await?;
        Ok(())
    }

    async fn update_checkout(
        &self,
        id: ObjectId,
        user_id: ObjectId,
        waktu_keluar: &str,
        ket_keluar: Bson,
    ) -> Result<(), AppError> {
        self.col()
            .update_one(
                doc! { "_id": id, "user_id": user_id },
                doc! { "$set": { "waktu_keluar": waktu_keluar, "ket_keluar": ket_keluar } },
            )
            .await?;
        Ok(())
    }

    async fn update_status(&self, id: ObjectId, status_hadir: i32) -> Result<(), AppError> {
        self.col()
            .update_one(
                doc! { "_id": id },
                doc! { "$set": { "status_hadir": status_hadir } },
            )
            .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        self.col().delete_one(doc! { "_id": id }).await?;
        Ok(())
    }
}

#[derive(Clone)]
pub struct MongoTaskRepo {
    db: Database,
}

impl MongoTaskRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> mongodb::Collection<TaskDoc> {
        self.db.collection("tasks")
    }
}

#[async_trait]
impl TaskRepository for MongoTaskRepo {
    async fn list_by_user_or_email(
        &self,
        user_id: ObjectId,
        email: &str,
    ) -> Result<Vec<TaskDoc>, AppError> {
        let cursor = self
            .col()
            .find(doc! { "$or": [ { "user_id": user_id }, { "email": email } ] })
            .sort(doc! { "_id": -1 })
            .await?;
        Ok(cursor.try_collect().await?)
    }

    async fn list_all(&self) -> Result<Vec<TaskDoc>, AppError> {
        let cursor = self.col().find(doc! {}).sort(doc! { "_id": -1 }).await?;
        Ok(cursor.try_collect().await?)
    }

    async fn insert(&self, task: TaskDoc) -> Result<(), AppError> {
        self.col().insert_one(task).await?;
        Ok(())
    }

    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError> {
        self.col()
            .update_one(doc! { "_id": id }, doc! { "$set": fields })
            .await?;
        Ok(())
    }

    async fn submit_progress(
        &self,
        id: ObjectId,
        progress_link: &str,
        progress_note: &str,
    ) -> Result<(), AppError> {
        self.col()
            .update_one(
                doc! { "_id": id },
                doc! { "$set": {
                    "progress_link": progress_link,
                    "progress_note": progress_note,
                    "status": "Submitted"
                }},
            )
            .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        self.col().delete_one(doc! { "_id": id }).await?;
        Ok(())
    }
}

#[derive(Clone)]
pub struct MongoSupportRepo {
    db: Database,
}

impl MongoSupportRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> mongodb::Collection<FaqDoc> {
        self.db.collection("faq")
    }
}

#[async_trait]
impl SupportRepository for MongoSupportRepo {
    async fn insert(&self, faq: FaqDoc) -> Result<(), AppError> {
        self.col().insert_one(faq).await?;
        Ok(())
    }

    async fn list_all(&self) -> Result<Vec<FaqDoc>, AppError> {
        let cursor = self.col().find(doc! {}).sort(doc! { "_id": -1 }).await?;
        Ok(cursor.try_collect().await?)
    }

    async fn update_status(&self, id: ObjectId, status: &str) -> Result<(), AppError> {
        self.col()
            .update_one(doc! { "_id": id }, doc! { "$set": { "status": status } })
            .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        self.col().delete_one(doc! { "_id": id }).await?;
        Ok(())
    }
}

