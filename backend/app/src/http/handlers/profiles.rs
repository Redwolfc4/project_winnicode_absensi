use axum::{
    extract::{Multipart, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use bson::doc;
use serde::Deserialize;
use serde_json::json;

use crate::{
    domain::profile::ProfileFields,
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::storage::{avatar_key, is_storage_key, sniff_image, MAX_PHOTO_BYTES},
    AppState,
};

/// Batas kasar satu field teks (alamat maksimal 255 karakter; margin untuk UTF-8 multi-byte).
const TEXT_FIELD_MAX_BYTES: usize = 2048;

pub async fn get_profile(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let user = state.services.get_user_profile(oid).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "user": user })),
    ))
}

/// Perbarui profil dalam SATU submit multipart: field teks (`nama`, `nik`, `no_hp`, `alamat`,
/// `asal_sekolah`) dan foto opsional (`image`). Foto baru baru disimpan ke storage di sini, setelah
/// semua input lolos validasi, sehingga foto yang dipilih tapi tidak disimpan tidak pernah sampai ke server.
pub async fn update_profile(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;

    // 1) Baca dan validasi semua input tanpa efek samping.
    let mut fields = ProfileFields::default();
    let mut photo: Option<(Vec<u8>, &'static str, &'static str)> = None;
    while let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::bad_request(format!("Form tidak valid: {e}")))?
    {
        let name = field.name().unwrap_or_default().to_string();
        if name == "image" {
            if photo.is_some() {
                return Err(AppError::bad_request("Hanya satu foto yang diizinkan"));
            }
            let bytes = read_limited(&mut field, MAX_PHOTO_BYTES, "Ukuran foto maksimal 2 MB").await?;
            // Tipe ditentukan dari isi file (magic byte), bukan nama/Content-Type klien.
            let (content_type, ext) = sniff_image(&bytes)
                .ok_or_else(|| AppError::bad_request("Format foto harus PNG, JPG, atau WEBP"))?;
            photo = Some((bytes, content_type, ext));
        } else {
            // Batas byte kasar sebelum validasi karakter; panjang sebenarnya dicek di ProfileFields.
            let bytes = read_limited(&mut field, TEXT_FIELD_MAX_BYTES, "Isi form terlalu panjang").await?;
            let text = String::from_utf8(bytes).map_err(|_| AppError::bad_request("Teks harus UTF-8"))?;
            fields.set(&name, &text)?;
        }
    }
    if photo.is_some() && !state.services.storage.enabled() {
        return Err(AppError::bad_request(
            "Penyimpanan foto profil (MinIO) belum dikonfigurasi di environment",
        ));
    }

    // 2) Simpan foto baru; bila penulisan DB gagal, objek yang baru diunggah dihapus kembali (tanpa file yatim).
    let new_key = match &photo {
        Some((bytes, content_type, ext)) => {
            let key = avatar_key(&claims.user_id, ext);
            state.services.storage.put(&key, bytes, content_type).await.map_err(|e| {
                tracing::error!(error = %e, "gagal mengunggah foto ke MinIO");
                AppError::internal("Gagal mengunggah foto ke penyimpanan")
            })?;
            Some(key)
        }
        None => None,
    };
    let old_photo = match &new_key {
        Some(_) => state.services.users.find_by_id(oid).await?.map(|u| u.photo_profile),
        None => None,
    };

    let mut set_doc = bson::Document::new();
    if let Some(v) = fields.nama { set_doc.insert("nama", v); }
    if let Some(v) = fields.nik { set_doc.insert("nik", v); }
    if let Some(v) = fields.no_hp { set_doc.insert("no_hp", v); }
    if let Some(v) = fields.alamat { set_doc.insert("alamat", v); }
    if let Some(v) = fields.asal_sekolah { set_doc.insert("asal_sekolah", v); }
    if let Some(key) = &new_key { set_doc.insert("photo_profile", key); }

    if let Err(err) = state.services.users.update_fields(oid, set_doc).await {
        if let Some(key) = &new_key {
            state.services.storage.delete(key).await;
        }
        return Err(err);
    }

    // 3) Berhasil: hapus foto lama (best-effort).
    if let (Some(old), Some(new)) = (old_photo, &new_key) {
        if is_storage_key(&old) && &old != new {
            state.services.storage.delete(&old).await;
        }
    }
    let photo_url = match &new_key {
        Some(key) => Some(state.services.storage.photo_url(key).await),
        None => None,
    };
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Profil berhasil diperbarui", "url": photo_url })),
    ))
}

/// Membaca field multipart bertahap dengan batas ukuran agar input besar tidak dimuat penuh ke memori.
pub(crate) async fn read_limited(
    field: &mut axum::extract::multipart::Field<'_>,
    max: usize,
    too_big_msg: &'static str,
) -> Result<Vec<u8>, AppError> {
    let mut bytes = Vec::new();
    while let Some(chunk) = field
        .chunk()
        .await
        .map_err(|e| AppError::bad_request(format!("Gagal membaca form: {e}")))?
    {
        if bytes.len() + chunk.len() > max {
            return Err(AppError::bad_request(too_big_msg));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

#[derive(Debug, Deserialize)]
pub struct EnrollFaceReq {
    pub descriptor: Vec<f64>,
    pub consent: bool,
}

/// Daftarkan template wajah (embedding 128 dimensi dari browser) untuk verifikasi absen.
pub async fn enroll_face(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<EnrollFaceReq>,
) -> Result<impl IntoResponse, AppError> {
    if !body.consent {
        return Err(AppError::bad_request(
            "Persetujuan perekaman wajah diperlukan",
        ));
    }
    if body.descriptor.len() != 128 || body.descriptor.iter().any(|v| !v.is_finite()) {
        return Err(AppError::bad_request("Data wajah tidak valid"));
    }
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    state
        .services
        .users
        .update_fields(
            oid,
            doc! {
                "face_embedding": bson::Bson::Array(
                    body.descriptor.iter().map(|v| bson::Bson::Double(*v)).collect()
                ),
                "face_enrolled_at": crate::absensi_core::now_jakarta()
                    .format("%Y-%m-%d %H:%M:%S")
                    .to_string(),
            },
        )
        .await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "msg": "Wajah berhasil didaftarkan",
            "face_enrolled": true,
        })),
    ))
}
