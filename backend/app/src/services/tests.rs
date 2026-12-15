use super::*;
use absensi_core::hash_password;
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

#[async_trait]
impl UserRepository for MockUserRepo {
    async fn find_by_id(&self, _: ObjectId) -> Result<Option<UserDoc>, AppError> { Ok(None) }
    async fn find_by_email(&self, _: &str) -> Result<Option<UserDoc>, AppError> { Ok(None) }
    async fn find_by_email_and_jobs(&self, email: &str, jobs: &str) -> Result<Option<UserDoc>, AppError> {
        if email == "admin@gmail.com" && jobs == "Admin" {
            return Ok(Some(UserDoc {
                id: Some(ObjectId::new()),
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
            }));
        }
        Ok(None)
    }
    async fn find_default_admin(&self) -> Result<Option<UserDoc>, AppError> { Ok(None) }
    async fn list_karyawan_magang(&self) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn list_admins(&self) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn list_by_role(&self, _: i32) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn list_all(&self) -> Result<Vec<UserDoc>, AppError> { Ok(vec![]) }
    async fn insert(&self, _: UserDoc) -> Result<Option<ObjectId>, AppError> { Ok(None) }
    async fn update_fields(&self, _: ObjectId, _: Document) -> Result<(), AppError> { Ok(()) }
    async fn update_password_by_email(&self, _: &str, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn inc_absen(&self, _: ObjectId, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
}

#[async_trait]
impl AttendanceRepository for MockAttendanceRepo {
    async fn find_latest_by_user(&self, _: ObjectId) -> Result<Option<AbsenDoc>, AppError> { Ok(None) }
    async fn list_by_user(&self, _: ObjectId) -> Result<Vec<AbsenDoc>, AppError> { Ok(vec![]) }
    async fn list_all(&self) -> Result<Vec<AbsenDoc>, AppError> { Ok(vec![]) }
    async fn insert(&self, _: AbsenDoc) -> Result<(), AppError> { Ok(()) }
    async fn update_checkout(&self, _: ObjectId, _: ObjectId, _: &str, _: Bson) -> Result<(), AppError> { Ok(()) }
    async fn update_status(&self, _: ObjectId, _: i32) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
}

#[async_trait]
impl TaskRepository for MockTaskRepo {
    async fn list_by_user_or_email(&self, _: ObjectId, _: &str) -> Result<Vec<TaskDoc>, AppError> { Ok(vec![]) }
    async fn list_all(&self) -> Result<Vec<TaskDoc>, AppError> { Ok(vec![]) }
    async fn insert(&self, _: TaskDoc) -> Result<(), AppError> { Ok(()) }
    async fn update_fields(&self, _: ObjectId, _: Document) -> Result<(), AppError> { Ok(()) }
    async fn submit_progress(&self, _: ObjectId, _: &str, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
}

#[async_trait]
impl SupportRepository for MockSupportRepo {
    async fn insert(&self, _: FaqDoc) -> Result<(), AppError> { Ok(()) }
    async fn list_all(&self) -> Result<Vec<FaqDoc>, AppError> { Ok(vec![]) }
    async fn update_status(&self, _: ObjectId, _: &str) -> Result<(), AppError> { Ok(()) }
    async fn delete_by_id(&self, _: ObjectId) -> Result<(), AppError> { Ok(()) }
}

#[tokio::test]
async fn service_sign_in_works_with_mock_repository() {
    let svc = AppServices {
        users: Arc::new(MockUserRepo),
        attendance: Arc::new(MockAttendanceRepo),
        tasks: Arc::new(MockTaskRepo),
        support: Arc::new(MockSupportRepo),
        config: AppConfig::from_env(),
        http: reqwest::Client::new(),
    };
    let out = svc.sign_in("admin@gmail.com", "admin123", "Admin").await.unwrap();
    assert_eq!(out.user.email, "admin@gmail.com");
    assert!(!out.uuid_token.is_empty());

    let err = svc.sign_in("admin@gmail.com", "wrong", "Admin").await.err().unwrap();
    assert!(matches!(err, AppError::Unauthorized(_)));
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
        config: AppConfig::from_env(),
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
        config: AppConfig::from_env(),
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
