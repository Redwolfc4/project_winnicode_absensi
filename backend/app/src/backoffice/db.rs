//! Handler data untuk backoffice: database, koleksi, dokumen, schema, relasi, dan export.

use std::collections::{BTreeMap, BTreeSet};

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap},
    response::{IntoResponse, Response},
    Json,
};
use axum_extra::extract::cookie::CookieJar;
use futures_util::TryStreamExt;
use mongodb::{
    bson::{doc, oid::ObjectId, Bson, Document},
    IndexModel,
};
use serde::Deserialize;
use serde_json::{json, Value};

use super::{require_session, require_write_header};
use crate::{error::AppError, AppState};

/// Batas baris yang dikirim saat export agar memori server tidak habis.
const EXPORT_MAX_ROWS: i64 = 100_000;
/// Jumlah dokumen yang dipindai untuk menyimpulkan schema.
const SCHEMA_SAMPLE: i64 = 500;

fn internal<E: std::fmt::Display>(err: E) -> AppError {
    AppError::Internal(err.to_string())
}

fn check_collection_name(name: &str) -> Result<(), AppError> {
    let bad = name.trim().is_empty()
        || name.len() > 120
        || name.contains('$')
        || name.starts_with("system.");
    if bad {
        Err(AppError::bad_request("Nama koleksi tidak valid"))
    } else {
        Ok(())
    }
}

/// JSON (termasuk extended JSON seperti {"$oid": ...}) -> BSON document.
fn to_document(value: Value) -> Result<Document, AppError> {
    match Bson::try_from(value) {
        Ok(Bson::Document(doc)) => Ok(doc),
        Ok(_) => Err(AppError::bad_request("Isi harus berupa objek JSON")),
        Err(err) => Err(AppError::bad_request(format!("JSON tidak valid: {err}"))),
    }
}

fn parse_filter(raw: Option<String>) -> Result<Document, AppError> {
    match raw.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        None => Ok(doc! {}),
        Some(text) => {
            let value: Value = serde_json::from_str(&text)
                .map_err(|e| AppError::bad_request(format!("Filter bukan JSON valid: {e}")))?;
            to_document(value)
        }
    }
}

fn relaxed(doc: Document) -> Value {
    Bson::Document(doc).into_relaxed_extjson()
}

fn id_filter(id: &str) -> Document {
    match ObjectId::parse_str(id) {
        Ok(oid) => doc! { "_id": oid },
        Err(_) => doc! { "_id": id },
    }
}

fn bson_type(value: &Bson) -> &'static str {
    match value {
        Bson::Double(_) => "double",
        Bson::String(_) => "string",
        Bson::Array(_) => "array",
        Bson::Document(_) => "object",
        Bson::Boolean(_) => "bool",
        Bson::Null => "null",
        Bson::Int32(_) => "int",
        Bson::Int64(_) => "long",
        Bson::Decimal128(_) => "decimal",
        Bson::ObjectId(_) => "objectId",
        Bson::DateTime(_) => "date",
        Bson::Binary(_) => "binary",
        Bson::Timestamp(_) => "timestamp",
        Bson::RegularExpression(_) => "regex",
        _ => "other",
    }
}

/// Potong nilai string panjang agar contoh di UI tetap ringkas.
fn short(value: Value) -> Value {
    match value {
        Value::String(s) if s.chars().count() > 120 => {
            Value::String(s.chars().take(120).collect::<String>() + "…")
        }
        other => other,
    }
}

#[derive(Default)]
struct FieldStat {
    present: u64,
    types: BTreeSet<&'static str>,
    example: Option<Value>,
}

/// Memindai sampel dokumen dan merangkum setiap field top-level.
async fn sample_fields(
    coll: &mongodb::Collection<Document>,
) -> Result<(u64, BTreeMap<String, FieldStat>), AppError> {
    let docs: Vec<Document> = coll
        .find(doc! {})
        .limit(SCHEMA_SAMPLE)
        .await
        .map_err(internal)?
        .try_collect()
        .await
        .map_err(internal)?;
    let mut stats: BTreeMap<String, FieldStat> = BTreeMap::new();
    for document in &docs {
        for (key, value) in document.iter() {
            let stat = stats.entry(key.clone()).or_default();
            stat.present += 1;
            stat.types.insert(bson_type(value));
            if stat.example.is_none() && !matches!(value, Bson::Null) {
                stat.example = Some(short(value.clone().into_relaxed_extjson()));
            }
        }
    }
    Ok((docs.len() as u64, stats))
}

/// Skema koleksi internal yang diketahui dari model Rust-nya, sebagai fallback
/// saat koleksi masih kosong sehingga tidak ada dokumen untuk di-sample.
/// Tipe memakai kosakata yang sama dengan `bson_type`.
fn known_schema_fields(name: &str) -> Option<Vec<(&'static str, &'static str)>> {
    match name {
        "password_resets" => Some(vec![
            ("_id", "objectId"),
            ("jti", "string"),
            ("email", "string"),
            ("otp_digest", "string"),
            ("attempts", "int"),
            ("used", "bool"),
            ("expires_at", "date"),
        ]),
        "sessions" => Some(vec![
            ("_id", "objectId"),
            ("token_hash", "string"),
            ("family_id", "string"),
            ("user_id", "objectId"),
            ("session_expires_at", "date"),
            ("used", "bool"),
            ("used_at", "date"),
        ]),
        _ => None,
    }
}

// ---------- Database & koleksi ----------

#[tracing::instrument(skip_all)]
pub async fn database_info(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let stats = state
        .db
        .run_command(doc! { "dbStats": 1 })
        .await
        .map_err(internal)?;
    Ok(Json(json!({
        "name": state.config.db_name,
        "stats": relaxed(stats),
    })))
}

#[tracing::instrument(skip_all)]
pub async fn list_collections(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    let mut names = state.db.list_collection_names().await.map_err(internal)?;
    names.sort();
    let mut items = Vec::with_capacity(names.len());
    for name in names {
        let count = state
            .db
            .collection::<Document>(&name)
            .estimated_document_count()
            .await
            .map_err(internal)?;
        items.push(json!({ "name": name, "count": count }));
    }
    Ok(Json(json!({ "items": items })))
}

#[derive(Deserialize)]
pub struct CreateCollectionReq {
    pub name: String,
}

#[tracing::instrument(skip_all)]
pub async fn create_collection(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Json(body): Json<CreateCollectionReq>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    let name = body.name.trim().to_string();
    check_collection_name(&name)?;
    state.db.create_collection(&name).await.map_err(internal)?;
    tracing::info!(collection = %name, "koleksi dibuat via backoffice");
    Ok(Json(json!({ "result": "success", "msg": "Koleksi dibuat" })))
}

#[derive(Deserialize)]
pub struct ConfirmQuery {
    /// Harus sama persis dengan nama koleksi; mencegah hapus tidak sengaja.
    #[serde(default)]
    pub confirm: String,
}

#[tracing::instrument(skip_all)]
pub async fn drop_collection(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path(name): Path<String>,
    Query(q): Query<ConfirmQuery>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    check_collection_name(&name)?;
    if q.confirm != name {
        return Err(AppError::bad_request(
            "Ketik nama koleksi di kolom konfirmasi untuk menghapus",
        ));
    }
    state
        .db
        .collection::<Document>(&name)
        .drop()
        .await
        .map_err(internal)?;
    tracing::warn!(collection = %name, "koleksi dihapus via backoffice");
    Ok(Json(json!({ "result": "success", "msg": "Koleksi dihapus" })))
}

// ---------- Schema ----------

#[tracing::instrument(skip_all)]
pub async fn schema(
    State(state): State<AppState>,
    jar: CookieJar,
    Path(name): Path<String>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    check_collection_name(&name)?;
    let coll = state.db.collection::<Document>(&name);
    let count = coll.estimated_document_count().await.map_err(internal)?;
    let (sample, stats) = sample_fields(&coll).await?;

    let mut fields: Vec<Value> = stats
        .iter()
        .map(|(field, stat)| {
            let percent = if sample == 0 { 0 } else { stat.present * 100 / sample };
            json!({
                "name": field,
                "types": stat.types.iter().collect::<Vec<_>>(),
                "present": stat.present,
                "percent": percent,
                "example": stat.example,
            })
        })
        .collect();

    // Koleksi kosong yang skemanya diketahui (mis. password_resets/sessions)
    // tetap ditampilkan dari model Rust-nya.
    if fields.is_empty() {
        if let Some(known) = known_schema_fields(&name) {
            fields = known
                .iter()
                .map(|(field, ty)| {
                    json!({
                        "name": field,
                        "types": [ty],
                        "present": 0,
                        "percent": 0,
                        "example": Value::Null,
                    })
                })
                .collect();
        }
    }

    let indexes: Vec<IndexModel> = coll
        .list_indexes()
        .await
        .map_err(internal)?
        .try_collect()
        .await
        .map_err(internal)?;
    let indexes: Vec<Value> = indexes
        .iter()
        .map(|model| {
            let options = model.options.as_ref();
            json!({
                "name": options.and_then(|o| o.name.clone()).unwrap_or_default(),
                "keys": relaxed(model.keys.clone()),
                "unique": options.and_then(|o| o.unique).unwrap_or(false),
            })
        })
        .collect();

    Ok(Json(json!({
        "name": name,
        "count": count,
        "sample": sample,
        "fields": fields,
        "indexes": indexes,
    })))
}

// ---------- Dokumen (CRUD) ----------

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
pub async fn list_documents(
    State(state): State<AppState>,
    jar: CookieJar,
    Path(name): Path<String>,
    Query(q): Query<ListQuery>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    check_collection_name(&name)?;
    let filter = parse_filter(q.filter)?;
    let limit = q.limit.clamp(1, 200);
    let coll = state.db.collection::<Document>(&name);
    let total = coll
        .count_documents(filter.clone())
        .await
        .map_err(internal)?;
    let docs: Vec<Document> = coll
        .find(filter)
        .skip(q.skip)
        .limit(limit)
        .await
        .map_err(internal)?
        .try_collect()
        .await
        .map_err(internal)?;
    Ok(Json(json!({
        "total": total,
        "skip": q.skip,
        "limit": limit,
        "items": docs.into_iter().map(relaxed).collect::<Vec<_>>(),
    })))
}

#[tracing::instrument(skip_all)]
pub async fn insert_document(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path(name): Path<String>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    check_collection_name(&name)?;
    let document = to_document(body)?;
    let result = state
        .db
        .collection::<Document>(&name)
        .insert_one(document)
        .await
        .map_err(internal)?;
    Ok(Json(json!({
        "result": "success",
        "msg": "Dokumen ditambahkan",
        "id": result.inserted_id.into_relaxed_extjson(),
    })))
}

#[tracing::instrument(skip_all)]
pub async fn replace_document(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path((name, id)): Path<(String, String)>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    check_collection_name(&name)?;
    let document = to_document(body)?;
    let result = state
        .db
        .collection::<Document>(&name)
        .replace_one(id_filter(&id), document)
        .await
        .map_err(internal)?;
    if result.matched_count == 0 {
        return Err(AppError::bad_request("Dokumen tidak ditemukan"));
    }
    Ok(Json(json!({ "result": "success", "msg": "Dokumen disimpan" })))
}

#[tracing::instrument(skip_all)]
pub async fn delete_document(
    State(state): State<AppState>,
    jar: CookieJar,
    headers: HeaderMap,
    Path((name, id)): Path<(String, String)>,
) -> Result<Json<Value>, AppError> {
    require_session(&state, &jar).await?;
    require_write_header(&headers)?;
    check_collection_name(&name)?;
    let result = state
        .db
        .collection::<Document>(&name)
        .delete_one(id_filter(&id))
        .await
        .map_err(internal)?;
    if result.deleted_count == 0 {
        return Err(AppError::bad_request("Dokumen tidak ditemukan"));
    }
    Ok(Json(json!({ "result": "success", "msg": "Dokumen dihapus" })))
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
    check_collection_name(&name)?;
    let filter = parse_filter(q.filter)?;
    let docs: Vec<Document> = state
        .db
        .collection::<Document>(&name)
        .find(filter)
        .limit(EXPORT_MAX_ROWS)
        .await
        .map_err(internal)?
        .try_collect()
        .await
        .map_err(internal)?;
    let values: Vec<Value> = docs.into_iter().map(relaxed).collect();

    let (content_type, extension, body) = match q.format.as_str() {
        "json" => (
            "application/json; charset=utf-8",
            "json",
            serde_json::to_string_pretty(&values).map_err(internal)?,
        ),
        "ndjson" => (
            "application/x-ndjson; charset=utf-8",
            "ndjson",
            values
                .iter()
                .map(|v| v.to_string())
                .collect::<Vec<_>>()
                .join("\n"),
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
                let row = columns
                    .iter()
                    .map(|c| {
                        let cell = value.get(c).unwrap_or(&Value::Null);
                        // Objek/array ditulis sebagai JSON di dalam satu sel.
                        csv_cell(cell)
                    })
                    .collect::<Vec<_>>()
                    .join(",");
                lines.push(row);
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
                format!("attachment; filename=\"{name}.{extension}\""),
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
    let mut names = state.db.list_collection_names().await.map_err(internal)?;
    names.sort();

    let mut nodes = Vec::with_capacity(names.len());
    let mut fields_by_collection: Vec<(String, Vec<String>)> = Vec::new();
    for name in &names {
        let coll = state.db.collection::<Document>(name);
        let (_, stats) = sample_fields(&coll).await?;
        let mut fields: Vec<String> = stats.keys().cloned().collect();
        let mut field_info: Vec<Value> = stats
            .iter()
            .map(|(f, s)| json!({ "name": f, "types": s.types.iter().collect::<Vec<_>>() }))
            .collect();
        if fields.is_empty() {
            if let Some(known) = known_schema_fields(name) {
                fields = known.iter().map(|(f, _)| f.to_string()).collect();
                field_info = known
                    .iter()
                    .map(|(f, ty)| json!({ "name": f, "types": [ty] }))
                    .collect();
            }
        }
        nodes.push(json!({ "name": name, "fields": field_info }));
        fields_by_collection.push((name.clone(), fields));
    }

    // Relasi ditebak dari nama field: `<nama>_id` -> koleksi `<nama>` atau bentuk jamak-nya.
    let mut edges = Vec::new();
    for (from, fields) in &fields_by_collection {
        for field in fields {
            let Some(base) = field.strip_suffix("_id") else { continue };
            if base.is_empty() {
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

    #[test]
    fn csv_cell_quotes_when_needed() {
        assert_eq!(csv_cell(&json!("biasa")), "biasa");
        assert_eq!(csv_cell(&json!("a,b")), "\"a,b\"");
        assert_eq!(csv_cell(&json!("say \"hi\"")), "\"say \"\"hi\"\"\"");
        assert_eq!(csv_cell(&Value::Null), "");
        assert_eq!(csv_cell(&json!(12)), "12");
    }

    #[test]
    fn collection_names_are_validated() {
        assert!(check_collection_name("users").is_ok());
        assert!(check_collection_name("").is_err());
        assert!(check_collection_name("  ").is_err());
        assert!(check_collection_name("a$b").is_err());
        assert!(check_collection_name("system.users").is_err());
    }

    #[test]
    fn filter_must_be_json_object() {
        assert_eq!(parse_filter(None).unwrap(), doc! {});
        assert_eq!(parse_filter(Some("  ".into())).unwrap(), doc! {});
        assert!(parse_filter(Some("{\"jobs\":\"Magang\"}".into())).is_ok());
        assert!(parse_filter(Some("{broken".into())).is_err());
        assert!(parse_filter(Some("[1,2]".into())).is_err());
    }

    #[test]
    fn extended_json_oid_becomes_object_id() {
        let oid = "65f36aeb0a1b2c3d4e5f6a7b";
        let document = to_document(json!({ "_id": { "$oid": oid }, "nama": "Rina" })).unwrap();
        match document.get("_id") {
            Some(Bson::ObjectId(parsed)) => assert_eq!(parsed.to_hex(), oid),
            other => panic!("_id bukan ObjectId: {other:?}"),
        }
        assert!(to_document(json!([1, 2])).is_err());
    }

    #[test]
    fn id_filter_accepts_oid_or_plain_string() {
        let oid = "65f36aeb0a1b2c3d4e5f6a7b";
        assert!(matches!(id_filter(oid).get("_id"), Some(Bson::ObjectId(_))));
        assert!(matches!(id_filter("custom-id").get("_id"), Some(Bson::String(_))));
    }

    #[test]
    fn known_schema_fields_cover_empty_internal_collections() {
        let resets = known_schema_fields("password_resets").expect("password_resets dikenal");
        assert!(resets.iter().any(|(f, ty)| *f == "jti" && *ty == "string"));
        assert!(resets.iter().any(|(f, ty)| *f == "expires_at" && *ty == "date"));

        let sessions = known_schema_fields("sessions").expect("sessions dikenal");
        assert!(sessions.iter().any(|(f, ty)| *f == "user_id" && *ty == "objectId"));

        assert!(known_schema_fields("users").is_none());
        assert!(known_schema_fields("koleksi-asing").is_none());
    }

    #[test]
    fn long_strings_are_shortened_for_schema_examples() {
        let long = "x".repeat(300);
        match short(json!(long)) {
            Value::String(s) => assert_eq!(s.chars().count(), 121),
            other => panic!("bukan string: {other:?}"),
        }
        assert_eq!(short(json!(5)), json!(5));
    }
}
