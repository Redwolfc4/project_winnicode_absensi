use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use serde_json::json;

use crate::{error::AppError, http::auth::AuthUser, AppState};

pub async fn cron_task(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<impl IntoResponse, AppError> {
    auth.require_superuser()?;
    auth.require_permission(&state, "admin.manage").await?;
    let marked_absent = state.services.run_cron_absent().await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "marked_absent": marked_absent })),
    ))
}
