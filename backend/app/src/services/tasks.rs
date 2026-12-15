use bson::{oid::ObjectId, Document};
use serde_json::{json, Value};

use crate::{
    domain::{models::TaskDoc, paging::PageQuery},
    error::AppError,
};

use super::AppServices;

impl AppServices {
    pub async fn list_tasks(
        &self,
        role: i32,
        user_id: ObjectId,
        query: &PageQuery,
    ) -> Result<(Vec<Value>, i64), AppError> {
        let only_for = if role == 3 {
            let email = self
                .users
                .find_by_id(user_id)
                .await?
                .map(|u| u.email)
                .unwrap_or_default();
            Some((user_id, email))
        } else {
            None
        };
        let page = self.tasks.search(query, only_for).await?;

        let items = page
            .items
            .into_iter()
            .map(|t| {
                json!({
                    "id": t.id.map(|o| o.to_hex()),
                    "email": t.email,
                    "task_name": t.task_name,
                    "description_task": t.description_task,
                    "link_input": t.link_input,
                    "deadline": t.deadline,
                    "status": t.status,
                    "jobs": t.jobs,
                    "departement": t.departement,
                    "progress_link": t.progress_link,
                    "progress_note": t.progress_note,
                })
            })
            .collect();
        Ok((items, page.total))
    }

    pub async fn add_task(&self, mut task: TaskDoc) -> Result<(), AppError> {
        if task.task_name.trim().is_empty() || task.email.trim().is_empty() {
            return Err(AppError::bad_request(
                "Nama tugas dan email penerima wajib diisi",
            ));
        }
        let target = self.users.find_by_email(&task.email).await?;
        task.user_id = target.and_then(|u| u.id);
        self.tasks.insert(task).await
    }

    pub async fn edit_task(&self, id: ObjectId, fields: Document) -> Result<(), AppError> {
        self.tasks.update_fields(id, fields).await
    }
}
