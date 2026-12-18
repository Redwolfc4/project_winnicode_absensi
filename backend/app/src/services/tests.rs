use super::*;
use crate::absensi_core::hash_password;
use async_trait::async_trait;
use bson::{oid::ObjectId, Bson, Document};

use crate::{
    domain::models::{AbsenCounts, AbsenDoc, FaqDoc, TaskDoc, UserDoc},
    error::AppError,
};

struct MockUserRepo;
struct MockAttendanceRepo;
struct MockTaskRepo;
struct MockSupportRepo;
struct MockResetRepo;

fn admin_id() -> ObjectId {
    ObjectId::parse_str("5f8c0c8b3b9b5c002f3e93e5").expect("valid test id")
}

fn admin_doc() -> UserDoc {
    UserDoc {
        id: Some(admin_id()),
        nama: "admin".into(),
        email: "admin@gmail.com".into(),
        password: hash_password("admin123"),
        departement: "Superuser".into(),
        jobs: "Admin".into(),
        role: 1,
        photo_profile: String::new(),
        nik: String::new(),
        no_hp: String::new(),
        alamat: String::new(),
        asal_sekolah: String::new(),
        mulai_kerja: String::new(),
        akhir_kerja: String::new(),
        waktu_awal_kerja: String::new(),
        waktu_akhir_kerja: String::new(),
        absen: AbsenCounts::default(),
        role_id: None,
        department_id: None,
        face_embedding: Vec::new(),
        face_enrolled_at: None,
    }
}

fn test_config() -> AppConfig {
    std::env::set_var("SECRET_KEY", "test-secret-for-unit-tests-32-chars");
    AppConfig::from_env()
}

#[async_trait]
impl UserRepository for MockUserRepo {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<UserDoc>, AppError> {
        Ok((id == admin_id()).then(admin_doc))
    }
    async fn find_by_email(&self, _: &str) -> Result<Option<UserDoc>, AppError> { Ok(None) }
    async fn find_by_email_and_jobs(&self, email: &str, jobs: &str) -> Result<Option<UserDoc>, AppError> {
        if email == "admin@gmail.com" && jobs == "Admin" {
            return Ok(Some(admin_doc()));
        }
        Ok(None)
    }
    async fn find_default_admin(&self) -> Result<Option<UserDoc>, AppError> { Ok(None) }
    async fn list_karyawan_magang(&self) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn list_departments(&self) -> Result<Vec<String>, AppError> { Ok(vec![]) }
    async fn search_staff(&self, _: &crate::domain::paging::PageQuery) -> Result<crate::domain::paging::Page<UserDoc>, AppError> { Ok(crate::domain::paging::Page { items: vec![], total: 0 }) }
    async fn search_all(&self, _: &crate::domain::paging::PageQuery) -> Result<crate::domain::paging::Page<UserDoc>, AppError> { Ok(crate::domain::paging::Page { items: vec![], total: 0 }) }
    async fn list_by_role(&self, _: i32) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn list_all(&self) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn insert(&self, _: UserDoc) -> Result<Option<ObjectId>, AppError> { Ok(None) }
    async fn update_fields(&self, _: ObjectId, _: Document) -> Result<(), AppError> { Ok(()) }
    async fn update_password_by_email(&self, _: &str, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn inc_absen(&self, _: ObjectId, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
    async fn find_by_ids(&self, _: &[ObjectId]) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn delete_by_ids(&self, _: &[ObjectId]) -> Result<u64, AppError> { Ok(0) }
}

#[async_trait]
impl AttendanceRepository for MockAttendanceRepo {
    async fn find_latest_by_user(&self, _: ObjectId) -> Result<Option<AbsenDoc>, AppError> { Ok(None) }
    async fn search(&self, _: &crate::domain::paging::PageQuery, _: Option<ObjectId>) -> Result<crate::domain::paging::Page<crate::domain::repositories::AttendanceRow>, AppError> { Ok(crate::domain::paging::Page { items: vec![], total: 0 }) }
    async fn insert(&self, _: AbsenDoc) -> Result<(), AppError> { Ok(()) }
    async fn update_checkout(&self, _: ObjectId, _: ObjectId, _: &str, _: Bson, _: Document) -> Result<(), AppError> { Ok(()) }
    async fn daily_summary(&self, _: i64) -> Result<Vec<crate::domain::repositories::DayStat>, AppError> { Ok(vec![]) }
    async fn daily_summary_range(&self, _: &[String], _: Option<&[ObjectId]>) -> Result<Vec<crate::domain::repositories::DayStat>, AppError> { Ok(vec![]) }
    async fn counts_by_user(&self, _: &[ObjectId], _: &[String]) -> Result<std::collections::HashMap<ObjectId, [i64; 4]>, AppError> { Ok(std::collections::HashMap::new()) }
    async fn insert_with_counter(&self, _: AbsenDoc, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn update_status(&self, _: ObjectId, _: i32) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
    async fn find_by_ids(&self, _: &[ObjectId]) -> Result<Vec<AbsenDoc>, AppError> { Ok(vec![]) }
    async fn delete_by_ids(&self, _: &[ObjectId]) -> Result<u64, AppError> { Ok(0) }
}

#[async_trait]
impl TaskRepository for MockTaskRepo {
    async fn find_by_id(&self, _: ObjectId) -> Result<Option<TaskDoc>, AppError> { Ok(None) }
    async fn search(&self, _: &crate::domain::paging::PageQuery, _: Option<(ObjectId, String)>) -> Result<crate::domain::paging::Page<TaskDoc>, AppError> { Ok(crate::domain::paging::Page { items: vec![], total: 0 }) }
    async fn insert(&self, _: TaskDoc) -> Result<(), AppError> { Ok(()) }
    async fn update_fields(&self, _: ObjectId, _: Document) -> Result<(), AppError> { Ok(()) }
    async fn submit_progress(&self, _: ObjectId, _: &str, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
    async fn find_by_ids(&self, _: &[ObjectId]) -> Result<Vec<TaskDoc>, AppError> { Ok(vec![]) }
    async fn delete_by_ids(&self, _: &[ObjectId]) -> Result<u64, AppError> { Ok(0) }
}

#[async_trait]
impl SupportRepository for MockSupportRepo {
    async fn insert(&self, _: FaqDoc) -> Result<(), AppError> { Ok(()) }
    async fn search(&self, _: &crate::domain::paging::PageQuery) -> Result<crate::domain::paging::Page<FaqDoc>, AppError> { Ok(crate::domain::paging::Page { items: vec![], total: 0 }) }
    async fn update_status(&self, _: ObjectId, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
    async fn find_by_ids(&self, _: &[ObjectId]) -> Result<Vec<FaqDoc>, AppError> { Ok(vec![]) }
}

#[tokio::test]
async fn service_sign_in_works_with_mock_repository() {
    let svc = AppServices {
        users: Arc::new(MockUserRepo),
        attendance: Arc::new(MockAttendanceRepo),
        tasks: Arc::new(MockTaskRepo),
        support: Arc::new(MockSupportRepo),
        resets: Arc::new(MockResetRepo),
        sessions: Arc::new(MockSessionRepo),
        limiter: Arc::new(crate::services::ratelimit::RateLimiter::default()),
        storage: Arc::new(crate::services::storage::Storage::from_config(&test_config())),
        config: test_config(),
        http: reqwest::Client::new(),
    };
    let out = svc.sign_in("admin@gmail.com", "admin123", "Admin").await.unwrap();
    assert_eq!(out.user.email, "admin@gmail.com");
    assert!(!out.uuid_token.is_empty());

    let err = svc.sign_in("admin@gmail.com", "wrong", "Admin").await.err().unwrap();
    assert!(matches!(err, AppError::Unauthorized(ref m) if m == "Email atau password salah"));

    let err = svc.sign_in("tidakada@mail.com", "wrong", "Admin").await.err().unwrap();
    assert!(matches!(err, AppError::Unauthorized(ref m) if m == "Email atau password salah"));
}

#[test]
fn localized_values_are_canonicalized() {
    use super::language::{
        attendance_status_code, canonical_attendance_action, canonical_attendance_status,
        canonical_job, canonical_support_status, canonical_task_status,
    };

    for v in ["Magang", "Intern", "实习生"] {
        assert_eq!(canonical_job(v), "Magang");
    }
    for v in ["Karyawan", "Employee", "员工"] {
        assert_eq!(canonical_job(v), "Karyawan");
    }
    for v in ["Sub Admin", "Sub-Admin", "子管理员"] {
        assert_eq!(canonical_job(v), "Sub Admin");
    }
    for v in ["Admin", "admin", "管理员"] {
        assert_eq!(canonical_job(v), "Admin");
    }
    assert_eq!(canonical_job("Lainnya"), "Lainnya");

    for v in ["Masuk", "Check In", "check-in", "上班"] {
        assert_eq!(canonical_attendance_action(v), "Masuk");
    }
    for v in ["Keluar", "Check Out", "checkout", "下班"] {
        assert_eq!(canonical_attendance_action(v), "Keluar");
    }

    for v in ["1", "Hadir", "Present", "出席"] {
        assert_eq!(canonical_attendance_status(v), "1");
    }
    for v in ["2", "Telat", "Late", "迟到"] {
        assert_eq!(canonical_attendance_status(v), "2");
    }

    assert_eq!(attendance_status_code(&serde_json::json!("Hadir")), Some(1));
    assert_eq!(attendance_status_code(&serde_json::json!("迟到")), Some(2));
    assert_eq!(attendance_status_code(&serde_json::json!(3)), Some(3));
    assert_eq!(attendance_status_code(&serde_json::json!("Libur")), Some(4));
    assert_eq!(attendance_status_code(&serde_json::json!(9)), None);
    assert_eq!(attendance_status_code(&serde_json::json!("Tidak Dikenal")), None);

    for v in ["Diproses", "Processing", "处理中"] {
        assert_eq!(canonical_support_status(v), "Diproses");
    }
    for v in ["Selesai", "Done", "Completed", "已完成"] {
        assert_eq!(canonical_support_status(v), "Selesai");
    }

    assert_eq!(canonical_task_status("Accepted"), "Diterima");
    assert_eq!(canonical_task_status("接受"), "Diterima");
    assert_eq!(canonical_task_status("待处理"), "Pending");
}

#[tokio::test]
async fn sign_in_accepts_localized_job_values() {
    let svc = AppServices {
        users: Arc::new(MockUserRepo),
        attendance: Arc::new(MockAttendanceRepo),
        tasks: Arc::new(MockTaskRepo),
        support: Arc::new(MockSupportRepo),
        resets: Arc::new(MockResetRepo),
        sessions: Arc::new(MockSessionRepo),
        limiter: Arc::new(crate::services::ratelimit::RateLimiter::default()),
        storage: Arc::new(crate::services::storage::Storage::from_config(&test_config())),
        config: test_config(),
        http: reqwest::Client::new(),
    };

    for jobs in ["Admin", "admin", "administrator", "管理员"] {
        let out = svc
            .sign_in("admin@gmail.com", "admin123", jobs)
            .await
            .unwrap();
        assert_eq!(out.user.jobs, "Admin");
    }
}

#[tokio::test]
async fn change_and_reset_password_enforce_policy() {
    let svc = AppServices {
        users: Arc::new(MockUserRepo),
        attendance: Arc::new(MockAttendanceRepo),
        tasks: Arc::new(MockTaskRepo),
        support: Arc::new(MockSupportRepo),
        resets: Arc::new(MockResetRepo),
        sessions: Arc::new(MockSessionRepo),
        limiter: Arc::new(crate::services::ratelimit::RateLimiter::default()),
        storage: Arc::new(crate::services::storage::Storage::from_config(&test_config())),
        config: test_config(),
        http: reqwest::Client::new(),
    };

    // Weak new passwords are rejected by the policy before any repository access.
    let err = svc
        .change_password(ObjectId::new(), "lama", "abc", "abc")
        .await
        .unwrap_err();
    assert!(matches!(err, AppError::BadRequest(ref m) if m == "Password minimal 8 karakter"));

    let err = svc
        .reset_password_with_otp("token", "123456", "abcdefgh")
        .await
        .unwrap_err();
    assert!(matches!(err, AppError::BadRequest(ref m) if m == "Password harus mengandung huruf besar (A-Z)"));

    // A password passing the policy proceeds: reset then fails on the OTP token,
    // change then fails because the mock repository has no such user.
    let err = svc
        .reset_password_with_otp("token", "123456", "Sandi#2026")
        .await
        .unwrap_err();
    assert!(matches!(err, AppError::BadRequest(ref m) if m.contains("Token OTP")));

    let err = svc
        .change_password(ObjectId::new(), "lama", "Sandi#2026", "Sandi#2026")
        .await
        .unwrap_err();
    assert!(matches!(err, AppError::Unauthorized(_)));
}

#[async_trait]
impl crate::domain::repositories::ResetRepository for MockResetRepo {
    async fn insert(&self, _: crate::domain::models::ResetDoc) -> Result<(), AppError> { Ok(()) }
    async fn find_by_jti(&self, _: &str) -> Result<Option<crate::domain::models::ResetDoc>, AppError> { Ok(None) }
    async fn increment_attempts(&self, _: &str) -> Result<i32, AppError> { Ok(0) }
    async fn mark_used(&self, _: &str) -> Result<bool, AppError> { Ok(false) }
}

struct MockSessionRepo;

#[async_trait]
impl crate::domain::repositories::SessionRepository for MockSessionRepo {
    async fn insert(&self, _: crate::domain::models::SessionDoc) -> Result<(), AppError> { Ok(()) }
    async fn find_by_hash(&self, _: &str) -> Result<Option<crate::domain::models::SessionDoc>, AppError> { Ok(None) }
    async fn mark_used(&self, _: &str) -> Result<bool, AppError> { Ok(false) }
    async fn delete_family(&self, _: &str) -> Result<(), AppError> { Ok(()) }
}

/// Penyimpanan sesi in-memory untuk menguji rotasi refresh token.
#[derive(Default)]
struct MemSessions(std::sync::Mutex<Vec<crate::domain::models::SessionDoc>>);

#[async_trait]
impl crate::domain::repositories::SessionRepository for MemSessions {
    async fn insert(&self, doc: crate::domain::models::SessionDoc) -> Result<(), AppError> {
        self.0.lock().unwrap().push(doc);
        Ok(())
    }
    async fn find_by_hash(&self, hash: &str) -> Result<Option<crate::domain::models::SessionDoc>, AppError> {
        Ok(self.0.lock().unwrap().iter().find(|d| d.token_hash == hash).cloned())
    }
    async fn mark_used(&self, hash: &str) -> Result<bool, AppError> {
        let mut docs = self.0.lock().unwrap();
        match docs.iter_mut().find(|d| d.token_hash == hash && !d.used) {
            Some(d) => {
                d.used = true;
                d.used_at = Some(bson::DateTime::now());
                Ok(true)
            }
            None => Ok(false),
        }
    }
    async fn delete_family(&self, family: &str) -> Result<(), AppError> {
        self.0.lock().unwrap().retain(|d| d.family_id != family);
        Ok(())
    }
}

fn session_service(sessions: Arc<MemSessions>) -> AppServices {
    AppServices {
        users: Arc::new(MockUserRepo),
        attendance: Arc::new(MockAttendanceRepo),
        tasks: Arc::new(MockTaskRepo),
        support: Arc::new(MockSupportRepo),
        resets: Arc::new(MockResetRepo),
        sessions,
        limiter: Arc::new(crate::services::ratelimit::RateLimiter::default()),
        storage: Arc::new(crate::services::storage::Storage::from_config(&test_config())),
        config: test_config(),
        http: reqwest::Client::new(),
    }
}

#[tokio::test]
async fn refresh_rotates_and_reuse_after_grace_revokes_family() {
    let store = Arc::new(MemSessions::default());
    let svc = session_service(store.clone());
    let first = svc.sign_in("admin@gmail.com", "admin123", "Admin").await.unwrap().refresh_raw;

    let r1 = svc.refresh_session(&first).await.unwrap();
    assert_ne!(r1.refresh_raw, first, "refresh token harus dirotasi");
    assert!(!r1.uuid_token.is_empty());

    // Pemakaian ulang segera (masa tenggang) ditolak, tapi sesi TIDAK dicabut.
    assert!(svc.refresh_session(&first).await.is_err());
    let r2 = svc.refresh_session(&r1.refresh_raw).await.unwrap();

    // Setelah masa tenggang, token lama dianggap dicuri: seluruh keluarga dicabut.
    {
        let mut docs = store.0.lock().unwrap();
        let hash = crate::absensi_core::sha256_hex(&first);
        for d in docs.iter_mut().filter(|d| d.token_hash == hash) {
            d.used_at = Some(bson::DateTime::from_chrono(chrono::Utc::now() - chrono::Duration::hours(1)));
        }
    }
    assert!(svc.refresh_session(&first).await.is_err());
    assert!(svc.refresh_session(&r2.refresh_raw).await.is_err(), "keluarga sesi harus ikut dicabut");
}

#[tokio::test]
async fn logout_revokes_session_and_expired_session_is_rejected() {
    let store = Arc::new(MemSessions::default());
    let svc = session_service(store.clone());
    let raw = svc.sign_in("admin@gmail.com", "admin123", "Admin").await.unwrap().refresh_raw;

    svc.revoke_session(&raw).await.unwrap();
    assert!(svc.refresh_session(&raw).await.is_err());

    let raw2 = svc.sign_in("admin@gmail.com", "admin123", "Admin").await.unwrap().refresh_raw;
    {
        let mut docs = store.0.lock().unwrap();
        let hash = crate::absensi_core::sha256_hex(&raw2);
        for d in docs.iter_mut().filter(|d| d.token_hash == hash) {
            d.session_expires_at = bson::DateTime::from_chrono(chrono::Utc::now() - chrono::Duration::minutes(1));
        }
    }
    assert!(svc.refresh_session(&raw2).await.is_err(), "sesi 7 hari yang sudah lewat harus ditolak");
}
