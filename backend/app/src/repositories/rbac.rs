//! Akses PostgreSQL untuk RBAC: departments, roles, permissions, dan pivot-nya.
//! Setiap penulisan menaikkan versi cache grup `rbac` agar izin efektif yang di-cache ikut segar.

use bson::oid::ObjectId;
use sqlx::{postgres::PgRow, PgPool, Row};

use crate::{
    domain::models::{
        DepartmentDoc, PermissionDoc, RoleDoc, RolePermissionDoc, UserDoc, UserPermissionDoc,
    },
    error::AppError,
    repositories::postgres::{
        opt_id, parse_id, user_from_row, USER_SELECT_BY_ID, USER_SELECT_BY_ROLE, USER_SELECT_NO_RBAC,
    },
    services::cache::Cache,
};

#[derive(Clone)]
pub struct RbacRepo {
    pool: PgPool,
    cache: Cache,
}

fn department_from_row(r: &PgRow) -> Result<DepartmentDoc, AppError> {
    Ok(DepartmentDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        name: r.try_get("name")?,
    })
}

fn role_from_row(r: &PgRow) -> Result<RoleDoc, AppError> {
    Ok(RoleDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        name: r.try_get("name")?,
        department_id: parse_id(&r.try_get::<String, _>("department_id")?)?,
    })
}

fn permission_from_row(r: &PgRow) -> Result<PermissionDoc, AppError> {
    Ok(PermissionDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        key: r.try_get("key")?,
        module: r.try_get("module")?,
        department_id: opt_id(r.try_get("department_id")?)?,
        admin_only: r.try_get("admin_only")?,
    })
}

impl RbacRepo {
    pub fn new(pool: PgPool, cache: Cache) -> Self {
        Self { pool, cache }
    }

    pub fn cache(&self) -> &Cache {
        &self.cache
    }

    pub async fn departments_all(&self) -> Result<Vec<DepartmentDoc>, AppError> {
        let rows = sqlx::query("SELECT id, name FROM departments ORDER BY id")
            .fetch_all(&self.pool)
            .await?;
        rows.iter().map(department_from_row).collect()
    }

    pub async fn find_department_by_name(&self, name: &str) -> Result<Option<DepartmentDoc>, AppError> {
        let row = sqlx::query("SELECT id, name FROM departments WHERE name = $1")
            .bind(name)
            .fetch_optional(&self.pool)
            .await?;
        row.as_ref().map(department_from_row).transpose()
    }

    pub async fn insert_department(&self, name: &str) -> Result<ObjectId, AppError> {
        let id = ObjectId::new();
        sqlx::query("INSERT INTO departments (id, name) VALUES ($1, $2)")
            .bind(id.to_hex())
            .bind(name)
            .execute(&self.pool)
            .await?;
        self.cache.bump("rbac").await;
        Ok(id)
    }

    pub async fn roles_all(&self) -> Result<Vec<RoleDoc>, AppError> {
        let rows = sqlx::query("SELECT id, name, department_id FROM roles ORDER BY id")
            .fetch_all(&self.pool)
            .await?;
        rows.iter().map(role_from_row).collect()
    }

    pub async fn find_role(&self, id: ObjectId) -> Result<Option<RoleDoc>, AppError> {
        let row = sqlx::query("SELECT id, name, department_id FROM roles WHERE id = $1")
            .bind(id.to_hex())
            .fetch_optional(&self.pool)
            .await?;
        row.as_ref().map(role_from_row).transpose()
    }

    pub async fn find_role_by_name(
        &self,
        department_id: ObjectId,
        name: &str,
    ) -> Result<Option<RoleDoc>, AppError> {
        let row = sqlx::query("SELECT id, name, department_id FROM roles WHERE department_id = $1 AND name = $2")
            .bind(department_id.to_hex())
            .bind(name)
            .fetch_optional(&self.pool)
            .await?;
        row.as_ref().map(role_from_row).transpose()
    }

    pub async fn insert_role(&self, name: &str, department_id: ObjectId) -> Result<ObjectId, AppError> {
        let id = ObjectId::new();
        sqlx::query("INSERT INTO roles (id, name, department_id) VALUES ($1, $2, $3)")
            .bind(id.to_hex())
            .bind(name)
            .bind(department_id.to_hex())
            .execute(&self.pool)
            .await?;
        self.cache.bump("rbac").await;
        Ok(id)
    }

    pub async fn permissions_all(&self) -> Result<Vec<PermissionDoc>, AppError> {
        let rows = sqlx::query("SELECT id, key, module, department_id, admin_only FROM permissions ORDER BY id")
            .fetch_all(&self.pool)
            .await?;
        rows.iter().map(permission_from_row).collect()
    }

    pub async fn find_permission_by_key(&self, key: &str) -> Result<Option<PermissionDoc>, AppError> {
        let row = sqlx::query("SELECT id, key, module, department_id, admin_only FROM permissions WHERE key = $1")
            .bind(key)
            .fetch_optional(&self.pool)
            .await?;
        row.as_ref().map(permission_from_row).transpose()
    }

    pub async fn insert_permission(&self, perm: PermissionDoc) -> Result<ObjectId, AppError> {
        let id = perm.id.unwrap_or_else(ObjectId::new);
        sqlx::query(
            "INSERT INTO permissions (id, key, module, department_id, admin_only) VALUES ($1,$2,$3,$4,$5)",
        )
        .bind(id.to_hex())
        .bind(&perm.key)
        .bind(&perm.module)
        .bind(perm.department_id.map(|v| v.to_hex()))
        .bind(perm.admin_only)
        .execute(&self.pool)
        .await?;
        self.cache.bump("rbac").await;
        Ok(id)
    }

    pub async fn role_permission_ids(&self, role_id: ObjectId) -> Result<Vec<ObjectId>, AppError> {
        let rows: Vec<String> =
            sqlx::query_scalar("SELECT permission_id FROM role_permissions WHERE role_id = $1 ORDER BY permission_id")
                .bind(role_id.to_hex())
                .fetch_all(&self.pool)
                .await?;
        rows.iter().map(|id| parse_id(id)).collect()
    }

    /// Mengganti seluruh permission sebuah role (dalam satu transaksi). Efeknya langsung terlihat pada semua user role itu.
    pub async fn replace_role_permissions(
        &self,
        role_id: ObjectId,
        permission_ids: Vec<ObjectId>,
    ) -> Result<(), AppError> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("DELETE FROM role_permissions WHERE role_id = $1")
            .bind(role_id.to_hex())
            .execute(&mut *tx)
            .await?;
        for permission_id in permission_ids {
            sqlx::query("INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)")
                .bind(role_id.to_hex())
                .bind(permission_id.to_hex())
                .execute(&mut *tx)
                .await?;
        }
        tx.commit().await?;
        self.cache.bump("rbac").await;
        Ok(())
    }

    /// Menambah relasi role-permission tanpa menghapus yang ada; yang sudah ada dilewati.
    pub async fn add_role_permissions(
        &self,
        role_id: ObjectId,
        permission_ids: &[ObjectId],
    ) -> Result<(), AppError> {
        for permission_id in permission_ids {
            sqlx::query(
                "INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            )
            .bind(role_id.to_hex())
            .bind(permission_id.to_hex())
            .execute(&self.pool)
            .await?;
        }
        self.cache.bump("rbac").await;
        Ok(())
    }

    pub async fn role_permission_rows(&self) -> Result<Vec<RolePermissionDoc>, AppError> {
        let rows = sqlx::query("SELECT role_id, permission_id FROM role_permissions")
            .fetch_all(&self.pool)
            .await?;
        rows.iter()
            .map(|r| {
                Ok(RolePermissionDoc {
                    role_id: parse_id(&r.try_get::<String, _>("role_id")?)?,
                    permission_id: parse_id(&r.try_get::<String, _>("permission_id")?)?,
                })
            })
            .collect()
    }

    pub async fn user_overrides(&self, user_id: ObjectId) -> Result<Vec<UserPermissionDoc>, AppError> {
        let rows = sqlx::query("SELECT user_id, permission_id, effect FROM user_permissions WHERE user_id = $1")
            .bind(user_id.to_hex())
            .fetch_all(&self.pool)
            .await?;
        rows.iter()
            .map(|r| {
                Ok(UserPermissionDoc {
                    user_id: parse_id(&r.try_get::<String, _>("user_id")?)?,
                    permission_id: parse_id(&r.try_get::<String, _>("permission_id")?)?,
                    effect: r.try_get("effect")?,
                })
            })
            .collect()
    }

    /// Mengganti seluruh override personal satu akun (satu transaksi). Tidak memengaruhi akun lain.
    pub async fn replace_user_overrides(
        &self,
        user_id: ObjectId,
        rows: Vec<UserPermissionDoc>,
    ) -> Result<(), AppError> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("DELETE FROM user_permissions WHERE user_id = $1")
            .bind(user_id.to_hex())
            .execute(&mut *tx)
            .await?;
        for row in rows {
            sqlx::query("INSERT INTO user_permissions (user_id, permission_id, effect) VALUES ($1,$2,$3)")
                .bind(row.user_id.to_hex())
                .bind(row.permission_id.to_hex())
                .bind(&row.effect)
                .execute(&mut *tx)
                .await?;
        }
        tx.commit().await?;
        self.cache.bump("rbac").await;
        Ok(())
    }

    /// Akun lama yang belum punya role RBAC (untuk backfill seeder).
    pub async fn users_without_rbac(&self) -> Result<Vec<UserDoc>, AppError> {
        let rows = sqlx::query(USER_SELECT_NO_RBAC).fetch_all(&self.pool).await?;
        rows.iter().map(user_from_row).collect()
    }

    /// Semua akun dengan role numerik tertentu (untuk migrasi role Sub Admin).
    pub async fn users_by_role(&self, role: i32) -> Result<Vec<UserDoc>, AppError> {
        let rows = sqlx::query(USER_SELECT_BY_ROLE)
            .bind(role)
            .fetch_all(&self.pool)
            .await?;
        rows.iter().map(user_from_row).collect()
    }

    /// Hapus override `grant` tertentu (dipakai saat grant standar Sub Admin dipindah ke role).
    pub async fn delete_user_grants(
        &self,
        user_id: ObjectId,
        permission_ids: Vec<ObjectId>,
    ) -> Result<(), AppError> {
        if permission_ids.is_empty() {
            return Ok(());
        }
        let ids: Vec<String> = permission_ids.iter().map(|id| id.to_hex()).collect();
        sqlx::query(
            "DELETE FROM user_permissions WHERE user_id = $1 AND permission_id = ANY($2) AND effect = 'grant'",
        )
        .bind(user_id.to_hex())
        .bind(&ids)
        .execute(&self.pool)
        .await?;
        self.cache.bump("rbac").await;
        Ok(())
    }

    pub async fn set_user_rbac(
        &self,
        user_id: ObjectId,
        role_id: ObjectId,
        department_id: ObjectId,
    ) -> Result<(), AppError> {
        sqlx::query("UPDATE users SET role_id = $1, department_id = $2 WHERE id = $3")
            .bind(role_id.to_hex())
            .bind(department_id.to_hex())
            .bind(user_id.to_hex())
            .execute(&self.pool)
            .await?;
        self.cache.bump("rbac").await;
        Ok(())
    }

    /// Nama department yang sudah dipakai user (sumber data awal untuk seeder).
    pub async fn distinct_user_departments(&self) -> Result<Vec<String>, AppError> {
        let values: Vec<String> =
            sqlx::query_scalar("SELECT DISTINCT btrim(departement) FROM users WHERE btrim(departement) <> ''")
                .fetch_all(&self.pool)
                .await?;
        Ok(values)
    }

    pub async fn find_user(&self, id: ObjectId) -> Result<Option<UserDoc>, AppError> {
        let row = sqlx::query(USER_SELECT_BY_ID)
            .bind(id.to_hex())
            .fetch_optional(&self.pool)
            .await?;
        row.as_ref().map(user_from_row).transpose()
    }
}
