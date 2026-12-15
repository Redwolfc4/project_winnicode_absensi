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
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::storage::{avatar_key, is_storage_key, sniff_image, MAX_PHOTO_BYTES},
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct UpdateProfileReq {
    pub nama: Option<String>,
    pub no_hp: Option<String>,
    pub alamat: Option<String>,
    pub asal_sekolah: Option<String>,
    pub nik: Option<String>,
    pub photo_profile: Option<String>,
}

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

pub async fn update_profile(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<UpdateProfileReq>,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let mut set_doc = bson::Document::new();
    if let Some(v) = body.nama { set_doc.insert("nama", v); }
    if let Some(v) = body.no_hp { set_doc.insert("no_hp", v); }
    if let Some(v) = body.alamat { set_doc.insert("alamat", v); }
    if let Some(v) = body.asal_sekolah { set_doc.insert("asal_sekolah", v); }
    if let Some(v) = body.nik { set_doc.insert("nik", v); }
    if let Some(v) = body.photo_profile { set_doc.insert("photo_profile", v); }

    state.services.users.update_fields(oid, set_doc).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Profil berhasil diperbarui" })),
    ))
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

pub async fn upload_photo(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    if !state.services.storage.enabled() {
        return Err(AppError::bad_request(
            "Penyimpanan foto profil (MinIO) belum dikonfigurasi di environment",
        ));
    }
    let oid = parse_object_id(&claims.user_id, "User ID")?;

    while let Ok(Some(mut field)) = multipart.next_field().await {
        if field.name() == Some("image") {
            // Baca bertahap dengan batas ukuran agar file besar tidak dimuat penuh ke memori.
            let mut bytes = Vec::new();
            while let Some(chunk) = field
                .chunk()
                .await
                .map_err(|e| AppError::bad_request(format!("Gagal membaca file: {e}")))?
            {
                if bytes.len() + chunk.len() > MAX_PHOTO_BYTES {
                    return Err(AppError::bad_request("Ukuran foto maksimal 2 MB"));
                }
                bytes.extend_from_slice(&chunk);
            }
            // Tipe ditentukan dari isi file (magic byte), bukan nama/Content-Type klien.
            let (content_type, ext) = sniff_image(&bytes).ok_or_else(|| {
                AppError::bad_request("Format foto harus PNG, JPG, atau WEBP")
            })?;
            let key = avatar_key(&claims.user_id, ext);
            state
                .services
                .storage
                .put(&key, &bytes, content_type)
                .await
                .map_err(|e| {
                    tracing::error!(error = %e, "gagal mengunggah foto ke MinIO");
                    AppError::internal("Gagal mengunggah foto ke penyimpanan")
                })?;
            // Ganti avatar: hapus objek lama (best-effort), lalu simpan key baru.
            if let Ok(Some(old)) = state.services.users.find_by_id(oid).await {
                if is_storage_key(&old.photo_profile) && old.photo_profile != key {
                    state.services.storage.delete(&old.photo_profile).await;
                }
            }
            state
                .services
                .users
                .update_fields(oid, doc! { "photo_profile": &key })
                .await?;
            let url = state.services.storage.photo_url(&key).await;
            return Ok((
                StatusCode::OK,
                Json(json!({
                    "result": "success",
                    "url": url,
                    "msg": "Foto profil berhasil diunggah"
                })),
            ));
        }
    }
    Err(AppError::bad_request("Field 'image' tidak ditemukan"))
}
