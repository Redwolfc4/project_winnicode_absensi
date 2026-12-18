use std::collections::HashMap;

use async_trait::async_trait;
use bson::{oid::ObjectId, Bson, Document};

use crate::{
    domain::{
        models::{AbsenDoc, FaqDoc, ResetDoc, SessionDoc, TaskDoc, UserDoc},
        paging::{Page, PageQuery},
    },
    error::AppError,
};

/// Rekap absen satu tanggal (untuk grafik dashboard).
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct DayStat {
    pub date: String,
    pub hadir: i64,
    pub telat: i64,
    pub tidak_hadir: i64,
    pub libur: i64,
}

/// Catatan absen + data pemilik (hasil join), siap ditampilkan di daftar.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct AttendanceRow {
    pub doc: AbsenDoc,
    pub nama: String,
    pub jobs: String,
    pub departement: String,
}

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
    /// Peserta magang dan karyawan, dengan search/filter/sort/paginasi di database.
    /// Daftar departemen unik (untuk opsi filter dropdown).
    async fn list_departments(&self) -> Result<Vec<String>, AppError>;
    async fn search_staff(&self, query: &PageQuery) -> Result<Page<UserDoc>, AppError>;
    /// Admin dan Sub Admin, dengan search/filter/sort/paginasi di database.
    /// Semua akun (termasuk Admin/Sub Admin); hanya untuk Superuser.
    async fn search_all(&self, query: &PageQuery) -> Result<Page<UserDoc>, AppError>;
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
    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<UserDoc>, AppError>;
    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError>;
}

#[async_trait]
pub trait AttendanceRepository: Send + Sync {
    async fn find_latest_by_user(&self, user_id: ObjectId) -> Result<Option<AbsenDoc>, AppError>;
    /// Rekap jumlah absen per tanggal untuk `days` tanggal terakhir yang punya catatan (lama → baru).
    async fn daily_summary(&self, days: i64) -> Result<Vec<DayStat>, AppError>;
    /// Rekap per tanggal untuk daftar tanggal tertentu (label tersimpan); `only_users`
    /// membatasi ke akun tertentu (`None` = semua akun).
    async fn daily_summary_range(
        &self,
        dates: &[String],
        only_users: Option<&[ObjectId]>,
    ) -> Result<Vec<DayStat>, AppError>;
    /// Hitungan status per user untuk daftar tanggal tertentu: [hadir, telat, tidak_hadir, libur].
    async fn counts_by_user(
        &self,
        user_ids: &[ObjectId],
        dates: &[String],
    ) -> Result<HashMap<ObjectId, [i64; 4]>, AppError>;
    /// `only_user` membatasi ke riwayat satu akun (peserta); `None` = semua (admin).
    /// Mengembalikan baris absen beserta nama, jabatan, dan departemen pemiliknya.
    async fn search(
        &self,
        query: &PageQuery,
        only_user: Option<ObjectId>,
    ) -> Result<Page<AttendanceRow>, AppError>;
    async fn insert(&self, doc: AbsenDoc) -> Result<(), AppError>;
    /// Menyimpan catatan absen DAN menaikkan counter user (`absen.hadir`, `absen.telat`, ...)
    /// dalam satu transaksi: keduanya tersimpan atau keduanya batal.
    async fn insert_with_counter(&self, doc: AbsenDoc, counter: &str) -> Result<(), AppError>;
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
    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<AbsenDoc>, AppError>;
    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError>;
}

#[async_trait]
pub trait TaskRepository: Send + Sync {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<TaskDoc>, AppError>;
    /// `only_for` = (id, email) penerima untuk peserta; `None` = semua tugas (admin).
    async fn search(
        &self,
        query: &PageQuery,
        only_for: Option<(ObjectId, String)>,
    ) -> Result<Page<TaskDoc>, AppError>;
    async fn insert(&self, task: TaskDoc) -> Result<(), AppError>;
    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError>;
    async fn submit_progress(
        &self,
        id: ObjectId,
        progress_link: &str,
        progress_note: &str,
    ) -> Result<(), AppError>;
    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError>;
    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<TaskDoc>, AppError>;
    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError>;
}

#[async_trait]
pub trait SupportRepository: Send + Sync {
    async fn insert(&self, faq: FaqDoc) -> Result<(), AppError>;
    async fn search(&self, query: &PageQuery) -> Result<Page<FaqDoc>, AppError>;
    async fn update_status(&self, id: ObjectId, status: &str) -> Result<(), AppError>;
    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError>;
    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<FaqDoc>, AppError>;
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
