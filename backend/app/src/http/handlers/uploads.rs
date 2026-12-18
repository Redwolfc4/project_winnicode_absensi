//! Unggah dokumen/lampiran (PDF atau gambar) ke bucket MinIO khusus dokumen.
//!
//! Nilai yang disimpan di field mana pun adalah URL relatif `/api/uploads/document/{user}/{file}`;
//! membukanya meminta login lalu dialihkan ke presigned URL berumur pendek (bucket tetap privat).

use axum::{
    extract::{Multipart, Path, State},
    http::StatusCode,
    response::{IntoResponse, Redirect},
    Json,
};
use serde_json::json;

use crate::{
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    http::handlers::profiles::read_limited,
    services::storage::{document_key, sniff_document, DOCUMENT_PREFIX, MAX_DOCUMENT_BYTES},
    AppState,
};

pub async fn upload_document(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    if !state.services.storage.enabled() {
        return Err(AppError::bad_request("Penyimpanan dokumen (MinIO) belum dikonfigurasi"));
    }
    let mut file: Option<(Vec<u8>, &'static str, &'static str)> = None;
    while let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::bad_request(format!("Form tidak valid: {e}")))?
    {
        if field.name() != Some("file") {
            continue;
        }
        if file.is_some() {
            return Err(AppError::bad_request("Hanya satu file yang diizinkan"));
        }
        let bytes = read_limited(&mut field, MAX_DOCUMENT_BYTES, "Ukuran file maksimal 5 MB").await?;
        // Tipe dari isi file (magic bytes), bukan nama atau Content-Type klien.
        let (content_type, ext) = sniff_document(&bytes)
            .ok_or_else(|| AppError::bad_request("Format file harus PDF, PNG, JPG, atau WEBP"))?;
        file = Some((bytes, content_type, ext));
    }
    let (bytes, content_type, ext) = file.ok_or_else(|| AppError::bad_request("File wajib diisi"))?;
    let key = document_key(&oid.to_hex(), ext);
    state
        .services
        .storage
        .put_document(&key, &bytes, content_type)
        .await
        .map_err(|e| AppError::Internal(format!("Gagal menyimpan dokumen: {e}")))?;
    let url = format!("/api/uploads/document/{}", &key[DOCUMENT_PREFIX.len()..]);
    Ok((StatusCode::CREATED, Json(json!({ "result": "success", "msg": "File berhasil diunggah", "url": url }))))
}

/// Segmen path hanya boleh karakter aman (id hex / uuid + ekstensi) agar key tidak bisa keluar dari prefix.
fn safe_segment(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.')
        && !s.starts_with('.')
}

pub async fn open_document(
    State(state): State<AppState>,
    _auth: AuthUser,
    Path((user, file)): Path<(String, String)>,
) -> Result<impl IntoResponse, AppError> {
    if !safe_segment(&user) || !safe_segment(&file) {
        return Err(AppError::bad_request("Dokumen tidak valid"));
    }
    let key = format!("{DOCUMENT_PREFIX}{user}/{file}");
    let url = state
        .services
        .storage
        .presign_document(&key)
        .await
        .map_err(|e| AppError::Internal(format!("Gagal membuat tautan dokumen: {e}")))?;
    Ok(Redirect::temporary(&url))
}

#[cfg(test)]
mod tests {
    use super::safe_segment;

    #[test]
    fn path_segments_cannot_escape_the_prefix() {
        assert!(safe_segment("675d12ab34cd56ef78901234"));
        assert!(safe_segment("0b9a-4c.pdf"));
        assert!(!safe_segment(".."));
        assert!(!safe_segment("a/b"));
        assert!(!safe_segment(""));
        assert!(!safe_segment("a%2fb"));
    }
}
