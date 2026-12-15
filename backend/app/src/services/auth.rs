use absensi_core::{
    cek_tanggal_kerja, constant_time_eq, create_access_jwt, create_reset_token,
    decode_reset_token, hash_password, is_valid_email, otp_digest, password_needs_upgrade,
    sha256_hex, string_to_uuid_like, validate_password_policy, verify_password,
};
use bson::{doc, oid::ObjectId};
use rand::Rng;

use crate::{
    data::constants::{
        DEFAULT_ADMIN_DEPT, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_JOB, DEFAULT_ADMIN_NAME,
        DEFAULT_AVATAR_URL,
    },
    domain::models::{AbsenCounts, ResetDoc, SessionDoc, UserDoc, UserPublic},
    error::AppError,
    services::mail::send_reset_otp,
};

/// Masa berlaku OTP reset password.
const OTP_TTL_MINUTES: i64 = 15;
/// Kesalahan OTP maksimum sebelum token dibatalkan.
const MAX_OTP_ATTEMPTS: i32 = 5;

/// Masa berlaku access token (JWT di cookie `token_key`).
pub const ACCESS_TTL_MINUTES: i64 = 15;
/// Masa berlaku sesi login secara absolut. Rotasi refresh token TIDAK memperpanjangnya.
pub const SESSION_TTL_DAYS: i64 = 7;
/// Jeda setelah refresh token dipakai, dalam detik, agar permintaan paralel dari tab lain tidak mencabut sesi.
const REFRESH_REUSE_GRACE_SECS: i64 = 30;

/// Hasil rotasi sesi: access token baru (format uuid-like) dan refresh token baru.
pub struct RefreshOutput {
    pub uuid_token: String,
    pub refresh_raw: String,
}

fn session_expiry() -> bson::DateTime {
    bson::DateTime::from_chrono(chrono::Utc::now() + chrono::Duration::days(SESSION_TTL_DAYS))
}

use super::{language::canonical_job, AppServices};

pub struct SignInOutput {
    pub uuid_token: String,
    pub refresh_raw: String,
    pub csrf_raw: String,
    pub csrf_cookie_val: String,
    pub user: UserPublic,
}

impl AppServices {
    /// Membuat admin default HANYA jika `SEED_DEFAULT_ADMIN=true` dan `DEFAULT_ADMIN_PASSWORD`
    /// diisi serta memenuhi kebijakan password. Di production biarkan nonaktif.
    pub async fn ensure_default_admin(&self) -> Result<(), AppError> {
        if !self.config.seed_default_admin {
            return Ok(());
        }
        if self.users.find_default_admin().await?.is_some() {
            return Ok(());
        }
        let password = self.config.default_admin_password.as_str();
        if password.is_empty() {
            tracing::warn!("SEED_DEFAULT_ADMIN=true tetapi DEFAULT_ADMIN_PASSWORD kosong; admin default tidak dibuat");
            return Ok(());
        }
        validate_password_policy(password)
            .map_err(|e| AppError::internal(format!("DEFAULT_ADMIN_PASSWORD: {e}")))?;
        {
            self.users
                .insert(UserDoc {
                    id: None,
                    nama: DEFAULT_ADMIN_NAME.to_string(),
                    email: DEFAULT_ADMIN_EMAIL.to_string(),
                    password: hash_password(password),
                    departement: DEFAULT_ADMIN_DEPT.to_string(),
                    jobs: DEFAULT_ADMIN_JOB.to_string(),
                    role: 1,
                    photo_profile: DEFAULT_AVATAR_URL.to_string(),
                    nik: String::new(),
                    no_hp: String::new(),
                    alamat: String::new(),
                    asal_sekolah: String::new(),
                    mulai_kerja: String::new(),
                    akhir_kerja: String::new(),
                    waktu_awal_kerja: String::new(),
                    waktu_akhir_kerja: String::new(),
                    absen: AbsenCounts::default(),
                })
                .await?;
        }
        Ok(())
    }

    pub async fn sign_in(
        &self,
        email: &str,
        password: &str,
        jobs: &str,
    ) -> Result<SignInOutput, AppError> {
        if email.trim().is_empty() {
            return Err(AppError::bad_request("Email tidak boleh kosong"));
        }
        if password.is_empty() {
            return Err(AppError::bad_request("Password tidak boleh kosong"));
        }
        let jobs = canonical_job(jobs);
        if jobs.is_empty() || jobs.eq_ignore_ascii_case("none") {
            return Err(AppError::bad_request("Jobs tidak boleh kosong"));
        }

        let _ = self.ensure_default_admin().await;

        let found_user = self
            .users
            .find_by_email_and_jobs(&email.trim().to_lowercase(), jobs)
            .await?;

        // One generic message for both unknown emails and wrong passwords, plus a
        // dummy verify on the unknown-email path, so login cannot be used to
        // enumerate registered accounts by message or timing.
        let user = match found_user {
            Some(user) if verify_password(password, &user.password) => user,
            Some(_) => return Err(AppError::unauthorized("Email atau password salah")),
            None => {
                let _ = verify_password(password, &hash_password("bukan-password-pengguna"));
                return Err(AppError::unauthorized("Email atau password salah"));
            }
        };
        // Migrasi bertahap: hash SHA-256 lama diganti Argon2 saat login berhasil.
        if password_needs_upgrade(&user.password) {
            if let Some(id) = user.id {
                if let Err(err) = self
                    .users
                    .update_fields(id, doc! { "password": hash_password(password) })
                    .await
                {
                    tracing::warn!(error = %err, "gagal upgrade hash password ke Argon2");
                }
            }
        }

        if user.jobs == "Magang" || user.jobs == "Karyawan" {
            if user.mulai_kerja.is_empty() || user.akhir_kerja.is_empty() {
                return Err(AppError::forbidden(
                    "Akun mu pending, tunggu sampai 24 jam",
                ));
            }
            let active = cek_tanggal_kerja(&user.mulai_kerja, &user.akhir_kerja).map_err(|e| {
                AppError::bad_request(format!("Format tanggal kerja tidak valid: {e}"))
            })?;
            if !active {
                return Err(AppError::forbidden(
                    "Akun kamu kadaluarsa atau waktu bekerjamu belum dimulai!",
                ));
            }
        } else if user.jobs != "Admin" && user.jobs != "Sub Admin" {
            return Err(AppError::bad_request("Salah jobs gan!!"));
        }

        let user_id_hex = user.id.map(|id| id.to_hex()).unwrap_or_default();
        let jwt = create_access_jwt(
            &user_id_hex,
            &user.jobs,
            user.role,
            &self.config.secret_key,
            ACCESS_TTL_MINUTES,
        )
        .map_err(AppError::internal)?;
        let uuid_token = string_to_uuid_like(&jwt);
        let user_oid = user
            .id
            .ok_or_else(|| AppError::internal("user tanpa _id"))?;
        let refresh_raw = self
            .issue_session(user_oid, uuid::Uuid::new_v4().to_string(), session_expiry())
            .await?;
        let csrf_raw = uuid::Uuid::new_v4().to_string();
        let csrf_cookie_val = string_to_uuid_like(&csrf_raw);

        Ok(SignInOutput {
            uuid_token,
            refresh_raw,
            csrf_raw,
            csrf_cookie_val,
            user: user.into(),
        })
    }

    pub async fn sign_up(&self, mut user: UserDoc) -> Result<Option<ObjectId>, AppError> {
        user.jobs = canonical_job(&user.jobs).to_string();
        if user.email.trim().is_empty() || user.password.is_empty() || user.nama.trim().is_empty() {
            return Err(AppError::bad_request(
                "Nama, email, dan password wajib diisi",
            ));
        }
        if !is_valid_email(&user.email) {
            return Err(AppError::bad_request("Format email tidak valid"));
        }
        if user.jobs != "Magang" && user.jobs != "Karyawan" {
            return Err(AppError::bad_request("Jobs harus Magang atau Karyawan"));
        }
        if self.users.find_by_email(&user.email).await?.is_some() {
            return Err(AppError::bad_request("Email sudah terdaftar"));
        }
        self.users.insert(user).await
    }

    /// Membuat refresh token baru dan menyimpan hash-nya dalam satu keluarga sesi.
    async fn issue_session(
        &self,
        user_id: ObjectId,
        family_id: String,
        session_expires_at: bson::DateTime,
    ) -> Result<String, AppError> {
        let raw = format!(
            "{}{}",
            uuid::Uuid::new_v4().simple(),
            uuid::Uuid::new_v4().simple()
        );
        self.sessions
            .insert(SessionDoc {
                token_hash: sha256_hex(&raw),
                family_id,
                user_id,
                session_expires_at,
                used: false,
                used_at: None,
            })
            .await?;
        Ok(raw)
    }

    /// Menukar refresh token (rotasi). Token lama hanya bisa dipakai sekali.
    /// Pemakaian ulang setelah masa tenggang dianggap pencurian: seluruh keluarga sesi dicabut.
    pub async fn refresh_session(&self, raw: &str) -> Result<RefreshOutput, AppError> {
        let unauthorized = || AppError::unauthorized("Sesi berakhir, silakan login kembali");
        let hash = sha256_hex(raw);
        let doc = self
            .sessions
            .find_by_hash(&hash)
            .await?
            .ok_or_else(unauthorized)?;
        let now = chrono::Utc::now();

        if doc.session_expires_at.to_chrono() <= now {
            self.sessions.delete_family(&doc.family_id).await?;
            return Err(unauthorized());
        }
        if doc.used {
            let within_grace = doc
                .used_at
                .is_some_and(|t| (now - t.to_chrono()).num_seconds() < REFRESH_REUSE_GRACE_SECS);
            if !within_grace {
                self.sessions.delete_family(&doc.family_id).await?;
            }
            return Err(unauthorized());
        }
        if !self.sessions.mark_used(&hash).await? {
            // Kalah balapan dengan permintaan paralel: tolak tanpa mencabut sesi.
            return Err(unauthorized());
        }

        let user = match self.users.find_by_id(doc.user_id).await? {
            Some(user) => user,
            None => {
                self.sessions.delete_family(&doc.family_id).await?;
                return Err(unauthorized());
            }
        };
        let access = create_access_jwt(
            &doc.user_id.to_hex(),
            &user.jobs,
            user.role,
            &self.config.secret_key,
            ACCESS_TTL_MINUTES,
        )
        .map_err(AppError::internal)?;
        let refresh_raw = self
            .issue_session(doc.user_id, doc.family_id.clone(), doc.session_expires_at)
            .await?;
        Ok(RefreshOutput {
            uuid_token: string_to_uuid_like(&access),
            refresh_raw,
        })
    }

    /// Mencabut sesi dari refresh token (logout). Token tidak dikenal tidak menghasilkan error.
    pub async fn revoke_session(&self, raw: &str) -> Result<(), AppError> {
        if let Some(doc) = self.sessions.find_by_hash(&sha256_hex(raw)).await? {
            self.sessions.delete_family(&doc.family_id).await?;
        }
        Ok(())
    }

    pub async fn change_password(
        &self,
        user_id: ObjectId,
        old_pw: &str,
        new_pw: &str,
        confirm_pw: &str,
    ) -> Result<(), AppError> {
        if new_pw.is_empty() || new_pw != confirm_pw {
            return Err(AppError::bad_request(
                "Password baru dan konfirmasi tidak cocok",
            ));
        }
        validate_password_policy(new_pw).map_err(|e| AppError::bad_request(e.to_string()))?;
        let user = self
            .users
            .find_by_id(user_id)
            .await?
            .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;
        if !verify_password(old_pw, &user.password) {
            return Err(AppError::bad_request("Password lama salah"));
        }
        self.users
            .update_fields(user_id, doc! { "password": hash_password(new_pw) })
            .await
    }

    /// Membuat OTP dan mengirimnya lewat email. Respons tidak pernah memuat OTP.
    /// Jika email/jobs tidak ada, tetap dikembalikan token acak yang tidak punya catatan,
    /// sehingga respons tidak membocorkan keberadaan akun.
    pub async fn request_forget_otp(&self, email: &str, jobs: &str) -> Result<String, AppError> {
        let email_norm = email.trim().to_lowercase();
        let limiter_key = format!("forget:{email_norm}");
        self.limiter.ensure_allowed(&limiter_key)?;
        self.limiter.record_failure(&limiter_key);

        let jti = uuid::Uuid::new_v4().to_string();
        let user = self
            .users
            .find_by_email_and_jobs(&email_norm, canonical_job(jobs))
            .await?;
        if let Some(user) = user {
            let otp = format!("{:06}", rand::thread_rng().gen_range(0..1_000_000u32));
            let expires_at = chrono::Utc::now() + chrono::Duration::minutes(OTP_TTL_MINUTES);
            self.resets
                .insert(ResetDoc {
                    jti: jti.clone(),
                    email: user.email.clone(),
                    otp_digest: otp_digest(&self.config.secret_key, &jti, &otp),
                    attempts: 0,
                    used: false,
                    expires_at: bson::DateTime::from_chrono(expires_at),
                })
                .await?;
            // Kegagalan kirim tidak dikembalikan ke klien: respons harus sama untuk akun ada/tidak
            // (anti enumerasi). Kegagalan dicatat di log untuk ditindaklanjuti admin.
            if let Err(err) = send_reset_otp(&self.config, &user.email, &otp).await {
                tracing::error!(error = %err.to_string(), "gagal mengirim OTP reset password");
            }
        }
        create_reset_token(&jti, &self.config.secret_key, OTP_TTL_MINUTES)
            .map_err(AppError::internal)
    }

    /// Verifikasi OTP lalu ganti password. OTP hanya bisa dipakai sekali dan dibatasi 5 kali salah.
    pub async fn reset_password_with_otp(
        &self,
        token: &str,
        otp: &str,
        new_pw: &str,
    ) -> Result<(), AppError> {
        if new_pw.is_empty() {
            return Err(AppError::bad_request("Password baru tidak boleh kosong"));
        }
        validate_password_policy(new_pw).map_err(|e| AppError::bad_request(e.to_string()))?;
        let invalid = || AppError::bad_request("Token OTP tidak valid atau kadaluarsa");

        let claims = decode_reset_token(token, &self.config.secret_key).map_err(|_| invalid())?;
        let limiter_key = format!("reset:{}", claims.jti);
        self.limiter.ensure_allowed(&limiter_key)?;

        let record = self
            .resets
            .find_by_jti(&claims.jti)
            .await?
            .filter(|r| !r.used && r.expires_at.to_chrono() > chrono::Utc::now())
            .ok_or_else(invalid)?;

        let given = otp_digest(&self.config.secret_key, &claims.jti, otp.trim());
        if !constant_time_eq(given.as_bytes(), record.otp_digest.as_bytes()) {
            self.limiter.record_failure(&limiter_key);
            let attempts = self.resets.increment_attempts(&claims.jti).await?;
            if attempts >= MAX_OTP_ATTEMPTS {
                self.resets.mark_used(&claims.jti).await?;
            }
            return Err(AppError::bad_request("Kode OTP salah"));
        }

        // Konsumsi atomik: dua permintaan paralel dengan OTP benar tidak bisa sama-sama lolos.
        if !self.resets.mark_used(&claims.jti).await? {
            return Err(invalid());
        }
        self.limiter.clear(&limiter_key);
        self.users
            .update_password_by_email(&record.email, &hash_password(new_pw))
            .await
    }
}
