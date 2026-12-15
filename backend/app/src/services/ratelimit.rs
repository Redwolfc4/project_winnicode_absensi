//! Pembatas percobaan untuk login, permintaan OTP, dan verifikasi OTP.
//!
//! Aturan: 5 kegagalan dalam 15 menit mengunci kunci (email/username/token) selama 15 menit.
//! Penyimpanan di memori: cukup untuk satu instance. Untuk beberapa instance, pindahkan ke Redis/Mongo.

use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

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
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
            account_max_failures: MAX_FAILURES,
        }
    }
}

impl RateLimiter {
    pub fn for_env(app_env: &AppEnv) -> Self {
        let multiplier = if matches!(app_env, AppEnv::Development) { 3 } else { 1 };
        Self {
            account_max_failures: MAX_FAILURES * multiplier,
            ..Self::default()
        }
    }

    /// Gagal (429) jika kunci sedang terkunci.
    pub fn ensure_allowed(&self, key: &str) -> Result<(), AppError> {
        let map = self.inner.lock().expect("ratelimit lock");
        let now = Instant::now();
        if let Some(until) = map.get(key).and_then(|e| e.locked_until) {
            if until > now {
                let minutes = (until - now).as_secs().div_ceil(60).max(1);
                return Err(AppError::TooManyRequests(format!(
                    "Terlalu banyak percobaan. Coba lagi dalam {minutes} menit."
                )));
            }
        }
        Ok(())
    }

    /// Catat satu kegagalan (atau satu permintaan yang dihitung).
    pub fn record_failure(&self, key: &str) {
        self.record_failure_max(key, self.account_max_failures);
    }

    /// Hitung satu permintaan dengan kuota `max` per jendela. Permintaan ke-`max` dan seterusnya
    /// mengunci kunci selama `LOCK_FOR`. Dipakai untuk kuota per IP (misalnya bantuan).
    pub fn hit(&self, key: &str, max: u32) -> Result<(), AppError> {
        self.ensure_allowed(key)?;
        self.record_failure_max(key, max);
        Ok(())
    }

    /// Sama seperti `record_failure`, dengan ambang kunci yang bisa diatur.
    pub fn record_failure_max(&self, key: &str, max: u32) {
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
    pub fn clear(&self, key: &str) {
        self.inner.lock().expect("ratelimit lock").remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locks_after_max_failures_and_clears_on_success() {
        let limiter = RateLimiter::default();
        let key = "signin:user@example.com:Magang";
        for _ in 0..MAX_FAILURES - 1 {
            limiter.record_failure(key);
            assert!(limiter.ensure_allowed(key).is_ok());
        }
        limiter.record_failure(key);
        let err = limiter.ensure_allowed(key).unwrap_err();
        assert!(matches!(err, AppError::TooManyRequests(_)));

        // Kunci lain tidak ikut terkunci.
        assert!(limiter.ensure_allowed("signin:lain@example.com:Magang").is_ok());

        limiter.clear(key);
        assert!(limiter.ensure_allowed(key).is_ok());
    }

    #[test]
    fn hit_allows_quota_then_locks() {
        let limiter = RateLimiter::default();
        let key = "ask-ip:203.0.113.7";
        for _ in 0..3 {
            assert!(limiter.hit(key, 3).is_ok());
        }
        // Permintaan keempat ditolak walau tidak ada kegagalan sama sekali.
        assert!(matches!(
            limiter.hit(key, 3),
            Err(AppError::TooManyRequests(_))
        ));
        // IP lain tidak terpengaruh.
        assert!(limiter.hit("ask-ip:198.51.100.1", 3).is_ok());
    }
}
