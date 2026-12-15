use absensi_core::{
    cek_tanggal_kerja, create_jwt, create_otp_jwt, decode_otp_jwt, hash_password, is_valid_email,
    string_to_uuid_like, validate_password_policy, verify_password,
};
use bson::{doc, oid::ObjectId};
use rand::Rng;

use crate::{
    data::constants::{
        DEFAULT_ADMIN_DEPT, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_JOB, DEFAULT_ADMIN_NAME,
        DEFAULT_ADMIN_PASSWORD, DEFAULT_AVATAR_URL,
    },
    domain::models::{AbsenCounts, UserDoc, UserPublic},
    error::AppError,
};

use super::{language::canonical_job, AppServices};

pub struct SignInOutput {
    pub uuid_token: String,
    pub csrf_raw: String,
    pub csrf_cookie_val: String,
    pub user: UserPublic,
}

impl AppServices {
    pub async fn ensure_default_admin(&self) -> Result<(), AppError> {
        if self.users.find_default_admin().await?.is_none() {
            self.users
                .insert(UserDoc {
                    id: None,
                    nama: DEFAULT_ADMIN_NAME.to_string(),
                    email: DEFAULT_ADMIN_EMAIL.to_string(),
                    password: hash_password(DEFAULT_ADMIN_PASSWORD),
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

        let user = self
            .users
            .find_by_email_and_jobs(&email.trim().to_lowercase(), jobs)
            .await?
            .ok_or_else(|| AppError::unauthorized("Email Salah"))?;

        if !verify_password(password, &user.password) {
            return Err(AppError::unauthorized("Password Salah"));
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
        let jwt = create_jwt(
            &user_id_hex,
            &user.jobs,
            user.role,
            &self.config.secret_key,
            24,
        )?;
        let uuid_token = string_to_uuid_like(&jwt);
        let csrf_raw = uuid::Uuid::new_v4().to_string();
        let csrf_cookie_val = string_to_uuid_like(&csrf_raw);

        Ok(SignInOutput {
            uuid_token,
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

    pub async fn request_forget_otp(
        &self,
        email: &str,
        jobs: &str,
    ) -> Result<(String, String), AppError> {
        let user = self
            .users
            .find_by_email_and_jobs(&email.trim().to_lowercase(), canonical_job(jobs))
            .await?
            .ok_or_else(|| AppError::bad_request("Email atau jobs tidak ditemukan"))?;
        let otp_str = rand::thread_rng().gen_range(100_000..999_999).to_string();
        let token = create_otp_jwt(&user.email, &otp_str, &self.config.secret_key, 15)?;
        Ok((token, otp_str))
    }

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
        let claims = decode_otp_jwt(token, &self.config.secret_key)
            .map_err(|_| AppError::bad_request("Token OTP tidak valid atau kadaluarsa"))?;
        if claims.otp != otp.trim() {
            return Err(AppError::bad_request("Kode OTP salah"));
        }
        self.users
            .update_password_by_email(&claims.email, &hash_password(new_pw))
            .await
    }
}
