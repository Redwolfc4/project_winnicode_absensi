use crate::absensi_core::{decode_jwt, uuid_like_to_string, Claims};
use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts},
};
use axum_extra::extract::CookieJar;
use bson::oid::ObjectId;

use crate::{error::AppError, AppState};

#[derive(Debug, Clone)]
pub struct AuthUser(pub Claims);

impl AuthUser {
    /// Require Admin Superuser (`role == 1`) or Sub Admin (`role == 2`).
    pub fn require_admin(&self) -> Result<(), AppError> {
        if self.0.role != 1 && self.0.role != 2 {
            return Err(AppError::forbidden("Anda tidak memiliki akses"));
        }
        Ok(())
    }

    /// Require Admin Superuser (`role == 1`).
    pub fn require_superuser(&self) -> Result<(), AppError> {
        if self.0.role != 1 {
            return Err(AppError::forbidden(
                "Hanya Admin Superuser yang dapat mengakses fitur ini",
            ));
        }
        Ok(())
    }

    /// Require an effective RBAC permission (role + personal overrides).
    pub async fn require_permission(&self, state: &AppState, key: &str) -> Result<(), AppError> {
        let oid = parse_object_id(&self.0.user_id, "User ID")?;
        crate::services::rbac::require_permission(&*state.services.users, &state.rbac, oid, key)
            .await?;
        Ok(())
    }
}

/// Parse a hex `ObjectId` string with a consistent `400 Bad Request` error.
pub fn parse_object_id(id: &str, label: &str) -> Result<ObjectId, AppError> {
    ObjectId::parse_str(id).map_err(|_| AppError::bad_request(format!("{label} tidak valid")))
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let bearer = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.strip_prefix("Bearer "))
            .map(str::trim);

        let jar = CookieJar::from_headers(&parts.headers);
        let cookie_token = jar.get("token_key").map(|c| c.value().to_string());

        let raw_jwt = if let Some(tok) = bearer {
            if tok.contains('.') {
                tok.to_string()
            } else {
                uuid_like_to_string(tok)
                    .map_err(|_| AppError::unauthorized("Token tidak valid"))?
            }
        } else if let Some(ctok) = cookie_token {
            if ctok.contains('.') {
                ctok
            } else {
                uuid_like_to_string(&ctok)
                    .map_err(|_| AppError::unauthorized("Cookie token tidak valid"))?
            }
        } else {
            return Err(AppError::unauthorized("Anda telah logout"));
        };

        let claims = decode_jwt(&raw_jwt, &state.config.secret_key)
            .map_err(|_| AppError::unauthorized("Session kadaluarsa atau tidak valid"))?;

        Ok(AuthUser(claims))
    }
}

