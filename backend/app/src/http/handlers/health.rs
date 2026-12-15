use crate::absensi_core::now_jakarta;
use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use bson::doc;
use serde_json::json;

use crate::AppState;

pub async fn health(State(state): State<AppState>) -> impl IntoResponse {
    let db_ok = state.db.run_command(doc! { "ping": 1 }).await.is_ok();
    let status = if db_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (
        status,
        Json(json!({
            "result": if db_ok { "success" } else { "error" },
            "status": if db_ok { "ok" } else { "degraded" },
            "database": if db_ok { "connected" } else { "disconnected" },
            "env": state.config.app_env.as_str(),
            "time_wib": now_jakarta().format("%Y-%m-%d %H:%M:%S").to_string()
        })),
    )
}

pub async fn waktu_jakarta() -> impl IntoResponse {
    Json(json!({
        "result": "success",
        "dateTime": now_jakarta().format("%Y-%m-%d %H:%M:%S").to_string()
    }))
}

