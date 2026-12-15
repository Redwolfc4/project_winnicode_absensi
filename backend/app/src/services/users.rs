use absensi_core::{is_valid_email, now_jakarta, parse_tanggal_indo_en};
use bson::oid::ObjectId;
use serde_json::{json, Value};

use crate::{
    data::constants::CSV_EXPORT_HEADER,
    domain::models::{UserDoc, UserPublic},
    error::AppError,
};

use super::{language::canonical_job, AppServices};

impl AppServices {
    pub async fn get_user_profile(&self, user_id: ObjectId) -> Result<UserPublic, AppError> {
        let user = self
            .users
            .find_by_id(user_id)
            .await?
            .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;
        Ok(user.into())
    }

    pub async fn create_admin(&self, mut user: UserDoc) -> Result<(), AppError> {
        user.jobs = canonical_job(&user.jobs).to_string();
        if user.email.trim().is_empty() || user.password.is_empty() || user.nama.trim().is_empty() {
            return Err(AppError::bad_request(
                "Nama, email, dan password wajib diisi",
            ));
        }
        if !is_valid_email(&user.email) {
            return Err(AppError::bad_request("Format email tidak valid"));
        }
        if self.users.find_by_email(&user.email).await?.is_some() {
            return Err(AppError::bad_request("Email sudah terdaftar"));
        }
        self.users.insert(user).await?;
        Ok(())
    }

    pub async fn get_dashboard(&self, user_id: ObjectId) -> Result<Value, AppError> {
        let current = self
            .users
            .find_by_id(user_id)
            .await?
            .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;

        if current.role == 3 {
            let latest = self.attendance.find_latest_by_user(user_id).await?;
            let today = now_jakarta().date();
            let mut sudah_masuk = false;
            let mut sudah_keluar = false;
            if let Some(ref rec) = latest {
                if let Ok(d) = parse_tanggal_indo_en(&rec.tanggal_hadir) {
                    if d == today {
                        sudah_masuk = !rec.waktu_hadir.is_empty();
                        sudah_keluar = !rec.waktu_keluar.is_empty();
                    }
                }
            }
            let public_user: UserPublic = current.into();
            Ok(json!({
                "result": "success",
                "user": public_user,
                "today_status": {
                    "sudah_masuk": sudah_masuk,
                    "sudah_keluar": sudah_keluar,
                    "latest": latest.map(|l| json!({
                        "id": l.id.map(|o| o.to_hex()),
                        "status_hadir": l.status_hadir,
                        "waktu_hadir": l.waktu_hadir,
                        "waktu_keluar": l.waktu_keluar,
                        "tanggal_hadir": l.tanggal_hadir,
                    })),
                }
            }))
        } else {
            let list: Vec<UserPublic> = self
                .users
                .list_karyawan_magang()
                .await?
                .into_iter()
                .map(UserPublic::from)
                .collect();
            let total = list.len();
            let public_user: UserPublic = current.into();
            Ok(json!({
                "result": "success",
                "user": public_user,
                "karyawan_magang": list,
                "total": total,
            }))
        }
    }

    pub async fn export_csv(&self) -> Result<String, AppError> {
        let list = self.users.list_karyawan_magang().await?;
        let mut csv = String::from(CSV_EXPORT_HEADER);
        for (i, u) in list.iter().enumerate() {
            csv.push_str(&format!(
                "{},{},{},{},{},{},{},{},{},{}\n",
                i + 1,
                u.nama.replace(',', " "),
                u.email,
                u.jobs,
                u.departement.replace(',', " "),
                u.nik,
                u.absen.hadir,
                u.absen.telat,
                u.absen.tidak_hadir,
                u.absen.libur
            ));
        }
        Ok(csv)
    }
}
