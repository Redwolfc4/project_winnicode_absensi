//! Pembatas percobaan untuk login, permintaan OTP, dan verifikasi OTP.
//!
//! Aturan: 5 kegagalan dalam 15 menit mengunci kunci (email/username/token) selama 15 menit.
//! Dengan Redis, state berbagi antar-instance dan bertahan restart; tanpa Redis
//! (REDIS_URL kosong atau tidak terjangkau di non-production) jatuh kembali ke memori.

use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

use redis::{aio::ConnectionManager, AsyncCommands};

use crate::{config::AppEnv, error::AppError};

pub const MAX_FAILURES: u32 = 5;
/// Kegagalan login per IP (di luar kunci per akun) sebelum IP dikunci. Melawan password spraying.
pub const IP_SIGNIN_MAX_FAILURES: u32 = 30;
/// Pesan bantuan per IP per jendela.
pub const ASK_PER_IP: u32 = 10;
pub const FAILURE_WINDOW: Duration = Duration::from_secs(15 * 60);
pub const LOCK_FOR: Duration = Duration::from_secs(15 * 60);
const PRUNE_AT: usize = 10_000;

#[derive(Default)]
struct Entry {
    failures: u32,
    window_start: Option<Instant>,
    locked_until: Option<Instant>,
}

pub struct RateLimiter {
    inner: Mutex<HashMap<String, Entry>>,
    /// Ambang kegagalan per kunci; development dilonggarkan 3× agar pengujian manual tidak mudah terkunci.
    account_max_failures: u32,
    redis: Option<ConnectionManager>,
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
            account_max_failures: MAX_FAILURES,
            redis: None,
        }
    }
}

impl RateLimiter {
    pub fn for_env(app_env: &AppEnv, redis: Option<ConnectionManager>) -> Self {
        let multiplier = if matches!(app_env, AppEnv::Development) { 3 } else { 1 };
        Self {
            account_max_failures: MAX_FAILURES * multiplier,
            redis,
            ..Self::default()
        }
    }

    fn fail_key(key: &str) -> String {
        format!("rl:fail:{key}")
    }

    fn lock_key(key: &str) -> String {
        format!("rl:lock:{key}")
    }

    fn too_many_requests(minutes: i64) -> AppError {
        AppError::TooManyRequests(format!(
            "Terlalu banyak percobaan. Coba lagi dalam {} menit.",
            minutes.max(1)
        ))
    }

    /// Gagal (429) jika kunci sedang terkunci.
    pub async fn ensure_allowed(&self, key: &str) -> Result<(), AppError> {
        if let Some(conn) = &self.redis {
            match self.ensure_allowed_redis(conn, key).await {
                Ok(result) => return result,
                Err(err) => {
                    tracing::warn!(error = %err, key, "redis ensure_allowed gagal, fallback in-memory");
                }
            }
        }
        self.ensure_allowed_memory(key)
    }

    async fn ensure_allowed_redis(
        &self,
        conn: &ConnectionManager,
        key: &str,
    ) -> Result<Result<(), AppError>, redis::RedisError> {
        let mut conn = conn.clone();
        let ttl: i64 = conn.ttl(Self::lock_key(key)).await?;
        if ttl > 0 || ttl == -1 {
            let minutes = if ttl > 0 {
                (ttl + 59) / 60
            } else {
                LOCK_FOR.as_secs().div_ceil(60) as i64
            };
            return Ok(Err(Self::too_many_requests(minutes)));
        }
        Ok(Ok(()))
    }

    fn ensure_allowed_memory(&self, key: &str) -> Result<(), AppError> {
        let map = self.inner.lock().expect("ratelimit lock");
        let now = Instant::now();
        if let Some(until) = map.get(key).and_then(|e| e.locked_until) {
            if until > now {
                let minutes = (until - now).as_secs().div_ceil(60).max(1);
                return Err(Self::too_many_requests(minutes as i64));
            }
        }
        Ok(())
    }

    /// Catat satu kegagalan (atau satu permintaan yang dihitung).
    pub async fn record_failure(&self, key: &str) {
        self.record_failure_max(key, self.account_max_failures).await;
    }

    /// Hitung satu permintaan dengan kuota `max` per jendela. Permintaan ke-`max` dan seterusnya
    /// mengunci kunci selama `LOCK_FOR`. Dipakai untuk kuota per IP (misalnya bantuan).
    pub async fn hit(&self, key: &str, max: u32) -> Result<(), AppError> {
        self.ensure_allowed(key).await?;
        self.record_failure_max(key, max).await;
        Ok(())
    }

    /// Sama seperti `record_failure`, dengan ambang kunci yang bisa diatur.
    pub async fn record_failure_max(&self, key: &str, max: u32) {
        if let Some(conn) = &self.redis {
            match self.record_failure_redis(conn, key, max).await {
                Ok(()) => return,
                Err(err) => {
                    tracing::warn!(error = %err, key, "redis record_failure gagal, fallback in-memory");
                }
            }
        }
        self.record_failure_max_memory(key, max);
    }

    async fn record_failure_redis(
        &self,
        conn: &ConnectionManager,
        key: &str,
        max: u32,
    ) -> Result<(), redis::RedisError> {
        let mut conn = conn.clone();
        let count: i64 = conn.incr(Self::fail_key(key), 1).await?;
        if count == 1 {
            let _: () = conn
                .expire(Self::fail_key(key), FAILURE_WINDOW.as_secs() as i64)
                .await?;
        }
        if count >= max as i64 {
            let _: () = conn
                .set_ex(Self::lock_key(key), "1", LOCK_FOR.as_secs())
                .await?;
            let _: () = conn.del(Self::fail_key(key)).await?;
        }
        Ok(())
    }

    fn record_failure_max_memory(&self, key: &str, max: u32) {
        let mut map = self.inner.lock().expect("ratelimit lock");
        let now = Instant::now();
        if map.len() > PRUNE_AT {
            map.retain(|_, e| {
                e.locked_until.is_some_and(|u| u > now)
                    || e.window_start.is_some_and(|w| now.duration_since(w) < FAILURE_WINDOW)
            });
        }
        let entry = map.entry(key.to_string()).or_default();
        let window_active = entry
            .window_start
            .is_some_and(|w| now.duration_since(w) < FAILURE_WINDOW);
        if !window_active {
            entry.window_start = Some(now);
            entry.failures = 0;
        }
        entry.failures += 1;
        if entry.failures >= max {
            entry.locked_until = Some(now + LOCK_FOR);
            entry.failures = 0;
            entry.window_start = None;
        }
    }

    /// Hapus catatan setelah berhasil (login atau reset sukses).
    pub async fn clear(&self, key: &str) {
        self.inner.lock().expect("ratelimit lock").remove(key);
        if let Some(conn) = &self.redis {
            let mut conn = conn.clone();
            let _: Result<(), redis::RedisError> = conn.del(Self::fail_key(key)).await;
            let _: Result<(), redis::RedisError> = conn.del(Self::lock_key(key)).await;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn locks_after_max_failures_and_clears_on_success() {
        let limiter = RateLimiter::default();
        let key = "signin:user@example.com:Magang";
        for _ in 0..MAX_FAILURES - 1 {
            limiter.record_failure(key).await;
            assert!(limiter.ensure_allowed(key).await.is_ok());
        }
        limiter.record_failure(key).await;
        let err = limiter.ensure_allowed(key).await.unwrap_err();
        assert!(matches!(err, AppError::TooManyRequests(_)));

        // Kunci lain tidak ikut terkunci.
        assert!(limiter.ensure_allowed("signin:lain@example.com:Magang").await.is_ok());

        limiter.clear(key).await;
        assert!(limiter.ensure_allowed(key).await.is_ok());
    }

    #[tokio::test]
    async fn hit_allows_quota_then_locks() {
        let limiter = RateLimiter::default();
        let key = "ask-ip:203.0.113.7";
        for _ in 0..3 {
            assert!(limiter.hit(key, 3).await.is_ok());
        }
        // Permintaan keempat ditolak walau tidak ada kegagalan sama sekali.
        assert!(matches!(
            limiter.hit(key, 3).await,
            Err(AppError::TooManyRequests(_))
        ));
        // IP lain tidak terpengaruh.
        assert!(limiter.hit("ask-ip:198.51.100.1", 3).await.is_ok());
    }

    #[test]
    fn development_multiplier_triples_account_threshold() {
        let dev = RateLimiter::for_env(&AppEnv::Development, None);
        assert_eq!(dev.account_max_failures, MAX_FAILURES * 3);
        let prod = RateLimiter::for_env(&AppEnv::Production, None);
        assert_eq!(prod.account_max_failures, MAX_FAILURES);
    }
}
