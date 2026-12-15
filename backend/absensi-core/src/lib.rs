use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime, Utc};
use chrono_tz::Asia::Jakarta;
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::sync::OnceLock;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("Invalid base64/uuid-like token: {0}")]
    InvalidTokenEncoding(String),
    #[error("Invalid UTF-8 in decoded token")]
    InvalidUtf8,
    #[error("JWT error: {0}")]
    Jwt(#[from] jsonwebtoken::errors::Error),
    #[error("Invalid date or time format: {0}")]
    InvalidDateTime(String),
    #[error("{0}")]
    InvalidPassword(String),
    #[error("{0}")]
    InvalidProfile(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Claims {
    #[serde(rename = "_id")]
    pub user_id: String,
    pub jobs: String,
    pub role: i32,
    pub exp: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OtpClaims {
    pub email: String,
    pub otp: String,
    pub exp: usize,
}

/// Hash password with SHA-256 hex digest (compatible with Python `hashlib.sha256`).
pub fn hash_password(password: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(password.as_bytes());
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Verify a plaintext password against a stored SHA-256 hex digest.
pub fn verify_password(password: &str, stored_hash: &str) -> bool {
    hash_password(password) == stored_hash
}

/// Password policy for every new password: at least 8 characters containing an
/// uppercase letter, a lowercase letter, a digit, and a symbol.
/// Mirrors `PASSWORD_RULES` in the frontend Zod schemas.
pub fn validate_password_policy(password: &str) -> Result<(), CoreError> {
    let invalid = |msg: &str| Err(CoreError::InvalidPassword(msg.to_string()));
    if password.chars().count() < 8 {
        return invalid("Password minimal 8 karakter");
    }
    if !password.chars().any(|c| c.is_ascii_uppercase()) {
        return invalid("Password harus mengandung huruf besar (A-Z)");
    }
    if !password.chars().any(|c| c.is_ascii_lowercase()) {
        return invalid("Password harus mengandung huruf kecil (a-z)");
    }
    if !password.chars().any(|c| c.is_ascii_digit()) {
        return invalid("Password harus mengandung angka (0-9)");
    }
    if !password.chars().any(|c| !c.is_ascii_alphanumeric()) {
        return invalid("Password harus mengandung simbol (!@#$%^&*)");
    }
    Ok(())
}

/// Basic email shape check: non-empty local/domain parts, one `@`, a dot in the
/// domain, and no whitespace.
pub fn is_valid_email(email: &str) -> bool {
    let email = email.trim();
    if email.is_empty() || email.chars().any(|c| c.is_whitespace()) {
        return false;
    }
    let mut parts = email.split('@');
    let (local, domain) = match (parts.next(), parts.next(), parts.next()) {
        (Some(local), Some(domain), None) => (local, domain),
        _ => return false,
    };
    !local.is_empty()
        && domain.len() > 1
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
}

/// Convert a string to the UUID-like URL-safe base64 format used by `absensiMethod.py`.
pub fn string_to_uuid_like(data: &str) -> String {
    let encoded = URL_SAFE_NO_PAD.encode(data.as_bytes());
    let slice = |start: usize, end: usize| -> &str {
        if start >= encoded.len() {
            ""
        } else {
            &encoded[start..end.min(encoded.len())]
        }
    };
    let rest = if encoded.len() > 20 {
        &encoded[20..]
    } else {
        ""
    };
    format!(
        "{}-{}-{}-{}-{}",
        slice(0, 8),
        slice(8, 12),
        slice(12, 16),
        slice(16, 20),
        rest
    )
}

/// Decode a UUID-like token back to the original UTF-8 string.
pub fn uuid_like_to_string(uuid_like: &str) -> Result<String, CoreError> {
    let cleaned = uuid_like.replace('-', "");
    let bytes = URL_SAFE_NO_PAD
        .decode(cleaned.as_bytes())
        .map_err(|e| CoreError::InvalidTokenEncoding(e.to_string()))?;
    String::from_utf8(bytes).map_err(|_| CoreError::InvalidUtf8)
}

/// Create an HS256 JWT matching Python's `signInPayload`.
pub fn create_jwt(
    user_id: &str,
    jobs: &str,
    role: i32,
    secret: &str,
    ttl_hours: i64,
) -> Result<String, CoreError> {
    let exp = (Utc::now() + Duration::hours(ttl_hours)).timestamp() as usize;
    let claims = Claims {
        user_id: user_id.to_string(),
        jobs: jobs.to_string(),
        role,
        exp,
    };
    Ok(encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )?)
}

/// Decode and validate an HS256 JWT.
pub fn decode_jwt(token: &str, secret: &str) -> Result<Claims, CoreError> {
    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )?;
    Ok(data.claims)
}

/// Create an OTP JWT for forgot-password flow.
pub fn create_otp_jwt(
    email: &str,
    otp: &str,
    secret: &str,
    ttl_minutes: i64,
) -> Result<String, CoreError> {
    let exp = (Utc::now() + Duration::minutes(ttl_minutes)).timestamp() as usize;
    let claims = OtpClaims {
        email: email.to_string(),
        otp: otp.to_string(),
        exp,
    };
    Ok(encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )?)
}

/// Decode an OTP JWT.
pub fn decode_otp_jwt(token: &str, secret: &str) -> Result<OtpClaims, CoreError> {
    let data = decode::<OtpClaims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )?;
    Ok(data.claims)
}

/// Current naive datetime in `Asia/Jakarta` (WIB).
pub fn now_jakarta() -> NaiveDateTime {
    Utc::now().with_timezone(&Jakarta).naive_local()
}

/// Validate `"YYYY-MM-DDTHH:MM"` datetime strings.
pub fn is_valid_datetime_format(value: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$").expect("valid regex"));
    re.is_match(value)
}

/// Convert `"10.00"` -> `"10:00"`.
pub fn format_time(value: &str) -> Result<String, CoreError> {
    let parsed = NaiveTime::parse_from_str(value.trim(), "%H.%M")
        .map_err(|e| CoreError::InvalidDateTime(e.to_string()))?;
    Ok(parsed.format("%H:%M").to_string())
}

/// Convert `"12 May 2003"` -> `"2003-05-12"`.
pub fn format_date(value: &str) -> Result<String, CoreError> {
    let parsed = NaiveDate::parse_from_str(value.trim(), "%d %B %Y")
        .map_err(|e| CoreError::InvalidDateTime(e.to_string()))?;
    Ok(parsed.format("%Y-%m-%d").to_string())
}

/// Parse `"%d %B %Y"` case-insensitively (since MongoDB stores lowercase month names).
pub fn parse_tanggal_indo_en(value: &str) -> Result<NaiveDate, CoreError> {
    NaiveDate::parse_from_str(value.trim(), "%d %B %Y")
        .map_err(|e| CoreError::InvalidDateTime(format!("{value}: {e}")))
}

/// Check if `today` is within `[awal_kerja, akhir_kerja]` inclusive.
pub fn cek_tanggal_kerja_at(
    awal_kerja_str: &str,
    akhir_kerja_str: &str,
    today: NaiveDate,
) -> Result<bool, CoreError> {
    let awal = parse_tanggal_indo_en(awal_kerja_str)?;
    let akhir = parse_tanggal_indo_en(akhir_kerja_str)?;
    Ok(awal <= today && today <= akhir)
}

/// Check if today in `Asia/Jakarta` is within `[awal_kerja, akhir_kerja]`.
pub fn cek_tanggal_kerja(awal_kerja_str: &str, akhir_kerja_str: &str) -> Result<bool, CoreError> {
    cek_tanggal_kerja_at(awal_kerja_str, akhir_kerja_str, now_jakarta().date())
}

/// Port of `absensiMethod.pick_delta`: returns the lowest matching breakpoint in `[30, 25, ..., -20]`.
pub fn pick_delta(diff_minutes: i64) -> Option<i64> {
    const BREAKPOINTS: [i64; 11] = [30, 25, 20, 15, 10, 5, 0, -5, -10, -15, -20];
    let mut bp_ke: Option<i64> = None;
    for bp in BREAKPOINTS {
        if diff_minutes <= bp && diff_minutes >= BREAKPOINTS[BREAKPOINTS.len() - 1] {
            bp_ke = Some(bp);
        }
    }
    bp_ke.filter(|&v| v != 0)
}

/// Wajib diisi saat daftar: departemen, NIK, nomor HP, dan asal sekolah/universitas.
/// Aturan format harus sama dengan skema zod di frontend (`SignUpSchema`).
pub fn validate_signup_profile(
    departement: &str,
    nik: &str,
    no_hp: &str,
    asal_sekolah: &str,
) -> Result<(), CoreError> {
    let invalid = |msg: &str| Err(CoreError::InvalidProfile(msg.to_string()));
    if departement.trim().is_empty() {
        return invalid("Departemen wajib diisi");
    }
    let nik = nik.trim();
    if nik.is_empty() {
        return invalid("NIK wajib diisi");
    }
    static NIK_RE: OnceLock<Regex> = OnceLock::new();
    let nik_re = NIK_RE.get_or_init(|| Regex::new(r"^\d{16}$").expect("valid regex"));
    if !nik_re.is_match(nik) {
        return invalid("NIK harus 16 digit angka");
    }
    let no_hp = no_hp.trim();
    if no_hp.is_empty() {
        return invalid("Nomor HP wajib diisi");
    }
    static HP_RE: OnceLock<Regex> = OnceLock::new();
    let hp_re = HP_RE.get_or_init(|| Regex::new(r"^(\+62|62|0)8\d{7,12}$").expect("valid regex"));
    let normalized: String = no_hp.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    if !hp_re.is_match(&normalized) {
        return invalid("Format nomor HP tidak valid");
    }
    if asal_sekolah.trim().is_empty() {
        return invalid("Asal sekolah / universitas wajib diisi");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_matches_python_admin123() {
        // hashlib.sha256(b"admin123").hexdigest()
        assert_eq!(
            hash_password("admin123"),
            "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9"
        );
        assert!(verify_password(
            "admin123",
            "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9"
        ));
        assert!(!verify_password("wrong", "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9"));
    }

    #[test]
    fn uuid_like_roundtrip() {
        let original = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig";
        let encoded = string_to_uuid_like(original);
        assert!(encoded.contains('-'));
        let decoded = uuid_like_to_string(&encoded).expect("decode should succeed");
        assert_eq!(decoded, original);
    }

    #[test]
    fn jwt_roundtrip() {
        let secret = "super-secret-key";
        let token = create_jwt("5f8c0c8b3b9b5c002f3e93e5", "Magang", 3, secret, 24)
            .expect("jwt encode");
        let claims = decode_jwt(&token, secret).expect("jwt decode");
        assert_eq!(claims.user_id, "5f8c0c8b3b9b5c002f3e93e5");
        assert_eq!(claims.jobs, "Magang");
        assert_eq!(claims.role, 3);
    }

    #[test]
    fn datetime_and_format_helpers() {
        assert!(is_valid_datetime_format("2026-12-14T18:30"));
        assert!(!is_valid_datetime_format("2026-12-14 18:30"));
        assert_eq!(format_time("08.30").unwrap(), "08:30");
        assert_eq!(format_date("12 May 2003").unwrap(), "2003-05-12");
        assert_eq!(format_date("12 may 2003").unwrap(), "2003-05-12");
    }

    #[test]
    fn cek_tanggal_kerja_bounds() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 14).unwrap();
        assert!(cek_tanggal_kerja_at("01 December 2026", "31 December 2026", today).unwrap());
        assert!(!cek_tanggal_kerja_at("01 January 2026", "30 November 2026", today).unwrap());
    }

    #[test]
    fn pick_delta_breakpoints() {
        assert_eq!(pick_delta(35), None);
        assert_eq!(pick_delta(28), Some(30));
        assert_eq!(pick_delta(12), Some(15));
        assert_eq!(pick_delta(-18), Some(-15));
        assert_eq!(pick_delta(-25), None);
    }

    #[test]
    fn signup_profile_requires_all_fields() {
        assert!(validate_signup_profile("IT", "3201012345678901", "081234567890", "UI").is_ok());
        assert!(validate_signup_profile("IT", "3201012345678901", "+62 812-3456-7890", "UI").is_ok());
        assert!(validate_signup_profile("", "3201012345678901", "081234567890", "UI").is_err());
        assert!(validate_signup_profile("IT", "", "081234567890", "UI").is_err());
        assert!(validate_signup_profile("IT", "320101234567890", "081234567890", "UI").is_err());
        assert!(validate_signup_profile("IT", "3201012345678901", "", "UI").is_err());
        assert!(validate_signup_profile("IT", "3201012345678901", "12345", "UI").is_err());
        assert!(validate_signup_profile("IT", "3201012345678901", "081234567890", "  ").is_err());
    }

    #[test]
    fn password_policy_requires_all_rules() {
        assert!(validate_password_policy("Sandi#2026").is_ok());
        assert!(validate_password_policy("Abcdef1!").is_ok());

        let cases = [
            ("Ab1!", "Password minimal 8 karakter"),
            ("abcdef1!", "Password harus mengandung huruf besar (A-Z)"),
            ("ABCDEF1!", "Password harus mengandung huruf kecil (a-z)"),
            ("Abcdefg!", "Password harus mengandung angka (0-9)"),
            ("Abcdef12", "Password harus mengandung simbol (!@#$%^&*)"),
        ];
        for (password, expected_msg) in cases {
            let err = validate_password_policy(password).unwrap_err();
            assert_eq!(err.to_string(), expected_msg, "password: {password}");
        }
    }

    #[test]
    fn email_shape_validation() {
        assert!(is_valid_email("nama@gmail.com"));
        assert!(is_valid_email("a.b@mail.co.id"));
        assert!(!is_valid_email(""));
        assert!(!is_valid_email("tanpa-at.com"));
        assert!(!is_valid_email("ganda@@mail.com"));
        assert!(!is_valid_email("nodomain@com"));
        assert!(!is_valid_email("spasi @mail.com"));
        assert!(!is_valid_email("@mail.com"));
    }
}
