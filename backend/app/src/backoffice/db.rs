//! Handler data untuk backoffice: database, tabel, baris, schema, relasi, dan export (PostgreSQL).
//!
//! Bentuk respons sengaja sama dengan versi MongoDB agar UI tidak berubah ("koleksi" = tabel,
//! "dokumen" = baris, `_id` = primary key). Keamanan: nama tabel/kolom SELALU divalidasi terhadap
//! katalog database lalu di-quote; nilai dari klien hanya lewat bind parameter.

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap},
    response::{IntoResponse, Response},
    Json,
};
use axum_extra::extract::cookie::CookieJar;
use bson::oid::ObjectId;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::{require_session, require_write_header};
use crate::{error::AppError, services::cache::group_for_table, AppState};

/// Batas baris yang dikirim saat export agar memori server tidak habis.
const EXPORT_MAX_ROWS: i64 = 100_000;
/// Tabel internal sqlx yang tidak ditampilkan.
const HIDDEN_TABLES: &[&str] = &["_sqlx_migrations"];

fn internal<E: std::fmt::Display>(err: E) -> AppError {
    AppError::Internal(err.to_string())
}

/// Pelanggaran constraint (kelas SQLSTATE 23xxx) adalah kesalahan input, bukan error server.
fn write_error(err: sqlx::Error) -> AppError {
    if let sqlx::Error::Database(db) = &err {
        if db.code().is_some_and(|c| c.starts_with("23")) {
            return AppError::bad_request(format!("Data ditolak database: {}", db.message()));
        }
    }
    internal(err)
}

fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

/// Jumlah baris sebuah tabel. `name` HARUS sudah divalidasi terhadap katalog.
async fn count_table(pool: &PgPool, name: &str) -> Result<i64, AppError> {
    QueryBuilder::<Postgres>::new(format!("SELECT count(*) FROM {}", quote_ident(name)))
        .build_query_scalar()
        .fetch_one(pool)
        .await
        .map_err(internal)
}

struct Column {
    name: String,
    /// Tipe Postgres apa adanya (`information_schema.columns.data_type`), mis. "text", "jsonb".
    data_type: String,
    nullable: bool,
    default: Option<String>,
}

struct TableInfo {
    name: String,
    columns: Vec<Column>,
    /// Kolom primary key, hanya bila tunggal.
    pk: Option<String>,
}

impl TableInfo {
    fn has_column(&self, name: &str) -> bool {
        self.columns.iter().any(|c| c.name == name)
    }
}

async fn table_names(pool: &PgPool) -> Result<Vec<String>, AppError> {
    let names: Vec<String> = sqlx::query_scalar(
        "SELECT table_name::text FROM information_schema.tables \
         WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name",
    )
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    Ok(names.into_iter().filter(|n| !HIDDEN_TABLES.contains(&n.as_str())).collect())
}

/// Memuat info tabel; gagal bila nama tidak ada di katalog (inilah yang mencegah SQL injection).
async fn table_info(pool: &PgPool, name: &str) -> Result<TableInfo, AppError> {
    if !table_names(pool).await?.iter().any(|n| n == name) {
        return Err(AppError::bad_request("Tabel tidak ditemukan"));
    }
    let rows: Vec<(String, String, String, Option<String>)> = sqlx::query_as(
        "SELECT column_name::text, data_type::text, is_nullable::text, column_default::text \
         FROM information_schema.columns \
         WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position",
    )
    .bind(name)
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    let pks: Vec<String> = sqlx::query_scalar(
        "SELECT a.attname::text FROM pg_index i \
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey) \
         WHERE i.indisprimary AND i.indrelid = ($1)::regclass",
    )
    .bind(quote_ident(name))
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    Ok(TableInfo {
        name: name.to_string(),
        columns: rows
            .into_iter()
            .map(|(name, data_type, nullable, default)| Column {
                name,
                data_type,
                nullable: nullable == "YES",
                default,
            })
            .collect(),
        pk: if pks.len() == 1 { pks.into_iter().next() } else { None },
    })
}

/// Nilai id dari JSON: string biasa atau extended JSON `{"$oid": "..."}`.
fn id_text(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => Some(s.clone()),
        Value::Object(o) => o.get("$oid").and_then(Value::as_str).map(str::to_string),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn parse_filter(raw: Option<String>) -> Result<Map<String, Value>, AppError> {
    let Some(text) = raw.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) else {
        return Ok(Map::new());
    };
    let value: Value = serde_json::from_str(&text)
        .map_err(|e| AppError::bad_request(format!("Filter bukan JSON valid: {e}")))?;
    let Value::Object(map) = value else {
        return Err(AppError::bad_request("Filter harus berupa objek JSON"));
    };
    for (key, v) in &map {
        if matches!(v, Value::Object(_) | Value::Array(_)) {
            return Err(AppError::bad_request(format!(
                "Filter '{key}' hanya mendukung nilai biasa: {{\"kolom\": \"nilai\"}}"
            )));
        }
    }
    Ok(map)
}

/// Menambahkan `WHERE kolom::text = $n AND ...`. Perbandingan sebagai teks agar berlaku untuk semua tipe kolom.
fn push_filter(
    qb: &mut QueryBuilder<Postgres>,
    table: &TableInfo,
    filter: Map<String, Value>,
) -> Result<(), AppError> {
    let mut first = true;
    for (key, value) in filter {
        let column = if key == "_id" {
            table.pk.clone().ok_or_else(|| AppError::bad_request("Tabel ini tidak punya kunci tunggal"))?
        } else if table.has_column(&key) {
            key
        } else {
            return Err(AppError::bad_request(format!("Kolom tidak dikenal: {key}")));
        };
        qb.push(if first { " WHERE " } else { " AND " });
        first = false;
        match value {
            Value::Null => {
                qb.push(quote_ident(&column)).push(" IS NULL");
            }
            other => {
                let text = match other {
                    Value::String(s) => s,
                    v => v.to_string(),
                };
                qb.push(quote_ident(&column)).push("::text = ").push_bind(text);
            }
        }
    }
    Ok(())
}

/// Menyusun objek baris untuk UI: `_id` (nilai PK) di depan, lalu kolom sesuai urutan tabel.
fn with_id(row: Value, pk: Option<&str>) -> Value {
    let Value::Object(map) = row else { return row };
    let Some(pk) = pk else { return Value::Object(map) };
    let mut out = Map::new();
    if let Some(id) = map.get(pk) {
        out.insert("_id".into(), id.clone());
    }
    out.extend(map);
    Value::Object(out)
}

async fn fetch_rows(
    pool: &PgPool,
    table: &TableInfo,
    filter: Map<String, Value>,
    skip: i64,
    limit: i64,
) -> Result<Vec<Value>, AppError> {
    let mut qb = QueryBuilder::<Postgres>::new(format!(
        "SELECT row_to_json(t) FROM {} t",
        quote_ident(&table.name)
    ));
    push_filter(&mut qb, table, filter)?;
    match &table.pk {
        Some(pk) => qb.push(" ORDER BY t.").push(quote_ident(pk)),
        None => qb.push(" ORDER BY t.ctid"),
    };
    qb.push(" OFFSET ").push_bind(skip).push(" LIMIT ").push_bind(limit);
    let rows: Vec<Value> = qb
        .build_query_scalar()
        .fetch_all(pool)
        .await
        .map_err(internal)?;
    Ok(rows.into_iter().map(|r| with_id(r, table.pk.as_deref())).collect())
}

async fn count_rows(pool: &PgPool, table: &TableInfo, filter: Map<String, Value>) -> Result<i64, AppError> {
    let mut qb = QueryBuilder::<Postgres>::new(format!("SELECT count(*) FROM {}", quote_ident(&table.name)));
    push_filter(&mut qb, table, filter)?;
    qb.build_query_scalar().fetch_one(pool).await.map_err(internal)
}

/// Objek JSON dari klien -> pasangan (kolom, nilai) yang sudah divalidasi. `_id` dipetakan ke PK
/// dan diabaikan bila sama dengan kolom PK sendiri.
fn body_columns(table: &TableInfo, body: Value) -> Result<(Map<String, Value>, Option<String>), AppError> {
    let Value::Object(mut map) = body else {
        return Err(AppError::bad_request("Isi harus berupa objek JSON"));
    };
    let mut id = map.remove("_id").as_ref().and_then(id_text);
    if let Some(pk) = &table.pk {
        if let Some(v) = map.remove(pk) {
            id = id.or_else(|| id_text(&v));
        }
    }
    if let Some(unknown) = map.keys().find(|k| !table.has_column(k)) {
        return Err(AppError::bad_request(format!("Kolom tidak dikenal: {unknown}")));
    }
    Ok((map, id))
}

// ---------- Database & tabel ----------

#[tracing::instrument(skip_all)]
pub async fn database_info(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let tables = table_names(&state.db).await?;
    let mut objects = 0i64;
    for name in &tables {
        objects += count_table(&state.db, name).await?;
    }
    let (name, size, version): (String, i64, String) = sqlx::query_as(
        "SELECT current_database()::text, pg_database_size(current_database()), \
                split_part(version(), ' on ', 1)",
    )
    .fetch_one(&state.db)
    .await
    .map_err(internal)?;
    Ok(Json(json!({
        "name": name,
        "version": version,
        "stats": { "tables": tables.len(), "rows": objects, "dataSize": size },
    })))
}

#[tracing::instrument(skip_all)]
pub async fn list_tables(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let mut items = Vec::new();
    for name in table_names(&state.db).await? {
        let count = count_table(&state.db, &name).await?;
        let size: i64 = sqlx::query_scalar("SELECT pg_total_relation_size(($1)::regclass)")
            .bind(quote_ident(&name))
            .fetch_one(&state.db)
            .await
            .map_err(internal)?;
        items.push(json!({ "name": name, "count": count, "size": size }));
    }
    Ok(Json(json!({ "items": items })))
}

// ---------- Schema ----------

#[tracing::instrument(skip_all)]
pub async fn schema(
    State(state): State<AppState>,
    jar: CookieJar,
    Path(name): Path<String>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let table = table_info(&state.db, &name).await?;
    let total = count_rows(&state.db, &table, Map::new()).await?;

    // Kolom -> kolom tujuan untuk foreign key tabel ini.
    let fk_rows: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT a.attname::text, c.confrelid::regclass::text, fa.attname::text \
         FROM pg_constraint c \
         JOIN LATERAL unnest(c.conkey, c.confkey) AS k(attnum, fattnum) ON TRUE \
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum \
         JOIN pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = k.fattnum \
         WHERE c.contype = 'f' AND c.conrelid = ($1)::regclass",
    )
    .bind(quote_ident(&table.name))
    .fetch_all(&state.db)
    .await
    .map_err(internal)?;

    let mut fields = Vec::with_capacity(table.columns.len());
    for column in &table.columns {
        let ident = quote_ident(&column.name);
        let tbl = quote_ident(&table.name);
        let (present, example): (i64, Option<String>) = QueryBuilder::<Postgres>::new(format!(
            "SELECT count({ident}), (SELECT left({ident}::text, 120) FROM {tbl} WHERE {ident} IS NOT NULL LIMIT 1) FROM {tbl}"
        ))
        .build_query_as()
        .fetch_one(&state.db)
        .await
        .map_err(internal)?;
        fields.push(json!({
            "name": column.name,
            "type": column.data_type,
            "nullable": column.nullable,
            "default": column.default,
            "pk": table.pk.as_deref() == Some(column.name.as_str()),
            "fk": fk_rows.iter().find(|(c, _, _)| c == &column.name)
                .map(|(_, t, f)| json!({ "table": t, "column": f })),
            "present": present,
            "percent": if total == 0 { 0 } else { present * 100 / total },
            "example": example,
        }));
    }

    let index_rows: Vec<(String, bool, Vec<String>, bool)> = sqlx::query_as(
        "SELECT i.relname::text, ix.indisunique, \
                array_agg(a.attname::text ORDER BY k.ord), ix.indisprimary \
         FROM pg_class t \
         JOIN pg_index ix ON ix.indrelid = t.oid \
         JOIN pg_class i ON i.oid = ix.indexrelid \
         CROSS JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord) \
         JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum \
         WHERE t.relname = $1 AND t.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = current_schema()) \
         GROUP BY i.relname, ix.indisunique, ix.indisprimary ORDER BY i.relname",
    )
    .bind(&table.name)
    .fetch_all(&state.db)
    .await
    .map_err(internal)?;
    let indexes: Vec<Value> = index_rows
        .into_iter()
        .map(|(name, unique, columns, primary)| {
            json!({ "name": name, "columns": columns, "unique": unique, "primary": primary })
        })
        .collect();

    let constraint_rows: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT conname::text, \
                CASE contype WHEN 'p' THEN 'PRIMARY KEY' WHEN 'f' THEN 'FOREIGN KEY' \
                             WHEN 'u' THEN 'UNIQUE' WHEN 'c' THEN 'CHECK' ELSE contype::text END, \
                pg_get_constraintdef(oid) \
         FROM pg_constraint WHERE conrelid = ($1)::regclass ORDER BY contype, conname",
    )
    .bind(quote_ident(&table.name))
    .fetch_all(&state.db)
    .await
    .map_err(internal)?;
    let constraints: Vec<Value> = constraint_rows
        .into_iter()
        .map(|(name, kind, definition)| json!({ "name": name, "type": kind, "definition": definition }))
        .collect();
    let size: i64 = sqlx::query_scalar("SELECT pg_total_relation_size(($1)::regclass)")
        .bind(quote_ident(&table.name))
        .fetch_one(&state.db)
        .await
        .map_err(internal)?;

    Ok(Json(json!({
        "name": table.name,
        "count": total,
        "size": size,
        "pk": table.pk,
        "fields": fields,
        "indexes": indexes,
        "constraints": constraints,
    })))
}

// ---------- Baris (CRUD) ----------

#[derive(Deserialize)]
pub struct ListQuery {
    #[serde(default)]
    pub skip: u64,
    #[serde(default = "default_limit")]
    pub limit: i64,
    pub filter: Option<String>,
}

fn default_limit() -> i64 {
    25
}

#[tracing::instrument(skip_all)]
pub async fn list_rows(
    State(state): State<AppState>,
    jar: CookieJar,
    Path(name): Path<String>,
    Query(q): Query<ListQuery>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let table = table_info(&state.db, &name).await?;
    let filter = parse_filter(q.filter)?;
    let limit = q.limit.clamp(1, 200);
    let skip = i64::try_from(q.skip).unwrap_or(i64::MAX);
    let total = count_rows(&state.db, &table, filter.clone()).await?;
    let items = fetch_rows(&state.db, &table, filter, skip, limit).await?;
    Ok(Json(json!({ "total": total, "skip": q.skip, "limit": limit, "items": items })))
}

#[tracing::instrument(skip_all)]
pub async fn insert_row(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path(name): Path<String>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    let table = table_info(&state.db, &name).await?;
    let (mut map, id) = body_columns(&table, body)?;

    // PK teks bernama `id` (format ObjectId) dibuat otomatis bila tidak dikirim.
    if let Some(pk) = &table.pk {
        let generated = match id {
            Some(v) => v,
            None if pk == "id" => ObjectId::new().to_hex(),
            None => return Err(AppError::bad_request(format!("Kolom {pk} wajib diisi"))),
        };
        map.insert(pk.clone(), Value::String(generated));
    }
    if map.is_empty() {
        return Err(AppError::bad_request("Isi tidak boleh kosong"));
    }

    let cols = map.keys().map(|c| quote_ident(c)).collect::<Vec<_>>().join(", ");
    let mut qb = QueryBuilder::<Postgres>::new(format!(
        "INSERT INTO {tbl} ({cols}) SELECT {cols} FROM jsonb_populate_record(NULL::{tbl}, ",
        tbl = quote_ident(&table.name)
    ));
    qb.push_bind(Value::Object(map)).push("::jsonb)");
    if let Some(pk) = &table.pk {
        qb.push(" RETURNING ").push(quote_ident(pk)).push("::text");
    }
    let id: Option<String> = if table.pk.is_some() {
        Some(qb.build_query_scalar().fetch_one(&state.db).await.map_err(write_error)?)
    } else {
        qb.build().execute(&state.db).await.map_err(write_error)?;
        None
    };
    state.cache.bump(group_for_table(&table.name)).await;
    Ok(Json(json!({ "result": "success", "msg": "Baris ditambahkan", "id": id })))
}

#[tracing::instrument(skip_all)]
pub async fn replace_row(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path((name, id)): Path<(String, String)>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    let table = table_info(&state.db, &name).await?;
    let pk = table
        .pk
        .clone()
        .ok_or_else(|| AppError::bad_request("Tabel ini tidak punya kunci tunggal"))?;
    let (map, _) = body_columns(&table, body)?;
    if map.is_empty() {
        return Err(AppError::bad_request("Tidak ada kolom untuk diubah"));
    }
    let assignments = map
        .keys()
        .map(|c| format!("{col} = r.{col}", col = quote_ident(c)))
        .collect::<Vec<_>>()
        .join(", ");
    let tbl = quote_ident(&table.name);
    let mut qb = QueryBuilder::<Postgres>::new(format!(
        "UPDATE {tbl} SET {assignments} FROM jsonb_populate_record(NULL::{tbl}, "
    ));
    qb.push_bind(Value::Object(map))
        .push("::jsonb) r WHERE ")
        .push(format!("{tbl}.{} = ", quote_ident(&pk)))
        .push_bind(id);
    let result = qb.build().execute(&state.db).await.map_err(write_error)?;
    if result.rows_affected() == 0 {
        return Err(AppError::bad_request("Baris tidak ditemukan"));
    }
    state.cache.bump(group_for_table(&table.name)).await;
    Ok(Json(json!({ "result": "success", "msg": "Baris disimpan" })))
}

#[tracing::instrument(skip_all)]
pub async fn delete_row(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path((name, id)): Path<(String, String)>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    let table = table_info(&state.db, &name).await?;
    let pk = table
        .pk
        .clone()
        .ok_or_else(|| AppError::bad_request("Tabel ini tidak punya kunci tunggal"))?;
    let mut qb = QueryBuilder::<Postgres>::new(format!(
        "DELETE FROM {} WHERE {} = ",
        quote_ident(&table.name),
        quote_ident(&pk)
    ));
    qb.push_bind(id);
    let result = qb.build().execute(&state.db).await.map_err(write_error)?;
    if result.rows_affected() == 0 {
        return Err(AppError::bad_request("Baris tidak ditemukan"));
    }
    state.cache.bump(group_for_table(&table.name)).await;
    Ok(Json(json!({ "result": "success", "msg": "Baris dihapus" })))
}

// ---------- Export ----------

#[derive(Deserialize)]
pub struct ExportQuery {
    #[serde(default = "default_format")]
    pub format: String,
    pub filter: Option<String>,
}

fn default_format() -> String {
    "json".to_string()
}

fn csv_cell(value: &Value) -> String {
    let raw = match value {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        other => other.to_string(),
    };
    if raw.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", raw.replace('"', "\"\""))
    } else {
        raw
    }
}

#[tracing::instrument(skip_all)]
pub async fn export(
    State(state): State<AppState>,
    jar: CookieJar,
    Path(name): Path<String>,
    Query(q): Query<ExportQuery>,
) -> Result<Response, AppError> {
    require_session(&state, &jar).await?;
    let table = table_info(&state.db, &name).await?;
    let filter = parse_filter(q.filter)?;
    let values = fetch_rows(&state.db, &table, filter, 0, EXPORT_MAX_ROWS).await?;

    let (content_type, extension, body) = match q.format.as_str() {
        "json" => (
            "application/json; charset=utf-8",
            "json",
            serde_json::to_string_pretty(&values).map_err(internal)?,
        ),
        "ndjson" => (
            "application/x-ndjson; charset=utf-8",
            "ndjson",
            values.iter().map(|v| v.to_string()).collect::<Vec<_>>().join("\n"),
        ),
        "csv" => {
            // Kolom = gabungan field top-level, urutan kemunculan pertama.
            let mut columns: Vec<String> = Vec::new();
            for value in &values {
                if let Value::Object(map) = value {
                    for key in map.keys() {
                        if !columns.contains(key) {
                            columns.push(key.clone());
                        }
                    }
                }
            }
            let mut lines = vec![columns
                .iter()
                .map(|c| csv_cell(&Value::String(c.clone())))
                .collect::<Vec<_>>()
                .join(",")];
            for value in &values {
                lines.push(
                    columns
                        .iter()
                        .map(|c| csv_cell(value.get(c).unwrap_or(&Value::Null)))
                        .collect::<Vec<_>>()
                        .join(","),
                );
            }
            ("text/csv; charset=utf-8", "csv", lines.join("\n"))
        }
        _ => return Err(AppError::bad_request("Format harus json, ndjson, atau csv")),
    };

    Ok((
        [
            (header::CONTENT_TYPE, content_type.to_string()),
            (
                header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"{}.{extension}\"", table.name),
            ),
        ],
        body,
    )
        .into_response())
}

// ---------- Relasi (ER) ----------

#[tracing::instrument(skip_all)]
pub async fn relations(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let names = table_names(&state.db).await?;

    let mut nodes = Vec::with_capacity(names.len());
    let mut columns_by_table: Vec<(String, Vec<String>)> = Vec::new();
    for name in &names {
        let table = table_info(&state.db, name).await?;
        nodes.push(json!({
            "name": name,
            "fields": table.columns.iter()
                .map(|c| json!({ "name": c.name, "type": c.data_type }))
                .collect::<Vec<_>>(),
        }));
        columns_by_table.push((name.clone(), table.columns.into_iter().map(|c| c.name).collect()));
    }

    // Relasi nyata dari foreign key.
    let fk_rows: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT c.conrelid::regclass::text, a.attname::text, c.confrelid::regclass::text \
         FROM pg_constraint c \
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey) \
         WHERE c.contype = 'f' \
           AND c.connamespace = (SELECT oid FROM pg_namespace WHERE nspname = current_schema())",
    )
    .fetch_all(&state.db)
    .await
    .map_err(internal)?;
    let mut edges: Vec<Value> = fk_rows
        .iter()
        .map(|(from, field, to)| json!({ "from": from, "field": field, "to": to, "guessed": false }))
        .collect();

    // Kolom `<nama>_id` tanpa FK (sengaja, mis. absen_magang.user_id) ditebak dari namanya.
    for (from, columns) in &columns_by_table {
        for field in columns {
            let Some(base) = field.strip_suffix("_id").filter(|b| !b.is_empty()) else { continue };
            if fk_rows.iter().any(|(f, c, _)| f == from && c == field) {
                continue;
            }
            let target = names.iter().find(|candidate| {
                candidate.as_str() == base
                    || candidate.as_str() == format!("{base}s")
                    || candidate.as_str() == format!("{base}es")
                    || candidate.trim_end_matches('s') == base
            });
            if let Some(to) = target {
                edges.push(json!({ "from": from, "field": field, "to": to, "guessed": true }));
            }
        }
    }

    Ok(Json(json!({ "nodes": nodes, "edges": edges })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn users_table() -> TableInfo {
        TableInfo {
            name: "users".into(),
            columns: ["id", "nama", "email"]
                .iter()
                .map(|n| Column { name: n.to_string(), data_type: "text".into(), nullable: true, default: None })
                .collect(),
            pk: Some("id".into()),
        }
    }

    #[test]
    fn csv_cell_quotes_when_needed() {
        assert_eq!(csv_cell(&json!("biasa")), "biasa");
        assert_eq!(csv_cell(&json!("a,b")), "\"a,b\"");
        assert_eq!(csv_cell(&json!("say \"hi\"")), "\"say \"\"hi\"\"\"");
        assert_eq!(csv_cell(&Value::Null), "");
        assert_eq!(csv_cell(&json!(12)), "12");
    }

    #[test]
    fn identifiers_are_quoted_and_escaped() {
        assert_eq!(quote_ident("users"), "\"users\"");
        assert_eq!(quote_ident("a\"b; DROP TABLE users;--"), "\"a\"\"b; DROP TABLE users;--\"");
    }

    #[test]
    fn filter_must_be_flat_json_object() {
        assert!(parse_filter(None).unwrap().is_empty());
        assert!(parse_filter(Some("  ".into())).unwrap().is_empty());
        assert_eq!(parse_filter(Some("{\"jobs\":\"Magang\"}".into())).unwrap().len(), 1);
        assert!(parse_filter(Some("{broken".into())).is_err());
        assert!(parse_filter(Some("[1,2]".into())).is_err());
        // Operator gaya Mongo tidak didukung dan harus ditolak jelas, bukan diabaikan diam-diam.
        assert!(parse_filter(Some("{\"role\":{\"$gt\":1}}".into())).is_err());
    }

    #[test]
    fn filter_only_accepts_known_columns() {
        let table = users_table();
        let mut qb = QueryBuilder::<Postgres>::new("SELECT 1 FROM users");
        let mut ok = Map::new();
        ok.insert("nama".into(), json!("Rina"));
        ok.insert("_id".into(), json!("65f36aeb0a1b2c3d4e5f6a7b"));
        push_filter(&mut qb, &table, ok).unwrap();
        assert_eq!(
            qb.sql().as_str(),
            "SELECT 1 FROM users WHERE \"nama\"::text = $1 AND \"id\"::text = $2"
        );

        let mut qb = QueryBuilder::<Postgres>::new("SELECT 1");
        let mut bad = Map::new();
        bad.insert("nama\"; DROP TABLE users;--".into(), json!("x"));
        assert!(push_filter(&mut qb, &table, bad).is_err());
    }

    #[test]
    fn id_accepts_plain_string_or_extended_json() {
        let oid = "65f36aeb0a1b2c3d4e5f6a7b";
        assert_eq!(id_text(&json!(oid)).as_deref(), Some(oid));
        assert_eq!(id_text(&json!({ "$oid": oid })).as_deref(), Some(oid));
        assert_eq!(id_text(&json!(null)), None);
    }

    #[test]
    fn body_columns_maps_id_and_rejects_unknown_columns() {
        let table = users_table();
        let (map, id) = body_columns(&table, json!({ "_id": "abc", "nama": "Rina" })).unwrap();
        assert_eq!(id.as_deref(), Some("abc"));
        assert_eq!(map.len(), 1);
        assert!(body_columns(&table, json!({ "tidak_ada": 1 })).is_err());
        assert!(body_columns(&table, json!([1])).is_err());
    }

    #[test]
    fn rows_get_the_primary_key_as_underscore_id() {
        let row = with_id(json!({ "id": "abc", "nama": "Rina" }), Some("id"));
        assert_eq!(row["_id"], "abc");
        assert_eq!(row["nama"], "Rina");
        let no_pk = with_id(json!({ "a": 1 }), None);
        assert!(no_pk.get("_id").is_none());
    }
}
