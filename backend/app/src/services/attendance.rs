use crate::absensi_core::{
    cek_tanggal_kerja_at, face_distance, haversine_m, now_jakarta, parse_tanggal_indo_en,
};
use std::collections::{BTreeMap, HashMap};

use bson::{oid::ObjectId, Bson};
use chrono::{Duration, NaiveDate, NaiveTime};
use serde_json::{json, Value};

use crate::{
    domain::{
        models::AbsenDoc,
        paging::PageQuery,
        repositories::{AttendanceRow, DayStat},
    },
    error::AppError,
};

use super::{
    language::{canonical_attendance_action, canonical_attendance_status},
    storage::{attendance_key, sniff_image, MAX_PHOTO_BYTES},
    AppServices,
};

/// Bukti opsional yang menyertai check-in/out: descriptor wajah, foto, dan titik GPS.
#[derive(Default)]
pub struct AbsenEvidence {
    pub note: String,
    pub descriptor: Option<Vec<f64>>,
    pub photo_bytes: Option<Vec<u8>>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub accuracy_m: Option<f64>,
}

/// Parse parameter tanggal `YYYY-MM-DD`; nilai buruk = None (param diabaikan list lain).
pub(crate) fn parse_date_param(v: Option<&String>) -> Option<NaiveDate> {
    v.and_then(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
}

/// Label tanggal tersimpan (`"%d %B %Y"` huruf kecil) untuk setiap hari dalam rentang
/// inklusif `start..=end`, maksimum 366 hari.
pub(crate) fn range_date_labels(start: NaiveDate, end: NaiveDate) -> Vec<String> {
    let mut out = Vec::new();
    let mut d = start;
    while d <= end && out.len() < 366 {
        out.push(d.format("%d %B %Y").to_string().to_lowercase());
        d += Duration::days(1);
    }
    out
}

impl AppServices {
    pub async fn record_absen(
        &self,
        oid: ObjectId,
        status_hadir: &Value,
        action: &str,
        evidence: AbsenEvidence,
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

        // --- Bukti check-in: verifikasi wajah + geofence ---
        let mut face_score: Option<f64> = None;
        let mut face_verified = false;
        if self.config.face_required || evidence.descriptor.is_some() {
            let usr = self
                .users
                .find_by_id(oid)
                .await?
                .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;
            if usr.face_embedding.is_empty() {
                if self.config.face_required {
                    return Err(AppError::bad_request(
                        "Wajah belum didaftarkan. Daftarkan dulu di halaman Profil.",
                    ));
                }
            } else if let Some(desc) = &evidence.descriptor {
                let score = face_distance(desc, &usr.face_embedding);
                face_score = Some(score);
                if score <= self.config.face_match_threshold {
                    face_verified = true;
                } else if self.config.face_required {
                    return Err(AppError::forbidden(
                        "Verifikasi wajah gagal, coba lagi di cahaya yang cukup",
                    ));
                }
            } else if self.config.face_required {
                return Err(AppError::bad_request(
                    "Verifikasi wajah diperlukan untuk absen",
                ));
            }
        }

        let mut distance_m: Option<f64> = None;
        let mut location_status = String::new();
        if let (Some(lat), Some(lng)) = (evidence.latitude, evidence.longitude) {
            if self.config.office_configured() {
                let d = haversine_m(
                    lat,
                    lng,
                    self.config.office_latitude,
                    self.config.office_longitude,
                );
                distance_m = Some(d);
                location_status = if d <= self.config.office_radius_m {
                    "kantor".to_string()
                } else {
                    "di_luar".to_string()
                };
            }
        } else {
            location_status = "tanpa_lokasi".to_string();
            if self.config.require_geofence && self.config.office_configured() {
                return Err(AppError::bad_request(
                    "Lokasi wajib dibagikan untuk absen",
                ));
            }
        }

        let mut photo_key = String::new();
        if let Some(bytes) = &evidence.photo_bytes {
            if bytes.len() > MAX_PHOTO_BYTES {
                return Err(AppError::bad_request("Foto melebihi batas 2 MB"));
            }
            let (content_type, ext) = sniff_image(bytes)
                .ok_or_else(|| AppError::bad_request("File foto tidak valid"))?;
            let key = attendance_key(&oid.to_hex(), ext);
            self.storage
                .put(&key, bytes, content_type)
                .await
                .map_err(AppError::internal)?;
            photo_key = key;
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
            // Satu transaksi: indeks unik (user_id, tanggal_hadir) menolak percobaan paralel dan
            // counter hanya naik bila catatan tersimpan.
            self.attendance
                .insert_with_counter(
                    AbsenDoc {
                    id: None,
                    user_id: oid,
                    status_hadir: status_bson,
                    waktu_hadir: waktu_str,
                    waktu_keluar: String::new(),
                    ket_keluar: Bson::String(String::new()),
                    tanggal_hadir: tanggal_str,
                    photo_key: photo_key.clone(),
                    face_score,
                    face_verified,
                    latitude: evidence.latitude,
                    longitude: evidence.longitude,
                    accuracy_m: evidence.accuracy_m,
                    distance_m,
                    location_status: location_status.clone(),
                    tanggal_iso: Some(today),
                    catatan_keluar: String::new(),
                    },
                    inc_field,
                )
                .await?;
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
            let mut extra = bson::Document::new();
            if !photo_key.is_empty() {
                extra.insert("photo_key", photo_key.clone());
            }
            if let Some(score) = face_score {
                extra.insert("face_score", score);
            }
            if face_verified {
                extra.insert("face_verified", true);
            }
            if let Some(v) = evidence.latitude {
                extra.insert("latitude", v);
            }
            if let Some(v) = evidence.longitude {
                extra.insert("longitude", v);
            }
            if let Some(v) = evidence.accuracy_m {
                extra.insert("accuracy_m", v);
            }
            if let Some(v) = distance_m {
                extra.insert("distance_m", v);
            }
            if !location_status.is_empty() {
                extra.insert("location_status", location_status.clone());
            }
            let note: String = evidence
                .note
                .trim()
                .chars()
                .filter(|c| !c.is_control())
                .take(200)
                .collect();
            if !note.is_empty() {
                extra.insert("catatan_keluar", note);
            }
            self.attendance
                .update_checkout(rec_id, oid, &waktu_str, status_bson, extra)
                .await?;
        }

        Ok(json!({
            "result": "success",
            "msg": "Kehadiran berhasil dicatat",
            "redirect": "/dashboard"
        }))
    }

    /// Ringkasan untuk grafik dashboard admin: tren harian, total periode, dan hari terakhir.
    /// Parameter opsional `start`/`end` (YYYY-MM-DD, inklusif), `q`, `jobs`, `department`
    /// menyaring akun yang dihitung; tanpa rentang berperilaku seperti dulu (14 hari terakhir).
    pub async fn dashboard_stats(&self, params: &HashMap<String, String>) -> Result<Value, AppError> {
        let q = params.get("q").cloned().unwrap_or_default();
        let mut filters: BTreeMap<String, String> = BTreeMap::new();
        for k in ["jobs", "department"] {
            if let Some(v) = params.get(k).map(|s| s.trim()) {
                if !v.is_empty() {
                    filters.insert(k.to_string(), v.to_string());
                }
            }
        }
        let has_user_filter = !q.trim().is_empty() || !filters.is_empty();
        let base_query = PageQuery {
            q: q.clone(),
            sort_by: None,
            desc: false,
            page: 1,
            per_page: 100,
            filters: filters.clone(),
                    ..Default::default()
        };
        // Akun yang ikut dihitung: tanpa filter = semua; dengan filter = hasil pencarian yang sama
        // dengan tabel (search + jobs + department), dikumpulkan per halaman 100.
        let (staff_total, only_users): (i64, Option<Vec<ObjectId>>) = if has_user_filter {
            let mut ids: Vec<ObjectId> = Vec::new();
            let mut total: i64 = 0;
            let mut page_no: u32 = 1;
            loop {
                let mut pq = base_query.clone();
                pq.page = page_no;
                let res = self.users.search_staff(&pq).await?;
                total = res.total;
                ids.extend(res.items.iter().filter_map(|u| u.id));
                if ids.len() as i64 >= total || res.items.is_empty() {
                    break;
                }
                page_no += 1;
            }
            (total, Some(ids))
        } else {
            (self.users.search_staff(&PageQuery::default()).await?.total, None)
        };

        let start = parse_date_param(params.get("start"));
        let end = parse_date_param(params.get("end"));
        let days: Vec<DayStat> = match (start, end) {
            (Some(s), Some(e)) if s <= e => {
                let labels = range_date_labels(s, e);
                let by_date: HashMap<String, DayStat> = self
                    .attendance
                    .daily_summary_range(&labels, only_users.as_deref())
                    .await?
                    .into_iter()
                    .map(|d| (d.date.clone(), d))
                    .collect();
                labels
                    .iter()
                    .map(|l| {
                        by_date.get(l).cloned().unwrap_or(DayStat {
                            date: l.clone(),
                            hadir: 0,
                            telat: 0,
                            tidak_hadir: 0,
                            libur: 0,
                        })
                    })
                    .collect()
            }
            _ => self.attendance.daily_summary(14).await?,
        };
        let sum = |f: fn(&DayStat) -> i64| days.iter().map(f).sum::<i64>();
        Ok(json!({
            "result": "success",
            "staff_total": staff_total,
            "days": days,
            "totals": {
                "hadir": sum(|d| d.hadir),
                "telat": sum(|d| d.telat),
                "tidak_hadir": sum(|d| d.tidak_hadir),
                "libur": sum(|d| d.libur),
            },
            "latest": days.last(),
        }))
    }

    pub async fn list_attendance(
        &self,
        role: i32,
        user_id: ObjectId,
        query: &PageQuery,
    ) -> Result<(Vec<Value>, i64), AppError> {
        let page = self.attendance.search(query, (role == 3).then_some(user_id)).await?;

        let mut items = Vec::with_capacity(page.items.len());
        for row in page.items {
            let AttendanceRow { doc: r, nama, jobs, departement: dept } = row;
            let uid = r.user_id.to_hex();
            let photo_url = if r.photo_key.is_empty() {
                Value::Null
            } else {
                Value::String(self.storage.photo_url(&r.photo_key).await)
            };
            items.push(json!({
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
                "photo_url": photo_url,
                "face_verified": r.face_verified,
                "face_score": r.face_score,
                "latitude": r.latitude,
                "longitude": r.longitude,
                "accuracy_m": r.accuracy_m,
                "distance_m": r.distance_m,
                "location_status": r.location_status,
                "tanggal_iso": r.tanggal_iso.map(|d| d.format("%Y-%m-%d").to_string()),
                "catatan_keluar": r.catatan_keluar,
            }));
        }
        Ok((items, page.total))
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
                    photo_key: String::new(),
                    face_score: None,
                    face_verified: false,
                    latitude: None,
                    longitude: None,
                    accuracy_m: None,
                    distance_m: None,
                    location_status: String::new(),
                    tanggal_iso: Some(today),
                    catatan_keluar: String::new(),
                };
                if self.attendance.insert_with_counter(doc, "absen.tidak_hadir").await.is_ok() {
                    marked_absent += 1;
                }
            }
        }
        Ok(marked_absent)
    }
}
