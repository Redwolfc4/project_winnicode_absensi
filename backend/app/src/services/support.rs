use absensi_core::now_jakarta;
use bson::oid::ObjectId;

use crate::{domain::models::FaqDoc, error::AppError};

use super::{language::canonical_support_status, AppServices};

impl AppServices {
    pub async fn ask_support(&self, name: &str, email: &str, message: &str) -> Result<String, AppError> {
        if name.trim().is_empty() || email.trim().is_empty() || message.trim().is_empty() {
            return Err(AppError::bad_request(
                "Nama, email, dan pesan wajib diisi",
            ));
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
                self.support.delete_by_id(id).await?;
                Ok("Tiket bantuan selesai dan ditutup")
            }
            "Diproses" => {
                self.support.update_status(id, "Diproses").await?;
                Ok("Status bantuan diubah menjadi Diproses")
            }
            _ => Err(AppError::bad_request("Status harus Diproses atau Selesai")),
        }
    }
}
