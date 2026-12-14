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

pub async fn upload_photo(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    if state.config.imgbb_api_key.is_empty() {
        return Err(AppError::bad_request(
            "IMGBB_API_KEY belum dikonfigurasi di environment",
        ));
    }
    let oid = parse_object_id(&claims.user_id, "User ID")?;

    while let Ok(Some(field)) = multipart.next_field().await {
        if field.name() == Some("image") {
            let filename = field.file_name().unwrap_or("avatar.png").to_string();
            let bytes = field
                .bytes()
                .await
                .map_err(|e| AppError::bad_request(format!("Gagal membaca file: {e}")))?;
            let part = reqwest::multipart::Part::bytes(bytes.to_vec()).file_name(filename);
            let form = reqwest::multipart::Form::new().part("image", part);
            let url = format!(
                "https://api.imgbb.com/1/upload?key={}",
                state.config.imgbb_api_key
            );
            let resp = state
                .services
                .http
                .post(&url)
                .multipart(form)
                .send()
                .await
                .map_err(AppError::internal)?;
            let json_val: serde_json::Value = resp.json().await.map_err(AppError::internal)?;
            if let Some(img_url) = json_val["data"]["image"]["url"].as_str() {
                let normalized = img_url.replace("i.ibb.co", "i.ibb.co.com");
                state
                    .services
                    .users
                    .update_fields(oid, doc! { "photo_profile": &normalized })
                    .await?;
                return Ok((
                    StatusCode::OK,
                    Json(json!({
                        "result": "success",
                        "url": normalized,
                        "msg": "Foto profil berhasil diunggah"
                    })),
                ));
            }
            return Err(AppError::bad_request("Upload ke ImgBB gagal"));
        }
    }
    Err(AppError::bad_request("Field 'image' tidak ditemukan"))
}
