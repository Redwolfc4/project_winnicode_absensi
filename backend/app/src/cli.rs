//! Subperintah operasional: `app migrate`, `app seed`, `app migrate-mongo [--dry-run]`.

use bson::Document;
use futures_util::TryStreamExt;
use mongodb::Client;
use serde::de::DeserializeOwned;

use crate::{
    config::AppConfig,
    db,
    domain::models::*,
    error::AppError,
    repositories::postgres::{
        PgAttendanceRepo, PgSessionRepo, PgSupportRepo, PgTaskRepo, PgUserRepo,
    },
};

/// Menerapkan migrasi skema saja.
pub async fn migrate(cfg: &AppConfig) -> Result<(), AppError> {
    let pool = db::connect(&cfg.database_url).await?;
    db::migrate(&pool, true).await?;
    println!("migrasi selesai");
    Ok(())
}

/// Migrasi + seeder idempoten. Per tabel dicetak berapa baris yang dibuat dan mana yang
/// dilewati karena sudah ada; di akhir divalidasi bahwa data seeder lengkap.
pub async fn seed(cfg: &AppConfig) -> Result<(), AppError> {
    let pool = db::connect(&cfg.database_url).await?;
    db::migrate(&pool, true).await?;
    let before = db::seed_counts(&pool).await?;

    let state = crate::build_state(cfg).await?; // seeder RBAC (idempoten)
    state.services.ensure_default_admin().await?;

    let after = db::seed_counts(&pool).await?;
    for ((name, b), (_, a)) in before.iter().zip(&after) {
        if a > b {
            println!("[seed] {name:<24} dibuat {} (total {a})", a - b);
        } else {
            println!("[seed] {name:<24} dilewati, sudah ada ({a})");
        }
    }

    // Validasi: tidak boleh ada user tanpa role dan tiap katalog permission harus lengkap.
    let orphans: i64 = sqlx::query_scalar("SELECT count(*) FROM users WHERE role_id IS NULL")
        .fetch_one(&pool).await?;
    let expected = crate::domain::rbac::CATALOG.len() as i64;
    let have = after.iter().find(|(n, _)| *n == "permissions").map_or(0, |(_, c)| *c);
    if orphans > 0 || have < expected {
        return Err(AppError::internal(format!(
            "validasi seed gagal: user tanpa role={orphans}, permission={have}/{expected}; jalankan `seed` lagi"
        )));
    }
    println!("[seed] validasi OK (permission {have}/{expected}, semua user punya role)");
    Ok(())
}

async fn read_all<T: DeserializeOwned + Send + Sync + Unpin>(
    db: &mongodb::Database,
    name: &str,
) -> Result<Vec<T>, AppError> {
    let cursor = db.collection::<T>(name).find(Document::new()).await.map_err(AppError::internal)?;
    cursor.try_collect().await.map_err(AppError::internal)
}

#[derive(Default)]
struct Tally {
    read: usize,
    inserted: usize,
    skipped: usize,
    failed: usize,
}

impl Tally {
    fn record(&mut self, name: &str, result: Result<bool, AppError>) {
        self.read += 1;
        match result {
            Ok(true) => self.inserted += 1,
            Ok(false) => self.skipped += 1,
            Err(err) => {
                self.failed += 1;
                eprintln!("  [{name}] gagal: {err}");
            }
        }
    }
    fn print(&self, name: &str) {
        println!(
            "{name:<18} baca={:<6} masuk={:<6} sudah-ada={:<6} gagal={}",
            self.read, self.inserted, self.skipped, self.failed
        );
    }
}

/// Menyalin data MongoDB ke PostgreSQL (idempoten: baris yang id-nya sudah ada dilewati).
/// `--dry-run` hanya menghitung dokumen sumber tanpa menulis.
pub async fn migrate_mongo(cfg: &AppConfig, dry_run: bool) -> Result<(), AppError> {
    let client = Client::with_uri_str(&cfg.mongodb_url).await.map_err(AppError::internal)?;
    let mongo = client.database(&cfg.db_name);

    let users: Vec<UserDoc> = read_all(&mongo, "users").await?;
    let departments: Vec<DepartmentDoc> = read_all(&mongo, "departments").await?;
    let roles: Vec<RoleDoc> = read_all(&mongo, "roles").await?;
    let permissions: Vec<PermissionDoc> = read_all(&mongo, "permissions").await?;
    let role_perms: Vec<RolePermissionDoc> = read_all(&mongo, "role_permissions").await?;
    let user_perms: Vec<UserPermissionDoc> = read_all(&mongo, "user_permissions").await?;
    let absen: Vec<AbsenDoc> = read_all(&mongo, "absen_magang").await?;
    let tasks: Vec<TaskDoc> = read_all(&mongo, "tasks").await?;
    let faqs: Vec<FaqDoc> = read_all(&mongo, "faq").await?;
    let sessions: Vec<SessionDoc> = read_all(&mongo, "sessions").await?;
    let notifs: Vec<NotificationDoc> = read_all(&mongo, "notifications").await?;

    if dry_run {
        println!("DRY RUN (tidak menulis apa pun). Dokumen sumber di MongoDB:");
        for (n, c) in [
            ("departments", departments.len()), ("roles", roles.len()), ("permissions", permissions.len()),
            ("role_permissions", role_perms.len()), ("users", users.len()), ("user_permissions", user_perms.len()),
            ("absen_magang", absen.len()), ("tasks", tasks.len()), ("faq", faqs.len()),
            ("sessions", sessions.len()), ("notifications", notifs.len()),
        ] {
            println!("  {n:<18} {c}");
        }
        return Ok(());
    }

    let pool = db::connect(&cfg.database_url).await?;
    db::migrate(&pool, true).await?;

    // Urutan mengikuti foreign key: induk dulu.
    let mut t = Tally::default();
    for d in &departments {
        let r = sqlx::query("INSERT INTO departments (id, name) VALUES ($1,$2) ON CONFLICT DO NOTHING")
            .bind(d.id.map(|v| v.to_hex())).bind(&d.name).execute(&pool).await;
        t.record("departments", r.map(|x| x.rows_affected() > 0).map_err(Into::into));
    }
    t.print("departments");

    let mut t = Tally::default();
    for r in &roles {
        let res = sqlx::query("INSERT INTO roles (id, name, department_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING")
            .bind(r.id.map(|v| v.to_hex())).bind(&r.name).bind(r.department_id.to_hex()).execute(&pool).await;
        t.record("roles", res.map(|x| x.rows_affected() > 0).map_err(Into::into));
    }
    t.print("roles");

    let mut t = Tally::default();
    for p in &permissions {
        let res = sqlx::query(
            "INSERT INTO permissions (id, key, module, department_id, admin_only) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        )
        .bind(p.id.map(|v| v.to_hex())).bind(&p.key).bind(&p.module)
        .bind(p.department_id.map(|v| v.to_hex())).bind(p.admin_only).execute(&pool).await;
        t.record("permissions", res.map(|x| x.rows_affected() > 0).map_err(Into::into));
    }
    t.print("permissions");

    let mut t = Tally::default();
    for rp in &role_perms {
        let res = sqlx::query("INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2) ON CONFLICT DO NOTHING")
            .bind(rp.role_id.to_hex()).bind(rp.permission_id.to_hex()).execute(&pool).await;
        t.record("role_permissions", res.map(|x| x.rows_affected() > 0).map_err(Into::into));
    }
    t.print("role_permissions");

    let user_repo = PgUserRepo::new(pool.clone());
    let mut t = Tally::default();
    for u in &users {
        t.record("users", user_repo.import(u).await);
    }
    t.print("users");

    let mut t = Tally::default();
    for up in &user_perms {
        let res = sqlx::query(
            "INSERT INTO user_permissions (user_id, permission_id, effect) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
        )
        .bind(up.user_id.to_hex()).bind(up.permission_id.to_hex()).bind(&up.effect).execute(&pool).await;
        t.record("user_permissions", res.map(|x| x.rows_affected() > 0).map_err(Into::into));
    }
    t.print("user_permissions");

    let repo = PgAttendanceRepo::new(pool.clone());
    let mut t = Tally::default();
    for a in &absen {
        t.record("absen_magang", repo.import(a).await);
    }
    t.print("absen_magang");

    let repo = PgTaskRepo::new(pool.clone());
    let mut t = Tally::default();
    for x in &tasks {
        t.record("tasks", repo.import(x).await);
    }
    t.print("tasks");

    let repo = PgSupportRepo::new(pool.clone());
    let mut t = Tally::default();
    for x in &faqs {
        t.record("faq", repo.import(x).await);
    }
    t.print("faq");

    let repo = PgSessionRepo::new(pool.clone());
    let mut t = Tally::default();
    for x in &sessions {
        t.record("sessions", repo.import(x).await);
    }
    t.print("sessions");

    let notif_repo = crate::repositories::notifications::NotificationRepo::new(pool.clone());
    let mut t = Tally::default();
    for n in &notifs {
        t.record("notifications", notif_repo.insert(n.clone()).await.map(|_| true));
    }
    t.print("notifications");

    println!("selesai. Jalankan `app seed` bila perlu melengkapi RBAC default.");
    Ok(())
}
