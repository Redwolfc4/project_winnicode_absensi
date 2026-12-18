//! Penyimpanan objek MinIO (S3-compatible) untuk foto profil.
//!
//! Bucket bersifat privat: tulis lewat endpoint internal, baca lewat
//! presigned URL yang ditandatangani terhadap endpoint publik.
//! Nilai `photo_profile` di DB adalah object key (`avatars/...`),
//! bukan URL — URL presigned dibuat saat data dibaca.

use s3::{creds::Credentials, Bucket, Region};

use crate::config::AppConfig;

pub const PHOTO_PREFIX: &str = "avatars/";
pub const ATTENDANCE_PREFIX: &str = "attendance/";
pub const MAX_PHOTO_BYTES: usize = 2 * 1024 * 1024;

pub const DOCUMENT_PREFIX: &str = "documents/";
pub const MAX_DOCUMENT_BYTES: usize = 5 * 1024 * 1024;

pub struct Storage {
    internal: Option<Box<Bucket>>,
    public: Option<Box<Bucket>>,
    /// Bucket dokumen (terpisah dari foto): tulis lewat endpoint internal, baca via presigned publik.
    docs_internal: Option<Box<Bucket>>,
    docs_public: Option<Box<Bucket>>,
    ttl_secs: u32,
}

impl Storage {
    pub fn from_config(cfg: &AppConfig) -> Self {
        let mk = |endpoint: &str, bucket: &str| -> Option<Box<Bucket>> {
            if cfg.minio_access_key.trim().is_empty()
                || cfg.minio_secret_key.trim().is_empty()
                || endpoint.trim().is_empty()
            {
                return None;
            }
            let creds = Credentials::new(
                Some(&cfg.minio_access_key),
                Some(&cfg.minio_secret_key),
                None,
                None,
                None,
            )
            .ok()?;
            let region = Region::Custom {
                region: cfg.minio_region.clone(),
                endpoint: endpoint.to_string(),
            };
            Bucket::new(bucket, region, creds)
                .ok()
                .map(|b| b.with_path_style())
        };
        let public_endpoint = if cfg.minio_public_endpoint.trim().is_empty() {
            &cfg.minio_endpoint
        } else {
            &cfg.minio_public_endpoint
        };
        Self {
            internal: mk(&cfg.minio_endpoint, &cfg.minio_bucket),
            public: mk(public_endpoint, &cfg.minio_bucket),
            docs_internal: mk(&cfg.minio_endpoint, &cfg.minio_documents_bucket),
            docs_public: mk(public_endpoint, &cfg.minio_documents_bucket),
            ttl_secs: cfg.photo_url_ttl_secs,
        }
    }

    pub fn enabled(&self) -> bool {
        self.internal.is_some()
    }

    pub async fn put(&self, key: &str, bytes: &[u8], content_type: &str) -> Result<(), String> {
        let bucket = self
            .internal
            .as_ref()
            .ok_or_else(|| "storage belum dikonfigurasi".to_string())?;
        bucket
            .put_object_with_content_type(key, bytes, content_type)
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    /// Membuat bucket dokumen bila belum ada (best-effort; gagal hanya dicatat, upload akan menolak sendiri).
    pub async fn ensure_documents_bucket(&self, cfg: &AppConfig) {
        let Some(bucket) = &self.docs_internal else { return };
        match bucket.exists().await {
            Ok(true) => {}
            _ => {
                let creds = Credentials::new(Some(&cfg.minio_access_key), Some(&cfg.minio_secret_key), None, None, None);
                let region = Region::Custom { region: cfg.minio_region.clone(), endpoint: cfg.minio_endpoint.clone() };
                if let Ok(creds) = creds {
                    match Bucket::create_with_path_style(&cfg.minio_documents_bucket, region, creds, s3::BucketConfiguration::default()).await {
                        Ok(_) => tracing::info!(bucket = %cfg.minio_documents_bucket, "bucket dokumen dibuat"),
                        Err(e) => tracing::warn!(error = %e, "gagal membuat bucket dokumen"),
                    }
                }
            }
        }
    }

    pub async fn put_document(&self, key: &str, bytes: &[u8], content_type: &str) -> Result<(), String> {
        let bucket = self.docs_internal.as_ref().ok_or_else(|| "storage belum dikonfigurasi".to_string())?;
        bucket
            .put_object_with_content_type(key, bytes, content_type)
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    pub async fn presign_document(&self, key: &str) -> Result<String, String> {
        let bucket = self
            .docs_public
            .as_ref()
            .or(self.docs_internal.as_ref())
            .ok_or_else(|| "storage belum dikonfigurasi".to_string())?;
        bucket.presign_get(key, self.ttl_secs, None).await.map_err(|e| e.to_string())
    }

    pub async fn presign(&self, key: &str) -> Result<String, String> {
        let bucket = self
            .public
            .as_ref()
            .or(self.internal.as_ref())
            .ok_or_else(|| "storage belum dikonfigurasi".to_string())?;
        bucket
            .presign_get(key, self.ttl_secs, None)
            .await
            .map_err(|e| e.to_string())
    }

    /// Hapus objek secara best-effort (abaikan error).
    pub async fn delete(&self, key: &str) {
        if is_storage_key(key) {
            if let Some(bucket) = &self.internal {
                let _ = bucket.delete_object(key).await;
            }
        }
    }

    /// URL yang aman ditampilkan ke klien: presigned bila tersimpan sebagai
    /// key MinIO, nilai lama (URL eksternal) dibiarkan apa adanya.
    pub async fn photo_url(&self, stored: &str) -> String {
        if is_storage_key(stored) {
            if let Ok(url) = self.presign(stored).await {
                return url;
            }
        }
        stored.to_string()
    }
}

pub fn is_storage_key(stored: &str) -> bool {
    stored.starts_with(PHOTO_PREFIX) || stored.starts_with(ATTENDANCE_PREFIX)
}

/// Deteksi tipe gambar dari magic bytes: (content_type, ekstensi).
pub fn sniff_image(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(("image/png", "png"))
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some(("image/jpeg", "jpg"))
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("image/webp", "webp"))
    } else {
        None
    }
}

/// Dokumen yang boleh diunggah: PDF atau gambar (PNG/JPG/WEBP), dikenali dari magic bytes.
pub fn sniff_document(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(b"%PDF-") {
        Some(("application/pdf", "pdf"))
    } else {
        sniff_image(bytes)
    }
}

pub fn document_key(user_id: &str, ext: &str) -> String {
    format!("{DOCUMENT_PREFIX}{user_id}/{}.{}", uuid::Uuid::new_v4(), ext)
}

pub fn avatar_key(user_id: &str, ext: &str) -> String {
    format!("{PHOTO_PREFIX}{user_id}/{}.{}", uuid::Uuid::new_v4(), ext)
}

pub fn attendance_key(user_id: &str, ext: &str) -> String {
    format!("{ATTENDANCE_PREFIX}{user_id}/{}.{}", uuid::Uuid::new_v4(), ext)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn documents_accept_pdf_and_images_only() {
        assert_eq!(sniff_document(b"%PDF-1.7 ..."), Some(("application/pdf", "pdf")));
        assert_eq!(sniff_document(b"\x89PNG\r\n\x1a\nrest"), Some(("image/png", "png")));
        assert_eq!(sniff_document(b"MZ\x90\x00 exe"), None);
        assert_eq!(sniff_document(b"<script>alert(1)</script>"), None);
    }

    #[test]
    fn sniff_detects_supported_image_types() {
        assert_eq!(
            sniff_image(b"\x89PNG\r\n\x1a\nrest"),
            Some(("image/png", "png"))
        );
        assert_eq!(
            sniff_image(&[0xFF, 0xD8, 0xFF, 0xE0, 0x00]),
            Some(("image/jpeg", "jpg"))
        );
        let mut webp = b"RIFF".to_vec();
        webp.extend_from_slice(&[0u8; 4]);
        webp.extend_from_slice(b"WEBPVP8 ");
        assert_eq!(sniff_image(&webp), Some(("image/webp", "webp")));
    }

    #[test]
    fn sniff_rejects_non_images() {
        assert_eq!(sniff_image(b""), None);
        assert_eq!(sniff_image(b"<svg xmlns='http://www.w3.org/2000/svg'>"), None);
        assert_eq!(sniff_image(b"GIF89a...."), None);
        assert_eq!(sniff_image(b"plain text file"), None);
    }

    #[test]
    fn avatar_key_is_prefixed_and_unique() {
        let a = avatar_key("user123", "png");
        let b = avatar_key("user123", "png");
        assert!(a.starts_with("avatars/user123/") && a.ends_with(".png"));
        assert_ne!(a, b);
        assert!(is_storage_key(&a));
        assert!(!is_storage_key("https://i.ibb.co.com/x/y.png"));
        assert!(!is_storage_key(""));
    }
}
