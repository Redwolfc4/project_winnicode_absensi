use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;
use std::sync::OnceLock;
use thiserror::Error;

use crate::config::AppEnv;

/// Environment set once at startup (main) so internal error details can be
/// redacted for production responses without threading config through errors.
static APP_ENV: OnceLock<AppEnv> = OnceLock::new();

pub fn init_app_env(env: AppEnv) {
    let _ = APP_ENV.set(env);
}

fn is_production() -> bool {
    matches!(APP_ENV.get(), Some(AppEnv::Production))
}

fn redact_internal(msg: String, production: bool) -> String {
    if production {
        "Terjadi kesalahan internal".to_string()
    } else {
        msg
    }
}

/// Unified application error mapped to consistent JSON responses.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("{0}")]
    BadRequest(String),
    #[error("{0}")]
    Unauthorized(String),
    #[error("{0}")]
    Forbidden(String),
    #[error("{0}")]
    TooManyRequests(String),
    #[error("{0}")]
    Internal(String),
}

impl AppError {
    pub fn bad_request(msg: impl Into<String>) -> Self {
        Self::BadRequest(msg.into())
    }

    pub fn unauthorized(msg: impl Into<String>) -> Self {
        Self::Unauthorized(msg.into())
    }

    pub fn forbidden(msg: impl Into<String>) -> Self {
        Self::Forbidden(msg.into())
    }

    pub fn internal(err: impl ToString) -> Self {
        Self::Internal(err.to_string())
    }
}

impl From<mongodb::error::Error> for AppError {
    fn from(err: mongodb::error::Error) -> Self {
        Self::Internal(err.to_string())
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        Self::Internal(err.to_string())
    }
}

impl From<sqlx::migrate::MigrateError> for AppError {
    fn from(err: sqlx::migrate::MigrateError) -> Self {
        Self::Internal(err.to_string())
    }
}

impl From<crate::absensi_core::CoreError> for AppError {
    fn from(err: crate::absensi_core::CoreError) -> Self {
        Self::Internal(err.to_string())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match self {
            Self::BadRequest(msg) => (
                StatusCode::BAD_REQUEST,
                Json(json!({ "result": "error", "msg": msg })),
            )
                .into_response(),
            Self::Unauthorized(msg) => (
                StatusCode::UNAUTHORIZED,
                Json(json!({ "result": "error", "msg": msg, "redirect": "/sign-in" })),
            )
                .into_response(),
            Self::Forbidden(msg) => (
                StatusCode::FORBIDDEN,
                Json(json!({ "result": "error", "msg": msg })),
            )
                .into_response(),
            Self::TooManyRequests(msg) => (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({ "result": "error", "msg": msg })),
            )
                .into_response(),
            Self::Internal(msg) => {
                // Detail error hanya untuk log server; production menerima pesan generik.
                tracing::error!(error = %msg, "internal error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({
                        "result": "error",
                        "msg": redact_internal(msg, is_production()),
                    })),
                )
                    .into_response()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::to_bytes;

    #[tokio::test]
    async fn error_responses_match_documented_json_shape() {
        let resp = AppError::bad_request("Email tidak boleh kosong").into_response();
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
        let body = to_bytes(resp.into_body(), usize::MAX).await.unwrap();
        let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["result"], "error");
        assert_eq!(json["msg"], "Email tidak boleh kosong");

        let unauth = AppError::unauthorized("Anda telah logout").into_response();
        assert_eq!(unauth.status(), StatusCode::UNAUTHORIZED);
        let body = to_bytes(unauth.into_body(), usize::MAX).await.unwrap();
        let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["result"], "error");
        assert_eq!(json["redirect"], "/sign-in");
    }

    #[test]
    fn internal_errors_are_redacted_in_production() {
        assert_eq!(
            redact_internal("mongo: connection refused 10.0.0.5".to_string(), true),
            "Terjadi kesalahan internal"
        );
        assert_eq!(
            redact_internal("mongo: connection refused".to_string(), false),
            "mongo: connection refused"
        );
    }
}

