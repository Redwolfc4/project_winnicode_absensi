use crate::absensi_core::{cek_tanggal_kerja_at, now_jakarta, parse_tanggal_indo_en};
use bson::{oid::ObjectId, Bson};
use chrono::NaiveTime;
use serde_json::{json, Value};
use std::collections::HashMap;

use crate::{domain::models::AbsenDoc, error::AppError};

use super::{
    language::{canonical_attendance_action, canonical_attendance_status},
    AppServices,
};

impl AppServices {
    pub async fn record_absen(
        &self,
        oid: ObjectId,
        status_hadir: &Value,
        action: &str,
    ) -> Result<Value, AppError> {
        let now = now_jakarta();
        let today = now.date();
        let latest = self.attendance.find_latest_by_user(oid).await?;
        let action = canonical_attendance_action(action);
        let is_keluar = action == "Keluar";

        if let Some(ref rec) = latest {
            if let Ok(d) = parse_tanggal_indo_en(&rec.tanggal_hadir) {
                if d == today && !rec.waktu_hadir.is_empty() && !is_keluar {
                    return Ok(json!({
                        "result": "unsuccess",
                        "msg": format!("Anda sudah absen masuk pada tanggal {}", rec.tanggal_hadir),
                        "redirect": "/dashboard"
                    }));
                }
                if d == today && !rec.waktu_keluar.is_empty() && is_keluar {
                    return Ok(json!({
                        "result": "unsuccess",
                        "msg": format!("Anda sudah absen keluar pada tanggal {}", rec.tanggal_hadir),
                        "redirect": "/dashboard"
                    }));
                }
            }
        }

        let waktu_str = now.format("%H.%M").to_string().to_lowercase();
        let tanggal_str = now.format("%d %B %Y").to_string().to_lowercase();

        let status_bson = match status_hadir {
            Value::String(s) => {
                let s = canonical_attendance_status(s);
                if s == "1" {
                    Bson::String("1".to_string())
                } else {
                    s.parse::<i32>()
                        .map(Bson::Int32)
                        .unwrap_or_else(|_| Bson::String(s.to_string()))
                }
            }
            Value::Number(n) => Bson::Int32(n.as_i64().unwrap_or(2) as i32),
            _ => Bson::Int32(1),
        };

        if !is_keluar {
            let is_hadir = matches!(&status_bson, Bson::String(s) if s == "1")
                || matches!(&status_bson, Bson::Int32(1));
            let inc_field = if is_hadir { "absen.hadir" } else { "absen.telat" };
            // Insert dulu: indeks unik (user_id, tanggal_hadir) menolak percobaan paralel,
            // lalu counter dinaikkan hanya untuk catatan yang benar-benar tersimpan.
            self.attendance
                .insert(AbsenDoc {
                    id: None,
                    user_id: oid,
                    status_hadir: status_bson,
                    waktu_hadir: waktu_str,
                    waktu_keluar: String::new(),
                    ket_keluar: Bson::String(String::new()),
                    tanggal_hadir: tanggal_str,
                })
                .await?;
            self.users.inc_absen(oid, inc_field).await?;
        } else {
            let rec =
                latest.ok_or_else(|| AppError::bad_request("Riwayat absen tidak ditemukan"))?;
            // Keluar hanya untuk absen masuk hari ini; catatan hari sebelumnya tidak boleh ditimpa.
            let is_today = parse_tanggal_indo_en(&rec.tanggal_hadir)
                .map(|d| d == today)
                .unwrap_or(false);
            if !is_today || rec.waktu_hadir.is_empty() {
                return Err(AppError::bad_request(
                    "Anda belum absen masuk hari ini, tidak bisa absen keluar",
                ));
            }
            let rec_id = rec
                .id
                .ok_or_else(|| AppError::bad_request("ID riwayat absen tidak ditemukan"))?;
            self.attendance
                .update_checkout(rec_id, oid, &waktu_str, status_bson)
                .await?;
        }

        Ok(json!({
            "result": "success",
            "msg": "Kehadiran berhasil dicatat",
            "redirect": "/dashboard"
        }))
    }

    pub async fn list_attendance(&self, role: i32, user_id: ObjectId) -> Result<Vec<Value>, AppError> {
        let records = if role == 3 {
            self.attendance.list_by_user(user_id).await?
        } else {
            self.attendance.list_all().await?
        };

        let mut user_map: HashMap<String, (String, String, String)> = HashMap::new();
        for u in self.users.list_all().await? {
            if let Some(id) = u.id {
                user_map.insert(id.to_hex(), (u.nama, u.jobs, u.departement));
            }
        }

        Ok(records
            .into_iter()
            .map(|r| {
                let uid = r.user_id.to_hex();
                let (nama, jobs, dept) = user_map
                    .get(&uid)
                    .cloned()
                    .unwrap_or_else(|| ("-".into(), "-".into(), "-".into()));
                json!({
                    "id": r.id.map(|o| o.to_hex()),
                    "user_id": uid,
                    "nama": nama,
                    "jobs": jobs,
                    "departement": dept,
                    "status_hadir": r.status_hadir,
                    "waktu_hadir": r.waktu_hadir,
                    "waktu_keluar": r.waktu_keluar,
                    "ket_keluar": r.ket_keluar,
                    "tanggal_hadir": r.tanggal_hadir,
                })
            })
            .collect())
    }

    pub async fn run_cron_absent(&self) -> Result<usize, AppError> {
        let now = now_jakarta();
        let today = now.date();
        let time_now = now.time();
        let users = self.users.list_by_role(3).await?;

        let mut marked_absent = 0usize;
        for user in users {
            let Some(uid) = user.id else { continue };
            if user.mulai_kerja.is_empty() || user.akhir_kerja.is_empty() {
                continue;
            }
            if !cek_tanggal_kerja_at(&user.mulai_kerja, &user.akhir_kerja, today).unwrap_or(false) {
                continue;
            }
            let Ok(akhir_time) = NaiveTime::parse_from_str(user.waktu_akhir_kerja.trim(), "%H.%M")
            else {
                continue;
            };
            if time_now <= akhir_time {
                continue;
            }

            let latest = self.attendance.find_latest_by_user(uid).await?;
            let should_mark = match latest {
                Some(ref rec) => parse_tanggal_indo_en(&rec.tanggal_hadir)
                    .map(|d| d < today)
                    .unwrap_or(false),
                None => true,
            };

            if should_mark {
                let doc = AbsenDoc {
                    id: None,
                    user_id: uid,
                    status_hadir: Bson::Int32(0),
                    waktu_hadir: now.format("%H.%M").to_string().to_lowercase(),
                    waktu_keluar: String::new(),
                    ket_keluar: Bson::String(String::new()),
                    tanggal_hadir: now.format("%d %B %Y").to_string().to_lowercase(),
                };
                if self.attendance.insert(doc).await.is_ok() {
                    let _ = self.users.inc_absen(uid, "absen.tidak_hadir").await;
                    marked_absent += 1;
                }
            }
        }
        Ok(marked_absent)
    }
}
