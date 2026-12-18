//! Logika murni RBAC: katalog permission, resolusi hak akses, dan permission default.
//! Tanpa akses database, sehingga bisa diuji langsung.

use std::collections::BTreeSet;

/// Definisi satu permission dalam katalog aplikasi.
pub struct PermissionDef {
    pub key: &'static str,
    pub module: &'static str,
    /// Hanya untuk admin. Permission ini tidak masuk role default department.
    pub admin_only: bool,
}

pub const SUPERUSER_DEPARTMENT: &str = "Superuser";
pub const SUPERUSER_ROLE: &str = "Superuser";
pub const DEFAULT_DEPARTMENT: &str = "Umum";
pub const DEFAULT_ROLE: &str = "Default";
/// Role departemen untuk akun Sub Admin (permission admin, kecuali `rbac.manage`).
pub const SUB_ADMIN_ROLE: &str = "Sub Admin";
/// Permission untuk mengelola RBAC. Role Superuser harus selalu memilikinya.
pub const RBAC_MANAGE: &str = "rbac.manage";

pub const CATALOG: &[PermissionDef] = &[
    PermissionDef { key: "absensi.read", module: "absensi", admin_only: false },
    PermissionDef { key: "absensi.write", module: "absensi", admin_only: false },
    PermissionDef { key: "riwayat.read", module: "riwayat", admin_only: false },
    PermissionDef { key: "riwayat.manage", module: "riwayat", admin_only: true },
    PermissionDef { key: "tasks.read", module: "tasks", admin_only: false },
    PermissionDef { key: "tasks.manage", module: "tasks", admin_only: true },
    PermissionDef { key: "profil.manage", module: "profil", admin_only: false },
    PermissionDef { key: "bantuan.create", module: "bantuan", admin_only: false },
    PermissionDef { key: "bantuan.manage", module: "bantuan", admin_only: true },
    PermissionDef { key: "users.read", module: "users", admin_only: true },
    PermissionDef { key: "users.manage", module: "users", admin_only: true },
    PermissionDef { key: "admin.manage", module: "admin", admin_only: true },
    PermissionDef { key: "export.csv", module: "export", admin_only: true },
    PermissionDef { key: RBAC_MANAGE, module: "rbac", admin_only: true },
    PermissionDef { key: "pengaturan.view", module: "pengaturan", admin_only: false },
];

/// Hasil resolusi: permission role, override grant, override revoke, dan hasil akhirnya.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Resolved {
    pub role: BTreeSet<String>,
    pub grants: BTreeSet<String>,
    pub revokes: BTreeSet<String>,
    pub effective: BTreeSet<String>,
}

/// Gabungkan permission role dengan override personal. Override personal selalu menang:
/// `revoke` mencabut walaupun role memberi, `grant` menambah walaupun role tidak memberi.
pub fn resolve(
    role: BTreeSet<String>,
    grants: BTreeSet<String>,
    revokes: BTreeSet<String>,
) -> Resolved {
    let mut effective: BTreeSet<String> = role.union(&grants).cloned().collect();
    for key in &revokes {
        effective.remove(key);
    }
    Resolved {
        role,
        grants,
        revokes,
        effective,
    }
}

/// Permission default role department: semua permission non-admin.
pub fn default_role_keys() -> Vec<&'static str> {
    CATALOG
        .iter()
        .filter(|p| !p.admin_only)
        .map(|p| p.key)
        .collect()
}

/// Permission role Superuser: seluruh katalog.
pub fn superuser_role_keys() -> Vec<&'static str> {
    CATALOG.iter().map(|p| p.key).collect()
}

/// Permission role Sub Admin departemen: seluruh permission admin kecuali `rbac.manage`.
pub fn sub_admin_role_keys() -> Vec<&'static str> {
    sub_admin_grant_keys()
}

/// Permission admin yang diberikan sebagai override saat backfill akun Sub Admin lama.
pub fn sub_admin_grant_keys() -> Vec<&'static str> {
    CATALOG
        .iter()
        .filter(|p| p.admin_only && p.key != RBAC_MANAGE)
        .map(|p| p.key)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(items: &[&str]) -> BTreeSet<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn personal_revoke_overrides_role() {
        let r = resolve(set(&["absensi.read", "absensi.write"]), set(&[]), set(&["absensi.write"]));
        assert_eq!(r.effective, set(&["absensi.read"]));
    }

    #[test]
    fn personal_grant_adds_to_role() {
        let r = resolve(set(&["absensi.read"]), set(&["users.read"]), set(&[]));
        assert_eq!(r.effective, set(&["absensi.read", "users.read"]));
    }

    #[test]
    fn grant_and_revoke_on_same_key_is_resolved_as_revoke() {
        let r = resolve(set(&[]), set(&["tasks.manage"]), set(&["tasks.manage"]));
        assert!(!r.effective.contains("tasks.manage"));
    }

    #[test]
    fn default_role_is_only_non_admin_permissions() {
        let defaults = default_role_keys();
        assert!(defaults.contains(&"absensi.write"));
        assert!(!defaults.contains(&RBAC_MANAGE));
        assert!(!defaults.contains(&"users.manage"));
    }

    #[test]
    fn superuser_has_everything_including_rbac() {
        assert!(superuser_role_keys().contains(&RBAC_MANAGE));
        assert_eq!(superuser_role_keys().len(), CATALOG.len());
    }

    #[test]
    fn catalog_keys_are_unique() {
        let mut keys: Vec<&str> = CATALOG.iter().map(|p| p.key).collect();
        keys.sort();
        let before = keys.len();
        keys.dedup();
        assert_eq!(before, keys.len());
    }
}
