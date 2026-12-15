//! Cache Redis (cache-aside) yang selalu disinkronkan pada setiap create/update/delete.
//!
//! Setiap grup data punya nomor versi (`ver:{grup}`). Kunci cache memuat versi saat dibaca,
//! dan setiap CUD menaikkan versi (INCR), sehingga entri lama otomatis tidak terpakai tanpa
//! perlu SCAN/DEL massal. Pembaca HARUS membaca versi sebelum membaca DB, lalu menyimpan hasil
//! di bawah versi itu: bila ada tulisan di tengah jalan, entri basi jatuh ke versi lama dan
//! tidak pernah dibaca lagi.
//!
//! Redis hanya akselerator: semua kegagalan dicatat lalu diabaikan (DB tetap sumber kebenaran).

use std::time::Duration;

use redis::{aio::ConnectionManager, AsyncCommands};
use serde::{de::DeserializeOwned, Serialize};

/// Awalan agar tidak bertabrakan dengan aplikasi lain di Redis yang sama.
const PREFIX: &str = "absensi:cache";
/// Umur maksimum entri; versi baru biasanya sudah menggantikannya jauh sebelum itu.
pub const DEFAULT_TTL: Duration = Duration::from_secs(300);

#[derive(Clone, Default)]
pub struct Cache {
    redis: Option<ConnectionManager>,
}

/// Grup versi untuk sebuah tabel. Seluruh tabel RBAC berbagi satu versi karena izin efektif
/// seorang user bergantung pada gabungan role, pivot, dan override-nya.
pub fn group_for_table(table: &str) -> &str {
    match table {
        "departments" | "roles" | "permissions" | "role_permissions" | "user_permissions" => "rbac",
        other => other,
    }
}

impl Cache {
    pub fn new(redis: Option<ConnectionManager>) -> Self {
        Self { redis }
    }

    /// Versi saat ini untuk sebuah grup (0 bila belum pernah diubah atau Redis tidak tersedia).
    pub async fn version(&self, group: &str) -> u64 {
        let Some(mut conn) = self.redis.clone() else { return 0 };
        match conn.get::<_, Option<u64>>(format!("{PREFIX}:ver:{group}")).await {
            Ok(v) => v.unwrap_or(0),
            Err(err) => {
                tracing::warn!(error = %err, group, "cache: gagal membaca versi");
                0
            }
        }
    }

    /// Menandai data grup ini berubah. Dipanggil setelah setiap create/update/delete berhasil.
    pub async fn bump(&self, group: &str) {
        let Some(mut conn) = self.redis.clone() else { return };
        if let Err(err) = conn.incr::<_, _, u64>(format!("{PREFIX}:ver:{group}"), 1).await {
            tracing::warn!(error = %err, group, "cache: gagal menaikkan versi");
        }
    }

    pub async fn get<T: DeserializeOwned>(&self, key: &str) -> Option<T> {
        let mut conn = self.redis.clone()?;
        let raw: Option<String> = match conn.get(format!("{PREFIX}:{key}")).await {
            Ok(v) => v,
            Err(err) => {
                tracing::warn!(error = %err, key, "cache: gagal membaca");
                return None;
            }
        };
        serde_json::from_str(&raw?).ok()
    }

    pub async fn put<T: Serialize>(&self, key: &str, value: &T, ttl: Duration) {
        let Some(mut conn) = self.redis.clone() else { return };
        let Ok(payload) = serde_json::to_string(value) else { return };
        if let Err(err) = conn
            .set_ex::<_, _, ()>(format!("{PREFIX}:{key}"), payload, ttl.as_secs())
            .await
        {
            tracing::warn!(error = %err, key, "cache: gagal menulis");
        }
    }

    /// Cache-aside: kembalikan dari cache bila ada, selain itu `load` dari DB lalu simpan.
    pub async fn cached<T, F, Fut, E>(&self, group: &str, name: &str, load: F) -> Result<T, E>
    where
        T: Serialize + DeserializeOwned,
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = Result<T, E>>,
    {
        if self.redis.is_none() {
            return load().await;
        }
        // Versi dibaca SEBELUM query DB (lihat catatan modul).
        let key = format!("{group}:{}:{name}", self.version(group).await);
        if let Some(hit) = self.get::<T>(&key).await {
            return Ok(hit);
        }
        let value = load().await?;
        self.put(&key, &value, DEFAULT_TTL).await;
        Ok(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rbac_tables_share_one_version_group() {
        for t in ["departments", "roles", "permissions", "role_permissions", "user_permissions"] {
            assert_eq!(group_for_table(t), "rbac");
        }
        assert_eq!(group_for_table("tasks"), "tasks");
        assert_eq!(group_for_table("faq"), "faq");
    }

    #[tokio::test]
    async fn without_redis_every_call_goes_to_the_loader() {
        let cache = Cache::new(None);
        let mut calls = 0;
        for _ in 0..2 {
            let v: Result<u32, ()> = cache
                .cached("tasks", "all", || {
                    calls += 1;
                    async { Ok(7) }
                })
                .await;
            assert_eq!(v, Ok(7));
        }
        assert_eq!(calls, 2);
        assert_eq!(cache.version("tasks").await, 0);
    }
}
