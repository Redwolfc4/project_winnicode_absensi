//! Pembatas percobaan untuk login, permintaan OTP, dan verifikasi OTP.
//!
//! Aturan: 5 kegagalan dalam 15 menit mengunci kunci (email/username/token) selama 15 menit.
//! Penyimpanan di memori: cukup untuk satu instance. Untuk beberapa instance, pindahkan ke Redis/Mongo.

use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

use crate::error::AppError;

pub const MAX_FAILURES: u32 = 5;
pub const FAILURE_WINDOW: Duration = Duration::from_secs(15 * 60);
pub const LOCK_FOR: Duration = Duration::from_secs(15 * 60);
const PRUNE_AT: usize = 10_000;

#[derive(Default)]
struct Entry {
    failures: u32,
    window_start: Option<Instant>,
    locked_until: Option<Instant>,
}

#[derive(Default)]
pub struct RateLimiter {
    inner: Mutex<HashMap<String, Entry>>,
}

impl RateLimiter {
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
        if entry.failures >= MAX_FAILURES {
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
}
