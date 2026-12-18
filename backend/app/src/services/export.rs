//! Export tabel server-side (CSV/XLSX) untuk halaman daftar, plus utilitas
//! parsing `ids` yang dipakai bersama oleh export dan hapus massal.

use axum::{
    http::{header, StatusCode},
    response::{IntoResponse, Response},
};
use bson::oid::ObjectId;
use serde_json::{json, Value};

use crate::{
    absensi_core::now_jakarta,
    domain::{
        models::{AbsenDoc, FaqDoc, TaskDoc, UserDoc},
        paging::PageQuery,
    },
    error::AppError,
};

use super::{
    users::{csv_cell, mask_tail},
    AppServices,
};

pub const EXPORT_MAX_ROWS: u32 = 10_000;
pub const BULK_DELETE_MAX: usize = 500;
const EXPORT_IDS_MAX: usize = 1_000;

#[derive(Debug, Clone, PartialEq)]
pub struct ExportTable {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// Parse parameter `ids` (daftar id hex terpisah koma), di-dedupe dengan urutan asli.
pub fn parse_export_ids(raw: Option<&String>) -> Result<Option<Vec<ObjectId>>, AppError> {
    let Some(raw) = raw else { return Ok(None) };
    if raw.trim().is_empty() {
        return Ok(None);
    }
    let mut seen: Vec<ObjectId> = Vec::new();
    for part in raw.split(',') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        let oid = ObjectId::parse_str(part)
            .map_err(|_| AppError::bad_request(format!("ID tidak valid: {part}")))?;
        if !seen.contains(&oid) {
            seen.push(oid);
        }
    }
    if seen.len() > EXPORT_IDS_MAX {
        return Err(AppError::bad_request(format!(
            "Maksimal {EXPORT_IDS_MAX} id per export"
        )));
    }
    Ok(Some(seen))
}

/// Parse daftar id untuk hapus massal: validasi, dedupe, dan batas jumlah.
pub fn parse_bulk_ids(raw_ids: &[String]) -> Result<Vec<ObjectId>, AppError> {
    let mut seen: Vec<ObjectId> = Vec::new();
    for raw in raw_ids {
        let oid = ObjectId::parse_str(raw.trim())
            .map_err(|_| AppError::bad_request(format!("ID tidak valid: {raw}")))?;
        if !seen.contains(&oid) {
            seen.push(oid);
        }
    }
    if seen.len() > BULK_DELETE_MAX {
        return Err(AppError::bad_request(format!(
            "Maksimal {BULK_DELETE_MAX} id per penghapusan massal"
        )));
    }
    Ok(seen)
}

fn value_cell(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

pub fn render_csv(table: &ExportTable) -> Vec<u8> {
    // BOM agar Excel membaca file sebagai UTF-8 dengan benar.
    let mut out = String::from("\u{feff}");
    for row in std::iter::once(&table.headers).chain(table.rows.iter()) {
        out.push_str(
            &row.iter()
                .map(|cell| csv_cell(cell))
                .collect::<Vec<_>>()
                .join(","),
        );
        out.push('\n');
    }
    out.into_bytes()
}

pub fn render_xlsx(table: &ExportTable) -> Result<Vec<u8>, AppError> {
    let mut workbook = rust_xlsxwriter::Workbook::new();
    let worksheet = workbook.add_worksheet();
    let header_format = rust_xlsxwriter::Format::new()
        .set_bold()
        .set_background_color("FCE7F3");
    for (col, header) in table.headers.iter().enumerate() {
        worksheet
            .write_string_with_format(0, col as u16, header, &header_format)
            .map_err(AppError::internal)?;
    }
    for (row_index, row) in table.rows.iter().enumerate() {
        for (col, cell) in row.iter().enumerate() {
            worksheet
                .write_string((row_index + 1) as u32, col as u16, cell)
                .map_err(AppError::internal)?;
        }
    }
    worksheet
        .set_freeze_panes(1, 0)
        .map_err(AppError::internal)?;
    if !table.rows.is_empty() && !table.headers.is_empty() {
        worksheet
            .autofilter(
                0,
                0,
                table.rows.len() as u32,
                (table.headers.len() - 1) as u16,
            )
            .map_err(AppError::internal)?;
    }
    workbook.save_to_buffer().map_err(AppError::internal)
}

/// Render tabel sebagai respons unduhan CSV atau XLSX sesuai `format`.
pub fn export_response(
    table: &ExportTable,
    format: &str,
    filename_base: &str,
) -> Result<Response, AppError> {
    let (bytes, content_type, ext) = match format {
        "csv" => (render_csv(table), "text/csv; charset=utf-8", "csv"),
        "xlsx" => (
            render_xlsx(table)?,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "xlsx",
        ),
        _ => {
            return Err(AppError::bad_request(
                "Format export harus csv atau xlsx",
            ))
        }
    };
    let filename = format!(
        "{}_{}.{}",
        filename_base,
        now_jakarta().format("%Y%m%d"),
        ext
    );
    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, content_type),
            (
                header::CONTENT_DISPOSITION,
                &format!("attachment; filename=\"{filename}\""),
            ),
        ],
        bytes,
    )
        .into_response())
}

fn user_table(users: &[UserDoc], caller_role: i32) -> ExportTable {
    let headers = [
        "No", "Nama", "Email", "Jobs", "Departement", "NIK", "Hadir", "Telat", "Tidak Hadir",
        "Libur",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let rows = users
        .iter()
        .enumerate()
        .map(|(i, u)| {
            let nik = if caller_role == 2 {
                mask_tail(&u.nik)
            } else {
                u.nik.clone()
            };
            vec![
                (i + 1).to_string(),
                u.nama.clone(),
                u.email.clone(),
                u.jobs.clone(),
                u.departement.clone(),
                nik,
                u.absen.hadir.to_string(),
                u.absen.telat.to_string(),
                u.absen.tidak_hadir.to_string(),
                u.absen.libur.to_string(),
            ]
        })
        .collect();
    ExportTable { headers, rows }
}

fn attendance_table(items: &[Value]) -> ExportTable {
    let headers = [
        "No",
        "Tanggal",
        "Nama",
        "Jobs",
        "Departemen",
        "Masuk",
        "Keluar",
        "Status",
        "Status Lokasi",
        "Jarak (m)",
        "Wajah Terverifikasi",
        "Skor Wajah",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let rows = items
        .iter()
        .enumerate()
        .map(|(i, item)| {
            let verified = item
                .get("face_verified")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            vec![
                (i + 1).to_string(),
                value_cell(&item["tanggal_hadir"]),
                value_cell(&item["nama"]),
                value_cell(&item["jobs"]),
                value_cell(&item["departement"]),
                value_cell(&item["waktu_hadir"]),
                value_cell(&item["waktu_keluar"]),
                value_cell(&item["status_hadir"]),
                value_cell(&item["location_status"]),
                value_cell(&item["distance_m"]),
                if verified { "Ya" } else { "Tidak" }.to_string(),
                value_cell(&item["face_score"]),
            ]
        })
        .collect();
    ExportTable { headers, rows }
}

fn task_table(items: &[Value]) -> ExportTable {
    let headers = [
        "No",
        "Tugas",
        "Penerima",
        "Deskripsi",
        "Deadline",
        "Status",
        "Jobs",
        "Departemen",
        "Link Input",
        "Progress",
        "Catatan Progress",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let rows = items
        .iter()
        .enumerate()
        .map(|(i, item)| {
            vec![
                (i + 1).to_string(),
                value_cell(&item["task_name"]),
                value_cell(&item["email"]),
                value_cell(&item["description_task"]),
                value_cell(&item["deadline"]),
                value_cell(&item["status"]),
                value_cell(&item["jobs"]),
                value_cell(&item["departement"]),
                value_cell(&item["link_input"]),
                value_cell(&item["progress_link"]),
                value_cell(&item["progress_note"]),
            ]
        })
        .collect();
    ExportTable { headers, rows }
}

fn faq_table(faqs: &[FaqDoc]) -> ExportTable {
    let headers = ["No", "No Tiket", "Nama", "Email", "Pesan", "Status", "Dibuat"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    let rows = faqs
        .iter()
        .enumerate()
        .map(|(i, f)| {
            vec![
                (i + 1).to_string(),
                f.no_ticket.clone(),
                f.name.clone(),
                f.email.clone(),
                f.message.clone(),
                f.status.clone(),
                f.created_at.clone(),
            ]
        })
        .collect();
    ExportTable { headers, rows }
}

fn export_query(query: &PageQuery) -> PageQuery {
    let mut query = query.clone();
    query.page = 1;
    query.per_page = EXPORT_MAX_ROWS;
    query
}

impl AppServices {
    pub async fn export_user_table(
        &self,
        caller_role: i32,
        include_admins: bool,
        query: &PageQuery,
        ids: Option<Vec<ObjectId>>,
    ) -> Result<ExportTable, AppError> {
        let users = match ids {
            Some(ids) => {
                let mut found = self.users.find_by_ids(&ids).await?;
                found.retain(|u| {
                    (include_admins && caller_role == 1)
                        || u.jobs == "Magang"
                        || u.jobs == "Karyawan"
                });
                found
            }
            None => {
                let query = export_query(query);
                if include_admins && caller_role == 1 {
                    self.users.search_all(&query).await?.items
                } else {
                    self.users.search_staff(&query).await?.items
                }
            }
        };
        Ok(user_table(&users, caller_role))
    }

    pub async fn export_attendance_table(
        &self,
        role: i32,
        caller_id: ObjectId,
        query: &PageQuery,
        ids: Option<Vec<ObjectId>>,
    ) -> Result<ExportTable, AppError> {
        let items = match ids {
            Some(ids) => {
                let mut docs = self.attendance.find_by_ids(&ids).await?;
                if role == 3 {
                    docs.retain(|d| d.user_id == caller_id);
                }
                self.attendance_items_from_docs(docs).await?
            }
            None => self
                .list_attendance(role, caller_id, &export_query(query))
                .await?
                .0,
        };
        Ok(attendance_table(&items))
    }

    async fn attendance_items_from_docs(
        &self,
        docs: Vec<AbsenDoc>,
    ) -> Result<Vec<Value>, AppError> {
        let mut items = Vec::with_capacity(docs.len());
        for doc in docs {
            let owner = self.users.find_by_id(doc.user_id).await?;
            let (nama, jobs, dept) = owner
                .as_ref()
                .map(|u| {
                    (
                        u.nama.clone(),
                        u.jobs.clone(),
                        u.departement.clone(),
                    )
                })
                .unwrap_or_else(|| ("-".to_string(), "-".to_string(), "-".to_string()));
            let photo_url = if doc.photo_key.is_empty() {
                Value::Null
            } else {
                Value::String(self.storage.photo_url(&doc.photo_key).await)
            };
            items.push(json!({
                "id": doc.id.map(|o| o.to_hex()),
                "user_id": doc.user_id.to_hex(),
                "nama": nama,
                "jobs": jobs,
                "departement": dept,
                "status_hadir": doc.status_hadir,
                "waktu_hadir": doc.waktu_hadir,
                "waktu_keluar": doc.waktu_keluar,
                "ket_keluar": doc.ket_keluar,
                "tanggal_hadir": doc.tanggal_hadir,
                "photo_url": photo_url,
                "face_verified": doc.face_verified,
                "face_score": doc.face_score,
                "latitude": doc.latitude,
                "longitude": doc.longitude,
                "accuracy_m": doc.accuracy_m,
                "distance_m": doc.distance_m,
                "location_status": doc.location_status,
            }));
        }
        Ok(items)
    }

    pub async fn export_task_table(
        &self,
        role: i32,
        caller_id: ObjectId,
        query: &PageQuery,
        ids: Option<Vec<ObjectId>>,
    ) -> Result<ExportTable, AppError> {
        let items = match ids {
            Some(ids) => {
                let mut docs = self.tasks.find_by_ids(&ids).await?;
                if role == 3 {
                    let email = self
                        .users
                        .find_by_id(caller_id)
                        .await?
                        .map(|u| u.email)
                        .unwrap_or_default();
                    docs.retain(|t| {
                        t.user_id == Some(caller_id) || t.email == email
                    });
                }
                docs.iter()
                    .map(|t| {
                        json!({
                            "id": t.id.map(|o| o.to_hex()),
                            "email": t.email,
                            "task_name": t.task_name,
                            "description_task": t.description_task,
                            "link_input": t.link_input,
                            "deadline": t.deadline,
                            "status": t.status,
                            "jobs": t.jobs,
                            "departement": t.departement,
                            "progress_link": t.progress_link,
                            "progress_note": t.progress_note,
                        })
                    })
                    .collect()
            }
            None => self
                .list_tasks(role, caller_id, &export_query(query))
                .await?
                .0,
        };
        Ok(task_table(&items))
    }

    pub async fn export_support_table(
        &self,
        query: &PageQuery,
        ids: Option<Vec<ObjectId>>,
    ) -> Result<ExportTable, AppError> {
        let faqs = match ids {
            Some(ids) => self.support.find_by_ids(&ids).await?,
            None => self.support.search(&export_query(query)).await?.items,
        };
        Ok(faq_table(&faqs))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_rendering_has_bom_and_escapes_cells() {
        let table = ExportTable {
            headers: vec!["No".to_string(), "Nama".to_string()],
            rows: vec![vec!["1".to_string(), "Budi, S.Kom".to_string()]],
        };
        let bytes = render_csv(&table);
        assert!(bytes.starts_with(&[0xEF, 0xBB, 0xBF]), "CSV harus diawali BOM UTF-8");
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("\"Budi, S.Kom\""));
    }

    #[test]
    fn xlsx_rendering_is_a_zip_workbook() {
        let table = ExportTable {
            headers: vec!["Nama".to_string()],
            rows: vec![vec!["Budi".to_string()]],
        };
        let bytes = render_xlsx(&table).unwrap();
        assert_eq!(&bytes[0..4], b"PK\x03\x04");
    }

    #[test]
    fn parse_export_ids_dedupes_and_rejects_bad_ids() {
        let raw = "64b64c2f4f1a2b3c4d5e6f70, 64b64c2f4f1a2b3c4d5e6f70, 64b64c2f4f1a2b3c4d5e6f71";
        let parsed = parse_export_ids(Some(&raw.to_string())).unwrap().unwrap();
        assert_eq!(parsed.len(), 2);
        assert!(parse_export_ids(Some(&"bukan-id".to_string())).is_err());
        assert!(parse_export_ids(None).unwrap().is_none());
        assert!(parse_export_ids(Some(&"  ".to_string())).unwrap().is_none());
    }
}
