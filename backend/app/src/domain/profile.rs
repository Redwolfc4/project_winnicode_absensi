//! Aturan validasi field profil. Murni (tanpa I/O) agar mudah diuji; dicerminkan oleh skema Zod
//! di `frontend/src/dto/profile.ts`. Backend tetap sumber kebenaran: klien bisa dilewati.

use crate::error::AppError;

pub const NAME_MAX: usize = 100;
pub const SCHOOL_MAX: usize = 100;
pub const ADDRESS_MAX: usize = 255;
pub const NIK_LEN: usize = 16;
pub const PHONE_MIN: usize = 8;
pub const PHONE_MAX: usize = 15;

/// Field profil dari form. `None` = tidak dikirim (tidak diubah); string kosong = dikosongkan.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct ProfileFields {
    pub nama: Option<String>,
    pub nik: Option<String>,
    pub no_hp: Option<String>,
    pub alamat: Option<String>,
    pub asal_sekolah: Option<String>,
}

impl ProfileFields {
    /// Menerima satu field form berdasarkan namanya, lalu memvalidasi dan menormalkan nilainya.
    pub fn set(&mut self, field: &str, raw: &str) -> Result<(), AppError> {
        match field {
            "nama" => self.nama = Some(plain_text(raw, "Nama", NAME_MAX, true)?),
            "nik" => self.nik = Some(nik(raw)?),
            "no_hp" => self.no_hp = Some(phone(raw)?),
            "alamat" => self.alamat = Some(plain_text(raw, "Alamat", ADDRESS_MAX, false)?),
            "asal_sekolah" => {
                self.asal_sekolah = Some(plain_text(raw, "Asal sekolah / univ", SCHOOL_MAX, false)?)
            }
            other => return Err(AppError::bad_request(format!("Field tidak dikenal: {other}"))),
        }
        Ok(())
    }
}

/// Teks bebas: di-trim, dibatasi panjangnya (dalam karakter), tanpa karakter kontrol
/// (selain baris baru) dan tanpa `<` `>` agar tidak bisa menyisipkan markup.
fn plain_text(raw: &str, label: &str, max: usize, required: bool) -> Result<String, AppError> {
    let value = raw.trim();
    if required && value.is_empty() {
        return Err(AppError::bad_request(format!("{label} wajib diisi")));
    }
    if value.chars().count() > max {
        return Err(AppError::bad_request(format!("{label} maksimal {max} karakter")));
    }
    if value.chars().any(|c| (c.is_control() && c != '\n') || c == '<' || c == '>') {
        return Err(AppError::bad_request(format!("{label} mengandung karakter yang tidak diizinkan")));
    }
    Ok(value.to_string())
}

/// NIK: kosong (belum diisi) atau tepat 16 digit.
fn nik(raw: &str) -> Result<String, AppError> {
    let value = raw.trim();
    if !value.is_empty() && !(value.len() == NIK_LEN && value.bytes().all(|b| b.is_ascii_digit())) {
        return Err(AppError::bad_request("NIK harus 16 digit angka"));
    }
    Ok(value.to_string())
}

/// No. HP: kosong atau 8-15 digit angka (sama dengan input angka-saja di klien).
fn phone(raw: &str) -> Result<String, AppError> {
    let value = raw.trim();
    let valid = value.is_empty()
        || ((PHONE_MIN..=PHONE_MAX).contains(&value.len()) && value.bytes().all(|b| b.is_ascii_digit()));
    if !valid {
        return Err(AppError::bad_request(format!(
            "No. HP harus {PHONE_MIN}-{PHONE_MAX} digit angka"
        )));
    }
    Ok(value.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(field: &str, raw: &str) -> Result<ProfileFields, AppError> {
        let mut f = ProfileFields::default();
        f.set(field, raw).map(|_| f)
    }

    #[test]
    fn name_is_trimmed_required_and_bounded() {
        assert_eq!(set("nama", "  Budi Santoso ").unwrap().nama.as_deref(), Some("Budi Santoso"));
        assert!(set("nama", "   ").is_err());
        assert!(set("nama", &"a".repeat(NAME_MAX)).is_ok());
        assert!(set("nama", &"a".repeat(NAME_MAX + 1)).is_err());
        // Batas dihitung per karakter, bukan per byte.
        assert!(set("nama", &"é".repeat(NAME_MAX)).is_ok());
    }

    #[test]
    fn markup_and_control_characters_are_rejected() {
        assert!(set("nama", "<script>alert(1)</script>").is_err());
        assert!(set("alamat", "Jl. Mawar <b>1</b>").is_err());
        assert!(set("asal_sekolah", "SMK\u{0}N 1").is_err());
        assert!(set("alamat", "baris1\u{7}baris2").is_err());
        // Baris baru boleh di alamat.
        assert!(set("alamat", "Jl. Mawar 1\nRT 02").is_ok());
    }

    #[test]
    fn nik_is_empty_or_exactly_16_digits() {
        assert!(set("nik", "").is_ok());
        assert!(set("nik", "3201010101010001").is_ok());
        assert!(set("nik", "320101010101000").is_err()); // 15
        assert!(set("nik", "32010101010100012").is_err()); // 17
        assert!(set("nik", "32010101010100AB").is_err());
        assert!(set("nik", "３２０１０１０１０１０１０００１").is_err()); // digit fullwidth
    }

    #[test]
    fn phone_is_empty_or_8_to_15_digits() {
        assert!(set("no_hp", "").is_ok());
        assert!(set("no_hp", "081234567890").is_ok());
        assert!(set("no_hp", "1234567").is_err());
        assert!(set("no_hp", "1234567890123456").is_err());
        assert!(set("no_hp", "+6281234567").is_err());
    }

    #[test]
    fn address_and_school_are_optional_but_bounded() {
        assert!(set("alamat", "").is_ok());
        assert!(set("alamat", &"a".repeat(ADDRESS_MAX + 1)).is_err());
        assert!(set("asal_sekolah", &"a".repeat(SCHOOL_MAX + 1)).is_err());
    }

    #[test]
    fn unknown_fields_are_rejected_including_photo_key_injection() {
        assert!(set("photo_profile", "avatars/other-user/x.png").is_err());
        assert!(set("role", "1").is_err());
        assert!(set("email", "a@b.c").is_err());
    }
}
