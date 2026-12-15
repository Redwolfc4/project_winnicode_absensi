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

/// Benar bila error MongoDB berasal dari pelanggaran indeks unik (kode 11000).
fn is_duplicate_key(err: &mongodb::error::Error) -> bool {
    use mongodb::error::{ErrorKind, WriteFailure};
    matches!(
        &*err.kind,
        ErrorKind::Write(WriteFailure::WriteError(e)) if e.code == 11000
    )
}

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

    /// Indeks unik `email` agar dua akun paralel dengan email sama tidak lolos.
    pub async fn ensure_indexes(&self) -> Result<(), mongodb::error::Error> {
        use mongodb::{options::IndexOptions, IndexModel};
        let unique = IndexModel::builder()
            .keys(doc! { "email": 1 })
            .options(IndexOptions::builder().unique(true).build())
            .build();
        self.col().create_index(unique).await?;
        Ok(())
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
        match self.col().insert_one(user).await {
            Ok(res) => Ok(res.inserted_id.as_object_id()),
            Err(err) if is_duplicate_key(&err) => Err(AppError::bad_request("Email sudah terdaftar")),
            Err(err) => Err(err.into()),
        }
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

    /// Satu catatan per user per hari. Dua permintaan "Masuk" paralel tidak bisa sama-sama tersimpan.
    pub async fn ensure_indexes(&self) -> Result<(), mongodb::error::Error> {
        use mongodb::{options::IndexOptions, IndexModel};
        let unique = IndexModel::builder()
            .keys(doc! { "user_id": 1, "tanggal_hadir": 1 })
            .options(IndexOptions::builder().unique(true).build())
            .build();
        self.col().create_index(unique).await?;
        Ok(())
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
        match self.col().insert_one(doc).await {
            Ok(_) => Ok(()),
            Err(err) if is_duplicate_key(&err) => Err(AppError::bad_request(
                "Anda sudah tercatat absen pada hari ini",
            )),
            Err(err) => Err(err.into()),
        }
    }

    async fn update_checkout(
        &self,
        id: ObjectId,
        user_id: ObjectId,
        waktu_keluar: &str,
        ket_keluar: Bson,
        extra: Document,
    ) -> Result<(), AppError> {
        let mut set = doc! { "waktu_keluar": waktu_keluar, "ket_keluar": ket_keluar };
        set.extend(extra);
        self.col()
            .update_one(
                doc! { "_id": id, "user_id": user_id },
                doc! { "$set": set },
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
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<TaskDoc>, AppError> {
        Ok(self.col().find_one(doc! { "_id": id }).await?)
    }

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


/// Penyimpanan catatan reset password (koleksi `password_resets`).
pub struct MongoResetRepo {
    db: Database,
}

impl MongoResetRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> mongodb::Collection<crate::domain::models::ResetDoc> {
        self.db.collection("password_resets")
    }

    /// Indeks unik `jti` dan TTL pada `expires_at` (dokumen kedaluwarsa dihapus otomatis).
    pub async fn ensure_indexes(&self) -> Result<(), mongodb::error::Error> {
        use mongodb::{options::IndexOptions, IndexModel};
        let unique = IndexModel::builder()
            .keys(doc! { "jti": 1 })
            .options(IndexOptions::builder().unique(true).build())
            .build();
        let ttl = IndexModel::builder()
            .keys(doc! { "expires_at": 1 })
            .options(
                IndexOptions::builder()
                    .expire_after(std::time::Duration::from_secs(0))
                    .build(),
            )
            .build();
        self.col().create_index(unique).await?;
        self.col().create_index(ttl).await?;
        Ok(())
    }
}

#[async_trait::async_trait]
impl crate::domain::repositories::ResetRepository for MongoResetRepo {
    async fn insert(&self, doc: crate::domain::models::ResetDoc) -> Result<(), AppError> {
        self.col().insert_one(doc).await?;
        Ok(())
    }

    async fn find_by_jti(
        &self,
        jti: &str,
    ) -> Result<Option<crate::domain::models::ResetDoc>, AppError> {
        Ok(self.col().find_one(doc! { "jti": jti }).await?)
    }

    async fn increment_attempts(&self, jti: &str) -> Result<i32, AppError> {
        use mongodb::options::ReturnDocument;
        let updated = self
            .col()
            .find_one_and_update(doc! { "jti": jti }, doc! { "$inc": { "attempts": 1 } })
            .return_document(ReturnDocument::After)
            .await?;
        Ok(updated.map(|d| d.attempts).unwrap_or(0))
    }

    async fn mark_used(&self, jti: &str) -> Result<bool, AppError> {
        // Hanya satu pemanggil yang bisa mengubah used: false -> true.
        let result = self
            .col()
            .update_one(
                doc! { "jti": jti, "used": false },
                doc! { "$set": { "used": true } },
            )
            .await?;
        Ok(result.modified_count == 1)
    }
}

/// Penyimpanan sesi refresh token (koleksi `sessions`).
pub struct MongoSessionRepo {
    db: Database,
}

impl MongoSessionRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn col(&self) -> mongodb::Collection<crate::domain::models::SessionDoc> {
        self.db.collection("sessions")
    }

    /// Indeks unik hash token, indeks keluarga, dan TTL pada `session_expires_at`.
    pub async fn ensure_indexes(&self) -> Result<(), mongodb::error::Error> {
        use mongodb::{options::IndexOptions, IndexModel};
        let unique = IndexModel::builder()
            .keys(doc! { "token_hash": 1 })
            .options(IndexOptions::builder().unique(true).build())
            .build();
        let family = IndexModel::builder().keys(doc! { "family_id": 1 }).build();
        let ttl = IndexModel::builder()
            .keys(doc! { "session_expires_at": 1 })
            .options(
                IndexOptions::builder()
                    .expire_after(std::time::Duration::from_secs(0))
                    .build(),
            )
            .build();
        self.col().create_index(unique).await?;
        self.col().create_index(family).await?;
        self.col().create_index(ttl).await?;
        Ok(())
    }
}

#[async_trait::async_trait]
impl crate::domain::repositories::SessionRepository for MongoSessionRepo {
    async fn insert(&self, doc: crate::domain::models::SessionDoc) -> Result<(), AppError> {
        self.col().insert_one(doc).await?;
        Ok(())
    }

    async fn find_by_hash(
        &self,
        token_hash: &str,
    ) -> Result<Option<crate::domain::models::SessionDoc>, AppError> {
        Ok(self.col().find_one(doc! { "token_hash": token_hash }).await?)
    }

    async fn mark_used(&self, token_hash: &str) -> Result<bool, AppError> {
        let result = self
            .col()
            .update_one(
                doc! { "token_hash": token_hash, "used": false },
                doc! { "$set": { "used": true, "used_at": bson::DateTime::now() } },
            )
            .await?;
        Ok(result.modified_count == 1)
    }

    async fn delete_family(&self, family_id: &str) -> Result<(), AppError> {
        self.col()
            .delete_many(doc! { "family_id": family_id })
            .await?;
        Ok(())
    }
}
