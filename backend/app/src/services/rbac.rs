//! Hak akses dinamis dua level: role/department (default) dan override personal per akun.
//! Permission dibaca dari database setiap pengecekan, sehingga perubahan role langsung berlaku.

use std::collections::{BTreeSet, HashMap};

use bson::oid::ObjectId;

use crate::{
    domain::{
        models::{UserDoc, UserPermissionDoc},
        rbac::{
            default_role_keys, resolve, sub_admin_role_keys, superuser_role_keys, Resolved,
            CATALOG, DEFAULT_DEPARTMENT, DEFAULT_ROLE, SUB_ADMIN_ROLE, SUPERUSER_DEPARTMENT,
            SUPERUSER_ROLE,
        },
        repositories::UserRepository,
    },
    error::AppError,
    repositories::rbac::RbacRepo,
};

fn require_id(id: Option<ObjectId>, what: &str) -> Result<ObjectId, AppError> {
    id.ok_or_else(|| AppError::internal(format!("{what} tanpa _id")))
}

/// id permission untuk daftar key. Key yang belum ada di katalog diabaikan.
async fn permission_ids(repo: &RbacRepo, keys: &[&str]) -> Result<Vec<ObjectId>, AppError> {
    let by_key: HashMap<String, ObjectId> = repo
        .permissions_all()
        .await?
        .into_iter()
        .filter_map(|p| p.id.map(|id| (p.key, id)))
        .collect();
    Ok(keys.iter().filter_map(|k| by_key.get(*k).copied()).collect())
}

/// Key permission untuk daftar id.
async fn permission_keys(repo: &RbacRepo, ids: &[ObjectId]) -> Result<BTreeSet<String>, AppError> {
    let by_id: HashMap<ObjectId, String> = repo
        .permissions_all()
        .await?
        .into_iter()
        .filter_map(|p| p.id.map(|id| (id, p.key)))
        .collect();
    Ok(ids.iter().filter_map(|id| by_id.get(id).cloned()).collect())
}

/// Menambahkan katalog ke tabel `permissions`. Yang sudah ada dibiarkan.
/// Mengembalikan key permission yang baru dibuat pada pemanggilan ini.
pub async fn seed_catalog(repo: &RbacRepo) -> Result<Vec<&'static str>, AppError> {
    let mut created = Vec::new();
    for def in CATALOG {
        if repo.find_permission_by_key(def.key).await?.is_none() {
            created.push(def.key);
            repo.insert_permission(crate::domain::models::PermissionDoc {
                id: None,
                key: def.key.to_string(),
                module: def.module.to_string(),
                department_id: None,
                admin_only: def.admin_only,
            })
            .await?;
        }
    }
    Ok(created)
}

/// Role Superuser: selalu berisi seluruh katalog (ditambah bila katalog bertambah).
pub async fn ensure_superuser(repo: &RbacRepo) -> Result<(ObjectId, ObjectId), AppError> {
    let (dept_id, role_id) = match repo.find_department_by_name(SUPERUSER_DEPARTMENT).await? {
        Some(d) => {
            let dept_id = require_id(d.id, "department")?;
            let role = match repo.find_role_by_name(dept_id, SUPERUSER_ROLE).await? {
                Some(r) => require_id(r.id, "role")?,
                None => repo.insert_role(SUPERUSER_ROLE, dept_id).await?,
            };
            (dept_id, role)
        }
        None => {
            let dept_id = repo.insert_department(SUPERUSER_DEPARTMENT).await?;
            (dept_id, repo.insert_role(SUPERUSER_ROLE, dept_id).await?)
        }
    };
    let wanted = permission_ids(repo, &superuser_role_keys()).await?;
    repo.replace_role_permissions(role_id, wanted).await?;
    Ok((dept_id, role_id))
}

/// Department beserta role default-nya. Role default dibuat dengan permission non-admin
/// ketika pertama kali dibuat; setelah itu isinya diatur admin lewat API.
pub async fn ensure_department(repo: &RbacRepo, name: &str) -> Result<(ObjectId, ObjectId), AppError> {
    let dept_id = match repo.find_department_by_name(name).await? {
        Some(d) => require_id(d.id, "department")?,
        None => repo.insert_department(name).await?,
    };
    let role_id = match repo.find_role_by_name(dept_id, DEFAULT_ROLE).await? {
        Some(r) => require_id(r.id, "role")?,
        None => {
            let id = repo.insert_role(DEFAULT_ROLE, dept_id).await?;
            let perms = permission_ids(repo, &default_role_keys()).await?;
            repo.replace_role_permissions(id, perms).await?;
            id
        }
    };
    Ok((dept_id, role_id))
}

/// Departemen beserta role Sub Admin-nya (dibuat dengan permission admin saat pertama dibuat).
pub async fn ensure_sub_admin_role(repo: &RbacRepo, dept_id: ObjectId) -> Result<ObjectId, AppError> {
    match repo.find_role_by_name(dept_id, SUB_ADMIN_ROLE).await? {
        Some(r) => require_id(r.id, "role"),
        None => {
            let id = repo.insert_role(SUB_ADMIN_ROLE, dept_id).await?;
            let perms = permission_ids(repo, &sub_admin_role_keys()).await?;
            repo.replace_role_permissions(id, perms).await?;
            Ok(id)
        }
    }
}

/// Hapus override grant standar Sub Admin (saat akun diturunkan dari Sub Admin).
pub async fn clear_standard_admin_grants(repo: &RbacRepo, user_id: ObjectId) -> Result<(), AppError> {
    let ids = permission_ids(repo, &sub_admin_role_keys()).await?;
    repo.delete_user_grants(user_id, ids).await
}

/// Mengisi `role_id` dan `department_id` untuk user baru sebelum disimpan.
/// Role 2 memakai role departemen "Sub Admin"; role lain memakai role Default.
pub async fn assign_new_user(repo: &RbacRepo, user: &mut UserDoc) -> Result<(), AppError> {
    let (dept_id, role_id) = if user.role == 1 {
        ensure_superuser(repo).await?
    } else {
        let name = user.departement.trim();
        let (dept_id, default_role_id) =
            ensure_department(repo, if name.is_empty() { DEFAULT_DEPARTMENT } else { name }).await?;
        let role_id = if user.role == 2 {
            ensure_sub_admin_role(repo, dept_id).await?
        } else {
            default_role_id
        };
        (dept_id, role_id)
    };
    user.department_id = Some(dept_id);
    user.role_id = Some(role_id);
    Ok(())
}

/// Sinkronkan RBAC setelah `jobs`/`departement`/`role` berubah (dipakai edit akun).
pub async fn sync_user_rbac(repo: &RbacRepo, user: &mut UserDoc) -> Result<(), AppError> {
    assign_new_user(repo, user).await?;
    if user.role != 2 {
        if let Some(user_id) = user.id {
            clear_standard_admin_grants(repo, user_id).await?;
        }
    }
    Ok(())
}

/// Seeder startup. Idempotent: aman dijalankan setiap kali server hidup.
/// - Membuat katalog permission.
/// - Membuat department dari data user dan role default-nya.
/// - Meng-backfill user lama (belum punya `role_id`). Sub Admin lama mendapat override grant
///   untuk permission admin agar tidak kehilangan akses.
pub async fn seed_defaults(repo: &RbacRepo) -> Result<(), AppError> {
    let created = seed_catalog(repo).await?;
    ensure_superuser(repo).await?;

    // Permission yang baru dibuat (mis. katalog bertambah atau baris terhapus) tidak mungkin sengaja
    // dicabut admin, jadi aman ditambahkan ke role Default menurut aturan default. Isi role yang
    // sudah diatur admin tidak ditimpa: hanya relasi baru ini yang disisipkan.
    let wanted: Vec<&str> = default_role_keys().into_iter().filter(|k| created.contains(k)).collect();
    if !created.is_empty() {
        tracing::info!(permissions = ?created, "seed: permission baru dibuat");
    }

    let mut names: BTreeSet<String> = repo.distinct_user_departments().await?.into_iter().collect();
    names.insert(DEFAULT_DEPARTMENT.to_string());
    for name in &names {
        ensure_department(repo, name).await?;
    }

    if !wanted.is_empty() {
        let ids = permission_ids(repo, &wanted).await?;
        for role in repo.roles_all().await?.into_iter().filter(|r| r.name == DEFAULT_ROLE) {
            if let Some(role_id) = role.id {
                repo.add_role_permissions(role_id, &ids).await?;
                tracing::info!(role = %role.name, permissions = ?wanted, "seed: permission baru ditambahkan ke role default");
            }
        }
    }

    for user in repo.users_without_rbac().await? {
        let Some(user_id) = user.id else { continue };
        let (dept_id, role_id) = if user.role == 1 {
            ensure_superuser(repo).await?
        } else {
            let name = user.departement.trim();
            let (dept_id, default_role_id) =
                ensure_department(repo, if name.is_empty() { DEFAULT_DEPARTMENT } else { name })
                    .await?;
            let role_id = if user.role == 2 {
                ensure_sub_admin_role(repo, dept_id).await?
            } else {
                default_role_id
            };
            (dept_id, role_id)
        };
        repo.set_user_rbac(user_id, role_id, dept_id).await?;
    }

    // Migrasi akun Sub Admin lama: pindahkan mereka ke role departemen "Sub Admin"
    // dan hapus override grant standar agar tidak ganda dengan permission role.
    for user in repo.users_by_role(2).await? {
        let Some(user_id) = user.id else { continue };
        let name = user.departement.trim();
        let (dept_id, _) =
            ensure_department(repo, if name.is_empty() { DEFAULT_DEPARTMENT } else { name })
                .await?;
        let role_id = ensure_sub_admin_role(repo, dept_id).await?;
        if user.role_id != Some(role_id) || user.department_id != Some(dept_id) {
            repo.set_user_rbac(user_id, role_id, dept_id).await?;
        }
        clear_standard_admin_grants(repo, user_id).await?;
    }
    Ok(())
}

/// Hak akses efektif satu akun: permission role, override grant/revoke, dan hasil gabungannya.
/// Di-cache di Redis; cache naik versi pada setiap perubahan RBAC (lihat `RbacRepo`).
pub async fn effective_for(repo: &RbacRepo, user: &UserDoc) -> Result<Resolved, AppError> {
    let Some(user_id) = user.id else {
        return compute_effective(repo, user).await;
    };
    let role = user.role_id.map(|r| r.to_hex()).unwrap_or_default();
    repo.cache()
        .cached("rbac", &format!("eff:{}:{role}", user_id.to_hex()), || compute_effective(repo, user))
        .await
}

async fn compute_effective(repo: &RbacRepo, user: &UserDoc) -> Result<Resolved, AppError> {
    let role_keys = match user.role_id {
        Some(role_id) => {
            let ids = repo.role_permission_ids(role_id).await?;
            permission_keys(repo, &ids).await?
        }
        // Akun tanpa role (belum di-backfill) tidak mendapat permission apa pun.
        None => BTreeSet::new(),
    };
    let (mut grants, mut revokes) = (BTreeSet::new(), BTreeSet::new());
    if let Some(user_id) = user.id {
        let rows = repo.user_overrides(user_id).await?;
        let ids_grant: Vec<ObjectId> = rows.iter().filter(|r| r.effect == "grant").map(|r| r.permission_id).collect();
        let ids_revoke: Vec<ObjectId> = rows.iter().filter(|r| r.effect == "revoke").map(|r| r.permission_id).collect();
        grants = permission_keys(repo, &ids_grant).await?;
        revokes = permission_keys(repo, &ids_revoke).await?;
    }
    Ok(resolve(role_keys, grants, revokes))
}

/// Memastikan akun memiliki `key`. Mengembalikan data user jika lolos.
pub async fn require_permission(
    users: &dyn UserRepository,
    repo: &RbacRepo,
    user_id: ObjectId,
    key: &str,
) -> Result<UserDoc, AppError> {
    let user = users
        .find_by_id(user_id)
        .await?
        .ok_or_else(|| AppError::unauthorized("User tidak ditemukan"))?;
    let effective = effective_for(repo, &user).await?;
    if !effective.effective.contains(key) {
        return Err(AppError::forbidden(format!(
            "Anda tidak memiliki izin: {key}"
        )));
    }
    Ok(user)
}

/// Mengubah override personal: hanya memengaruhi akun ini.
pub async fn set_user_overrides(
    repo: &RbacRepo,
    user_id: ObjectId,
    changes: &[(String, String)],
) -> Result<(), AppError> {
    let mut rows = Vec::new();
    for (key, effect) in changes {
        let perm = repo
            .find_permission_by_key(key)
            .await?
            .ok_or_else(|| AppError::bad_request(format!("Permission tidak dikenal: {key}")))?;
        rows.push(UserPermissionDoc {
            user_id,
            permission_id: require_id(perm.id, "permission")?,
            effect: effect.clone(),
        });
    }
    repo.replace_user_overrides(user_id, rows).await
}

/// Mengganti permission sebuah role. Efeknya langsung berlaku untuk semua user role tersebut.
pub async fn set_role_permissions(repo: &RbacRepo, role_id: ObjectId, keys: &[String]) -> Result<(), AppError> {
    let refs: Vec<&str> = keys.iter().map(String::as_str).collect();
    let ids = permission_ids(repo, &refs).await?;
    if ids.len() != keys.len() {
        return Err(AppError::bad_request("Ada permission yang tidak dikenal"));
    }
    repo.replace_role_permissions(role_id, ids).await
}

/// Permission milik satu role (key, urut alfabet).
pub async fn role_keys(repo: &RbacRepo, role_id: ObjectId) -> Result<BTreeSet<String>, AppError> {
    let ids = repo.role_permission_ids(role_id).await?;
    permission_keys(repo, &ids).await
}
