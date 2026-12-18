use bson::oid::ObjectId;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AbsenCounts {
    #[serde(default)]
    pub hadir: i64,
    #[serde(default)]
    pub telat: i64,
    #[serde(default)]
    pub tidak_hadir: i64,
    #[serde(default)]
    pub libur: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    pub nama: String,
    pub email: String,
    // Serialized for MongoDB storage; API responses use UserPublic, which has no password field.
    // `default` so legacy documents stored without a password still deserialize.
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub departement: String,
    pub jobs: String,
    pub role: i32,
    #[serde(default)]
    pub photo_profile: String,
    #[serde(default)]
    pub nik: String,
    #[serde(default)]
    pub no_hp: String,
    #[serde(default)]
    pub alamat: String,
    #[serde(default)]
    pub asal_sekolah: String,
    #[serde(default)]
    pub mulai_kerja: String,
    #[serde(default)]
    pub akhir_kerja: String,
    #[serde(default)]
    pub waktu_awal_kerja: String,
    #[serde(default)]
    pub waktu_akhir_kerja: String,
    #[serde(default)]
    pub absen: AbsenCounts,
    /// Role RBAC (koleksi `roles`). None untuk dokumen lama sebelum seeder backfill.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role_id: Option<ObjectId>,
    /// Department RBAC (koleksi `departments`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub department_id: Option<ObjectId>,
    /// Template wajah (embedding face-api.js). Tidak pernah diekspos API;
    /// hanya flag `face_enrolled` di UserPublic. Kosong = belum enroll.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub face_embedding: Vec<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub face_enrolled_at: Option<String>,
}

/// Department (koleksi `departments`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DepartmentDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    pub name: String,
}

/// Role terhubung ke satu department (koleksi `roles`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoleDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    pub name: String,
    pub department_id: ObjectId,
}

/// Permission/aksi (koleksi `permissions`). `department_id` None = berlaku untuk semua department.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    pub key: String,
    pub module: String,
    #[serde(default)]
    pub department_id: Option<ObjectId>,
    #[serde(default)]
    pub admin_only: bool,
}

/// Pivot role <-> permission (koleksi `role_permissions`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RolePermissionDoc {
    pub role_id: ObjectId,
    pub permission_id: ObjectId,
}

/// Override personal per akun (koleksi `user_permissions`). `effect` = "grant" | "revoke".
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPermissionDoc {
    pub user_id: ObjectId,
    pub permission_id: ObjectId,
    pub effect: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPublic {
    pub id: String,
    pub nama: String,
    pub email: String,
    pub departement: String,
    pub jobs: String,
    pub role: i32,
    pub photo_profile: String,
    pub nik: String,
    pub no_hp: String,
    pub alamat: String,
    pub asal_sekolah: String,
    pub mulai_kerja: String,
    pub akhir_kerja: String,
    pub waktu_awal_kerja: String,
    pub waktu_akhir_kerja: String,
    pub absen: AbsenCounts,
    #[serde(default)]
    pub face_enrolled: bool,
    #[serde(default)]
    pub face_enrolled_at: Option<String>,
}

impl From<UserDoc> for UserPublic {
    fn from(u: UserDoc) -> Self {
        Self {
            id: u.id.map(|id| id.to_hex()).unwrap_or_default(),
            nama: u.nama,
            email: u.email,
            departement: u.departement,
            jobs: u.jobs,
            role: u.role,
            photo_profile: u.photo_profile,
            nik: u.nik,
            no_hp: u.no_hp,
            alamat: u.alamat,
            asal_sekolah: u.asal_sekolah,
            mulai_kerja: u.mulai_kerja,
            akhir_kerja: u.akhir_kerja,
            waktu_awal_kerja: u.waktu_awal_kerja,
            waktu_akhir_kerja: u.waktu_akhir_kerja,
            absen: u.absen,
            face_enrolled: !u.face_embedding.is_empty(),
            face_enrolled_at: u.face_enrolled_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AbsenDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    pub user_id: ObjectId,
    pub status_hadir: bson::Bson,
    #[serde(default)]
    pub waktu_hadir: String,
    #[serde(default)]
    pub waktu_keluar: String,
    #[serde(default)]
    pub ket_keluar: bson::Bson,
    #[serde(default)]
    pub tanggal_hadir: String,
    /// Bukti check-in terverifikasi (diisi hanya pada alur absen baru).
    #[serde(default)]
    pub photo_key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub face_score: Option<f64>,
    #[serde(default)]
    pub face_verified: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub latitude: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub longitude: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accuracy_m: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub distance_m: Option<f64>,
    /// "kantor" | "di_luar" | "tanpa_lokasi" | "" (data lama).
    #[serde(default)]
    pub location_status: String,
    /// Tanggal ISO (YYYY-MM-DD) dalam WIB; dipakai filter rentang. Diisi dari `tanggal_hadir` saat backfill.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tanggal_iso: Option<chrono::NaiveDate>,
    /// Catatan keluar bebas teks dari user saat check-out (kosong bila tidak diisi).
    #[serde(default)]
    pub catatan_keluar: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    #[serde(default)]
    pub user_id: Option<ObjectId>,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub task_name: String,
    #[serde(default)]
    pub description_task: String,
    #[serde(default)]
    pub link_input: String,
    #[serde(default)]
    pub deadline: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub jobs: String,
    #[serde(default)]
    pub departement: String,
    #[serde(default)]
    pub progress_link: String,
    #[serde(default)]
    pub progress_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaqDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    #[serde(default)]
    pub no_ticket: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub created_at: String,
}


/// Catatan reset password. OTP disimpan sebagai digest (bukan plaintext).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResetDoc {
    pub jti: String,
    pub email: String,
    pub otp_digest: String,
    pub attempts: i32,
    pub used: bool,
    pub expires_at: bson::DateTime,
}

/// Sesi login (refresh token). Hanya hash token yang disimpan.
/// `family_id` mengelompokkan rotasi dari satu kali login; `session_expires_at` absolut (7 hari).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionDoc {
    pub token_hash: String,
    pub family_id: String,
    pub user_id: ObjectId,
    pub session_expires_at: bson::DateTime,
    pub used: bool,
    pub used_at: Option<bson::DateTime>,
}

/// Notifikasi per user (koleksi `notifications`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationDoc {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<ObjectId>,
    pub user_id: ObjectId,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub read: bool,
    pub created_at: bson::DateTime,
}
