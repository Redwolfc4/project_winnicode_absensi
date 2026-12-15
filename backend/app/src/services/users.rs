use std::collections::HashMap;

use crate::absensi_core::{is_valid_email, now_jakarta, parse_tanggal_indo_en};
use bson::oid::ObjectId;
use serde_json::{json, Value};

use crate::{
    data::constants::CSV_EXPORT_HEADER,
    domain::{
        models::{AbsenCounts, UserDoc, UserPublic},
        paging::PageQuery,
    },
    error::AppError,
};

use super::{attendance::{parse_date_param, range_date_labels}, language::canonical_job, AppServices};

impl AppServices {
    /// Konversi dokumen user ke payload publik dengan URL foto yang sudah
    /// di-presign bila tersimpan sebagai object key MinIO.
    pub async fn to_public_user(&self, doc: UserDoc) -> UserPublic {
        let mut public: UserPublic = doc.into();
        public.photo_profile = self.storage.photo_url(&public.photo_profile).await;
        public
    }

    pub async fn get_user_profile(&self, user_id: ObjectId) -> Result<UserPublic, AppError> {
        let user = self
            .users
            .find_by_id(user_id)
            .await?
            .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;
        Ok(self.to_public_user(user).await)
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

    pub async fn get_dashboard(
        &self,
        user_id: ObjectId,
        query: &PageQuery,
        include_admins: bool,
    ) -> Result<Value, AppError> {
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
            let public_user = self.to_public_user(current).await;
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
            let mask = current.role == 2;
            // Akun Admin/Sub Admin hanya terlihat oleh Superuser.
            let page = if include_admins && current.role == 1 {
                self.users.search_all(query).await?
            } else {
                self.users.search_staff(query).await?
            };
            // Rentang tanggal filter (start/end): counter Hadir/Telat/Alpa dihitung ulang
            // hanya untuk hari dalam rentang; tanpa rentang tetap counter semua masa.
            let range_counts: Option<HashMap<ObjectId, [i64; 4]>> = match (
                parse_date_param(query.filters.get("start")),
                parse_date_param(query.filters.get("end")),
            ) {
                (Some(s), Some(e)) if s <= e => {
                    let labels = range_date_labels(s, e);
                    let ids: Vec<ObjectId> = page.items.iter().filter_map(|u| u.id).collect();
                    Some(self.attendance.counts_by_user(&ids, &labels).await?)
                }
                _ => None,
            };
            let mut list = Vec::with_capacity(page.items.len());
            for doc in page.items {
                let doc_id = doc.id;
                let mut u = self.to_public_user(doc).await;
                if let Some(counts) = &range_counts {
                    let c = doc_id.and_then(|id| counts.get(&id)).copied().unwrap_or([0; 4]);
                    u.absen = AbsenCounts { hadir: c[0], telat: c[1], tidak_hadir: c[2], libur: c[3] };
                }
                // Sub Admin melihat data pribadi peserta dalam bentuk tersamar.
                if mask {
                    u.nik = mask_tail(&u.nik);
                    u.no_hp = mask_tail(&u.no_hp);
                    u.alamat = String::new();
                }
                list.push(u);
            }
            let public_user = self.to_public_user(current).await;
            Ok(json!({
                "result": "success",
                "user": public_user,
                "karyawan_magang": list,
                "total": page.total,
                "page": query.page,
                "per_page": query.per_page,
            }))
        }
    }

    pub async fn export_csv(&self, caller_role: i32) -> Result<String, AppError> {
        let list = self.users.list_karyawan_magang().await?;
        let mut csv = String::from(CSV_EXPORT_HEADER);
        for (i, u) in list.iter().enumerate() {
            let nik = if caller_role == 2 {
                mask_tail(&u.nik)
            } else {
                u.nik.clone()
            };
            csv.push_str(&format!(
                "{},{},{},{},{},{},{},{},{},{}\n",
                i + 1,
                csv_cell(&u.nama),
                csv_cell(&u.email),
                csv_cell(&u.jobs),
                csv_cell(&u.departement),
                csv_cell(&nik),
                u.absen.hadir,
                u.absen.telat,
                u.absen.tidak_hadir,
                u.absen.libur
            ));
        }
        Ok(csv)
    }
}

/// Menyamarkan nilai sensitif: hanya 4 karakter terakhir yang terlihat.
pub fn mask_tail(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    if chars.len() <= 4 {
        return "*".repeat(chars.len());
    }
    let visible: String = chars[chars.len() - 4..].iter().collect();
    format!("{}{visible}", "*".repeat(chars.len() - 4))
}

/// Sel CSV yang aman: sel yang diawali `=`, `+`, `-`, `@`, tab, atau CR diberi awalan `'`
/// agar tidak dieksekusi sebagai formula di spreadsheet. Sel dengan koma/kutip/baris baru di-quote.
pub fn csv_cell(value: &str) -> String {
    let guard = matches!(
        value.chars().next(),
        Some('=' | '+' | '-' | '@' | '\t' | '\r')
    );
    let mut cell = if guard {
        format!("'{value}")
    } else {
        value.to_string()
    };
    if guard || cell.contains([',', '"', '\n', '\r']) {
        cell = format!("\"{}\"", cell.replace('"', "\"\""));
    }
    cell
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_cell_neutralises_formulas_and_quotes_commas() {
        assert_eq!(csv_cell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
        assert_eq!(csv_cell("+1+1"), "\"'+1+1\"");
        assert_eq!(csv_cell("Budi, S.Kom"), "\"Budi, S.Kom\"");
        assert_eq!(csv_cell("Andi"), "Andi");
    }

    #[test]
    fn mask_tail_keeps_only_last_four() {
        assert_eq!(mask_tail("3271012345678901"), "************8901");
        assert_eq!(mask_tail("0812"), "****");
        assert_eq!(mask_tail(""), "");
    }
}
