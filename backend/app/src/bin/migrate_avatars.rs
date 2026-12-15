//! Migrasi sekali-jalan: foto profil lama (URL ImgBB) -> MinIO.
//!
//! Jalankan dengan:
//!   cargo run -p app --bin migrate_avatars -- --dry-run   # lihat rencana, tanpa menulis
//!   cargo run -p app --bin migrate_avatars                # eksekusi
//!
//! Idempoten: pengguna yang `photo_profile`-nya sudah berupa object key
//! MinIO (`avatars/...`) dilewati. URL avatar default lama direset ke
//! `/avatar-default.png`.

#[path = "../config.rs"]
mod config;
#[path = "../services/storage.rs"]
mod storage;

use bson::{doc, oid::ObjectId};
use config::AppConfig;
use futures_util::TryStreamExt;
use storage::{is_storage_key, sniff_image, Storage};

const OLD_DEFAULT_AVATAR: &str = "https://i.ibb.co.com/5Yd94zx/user.png";
const NEW_DEFAULT_AVATAR: &str = "/avatar-default.png";
const MIGRATION_MAX_BYTES: usize = 10 * 1024 * 1024;

#[tokio::main]
async fn main() {
    let dry_run = std::env::args().any(|a| a == "--dry-run");
    let cfg = AppConfig::from_env();
    let storage = Storage::from_config(&cfg);
    if !storage.enabled() && !dry_run {
        eprintln!("MINIO belum dikonfigurasi (MINIO_ENDPOINT/MINIO_ACCESS_KEY/MINIO_SECRET_KEY kosong).");
        std::process::exit(1);
    }

    let client = mongodb::Client::with_uri_str(&cfg.mongodb_url)
        .await
        .expect("koneksi MongoDB gagal");
    let users = client.database(&cfg.db_name).collection::<bson::Document>("users");
    let http = reqwest::Client::new();

    let mut cursor = users
        .find(doc! { "photo_profile": { "$regex": "^https://" } })
        .await
        .expect("query users gagal");

    let (mut reset, mut migrated, mut skipped, mut failed) = (0u64, 0u64, 0u64, 0u64);
    while let Some(doc) = cursor.try_next().await.expect("iterasi users gagal") {
        let Some(oid) = doc.get("_id").and_then(|v| v.as_object_id()) else {
            continue;
        };
        let Some(url) = doc.get_str("photo_profile").ok() else {
            continue;
        };
        if is_storage_key(url) {
            skipped += 1;
            continue;
        }

        if url == OLD_DEFAULT_AVATAR {
            println!("[reset] {oid} -> {NEW_DEFAULT_AVATAR}");
            if !dry_run {
                set_photo(&users, oid, NEW_DEFAULT_AVATAR).await;
            }
            reset += 1;
            continue;
        }

        if dry_run {
            println!("[migrate] {oid} {url}");
            migrated += 1;
            continue;
        }

        match migrate_one(&http, &storage, oid, url).await {
            Ok(key) => {
                set_photo(&users, oid, &key).await;
                println!("[migrated] {oid} -> {key}");
                migrated += 1;
            }
            Err(e) => {
                eprintln!("[gagal] {oid} {url}: {e}");
                failed += 1;
            }
        }
    }

    println!(
        "selesai{}: reset={reset} migrated={migrated} skipped={skipped} failed={failed}",
        if dry_run { " (dry-run)" } else { "" }
    );
}

async fn set_photo(users: &mongodb::Collection<bson::Document>, oid: ObjectId, value: &str) {
    let _ = users
        .update_one(
            doc! { "_id": oid },
            doc! { "$set": { "photo_profile": value } },
        )
        .await;
}

async fn migrate_one(
    http: &reqwest::Client,
    storage: &Storage,
    oid: ObjectId,
    url: &str,
) -> Result<String, String> {
    let bytes = http
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;
    if bytes.len() > MIGRATION_MAX_BYTES {
        return Err(format!("file terlalu besar: {} bytes", bytes.len()));
    }
    let (content_type, ext) = sniff_image(&bytes).ok_or("bukan gambar yang didukung")?;
    let key = format!(
        "avatars/{}/migrated-{}.{}",
        oid.to_hex(),
        uuid::Uuid::new_v4(),
        ext
    );
    storage.put(&key, &bytes, content_type).await?;
    Ok(key)
}
