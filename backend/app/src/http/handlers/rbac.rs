//! Endpoint RBAC: lihat permission sendiri, katalog, ubah permission role, dan override per akun.
//! Semua endpoint pengelolaan membutuhkan permission `rbac.manage`.

use std::collections::HashSet;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::{
    domain::rbac::{RBAC_MANAGE, SUPERUSER_ROLE},
    error::AppError,
    http::auth::{parse_object_id, AuthUser},
    services::rbac as svc,
    AppState,
};

#[derive(Debug, Deserialize)]
pub struct RolePermissionsReq {
    pub permissions: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct OverrideItem {
    pub permission: String,
    /// "grant" (tambahkan) atau "revoke" (cabut).
    pub effect: String,
}

#[derive(Debug, Deserialize)]
pub struct UserOverridesReq {
    pub overrides: Vec<OverrideItem>,
}

async fn require_manage(state: &AppState, claims: &crate::absensi_core::Claims) -> Result<(), AppError> {
    let actor = parse_object_id(&claims.user_id, "User ID")?;
    svc::require_permission(&*state.services.users, &state.rbac, actor, RBAC_MANAGE).await?;
    Ok(())
}

/// Permission efektif akun yang sedang login (dipakai frontend untuk `usePermission`).
pub async fn my_permissions(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> Result<impl IntoResponse, AppError> {
    let oid = parse_object_id(&claims.user_id, "User ID")?;
    let user = state
        .services
        .users
        .find_by_id(oid)
        .await?
        .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;
    let effective = svc::effective_for(&state.rbac, &user).await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "permissions": effective.effective,
        })),
    ))
}

/// Katalog permission, department, dan role beserta permission-nya.
pub async fn catalog(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> Result<impl IntoResponse, AppError> {
    require_manage(&state, &claims).await?;
    let repo = &state.rbac;
    let permissions: Vec<_> = repo
        .permissions_all()
        .await?
        .into_iter()
        .map(|p| json!({ "key": p.key, "module": p.module, "admin_only": p.admin_only }))
        .collect();
    let departments: Vec<_> = repo
        .departments_all()
        .await?
        .into_iter()
        .map(|d| json!({ "id": d.id.map(|o| o.to_hex()), "name": d.name }))
        .collect();
    let mut roles = Vec::new();
    for role in repo.roles_all().await? {
        let Some(role_id) = role.id else { continue };
        let keys = svc::role_keys(repo, role_id).await?;
        roles.push(json!({
            "id": role_id.to_hex(),
            "name": role.name,
            "department_id": role.department_id.to_hex(),
            "permissions": keys,
        }));
    }
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "permissions": permissions,
            "departments": departments,
            "roles": roles,
        })),
    ))
}

/// Mengganti permission sebuah role. Berlaku untuk semua akun dengan role tersebut.
pub async fn set_role_permissions(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<String>,
    Json(body): Json<RolePermissionsReq>,
) -> Result<impl IntoResponse, AppError> {
    require_manage(&state, &claims).await?;
    let role_id = parse_object_id(&id, "ID role")?;
    let role = state
        .rbac
        .find_role(role_id)
        .await?
        .ok_or_else(|| AppError::bad_request("Role tidak ditemukan"))?;
    // Role Superuser selalu berisi seluruh katalog; diatur ulang oleh seeder saat startup.
    if role.name == SUPERUSER_ROLE {
        return Err(AppError::forbidden("Permission role Superuser tidak dapat diubah"));
    }
    let mut seen = HashSet::new();
    let keys: Vec<String> = body
        .permissions
        .into_iter()
        .filter(|k| seen.insert(k.clone()))
        .collect();
    svc::set_role_permissions(&state.rbac, role_id, &keys).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Permission role diperbarui" })),
    ))
}

/// Permission efektif sebuah akun beserta sumbernya (role dan override).
pub async fn get_user_permissions(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    require_manage(&state, &claims).await?;
    let user_id = parse_object_id(&id, "ID user")?;
    let user = state
        .services
        .users
        .find_by_id(user_id)
        .await?
        .ok_or_else(|| AppError::bad_request("User tidak ditemukan"))?;
    let resolved = svc::effective_for(&state.rbac, &user).await?;
    Ok((
        StatusCode::OK,
        Json(json!({
            "result": "success",
            "role_id": user.role_id.map(|o| o.to_hex()),
            "role": resolved.role,
            "grants": resolved.grants,
            "revokes": resolved.revokes,
            "effective": resolved.effective,
        })),
    ))
}

/// Mengganti override personal sebuah akun. Akun lain tidak terpengaruh.
pub async fn set_user_overrides(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<String>,
    Json(body): Json<UserOverridesReq>,
) -> Result<impl IntoResponse, AppError> {
    require_manage(&state, &claims).await?;
    let user_id = parse_object_id(&id, "ID user")?;
    if state.services.users.find_by_id(user_id).await?.is_none() {
        return Err(AppError::bad_request("User tidak ditemukan"));
    }
    let mut seen = HashSet::new();
    let mut changes = Vec::new();
    for item in body.overrides {
        if item.effect != "grant" && item.effect != "revoke" {
            return Err(AppError::bad_request("effect harus grant atau revoke"));
        }
        if item.effect == "revoke" && item.permission == RBAC_MANAGE {
            // Mencegah akun kehilangan akses pengelolaan RBAC lewat override.
            return Err(AppError::forbidden(
                "rbac.manage tidak dapat dicabut lewat override personal",
            ));
        }
        if !seen.insert(item.permission.clone()) {
            return Err(AppError::bad_request("Permission yang sama hanya boleh sekali"));
        }
        changes.push((item.permission, item.effect));
    }
    svc::set_user_overrides(&state.rbac, user_id, &changes).await?;
    Ok((
        StatusCode::OK,
        Json(json!({ "result": "success", "msg": "Override permission user diperbarui" })),
    ))
}
