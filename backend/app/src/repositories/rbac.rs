//! Akses MongoDB untuk RBAC: departments, roles, permissions, dan pivot-nya.

use bson::{doc, oid::ObjectId, Bson};
use futures_util::TryStreamExt;
use mongodb::{options::IndexOptions, Database, IndexModel};

use crate::{
    domain::models::{
        DepartmentDoc, PermissionDoc, RoleDoc, RolePermissionDoc, UserDoc, UserPermissionDoc,
    },
    error::AppError,
};

#[derive(Clone)]
pub struct RbacRepo {
    db: Database,
}

fn unique(keys: bson::Document) -> IndexModel {
    IndexModel::builder()
        .keys(keys)
        .options(IndexOptions::builder().unique(true).build())
        .build()
}

impl RbacRepo {
    pub fn new(db: Database) -> Self {
        Self { db }
    }

    fn departments(&self) -> mongodb::Collection<DepartmentDoc> {
        self.db.collection("departments")
    }
    fn roles(&self) -> mongodb::Collection<RoleDoc> {
        self.db.collection("roles")
    }
    fn permissions(&self) -> mongodb::Collection<PermissionDoc> {
        self.db.collection("permissions")
    }
    fn role_permissions(&self) -> mongodb::Collection<RolePermissionDoc> {
        self.db.collection("role_permissions")
    }
    fn user_permissions(&self) -> mongodb::Collection<UserPermissionDoc> {
        self.db.collection("user_permissions")
    }
    fn users(&self) -> mongodb::Collection<UserDoc> {
        self.db.collection("users")
    }

    /// Indeks unik untuk menjaga konsistensi pivot dan nama department/role.
    pub async fn ensure_indexes(&self) -> Result<(), mongodb::error::Error> {
        self.departments().create_index(unique(doc! { "name": 1 })).await?;
        self.roles()
            .create_index(unique(doc! { "department_id": 1, "name": 1 }))
            .await?;
        self.permissions().create_index(unique(doc! { "key": 1 })).await?;
        self.role_permissions()
            .create_index(unique(doc! { "role_id": 1, "permission_id": 1 }))
            .await?;
        self.user_permissions()
            .create_index(unique(doc! { "user_id": 1, "permission_id": 1 }))
            .await?;
        Ok(())
    }

    pub async fn departments_all(&self) -> Result<Vec<DepartmentDoc>, AppError> {
        Ok(self.departments().find(doc! {}).await?.try_collect().await?)
    }

    pub async fn find_department_by_name(&self, name: &str) -> Result<Option<DepartmentDoc>, AppError> {
        Ok(self.departments().find_one(doc! { "name": name }).await?)
    }

    pub async fn insert_department(&self, name: &str) -> Result<ObjectId, AppError> {
        let res = self
            .db
            .collection::<DepartmentDoc>("departments")
            .insert_one(DepartmentDoc { id: None, name: name.to_string() })
            .await?;
        res.inserted_id
            .as_object_id()
            .ok_or_else(|| AppError::internal("insert department tanpa _id"))
    }

    pub async fn roles_all(&self) -> Result<Vec<RoleDoc>, AppError> {
        Ok(self.roles().find(doc! {}).await?.try_collect().await?)
    }

    pub async fn find_role(&self, id: ObjectId) -> Result<Option<RoleDoc>, AppError> {
        Ok(self.roles().find_one(doc! { "_id": id }).await?)
    }

    pub async fn find_role_by_name(
        &self,
        department_id: ObjectId,
        name: &str,
    ) -> Result<Option<RoleDoc>, AppError> {
        Ok(self
            .roles()
            .find_one(doc! { "department_id": department_id, "name": name })
            .await?)
    }

    pub async fn insert_role(&self, name: &str, department_id: ObjectId) -> Result<ObjectId, AppError> {
        let res = self
            .roles()
            .insert_one(RoleDoc {
                id: None,
                name: name.to_string(),
                department_id,
            })
            .await?;
        res.inserted_id
            .as_object_id()
            .ok_or_else(|| AppError::internal("insert role tanpa _id"))
    }

    pub async fn permissions_all(&self) -> Result<Vec<PermissionDoc>, AppError> {
        Ok(self.permissions().find(doc! {}).await?.try_collect().await?)
    }

    pub async fn find_permission_by_key(&self, key: &str) -> Result<Option<PermissionDoc>, AppError> {
        Ok(self.permissions().find_one(doc! { "key": key }).await?)
    }

    pub async fn insert_permission(&self, perm: PermissionDoc) -> Result<ObjectId, AppError> {
        let res = self.permissions().insert_one(perm).await?;
        res.inserted_id
            .as_object_id()
            .ok_or_else(|| AppError::internal("insert permission tanpa _id"))
    }

    pub async fn role_permission_ids(&self, role_id: ObjectId) -> Result<Vec<ObjectId>, AppError> {
        let rows: Vec<RolePermissionDoc> = self
            .role_permissions()
            .find(doc! { "role_id": role_id })
            .await?
            .try_collect()
            .await?;
        Ok(rows.into_iter().map(|r| r.permission_id).collect())
    }

    /// Mengganti seluruh permission sebuah role. Efeknya langsung terlihat pada semua user role itu.
    pub async fn replace_role_permissions(
        &self,
        role_id: ObjectId,
        permission_ids: Vec<ObjectId>,
    ) -> Result<(), AppError> {
        self.role_permissions()
            .delete_many(doc! { "role_id": role_id })
            .await?;
        if !permission_ids.is_empty() {
            let rows = permission_ids
                .into_iter()
                .map(|permission_id| RolePermissionDoc { role_id, permission_id })
                .collect::<Vec<_>>();
            self.role_permissions().insert_many(rows).await?;
        }
        Ok(())
    }

    pub async fn user_overrides(&self, user_id: ObjectId) -> Result<Vec<UserPermissionDoc>, AppError> {
        Ok(self
            .user_permissions()
            .find(doc! { "user_id": user_id })
            .await?
            .try_collect()
            .await?)
    }

    /// Mengganti seluruh override personal satu akun. Tidak memengaruhi akun lain.
    pub async fn replace_user_overrides(
        &self,
        user_id: ObjectId,
        rows: Vec<UserPermissionDoc>,
    ) -> Result<(), AppError> {
        self.user_permissions()
            .delete_many(doc! { "user_id": user_id })
            .await?;
        if !rows.is_empty() {
            self.user_permissions().insert_many(rows).await?;
        }
        Ok(())
    }

    /// Akun lama yang belum punya role RBAC (untuk backfill seeder).
    pub async fn users_without_rbac(&self) -> Result<Vec<UserDoc>, AppError> {
        Ok(self
            .users()
            .find(doc! { "role_id": { "$exists": false } })
            .await?
            .try_collect()
            .await?)
    }

    pub async fn set_user_rbac(
        &self,
        user_id: ObjectId,
        role_id: ObjectId,
        department_id: ObjectId,
    ) -> Result<(), AppError> {
        self.users()
            .update_one(
                doc! { "_id": user_id },
                doc! { "$set": { "role_id": role_id, "department_id": department_id } },
            )
            .await?;
        Ok(())
    }

    /// Nama department yang sudah dipakai user (sumber data awal untuk seeder).
    pub async fn distinct_user_departments(&self) -> Result<Vec<String>, AppError> {
        let values: Vec<Bson> = self.users().distinct("departement", doc! {}).await?;
        Ok(values
            .into_iter()
            .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
            .filter(|s| !s.is_empty())
            .collect())
    }

    pub async fn find_user(&self, id: ObjectId) -> Result<Option<UserDoc>, AppError> {
        Ok(self.users().find_one(doc! { "_id": id }).await?)
    }
}
