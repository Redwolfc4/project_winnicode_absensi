use crate::absensi_core::now_jakarta;
use bson::oid::ObjectId;

use crate::{domain::models::FaqDoc, error::AppError};

use super::{language::canonical_support_status, AppServices};

const MAX_NAME_CHARS: usize = 100;
const MAX_EMAIL_CHARS: usize = 254;
const MAX_MESSAGE_CHARS: usize = 2000;

impl AppServices {
    pub async fn ask_support(&self, name: &str, email: &str, message: &str) -> Result<String, AppError> {
        if name.trim().is_empty() || email.trim().is_empty() || message.trim().is_empty() {
            return Err(AppError::bad_request(
                "Nama, email, dan pesan wajib diisi",
            ));
        }
        if name.chars().count() > MAX_NAME_CHARS
            || email.chars().count() > MAX_EMAIL_CHARS
            || message.chars().count() > MAX_MESSAGE_CHARS
        {
            return Err(AppError::bad_request(format!(
                "Nama maksimal {MAX_NAME_CHARS} karakter, email {MAX_EMAIL_CHARS}, pesan {MAX_MESSAGE_CHARS}"
            )));
        }
        let ticket = format!(
            "TKT-{}",
            uuid::Uuid::new_v4().to_string()[..8].to_uppercase()
        );
        self.support
            .insert(FaqDoc {
                id: None,
                no_ticket: ticket.clone(),
                name: name.trim().to_string(),
                email: email.trim().to_lowercase(),
                message: message.trim().to_string(),
                status: "Menunggu".to_string(),
                created_at: now_jakarta().format("%Y-%m-%d %H:%M:%S").to_string(),
            })
            .await?;
        Ok(ticket)
    }

    pub async fn update_support_status(&self, id: ObjectId, status: &str) -> Result<&'static str, AppError> {
        match canonical_support_status(status) {
            "Selesai" => {
                self.support.update_status(id, "Selesai").await?;
                Ok("Tiket bantuan ditandai selesai")
            }
            "Diproses" => {
                self.support.update_status(id, "Diproses").await?;
                Ok("Status bantuan diubah menjadi Diproses")
            }
            _ => Err(AppError::bad_request("Status harus Diproses atau Selesai")),
        }
    }
}
