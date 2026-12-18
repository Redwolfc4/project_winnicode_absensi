//! Repository PostgreSQL untuk trait di `domain::repositories` (menggantikan `mongo.rs`).
//!
//! Trait lama menerima `bson::Document` untuk update parsial; di sini `Document` itu
//! diterjemahkan ke `UPDATE ... SET kolom = $n` dengan DAFTAR KOLOM TETAP per tabel
//! (nama kolom tidak pernah berasal dari input, jadi aman dari SQL injection).

use std::collections::HashMap;

use async_trait::async_trait;
use bson::{oid::ObjectId, Bson, Document};
use serde_json::Value;
use sqlx::{postgres::PgRow, PgPool, Postgres, QueryBuilder, Row};

use crate::{
    domain::{
        models::{AbsenCounts, AbsenDoc, FaqDoc, ResetDoc, SessionDoc, TaskDoc, UserDoc},
        paging::{Page, PageQuery},
        repositories::{
            AttendanceRepository, AttendanceRow, DayStat, ResetRepository, SessionRepository,
            SupportRepository, TaskRepository, UserRepository,
        },
    },
    error::AppError,
    repositories::paging::{fetch_page, ListSpec},
};

// ---------- Helper umum ----------

pub fn is_unique_violation(err: &sqlx::Error) -> bool {
    matches!(err, sqlx::Error::Database(e) if e.is_unique_violation())
}

pub fn parse_id(raw: &str) -> Result<ObjectId, AppError> {
    ObjectId::parse_str(raw).map_err(|e| AppError::internal(format!("id tidak valid di database: {e}")))
}

pub fn opt_id(raw: Option<String>) -> Result<Option<ObjectId>, AppError> {
    raw.map(|v| parse_id(&v)).transpose()
}

fn bson_to_json(value: &Bson) -> Value {
    value.clone().into_relaxed_extjson()
}

/// JSON -> BSON dengan tipe eksplisit: bilangan bulat yang muat di i32 kembali menjadi `Int32`
/// (tipe yang ditulis alur absen), string tetap string (data lama menyimpan "1").
pub fn json_to_bson(value: Value) -> Bson {
    match value {
        Value::Null => Bson::Null,
        Value::Bool(b) => Bson::Boolean(b),
        Value::String(s) => Bson::String(s),
        Value::Number(n) => match n.as_i64() {
            Some(i) => i32::try_from(i).map(Bson::Int32).unwrap_or(Bson::Int64(i)),
            None => n.as_f64().map(Bson::Double).unwrap_or(Bson::Null),
        },
        other => Bson::try_from(other).unwrap_or(Bson::Null),
    }
}

// ---------- Update parsial dari `Document` ----------

#[derive(Clone, Copy)]
enum Kind {
    Str,
    I32,
    F64,
    Bool,
    Json,
    Id,
    F64Array,
}

type Columns = &'static [(&'static str, Kind)];

const USER_COLUMNS: Columns = &[
    ("nama", Kind::Str),
    ("email", Kind::Str),
    ("password", Kind::Str),
    ("departement", Kind::Str),
    ("jobs", Kind::Str),
    ("role", Kind::I32),
    ("photo_profile", Kind::Str),
    ("nik", Kind::Str),
    ("no_hp", Kind::Str),
    ("alamat", Kind::Str),
    ("asal_sekolah", Kind::Str),
    ("mulai_kerja", Kind::Str),
    ("akhir_kerja", Kind::Str),
    ("waktu_awal_kerja", Kind::Str),
    ("waktu_akhir_kerja", Kind::Str),
    ("role_id", Kind::Id),
    ("department_id", Kind::Id),
    ("face_embedding", Kind::F64Array),
    ("face_enrolled_at", Kind::Str),
];

const TASK_COLUMNS: Columns = &[
    ("user_id", Kind::Id),
    ("email", Kind::Str),
    ("task_name", Kind::Str),
    ("description_task", Kind::Str),
    ("link_input", Kind::Str),
    ("deadline", Kind::Str),
    ("status", Kind::Str),
    ("jobs", Kind::Str),
    ("departement", Kind::Str),
    ("progress_link", Kind::Str),
    ("progress_note", Kind::Str),
];

const ABSEN_EXTRA_COLUMNS: Columns = &[
    ("status_hadir", Kind::Json),
    ("waktu_hadir", Kind::Str),
    ("tanggal_hadir", Kind::Str),
    ("photo_key", Kind::Str),
    ("face_score", Kind::F64),
    ("face_verified", Kind::Bool),
    ("latitude", Kind::F64),
    ("longitude", Kind::F64),
    ("accuracy_m", Kind::F64),
    ("distance_m", Kind::F64),
    ("location_status", Kind::Str),
    ("catatan_keluar", Kind::Str),
];

fn type_mismatch(column: &str) -> AppError {
    AppError::internal(format!("tipe nilai tidak cocok dengan kolom {column}"))
}

fn bind_value(
    qb: &mut QueryBuilder<Postgres>,
    column: &str,
    kind: Kind,
    value: Bson,
) -> Result<(), AppError> {
    match (kind, value) {
        (Kind::Str, Bson::String(s)) => qb.push_bind(s),
        (Kind::Str, Bson::Null) => qb.push_bind(None::<String>),
        (Kind::I32, Bson::Int32(v)) => qb.push_bind(v),
        (Kind::I32, Bson::Int64(v)) => qb.push_bind(i32::try_from(v).map_err(|_| type_mismatch(column))?),
        (Kind::F64, Bson::Double(v)) => qb.push_bind(v),
        (Kind::F64, Bson::Int32(v)) => qb.push_bind(f64::from(v)),
        (Kind::F64, Bson::Int64(v)) => qb.push_bind(v as f64),
        (Kind::F64, Bson::Null) => qb.push_bind(None::<f64>),
        (Kind::Bool, Bson::Boolean(v)) => qb.push_bind(v),
        (Kind::Json, v) => qb.push_bind(bson_to_json(&v)),
        (Kind::Id, Bson::ObjectId(o)) => qb.push_bind(o.to_hex()),
        (Kind::Id, Bson::String(s)) => {
            parse_id(&s)?;
            qb.push_bind(s)
        }
        (Kind::Id, Bson::Null) => qb.push_bind(None::<String>),
        (Kind::F64Array, Bson::Array(items)) => {
            let floats = items
                .into_iter()
                .map(|item| match item {
                    Bson::Double(v) => Ok(v),
                    Bson::Int32(v) => Ok(f64::from(v)),
                    Bson::Int64(v) => Ok(v as f64),
                    _ => Err(type_mismatch(column)),
                })
                .collect::<Result<Vec<f64>, _>>()?;
            qb.push_bind(floats)
        }
        _ => return Err(type_mismatch(column)),
    };
    Ok(())
}

/// Menambahkan `kolom = $n` untuk tiap entri `fields`. `needs_comma` = sudah ada assignment sebelumnya.
/// Mengembalikan jumlah kolom yang ditambahkan; kunci di luar `columns` ditolak.
fn push_assignments(
    qb: &mut QueryBuilder<Postgres>,
    columns: Columns,
    fields: Document,
    mut needs_comma: bool,
) -> Result<usize, AppError> {
    let mut added = 0;
    for (key, value) in fields {
        let Some(&(column, kind)) = columns.iter().find(|(name, _)| *name == key) else {
            return Err(AppError::internal(format!("kolom tidak dikenal: {key}")));
        };
        if needs_comma {
            qb.push(", ");
        }
        qb.push(column).push(" = ");
        bind_value(qb, column, kind, value)?;
        needs_comma = true;
        added += 1;
    }
    Ok(added)
}

// ---------- Users ----------

macro_rules! user_cols {
    () => {
        "id, nama, email, password, departement, jobs, role, photo_profile, nik, no_hp, alamat, \
         asal_sekolah, mulai_kerja, akhir_kerja, waktu_awal_kerja, waktu_akhir_kerja, \
         absen_hadir, absen_telat, absen_tidak_hadir, absen_libur, role_id, department_id, \
         face_embedding, face_enrolled_at"
    };
}

macro_rules! user_insert {
    ($tail:literal) => {
        concat!(
            "INSERT INTO users (",
            user_cols!(),
            ") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)",
            $tail
        )
    };
}

pub(crate) const USER_SELECT_BY_ID: &str = concat!("SELECT ", user_cols!(), " FROM users WHERE id = $1");
pub(crate) const USER_SELECT_BY_ROLE: &str =
    concat!("SELECT ", user_cols!(), " FROM users WHERE role = $1 ORDER BY id");
pub(crate) const USER_SELECT_NO_RBAC: &str =
    concat!("SELECT ", user_cols!(), " FROM users WHERE role_id IS NULL ORDER BY id");

pub(crate) fn user_from_row(r: &PgRow) -> Result<UserDoc, AppError> {
    Ok(UserDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        nama: r.try_get("nama")?,
        email: r.try_get("email")?,
        password: r.try_get("password")?,
        departement: r.try_get("departement")?,
        jobs: r.try_get("jobs")?,
        role: r.try_get("role")?,
        photo_profile: r.try_get("photo_profile")?,
        nik: r.try_get("nik")?,
        no_hp: r.try_get("no_hp")?,
        alamat: r.try_get("alamat")?,
        asal_sekolah: r.try_get("asal_sekolah")?,
        mulai_kerja: r.try_get("mulai_kerja")?,
        akhir_kerja: r.try_get("akhir_kerja")?,
        waktu_awal_kerja: r.try_get("waktu_awal_kerja")?,
        waktu_akhir_kerja: r.try_get("waktu_akhir_kerja")?,
        absen: AbsenCounts {
            hadir: r.try_get("absen_hadir")?,
            telat: r.try_get("absen_telat")?,
            tidak_hadir: r.try_get("absen_tidak_hadir")?,
            libur: r.try_get("absen_libur")?,
        },
        role_id: opt_id(r.try_get("role_id")?)?,
        department_id: opt_id(r.try_get("department_id")?)?,
        face_embedding: r.try_get("face_embedding")?,
        face_enrolled_at: r.try_get("face_enrolled_at")?,
    })
}

fn users_from_rows(rows: Vec<PgRow>) -> Result<Vec<UserDoc>, AppError> {
    rows.iter().map(user_from_row).collect()
}

/// UPDATE counter absen pada tabel users. Nama kolom dipilih dari daftar tetap, bukan dari input.
fn counter_sql(field: &str) -> Result<&'static str, AppError> {
    Ok(match field {
        "absen.hadir" | "hadir" => "UPDATE users SET absen_hadir = absen_hadir + 1 WHERE id = $1",
        "absen.telat" | "telat" => "UPDATE users SET absen_telat = absen_telat + 1 WHERE id = $1",
        "absen.tidak_hadir" | "tidak_hadir" => {
            "UPDATE users SET absen_tidak_hadir = absen_tidak_hadir + 1 WHERE id = $1"
        }
        "absen.libur" | "libur" => "UPDATE users SET absen_libur = absen_libur + 1 WHERE id = $1",
        other => return Err(AppError::internal(format!("counter absen tidak dikenal: {other}"))),
    })
}

#[derive(Clone)]
pub struct PgUserRepo {
    pool: PgPool,
}

impl PgUserRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Menyisipkan user dengan id yang ada (dipakai migrasi). `false` bila id sudah ada.
    pub async fn import(&self, user: &UserDoc) -> Result<bool, AppError> {
        Ok(self.insert_row(user, user_insert!(" ON CONFLICT (id) DO NOTHING")).await? > 0)
    }

    async fn insert_row(&self, user: &UserDoc, sql: &'static str) -> Result<u64, sqlx::Error> {
        let id = user.id.unwrap_or_else(ObjectId::new);
        Ok(sqlx::query(sql)
            .bind(id.to_hex())
            .bind(&user.nama)
            .bind(&user.email)
            .bind(&user.password)
            .bind(&user.departement)
            .bind(&user.jobs)
            .bind(user.role)
            .bind(&user.photo_profile)
            .bind(&user.nik)
            .bind(&user.no_hp)
            .bind(&user.alamat)
            .bind(&user.asal_sekolah)
            .bind(&user.mulai_kerja)
            .bind(&user.akhir_kerja)
            .bind(&user.waktu_awal_kerja)
            .bind(&user.waktu_akhir_kerja)
            .bind(user.absen.hadir)
            .bind(user.absen.telat)
            .bind(user.absen.tidak_hadir)
            .bind(user.absen.libur)
            .bind(user.role_id.map(|v| v.to_hex()))
            .bind(user.department_id.map(|v| v.to_hex()))
            .bind(&user.face_embedding)
            .bind(&user.face_enrolled_at)
            .execute(&self.pool)
            .await?
            .rows_affected())
    }

    async fn one(&self, sql: &'static str, bind: &str) -> Result<Option<UserDoc>, AppError> {
        let row = sqlx::query(sql).bind(bind).fetch_optional(&self.pool).await?;
        row.as_ref().map(user_from_row).transpose()
    }
}

#[async_trait]
impl UserRepository for PgUserRepo {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<UserDoc>, AppError> {
        self.one(concat!("SELECT ", user_cols!(), " FROM users WHERE id = $1"), &id.to_hex())
            .await
    }

    async fn find_by_email(&self, email: &str) -> Result<Option<UserDoc>, AppError> {
        self.one(concat!("SELECT ", user_cols!(), " FROM users WHERE email = $1"), email)
            .await
    }

    async fn find_by_email_and_jobs(
        &self,
        email: &str,
        jobs: &str,
    ) -> Result<Option<UserDoc>, AppError> {
        let row = sqlx::query(concat!(
            "SELECT ",
            user_cols!(),
            " FROM users WHERE email = $1 AND jobs = $2"
        ))
        .bind(email)
        .bind(jobs)
        .fetch_optional(&self.pool)
        .await?;
        row.as_ref().map(user_from_row).transpose()
    }

    async fn find_default_admin(&self) -> Result<Option<UserDoc>, AppError> {
        let row = sqlx::query(concat!(
            "SELECT ",
            user_cols!(),
            " FROM users WHERE jobs = 'Admin' AND departement = 'Superuser' AND role = 1 LIMIT 1"
        ))
        .fetch_optional(&self.pool)
        .await?;
        row.as_ref().map(user_from_row).transpose()
    }

    async fn list_karyawan_magang(&self) -> Result<Vec<UserDoc>, AppError> {
        let rows = sqlx::query(concat!(
            "SELECT ",
            user_cols!(),
            " FROM users WHERE jobs IN ('Magang', 'Karyawan') ORDER BY id DESC"
        ))
        .fetch_all(&self.pool)
        .await?;
        users_from_rows(rows)
    }

    async fn list_departments(&self) -> Result<Vec<String>, AppError> {
        let rows = sqlx::query("SELECT DISTINCT departement FROM users WHERE departement <> '' ORDER BY 1")
            .fetch_all(&self.pool)
            .await?;
        Ok(rows.iter().map(|r| r.get("departement")).collect())
    }

    async fn search_staff(&self, query: &PageQuery) -> Result<Page<UserDoc>, AppError> {
        fetch_page(&self.pool, &STAFF_LIST, query, &|_| {}, user_from_row).await
    }

    async fn search_all(&self, query: &PageQuery) -> Result<Page<UserDoc>, AppError> {
        fetch_page(&self.pool, &ALL_LIST, query, &|_| {}, user_from_row).await
    }

    async fn list_by_role(&self, role: i32) -> Result<Vec<UserDoc>, AppError> {
        let rows = sqlx::query(concat!("SELECT ", user_cols!(), " FROM users WHERE role = $1 ORDER BY id"))
            .bind(role)
            .fetch_all(&self.pool)
            .await?;
        users_from_rows(rows)
    }

    async fn list_all(&self) -> Result<Vec<UserDoc>, AppError> {
        let rows = sqlx::query(concat!("SELECT ", user_cols!(), " FROM users ORDER BY id"))
            .fetch_all(&self.pool)
            .await?;
        users_from_rows(rows)
    }

    async fn insert(&self, user: UserDoc) -> Result<Option<ObjectId>, AppError> {
        let mut user = user;
        let id = *user.id.get_or_insert_with(ObjectId::new);
        match self.insert_row(&user, user_insert!("")).await {
            Ok(_) => Ok(Some(id)),
            Err(err) if is_unique_violation(&err) => Err(AppError::bad_request("Email sudah terdaftar")),
            Err(err) => Err(err.into()),
        }
    }

    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError> {
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE users SET ");
        if push_assignments(&mut qb, USER_COLUMNS, fields, false)? == 0 {
            return Ok(());
        }
        qb.push(" WHERE id = ").push_bind(id.to_hex());
        match qb.build().execute(&self.pool).await {
            Ok(_) => Ok(()),
            Err(err) if is_unique_violation(&err) => Err(AppError::bad_request("Email sudah terdaftar")),
            Err(err) => Err(err.into()),
        }
    }

    async fn update_password_by_email(
        &self,
        email: &str,
        password_hash: &str,
    ) -> Result<(), AppError> {
        sqlx::query("UPDATE users SET password = $1 WHERE email = $2")
            .bind(password_hash)
            .bind(email)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn inc_absen(&self, id: ObjectId, field: &str) -> Result<(), AppError> {
        // Atomik di database; nama kolom dipilih dari daftar tetap, bukan dari input.
        sqlx::query(counter_sql(field)?).bind(id.to_hex()).execute(&self.pool).await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        sqlx::query("DELETE FROM users WHERE id = $1")
            .bind(id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<UserDoc>, AppError> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let rows = sqlx::query(concat!("SELECT ", user_cols!(), " FROM users WHERE id = ANY($1)"))
            .bind(&hex)
            .fetch_all(&self.pool)
            .await?;
        users_from_rows(rows)
    }

    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError> {
        if ids.is_empty() {
            return Ok(0);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let result = sqlx::query("DELETE FROM users WHERE id = ANY($1)")
            .bind(&hex)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected())
    }
}

// ---------- Attendance ----------

macro_rules! absen_cols {
    () => {
        "id, user_id, status_hadir, waktu_hadir, waktu_keluar, ket_keluar, tanggal_hadir, photo_key, \
         face_score, face_verified, latitude, longitude, accuracy_m, distance_m, location_status, \
         tanggal_iso, catatan_keluar"
    };
}

macro_rules! absen_insert {
    ($tail:literal) => {
        concat!(
            "INSERT INTO absen_magang (",
            absen_cols!(),
            ") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)",
            $tail
        )
    };
}

pub(crate) fn absen_from_row(r: &PgRow) -> Result<AbsenDoc, AppError> {
    Ok(AbsenDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        user_id: parse_id(&r.try_get::<String, _>("user_id")?)?,
        status_hadir: json_to_bson(r.try_get("status_hadir")?),
        waktu_hadir: r.try_get("waktu_hadir")?,
        waktu_keluar: r.try_get("waktu_keluar")?,
        ket_keluar: json_to_bson(r.try_get("ket_keluar")?),
        tanggal_hadir: r.try_get("tanggal_hadir")?,
        photo_key: r.try_get("photo_key")?,
        face_score: r.try_get("face_score")?,
        face_verified: r.try_get("face_verified")?,
        latitude: r.try_get("latitude")?,
        longitude: r.try_get("longitude")?,
        accuracy_m: r.try_get("accuracy_m")?,
        distance_m: r.try_get("distance_m")?,
        location_status: r.try_get("location_status")?,
        tanggal_iso: r.try_get("tanggal_iso")?,
        catatan_keluar: r.try_get("catatan_keluar")?,
    })
}

#[derive(Clone)]
pub struct PgAttendanceRepo {
    pool: PgPool,
}

impl PgAttendanceRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Menyisipkan catatan dengan id yang ada (dipakai migrasi). `false` bila id atau (user, tanggal) sudah ada.
    pub async fn import(&self, doc: &AbsenDoc) -> Result<bool, AppError> {
        Ok(self.insert_row(doc, absen_insert!(" ON CONFLICT DO NOTHING")).await? > 0)
    }

    async fn insert_row(&self, doc: &AbsenDoc, sql: &'static str) -> Result<u64, sqlx::Error> {
        insert_absen_row(&self.pool, doc, sql).await
    }
}

async fn insert_absen_row<'e, E: sqlx::PgExecutor<'e>>(
    executor: E,
    doc: &AbsenDoc,
    sql: &'static str,
) -> Result<u64, sqlx::Error> {
    let id = doc.id.unwrap_or_else(ObjectId::new);
    Ok(sqlx::query(sql)
        .bind(id.to_hex())
        .bind(doc.user_id.to_hex())
        .bind(bson_to_json(&doc.status_hadir))
        .bind(&doc.waktu_hadir)
        .bind(&doc.waktu_keluar)
        .bind(bson_to_json(&doc.ket_keluar))
        .bind(&doc.tanggal_hadir)
        .bind(&doc.photo_key)
        .bind(doc.face_score)
        .bind(doc.face_verified)
        .bind(doc.latitude)
        .bind(doc.longitude)
        .bind(doc.accuracy_m)
        .bind(doc.distance_m)
        .bind(&doc.location_status)
        .bind(doc.tanggal_iso)
        .bind(&doc.catatan_keluar)
        .execute(executor)
        .await?
        .rows_affected())
}

#[async_trait]
impl AttendanceRepository for PgAttendanceRepo {
    async fn find_latest_by_user(&self, user_id: ObjectId) -> Result<Option<AbsenDoc>, AppError> {
        let row = sqlx::query(concat!(
            "SELECT ",
            absen_cols!(),
            " FROM absen_magang WHERE user_id = $1 ORDER BY id DESC LIMIT 1"
        ))
        .bind(user_id.to_hex())
        .fetch_optional(&self.pool)
        .await?;
        row.as_ref().map(absen_from_row).transpose()
    }

    async fn search(
        &self,
        query: &PageQuery,
        only_user: Option<ObjectId>,
    ) -> Result<Page<AttendanceRow>, AppError> {
        let owner = only_user.map(|id| id.to_hex());
        fetch_page(
            &self.pool,
            &ATTENDANCE_LIST,
            query,
            &|qb| {
                if let Some(id) = &owner {
                    qb.push(" AND a.user_id = ").push_bind(id.clone());
                }
            },
            attendance_row_from_row,
        )
        .await
    }

    async fn insert(&self, doc: AbsenDoc) -> Result<(), AppError> {
        match self.insert_row(&doc, absen_insert!("")).await {
            Ok(_) => Ok(()),
            Err(err) if is_unique_violation(&err) => Err(AppError::bad_request(
                "Anda sudah tercatat absen pada hari ini",
            )),
            Err(err) => Err(err.into()),
        }
    }

    async fn daily_summary(&self, days: i64) -> Result<Vec<DayStat>, AppError> {
        // tanggal_hadir berupa teks Indonesia, jadi "terbaru" = id terbesar (id naik sesuai waktu).
        let rows = sqlx::query(
            "SELECT tanggal_hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '1') AS hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '2') AS telat, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '3') AS tidak_hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '4') AS libur \
             FROM absen_magang GROUP BY tanggal_hadir ORDER BY MAX(id) DESC LIMIT $1",
        )
        .bind(days.clamp(1, 60))
        .fetch_all(&self.pool)
        .await?;
        let mut out: Vec<DayStat> = rows
            .iter()
            .map(|r| DayStat {
                date: r.get("tanggal_hadir"),
                hadir: r.get("hadir"),
                telat: r.get("telat"),
                tidak_hadir: r.get("tidak_hadir"),
                libur: r.get("libur"),
            })
            .collect();
        out.reverse();
        Ok(out)
    }

    async fn daily_summary_range(
        &self,
        dates: &[String],
        only_users: Option<&[ObjectId]>,
    ) -> Result<Vec<DayStat>, AppError> {
        if dates.is_empty() {
            return Ok(vec![]);
        }
        let mut qb = QueryBuilder::<Postgres>::new(
            "SELECT tanggal_hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '1') AS hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '2') AS telat, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '3') AS tidak_hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '4') AS libur \
             FROM absen_magang WHERE tanggal_hadir = ANY(",
        );
        qb.push_bind(dates.to_vec()).push(")");
        if let Some(ids) = only_users {
            if ids.is_empty() {
                return Ok(vec![]);
            }
            let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
            qb.push(" AND user_id = ANY(").push_bind(hex).push(")");
        }
        qb.push(" GROUP BY tanggal_hadir ORDER BY MAX(id)");
        let rows = qb.build().fetch_all(&self.pool).await?;
        Ok(rows
            .iter()
            .map(|r| DayStat {
                date: r.get("tanggal_hadir"),
                hadir: r.get("hadir"),
                telat: r.get("telat"),
                tidak_hadir: r.get("tidak_hadir"),
                libur: r.get("libur"),
            })
            .collect())
    }

    async fn counts_by_user(
        &self,
        user_ids: &[ObjectId],
        dates: &[String],
    ) -> Result<HashMap<ObjectId, [i64; 4]>, AppError> {
        let mut out: HashMap<ObjectId, [i64; 4]> = HashMap::new();
        if user_ids.is_empty() || dates.is_empty() {
            return Ok(out);
        }
        let hex: Vec<String> = user_ids.iter().map(|i| i.to_hex()).collect();
        let rows = sqlx::query(
            "SELECT user_id, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '1') AS hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '2') AS telat, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '3') AS tidak_hadir, \
               COUNT(*) FILTER (WHERE (status_hadir #>> '{}') = '4') AS libur \
             FROM absen_magang WHERE user_id = ANY($1) AND tanggal_hadir = ANY($2) \
             GROUP BY user_id",
        )
        .bind(hex)
        .bind(dates.to_vec())
        .fetch_all(&self.pool)
        .await?;
        for r in &rows {
            let uid: String = r.get("user_id");
            if let Ok(oid) = ObjectId::parse_str(&uid) {
                out.insert(oid, [r.get("hadir"), r.get("telat"), r.get("tidak_hadir"), r.get("libur")]);
            }
        }
        Ok(out)
    }

    async fn insert_with_counter(&self, doc: AbsenDoc, counter: &str) -> Result<(), AppError> {
        let counter_sql = counter_sql(counter)?;
        let user_id = doc.user_id.to_hex();
        // Satu transaksi: catatan absen dan counter di users commit bersama atau batal bersama.
        let mut tx = self.pool.begin().await?;
        match insert_absen_row(&mut *tx, &doc, absen_insert!("")).await {
            Ok(_) => {}
            Err(err) if is_unique_violation(&err) => {
                return Err(AppError::bad_request("Anda sudah tercatat absen pada hari ini"));
            }
            Err(err) => return Err(err.into()),
        }
        sqlx::query(counter_sql).bind(user_id).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }

    async fn update_checkout(
        &self,
        id: ObjectId,
        user_id: ObjectId,
        waktu_keluar: &str,
        ket_keluar: Bson,
        extra: Document,
    ) -> Result<(), AppError> {
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE absen_magang SET waktu_keluar = ");
        qb.push_bind(waktu_keluar.to_string())
            .push(", ket_keluar = ")
            .push_bind(bson_to_json(&ket_keluar));
        push_assignments(&mut qb, ABSEN_EXTRA_COLUMNS, extra, true)?;
        qb.push(" WHERE id = ")
            .push_bind(id.to_hex())
            .push(" AND user_id = ")
            .push_bind(user_id.to_hex());
        qb.build().execute(&self.pool).await?;
        Ok(())
    }

    async fn update_status(&self, id: ObjectId, status_hadir: i32) -> Result<(), AppError> {
        sqlx::query("UPDATE absen_magang SET status_hadir = $1 WHERE id = $2")
            .bind(Value::from(status_hadir))
            .bind(id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        sqlx::query("DELETE FROM absen_magang WHERE id = $1")
            .bind(id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<AbsenDoc>, AppError> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let mut qb = QueryBuilder::<Postgres>::new("SELECT ");
        qb.push(ATTENDANCE_LIST.columns)
            .push(" ")
            .push(ATTENDANCE_LIST.from)
            .push(" WHERE a.id = ANY(")
            .push_bind(hex)
            .push(")");
        let rows = qb.build().fetch_all(&self.pool).await?;
        rows.iter()
            .map(|r| attendance_row_from_row(r).map(|row| row.doc))
            .collect::<Result<Vec<_>, AppError>>()
    }

    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError> {
        if ids.is_empty() {
            return Ok(0);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let result = sqlx::query("DELETE FROM absen_magang WHERE id = ANY($1)")
            .bind(&hex)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected())
    }
}

// ---------- Tasks ----------

macro_rules! task_cols {
    () => {
        "id, user_id, email, task_name, description_task, link_input, deadline, status, jobs, \
         departement, progress_link, progress_note"
    };
}

macro_rules! task_insert {
    ($tail:literal) => {
        concat!(
            "INSERT INTO tasks (",
            task_cols!(),
            ") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
            $tail
        )
    };
}

fn task_from_row(r: &PgRow) -> Result<TaskDoc, AppError> {
    Ok(TaskDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        user_id: opt_id(r.try_get("user_id")?)?,
        email: r.try_get("email")?,
        task_name: r.try_get("task_name")?,
        description_task: r.try_get("description_task")?,
        link_input: r.try_get("link_input")?,
        deadline: r.try_get("deadline")?,
        status: r.try_get("status")?,
        jobs: r.try_get("jobs")?,
        departement: r.try_get("departement")?,
        progress_link: r.try_get("progress_link")?,
        progress_note: r.try_get("progress_note")?,
    })
}

#[derive(Clone)]
pub struct PgTaskRepo {
    pool: PgPool,
}

impl PgTaskRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn import(&self, task: &TaskDoc) -> Result<bool, AppError> {
        Ok(self.insert_row(task, task_insert!(" ON CONFLICT (id) DO NOTHING")).await? > 0)
    }

    async fn insert_row(&self, task: &TaskDoc, sql: &'static str) -> Result<u64, sqlx::Error> {
        let id = task.id.unwrap_or_else(ObjectId::new);
        Ok(sqlx::query(sql)
            .bind(id.to_hex())
            .bind(task.user_id.map(|v| v.to_hex()))
            .bind(&task.email)
            .bind(&task.task_name)
            .bind(&task.description_task)
            .bind(&task.link_input)
            .bind(&task.deadline)
            .bind(&task.status)
            .bind(&task.jobs)
            .bind(&task.departement)
            .bind(&task.progress_link)
            .bind(&task.progress_note)
            .execute(&self.pool)
            .await?
            .rows_affected())
    }
}

#[async_trait]
impl TaskRepository for PgTaskRepo {
    async fn find_by_id(&self, id: ObjectId) -> Result<Option<TaskDoc>, AppError> {
        let row = sqlx::query(concat!("SELECT ", task_cols!(), " FROM tasks WHERE id = $1"))
            .bind(id.to_hex())
            .fetch_optional(&self.pool)
            .await?;
        row.as_ref().map(task_from_row).transpose()
    }

    async fn search(
        &self,
        query: &PageQuery,
        only_for: Option<(ObjectId, String)>,
    ) -> Result<Page<TaskDoc>, AppError> {
        let scope = only_for.map(|(id, email)| (id.to_hex(), email));
        fetch_page(
            &self.pool,
            &TASK_LIST,
            query,
            &|qb| {
                if let Some((id, email)) = &scope {
                    qb.push(" AND (user_id = ").push_bind(id.clone());
                    qb.push(" OR email = ").push_bind(email.clone()).push(")");
                }
            },
            task_from_row,
        )
        .await
    }

    async fn insert(&self, task: TaskDoc) -> Result<(), AppError> {
        self.insert_row(&task, task_insert!("")).await?;
        Ok(())
    }

    async fn update_fields(&self, id: ObjectId, fields: Document) -> Result<(), AppError> {
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE tasks SET ");
        if push_assignments(&mut qb, TASK_COLUMNS, fields, false)? == 0 {
            return Ok(());
        }
        qb.push(" WHERE id = ").push_bind(id.to_hex());
        qb.build().execute(&self.pool).await?;
        Ok(())
    }

    async fn submit_progress(
        &self,
        id: ObjectId,
        progress_link: &str,
        progress_note: &str,
    ) -> Result<(), AppError> {
        sqlx::query(
            "UPDATE tasks SET progress_link = $1, progress_note = $2, status = 'Submitted' WHERE id = $3",
        )
        .bind(progress_link)
        .bind(progress_note)
        .bind(id.to_hex())
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        sqlx::query("DELETE FROM tasks WHERE id = $1")
            .bind(id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<TaskDoc>, AppError> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let rows = sqlx::query("SELECT * FROM tasks WHERE id = ANY($1)")
            .bind(&hex)
            .fetch_all(&self.pool)
            .await?;
        rows.iter()
            .map(|r| task_from_row(r))
            .collect::<Result<Vec<_>, AppError>>()
    }

    async fn delete_by_ids(&self, ids: &[ObjectId]) -> Result<u64, AppError> {
        if ids.is_empty() {
            return Ok(0);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let result = sqlx::query("DELETE FROM tasks WHERE id = ANY($1)")
            .bind(&hex)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected())
    }
}

// ---------- Support (faq) ----------

fn faq_from_row(r: &PgRow) -> Result<FaqDoc, AppError> {
    Ok(FaqDoc {
        id: Some(parse_id(&r.try_get::<String, _>("id")?)?),
        no_ticket: r.try_get("no_ticket")?,
        name: r.try_get("name")?,
        email: r.try_get("email")?,
        message: r.try_get("message")?,
        status: r.try_get("status")?,
        created_at: r.try_get("created_at")?,
    })
}

#[derive(Clone)]
pub struct PgSupportRepo {
    pool: PgPool,
}

impl PgSupportRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn import(&self, faq: &FaqDoc) -> Result<bool, AppError> {
        let id = faq.id.unwrap_or_else(ObjectId::new);
        let res = sqlx::query(
            "INSERT INTO faq (id, no_ticket, name, email, message, status, created_at) \
             VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING",
        )
        .bind(id.to_hex())
        .bind(&faq.no_ticket)
        .bind(&faq.name)
        .bind(&faq.email)
        .bind(&faq.message)
        .bind(&faq.status)
        .bind(&faq.created_at)
        .execute(&self.pool)
        .await?;
        Ok(res.rows_affected() > 0)
    }
}

#[async_trait]
impl SupportRepository for PgSupportRepo {
    async fn insert(&self, faq: FaqDoc) -> Result<(), AppError> {
        let id = faq.id.unwrap_or_else(ObjectId::new);
        sqlx::query(
            "INSERT INTO faq (id, no_ticket, name, email, message, status, created_at) \
             VALUES ($1,$2,$3,$4,$5,$6,$7)",
        )
        .bind(id.to_hex())
        .bind(&faq.no_ticket)
        .bind(&faq.name)
        .bind(&faq.email)
        .bind(&faq.message)
        .bind(&faq.status)
        .bind(&faq.created_at)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn search(&self, query: &PageQuery) -> Result<Page<FaqDoc>, AppError> {
        fetch_page(&self.pool, &FAQ_LIST, query, &|_| {}, faq_from_row).await
    }

    async fn update_status(&self, id: ObjectId, status: &str) -> Result<(), AppError> {
        sqlx::query("UPDATE faq SET status = $1 WHERE id = $2")
            .bind(status)
            .bind(id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn delete_by_id(&self, id: ObjectId) -> Result<(), AppError> {
        sqlx::query("DELETE FROM faq WHERE id = $1")
            .bind(id.to_hex())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn find_by_ids(&self, ids: &[ObjectId]) -> Result<Vec<FaqDoc>, AppError> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let hex: Vec<String> = ids.iter().map(|i| i.to_hex()).collect();
        let rows = sqlx::query("SELECT * FROM faq WHERE id = ANY($1)")
            .bind(&hex)
            .fetch_all(&self.pool)
            .await?;
        rows.iter()
            .map(|r| faq_from_row(r))
            .collect::<Result<Vec<_>, AppError>>()
    }
}

// ---------- Spesifikasi daftar server-side (whitelist kolom untuk search/sort/filter) ----------

const USER_COLUMNS_SQL: &str = user_cols!();
const USER_SORT: &[(&str, &str)] = &[
    ("name", "nama"),
    ("email", "email"),
    ("jobs", "jobs"),
    ("department", "departement"),
    ("present", "absen_hadir"),
    ("late", "absen_telat"),
    ("absent", "absen_tidak_hadir"),
];
const USER_FILTERS: &[(&str, &str)] = &[("jobs", "jobs"), ("department", "departement")];
const USER_SEARCH: &[&str] = &["nama", "email", "departement", "jobs"];

const STAFF_LIST: ListSpec = ListSpec {
    from: "FROM users",
    base: "jobs IN ('Magang', 'Karyawan')",
    columns: USER_COLUMNS_SQL,
    search: USER_SEARCH,
    sort: USER_SORT,
    filters: USER_FILTERS,
    date_column: None,
    tie_breaker: "id DESC",
};

const ALL_LIST: ListSpec = ListSpec {
    from: "FROM users",
    base: "TRUE",
    columns: USER_COLUMNS_SQL,
    search: USER_SEARCH,
    sort: USER_SORT,
    filters: USER_FILTERS,
    date_column: None,
    tie_breaker: "id DESC",
};

const ATTENDANCE_LIST: ListSpec = ListSpec {
    from: "FROM absen_magang a LEFT JOIN users u ON u.id = a.user_id",
    base: "TRUE",
    columns: "a.id, a.user_id, a.status_hadir, a.waktu_hadir, a.waktu_keluar, a.ket_keluar, \
              a.tanggal_hadir, a.photo_key, a.face_score, a.face_verified, a.latitude, a.longitude, \
              a.accuracy_m, a.distance_m, a.location_status, a.tanggal_iso, a.catatan_keluar, \
              COALESCE(u.nama, '-') AS owner_nama, COALESCE(u.jobs, '-') AS owner_jobs, \
              COALESCE(u.departement, '-') AS owner_departement",
    search: &["u.nama", "u.email", "a.tanggal_hadir"],
    sort: &[
        ("date", "COALESCE(a.tanggal_iso::text, a.id)"),
        ("name", "u.nama"),
        ("check_in", "a.waktu_hadir"),
        ("check_out", "a.waktu_keluar"),
        ("status", "(a.status_hadir #>> '{}')"),
    ],
    filters: &[("status", "(a.status_hadir #>> '{}')"), ("jobs", "u.jobs"), ("department", "u.departement")],
    date_column: Some("a.tanggal_iso"),
    tie_breaker: "a.id DESC",
};

const TASK_LIST: ListSpec = ListSpec {
    from: "FROM tasks",
    base: "TRUE",
    columns: task_cols!(),
    search: &["task_name", "email", "description_task", "departement"],
    sort: &[("name", "task_name"), ("email", "email"), ("deadline", "deadline"), ("status", "status"), ("created", "id")],
    filters: &[("status", "status")],
    date_column: None,
    tie_breaker: "id DESC",
};

const FAQ_LIST: ListSpec = ListSpec {
    from: "FROM faq",
    base: "TRUE",
    columns: "id, no_ticket, name, email, message, status, created_at",
    search: &["no_ticket", "name", "email", "message"],
    sort: &[("ticket", "no_ticket"), ("name", "name"), ("email", "email"), ("status", "status"), ("created", "id")],
    filters: &[("status", "status")],
    date_column: None,
    tie_breaker: "id DESC",
};

fn attendance_row_from_row(r: &PgRow) -> Result<AttendanceRow, AppError> {
    Ok(AttendanceRow {
        doc: absen_from_row(r)?,
        nama: r.try_get("owner_nama")?,
        jobs: r.try_get("owner_jobs")?,
        departement: r.try_get("owner_departement")?,
    })
}

// ---------- Password reset ----------

fn to_chrono(dt: bson::DateTime) -> chrono::DateTime<chrono::Utc> {
    dt.to_chrono()
}

fn from_chrono(dt: chrono::DateTime<chrono::Utc>) -> bson::DateTime {
    bson::DateTime::from_chrono(dt)
}

#[derive(Clone)]
pub struct PgResetRepo {
    pool: PgPool,
}

impl PgResetRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl ResetRepository for PgResetRepo {
    async fn insert(&self, doc: ResetDoc) -> Result<(), AppError> {
        sqlx::query(
            "INSERT INTO password_resets (jti, email, otp_digest, attempts, used, expires_at) \
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(&doc.jti)
        .bind(&doc.email)
        .bind(&doc.otp_digest)
        .bind(doc.attempts)
        .bind(doc.used)
        .bind(to_chrono(doc.expires_at))
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn find_by_jti(&self, jti: &str) -> Result<Option<ResetDoc>, AppError> {
        let row = sqlx::query(
            "SELECT jti, email, otp_digest, attempts, used, expires_at FROM password_resets WHERE jti = $1",
        )
        .bind(jti)
        .fetch_optional(&self.pool)
        .await?;
        row.map(|r| {
            Ok(ResetDoc {
                jti: r.try_get("jti")?,
                email: r.try_get("email")?,
                otp_digest: r.try_get("otp_digest")?,
                attempts: r.try_get("attempts")?,
                used: r.try_get("used")?,
                expires_at: from_chrono(r.try_get("expires_at")?),
            })
        })
        .transpose()
        .map_err(|e: sqlx::Error| e.into())
    }

    async fn increment_attempts(&self, jti: &str) -> Result<i32, AppError> {
        let attempts: Option<i32> = sqlx::query_scalar(
            "UPDATE password_resets SET attempts = attempts + 1 WHERE jti = $1 RETURNING attempts",
        )
        .bind(jti)
        .fetch_optional(&self.pool)
        .await?;
        Ok(attempts.unwrap_or(0))
    }

    async fn mark_used(&self, jti: &str) -> Result<bool, AppError> {
        // Hanya satu pemanggil yang bisa mengubah used: false -> true.
        let res = sqlx::query("UPDATE password_resets SET used = TRUE WHERE jti = $1 AND used = FALSE")
            .bind(jti)
            .execute(&self.pool)
            .await?;
        Ok(res.rows_affected() == 1)
    }
}

// ---------- Sessions (refresh token) ----------

#[derive(Clone)]
pub struct PgSessionRepo {
    pool: PgPool,
}

impl PgSessionRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Menyisipkan sesi apa adanya (dipakai migrasi). `false` bila hash sudah ada.
    pub async fn import(&self, doc: &SessionDoc) -> Result<bool, AppError> {
        let res = sqlx::query(
            "INSERT INTO sessions (token_hash, family_id, user_id, session_expires_at, used, used_at) \
             VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (token_hash) DO NOTHING",
        )
        .bind(&doc.token_hash)
        .bind(&doc.family_id)
        .bind(doc.user_id.to_hex())
        .bind(to_chrono(doc.session_expires_at))
        .bind(doc.used)
        .bind(doc.used_at.map(to_chrono))
        .execute(&self.pool)
        .await?;
        Ok(res.rows_affected() > 0)
    }
}

#[async_trait]
impl SessionRepository for PgSessionRepo {
    async fn insert(&self, doc: SessionDoc) -> Result<(), AppError> {
        sqlx::query(
            "INSERT INTO sessions (token_hash, family_id, user_id, session_expires_at, used, used_at) \
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(&doc.token_hash)
        .bind(&doc.family_id)
        .bind(doc.user_id.to_hex())
        .bind(to_chrono(doc.session_expires_at))
        .bind(doc.used)
        .bind(doc.used_at.map(to_chrono))
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn find_by_hash(&self, token_hash: &str) -> Result<Option<SessionDoc>, AppError> {
        let row = sqlx::query(
            "SELECT token_hash, family_id, user_id, session_expires_at, used, used_at \
             FROM sessions WHERE token_hash = $1",
        )
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await?;
        row.map(|r| -> Result<SessionDoc, AppError> {
            Ok(SessionDoc {
                token_hash: r.try_get("token_hash")?,
                family_id: r.try_get("family_id")?,
                user_id: parse_id(&r.try_get::<String, _>("user_id")?)?,
                session_expires_at: from_chrono(r.try_get("session_expires_at")?),
                used: r.try_get("used")?,
                used_at: r
                    .try_get::<Option<chrono::DateTime<chrono::Utc>>, _>("used_at")?
                    .map(from_chrono),
            })
        })
        .transpose()
    }

    async fn mark_used(&self, token_hash: &str) -> Result<bool, AppError> {
        let res = sqlx::query(
            "UPDATE sessions SET used = TRUE, used_at = now() WHERE token_hash = $1 AND used = FALSE",
        )
        .bind(token_hash)
        .execute(&self.pool)
        .await?;
        Ok(res.rows_affected() == 1)
    }

    async fn delete_family(&self, family_id: &str) -> Result<(), AppError> {
        sqlx::query("DELETE FROM sessions WHERE family_id = $1")
            .bind(family_id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}

/// Menghapus sesi dan token reset yang sudah kedaluwarsa (pengganti TTL index MongoDB).
pub async fn purge_expired(pool: &PgPool) -> Result<u64, AppError> {
    let sessions = sqlx::query("DELETE FROM sessions WHERE session_expires_at < now()")
        .execute(pool)
        .await?
        .rows_affected();
    let resets = sqlx::query("DELETE FROM password_resets WHERE expires_at < now()")
        .execute(pool)
        .await?
        .rows_affected();
    Ok(sessions + resets)
}

#[cfg(test)]
mod tests {
    use super::*;
    use bson::doc;

    #[test]
    fn json_numbers_come_back_as_int32_and_strings_stay_strings() {
        assert_eq!(json_to_bson(serde_json::json!(1)), Bson::Int32(1));
        assert_eq!(json_to_bson(serde_json::json!("1")), Bson::String("1".into()));
        assert_eq!(json_to_bson(serde_json::json!(5_000_000_000i64)), Bson::Int64(5_000_000_000));
        assert_eq!(json_to_bson(serde_json::json!(null)), Bson::Null);
    }

    #[test]
    fn partial_update_rejects_unknown_columns_and_wrong_types() {
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE users SET ");
        assert!(push_assignments(&mut qb, USER_COLUMNS, doc! { "nama\"; DROP TABLE users;--": "x" }, false).is_err());
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE users SET ");
        assert!(push_assignments(&mut qb, USER_COLUMNS, doc! { "role": "bukan angka" }, false).is_err());
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE users SET ");
        let n = push_assignments(&mut qb, USER_COLUMNS, doc! { "nama": "A", "role": 2 }, false).unwrap();
        assert_eq!(n, 2);
        assert_eq!(qb.sql().as_str(), "UPDATE users SET nama = $1, role = $2");
    }

    /// Integration test: butuh `TEST_DATABASE_URL` (Postgres kosong/sekali pakai). Dilewati bila tidak ada.
    async fn pool() -> Option<PgPool> {
        let url = std::env::var("TEST_DATABASE_URL").ok()?;
        let pool = crate::db::connect(&url).await.unwrap();
        crate::db::migrate(&pool, false).await.unwrap();
        Some(pool)
    }

    fn user(email: &str) -> UserDoc {
        UserDoc {
            id: Some(ObjectId::new()),
            nama: "Uji".into(),
            email: email.into(),
            password: "hash".into(),
            departement: "IT".into(),
            jobs: "Magang".into(),
            role: 3,
            photo_profile: String::new(),
            nik: String::new(),
            no_hp: String::new(),
            alamat: String::new(),
            asal_sekolah: String::new(),
            mulai_kerja: String::new(),
            akhir_kerja: String::new(),
            waktu_awal_kerja: String::new(),
            waktu_akhir_kerja: String::new(),
            absen: AbsenCounts::default(),
            role_id: None,
            department_id: None,
            face_embedding: vec![0.5, 1.5],
            face_enrolled_at: Some("2026-01-01".into()),
        }
    }

    #[tokio::test]
    async fn users_crud_unique_email_and_counters() {
        let Some(pool) = pool().await else { return };
        let repo = PgUserRepo::new(pool);
        let email = format!("{}@uji.test", ObjectId::new().to_hex());
        let u = user(&email);
        let id = repo.insert(u.clone()).await.unwrap().unwrap();

        // email duplikat -> 400, bukan 500
        let dup = repo.insert(user(&email)).await.unwrap_err();
        assert!(matches!(dup, AppError::BadRequest(_)), "{dup:?}");

        let got = repo.find_by_email(&email).await.unwrap().unwrap();
        assert_eq!(got.face_embedding, vec![0.5, 1.5]);
        assert_eq!(got.id, Some(id));

        repo.update_fields(id, doc! { "nama": "Baru", "role": 2 }).await.unwrap();
        repo.inc_absen(id, "absen.hadir").await.unwrap();
        repo.inc_absen(id, "absen.hadir").await.unwrap();
        let got = repo.find_by_id(id).await.unwrap().unwrap();
        assert_eq!((got.nama.as_str(), got.role, got.absen.hadir), ("Baru", 2, 2));
        assert!(repo.inc_absen(id, "absen.x; DROP").await.is_err());

        repo.delete_by_id(id).await.unwrap();
        assert!(repo.find_by_id(id).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn attendance_keeps_bson_types_and_enforces_one_record_per_day() {
        let Some(pool) = pool().await else { return };
        let repo = PgAttendanceRepo::new(pool);
        let uid = ObjectId::new();
        let mk = |status: Bson| AbsenDoc {
            id: Some(ObjectId::new()),
            user_id: uid,
            status_hadir: status,
            waktu_hadir: "08:00:00".into(),
            waktu_keluar: String::new(),
            ket_keluar: Bson::String(String::new()),
            tanggal_hadir: "2026-12-15".into(),
            photo_key: String::new(),
            face_score: Some(0.9),
            face_verified: true,
            latitude: None,
            longitude: None,
            accuracy_m: None,
            distance_m: None,
            location_status: "kantor".into(),
            tanggal_iso: None,
            catatan_keluar: String::new(),
        };
        let first = mk(Bson::Int32(1));
        repo.insert(first.clone()).await.unwrap();
        let err = repo.insert(mk(Bson::String("1".into()))).await.unwrap_err();
        assert!(matches!(err, AppError::BadRequest(_)), "{err:?}");

        let got = repo.find_latest_by_user(uid).await.unwrap().unwrap();
        assert_eq!(got.status_hadir, Bson::Int32(1));
        assert_eq!(got.ket_keluar, Bson::String(String::new()));
        assert_eq!(got.face_score, Some(0.9));

        repo.update_checkout(got.id.unwrap(), uid, "17:00:00", Bson::Int32(2), doc! { "distance_m": 12.5 })
            .await
            .unwrap();
        let got = repo.find_latest_by_user(uid).await.unwrap().unwrap();
        assert_eq!((got.waktu_keluar.as_str(), got.ket_keluar, got.distance_m), ("17:00:00", Bson::Int32(2), Some(12.5)));
        // milik user lain tidak boleh ikut berubah
        repo.update_checkout(got.id.unwrap(), ObjectId::new(), "23:59:59", Bson::Int32(9), Document::new())
            .await
            .unwrap();
        assert_eq!(repo.find_latest_by_user(uid).await.unwrap().unwrap().waktu_keluar, "17:00:00");
        repo.delete_by_id(got.id.unwrap()).await.unwrap();
    }

    #[tokio::test]
    async fn reset_token_can_be_consumed_exactly_once_under_concurrency() {
        let Some(pool) = pool().await else { return };
        let repo = PgResetRepo::new(pool);
        let jti = ObjectId::new().to_hex();
        repo.insert(ResetDoc {
            jti: jti.clone(),
            email: "x@uji.test".into(),
            otp_digest: "d".into(),
            attempts: 0,
            used: false,
            expires_at: bson::DateTime::from_millis(bson::DateTime::now().timestamp_millis() + 60_000),
        })
        .await
        .unwrap();
        let (a, b, c) = tokio::join!(repo.mark_used(&jti), repo.mark_used(&jti), repo.mark_used(&jti));
        let wins = [a.unwrap(), b.unwrap(), c.unwrap()].iter().filter(|w| **w).count();
        assert_eq!(wins, 1);
        assert_eq!(repo.increment_attempts(&jti).await.unwrap(), 1);
    }

    #[tokio::test]
    async fn tasks_and_faq_roundtrip_and_purge_removes_expired() {
        let Some(pool) = pool().await else { return };
        let tasks = PgTaskRepo::new(pool.clone());
        let uid = ObjectId::new();
        let t = TaskDoc {
            id: Some(ObjectId::new()),
            user_id: Some(uid),
            email: "t@uji.test".into(),
            task_name: "Laporan".into(),
            description_task: String::new(),
            link_input: String::new(),
            deadline: "x".into(),
            status: "Open".into(),
            jobs: "Magang".into(),
            departement: "IT".into(),
            progress_link: String::new(),
            progress_note: String::new(),
        };
        tasks.insert(t.clone()).await.unwrap();
        tasks.submit_progress(t.id.unwrap(), "http://l", "ok").await.unwrap();
        let got = tasks.find_by_id(t.id.unwrap()).await.unwrap().unwrap();
        assert_eq!((got.status.as_str(), got.progress_link.as_str()), ("Submitted", "http://l"));
        let q = PageQuery { per_page: 10, page: 1, ..Default::default() };
        let mine = tasks.search(&q, Some((uid, "nobody".into()))).await.unwrap();
        assert_eq!((mine.items.len(), mine.total), (1, 1));
        let search = PageQuery { q: "lapor%".into(), per_page: 10, page: 1, ..Default::default() };
        // '%' dicari apa adanya (tidak jadi wildcard), jadi "lapor%" tidak cocok dengan "Laporan".
        assert_eq!(tasks.search(&search, Some((uid, "x".into()))).await.unwrap().total, 0);
        let search = PageQuery { q: "LAPOR".into(), per_page: 10, page: 1, ..Default::default() };
        assert_eq!(tasks.search(&search, Some((uid, "x".into()))).await.unwrap().total, 1);
        tasks.delete_by_id(t.id.unwrap()).await.unwrap();
        assert!(tasks.find_by_id(t.id.unwrap()).await.unwrap().is_none());

        let sessions = PgSessionRepo::new(pool.clone());
        let hash = ObjectId::new().to_hex();
        sqlx::query("INSERT INTO sessions (token_hash, family_id, user_id, session_expires_at, used) VALUES ($1,'f',$2, now() - interval '1 day', FALSE)")
            .bind(&hash)
            .bind(user_for_fk(&pool).await)
            .execute(&pool)
            .await
            .unwrap();
        assert!(purge_expired(&pool).await.unwrap() >= 1);
        assert!(sessions.find_by_hash(&hash).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn staff_list_is_searched_sorted_filtered_and_paged_in_the_database() {
        let Some(pool) = pool().await else { return };
        let repo = PgUserRepo::new(pool);
        let tag = ObjectId::new().to_hex();
        for (nama, jobs) in [("Citra", "Magang"), ("Andi", "Karyawan"), ("Budi", "Magang")] {
            let mut u = user(&format!("{nama}.{tag}@uji.test"));
            u.nama = format!("{nama} {tag}");
            u.jobs = jobs.into();
            repo.insert(u).await.unwrap();
        }
        let base = PageQuery { q: tag.clone(), per_page: 2, page: 1, sort_by: Some("name".into()), ..Default::default() };

        let p1 = repo.search_staff(&base).await.unwrap();
        assert_eq!(p1.total, 3);
        let names: Vec<_> = p1.items.iter().map(|u| u.nama.split(' ').next().unwrap().to_string()).collect();
        assert_eq!(names, ["Andi", "Budi"]); // sort asc dari database, halaman 1
        let p2 = repo.search_staff(&PageQuery { page: 2, ..base.clone() }).await.unwrap();
        assert_eq!(p2.items.len(), 1);
        assert_eq!(p2.items[0].nama, format!("Citra {tag}"));

        let desc = repo.search_staff(&PageQuery { desc: true, ..base.clone() }).await.unwrap();
        assert!(desc.items[0].nama.starts_with("Citra"));

        let mut only_magang = base.clone();
        only_magang.filters.insert("jobs".into(), "Magang".into());
        assert_eq!(repo.search_staff(&only_magang).await.unwrap().total, 2);

        // sort key asing tidak boleh jadi SQL; diabaikan.
        let evil = PageQuery { sort_by: Some("nama; DROP TABLE users".into()), ..base.clone() };
        assert_eq!(repo.search_staff(&evil).await.unwrap().total, 3);
        // wildcard dari user dicari apa adanya
        assert_eq!(repo.search_staff(&PageQuery { q: "%".into(), ..base }).await.unwrap().total, 0);
    }

    #[tokio::test]
    async fn attendance_list_joins_owner_and_searches_by_owner_name() {
        let Some(pool) = pool().await else { return };
        let users = PgUserRepo::new(pool.clone());
        let repo = PgAttendanceRepo::new(pool);
        let tag = ObjectId::new().to_hex();
        let mut u = user(&format!("abs.{tag}@uji.test"));
        u.nama = format!("Pemilik {tag}");
        let uid = users.insert(u).await.unwrap().unwrap();
        repo.insert(AbsenDoc {
            id: Some(ObjectId::new()), user_id: uid, status_hadir: Bson::Int32(2),
            waktu_hadir: "08:00:00".into(), waktu_keluar: String::new(), ket_keluar: Bson::Null,
            tanggal_hadir: "15 december 2026".into(), photo_key: String::new(), face_score: None,
            face_verified: false, latitude: None, longitude: None, accuracy_m: None,
            distance_m: None, location_status: String::new(), tanggal_iso: None, catatan_keluar: String::new(),
        }).await.unwrap();

        let q = PageQuery { q: tag.clone(), per_page: 10, page: 1, ..Default::default() };
        let all = repo.search(&q, None).await.unwrap();
        assert_eq!((all.total, all.items[0].nama.clone()), (1, format!("Pemilik {tag}")));
        // filter status membandingkan angka JSONB sebagai teks
        let mut by_status = q.clone();
        by_status.filters.insert("status".into(), "2".into());
        assert_eq!(repo.search(&by_status, None).await.unwrap().total, 1);
        by_status.filters.insert("status".into(), "1".into());
        assert_eq!(repo.search(&by_status, None).await.unwrap().total, 0);
        // peserta hanya melihat miliknya
        assert_eq!(repo.search(&PageQuery { q: String::new(), ..q }, Some(ObjectId::new())).await.unwrap().total, 0);
    }

    #[tokio::test]
    async fn checkin_record_and_counter_commit_together_or_not_at_all() {
        let Some(pool) = pool().await else { return };
        let users = PgUserRepo::new(pool.clone());
        let repo = PgAttendanceRepo::new(pool);
        let uid = users.insert(user(&format!("{}@tx.test", ObjectId::new().to_hex()))).await.unwrap().unwrap();
        let mk = || AbsenDoc {
            id: Some(ObjectId::new()), user_id: uid, status_hadir: Bson::Int32(1),
            waktu_hadir: "08:00:00".into(), waktu_keluar: String::new(), ket_keluar: Bson::Null,
            tanggal_hadir: "16 december 2026".into(), photo_key: String::new(), face_score: None,
            face_verified: false, latitude: None, longitude: None, accuracy_m: None,
            distance_m: None, location_status: String::new(), tanggal_iso: None, catatan_keluar: String::new(),
        };
        repo.insert_with_counter(mk(), "absen.hadir").await.unwrap();
        assert_eq!(users.find_by_id(uid).await.unwrap().unwrap().absen.hadir, 1);
        // Absen kedua di hari yang sama ditolak dan counter TIDAK ikut naik.
        assert!(repo.insert_with_counter(mk(), "absen.hadir").await.is_err());
        assert_eq!(users.find_by_id(uid).await.unwrap().unwrap().absen.hadir, 1);
        // Counter tak dikenal: gagal sebelum menulis apa pun.
        let mut other = mk();
        other.tanggal_hadir = "17 december 2026".into();
        assert!(repo.insert_with_counter(other, "absen.x").await.is_err());
        assert_eq!(repo.search(&PageQuery { per_page: 10, page: 1, ..Default::default() }, Some(uid)).await.unwrap().total, 1);
    }

    #[tokio::test]
    async fn daily_summary_counts_statuses_per_date_oldest_first() {
        let Some(pool) = pool().await else { return };
        let users = PgUserRepo::new(pool.clone());
        let repo = PgAttendanceRepo::new(pool);
        let uid = users.insert(user(&format!("{}@sum.test", ObjectId::new().to_hex()))).await.unwrap().unwrap();
        let tag = ObjectId::new().to_hex();
        let mk = |tanggal: String, status: i32| AbsenDoc {
            id: Some(ObjectId::new()), user_id: uid, status_hadir: Bson::Int32(status),
            waktu_hadir: "08:00:00".into(), waktu_keluar: String::new(), ket_keluar: Bson::Null,
            tanggal_hadir: tanggal, photo_key: String::new(), face_score: None,
            face_verified: false, latitude: None, longitude: None, accuracy_m: None,
            distance_m: None, location_status: String::new(), tanggal_iso: None, catatan_keluar: String::new(),
        };
        let (d1, d2) = (format!("hari-1 {tag}"), format!("hari-2 {tag}"));
        // satu user hanya boleh satu absen per tanggal (indeks unik), jadi pakai user berbeda.
        repo.insert(mk(d1.clone(), 1)).await.unwrap();
        repo.insert(mk(d2.clone(), 2)).await.unwrap();
        let days = repo.daily_summary(60).await.unwrap();
        let pos = |d: &str| days.iter().position(|x| x.date == d).unwrap();
        assert!(pos(&d1) < pos(&d2)); // lama → baru
        assert_eq!((days[pos(&d1)].hadir, days[pos(&d1)].telat), (1, 0));
        assert_eq!((days[pos(&d2)].hadir, days[pos(&d2)].telat), (0, 1));
    }

    async fn user_for_fk(pool: &PgPool) -> String {
        let repo = PgUserRepo::new(pool.clone());
        let id = repo.insert(user(&format!("{}@fk.test", ObjectId::new().to_hex()))).await.unwrap().unwrap();
        id.to_hex()
    }
}
