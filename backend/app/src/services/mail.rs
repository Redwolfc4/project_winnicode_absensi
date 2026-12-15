//! Pengiriman email OTP reset password lewat SMTP.

use lettre::{
    message::header::ContentType, transport::smtp::authentication::Credentials,
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
};

use crate::{config::AppConfig, error::AppError};

pub async fn send_reset_otp(cfg: &AppConfig, to: &str, otp: &str) -> Result<(), AppError> {
    if cfg.smtp_host.trim().is_empty() || cfg.smtp_from.trim().is_empty() {
        return Err(AppError::bad_request(
            "Layanan email belum dikonfigurasi. Hubungi admin untuk reset password.",
        ));
    }
    let from = cfg
        .smtp_from
        .parse()
        .map_err(|e| AppError::internal(format!("SMTP_FROM tidak valid: {e}")))?;
    let to = to
        .parse()
        .map_err(|_| AppError::bad_request("Alamat email tujuan tidak valid"))?;
    let message = Message::builder()
        .from(from)
        .to(to)
        .subject("Kode reset password AbsensiKu")
        .header(ContentType::TEXT_PLAIN)
        .body(format!(
            "Kode OTP reset password Anda: {otp}\n\nKode berlaku 15 menit dan hanya bisa dipakai sekali. \
             Jika Anda tidak meminta reset password, abaikan email ini."
        ))
        .map_err(AppError::internal)?;

    // Port 465 memakai TLS langsung (implicit). Port lain (587) memakai STARTTLS yang WAJIB:
    // jika server tidak menawarkan TLS, pengiriman gagal daripada OTP dikirim plaintext.
    let builder = if cfg.smtp_port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&cfg.smtp_host)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&cfg.smtp_host)
    }
    .map_err(AppError::internal)?;
    let mut transport = builder.port(cfg.smtp_port);
    if !cfg.smtp_user.is_empty() {
        transport = transport.credentials(Credentials::new(
            cfg.smtp_user.clone(),
            cfg.smtp_password.clone(),
        ));
    }
    transport
        .build()
        .send(message)
        .await
        .map_err(AppError::internal)?;
    Ok(())
}
