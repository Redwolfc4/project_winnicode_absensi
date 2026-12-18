//! Penyusun SQL untuk daftar server-side. Semua nama kolom berasal dari `ListSpec` (konstanta),
//! sedangkan nilai dari klien selalu lewat bind parameter, jadi tidak ada celah SQL injection.

use sqlx::{postgres::PgRow, PgPool, Postgres, QueryBuilder};

use crate::{
    domain::paging::{Page, PageQuery},
    error::AppError,
};

/// Kunci -> ekspresi SQL yang diizinkan untuk satu daftar.
pub struct ListSpec {
    /// `FROM ...` lengkap (tabel, alias, join), tanpa WHERE.
    pub from: &'static str,
    /// Kondisi tetap daftar ini (mis. jenis user); `TRUE` bila tidak ada.
    pub base: &'static str,
    /// Daftar kolom SELECT.
    pub columns: &'static str,
    /// Kolom yang dicari dengan `ILIKE %q%`.
    pub search: &'static [&'static str],
    /// (kunci sort dari klien, ekspresi SQL).
    pub sort: &'static [(&'static str, &'static str)],
    /// (kunci filter dari klien, ekspresi SQL) dengan perbandingan sama-dengan.
    pub filters: &'static [(&'static str, &'static str)],
    /// Kolom tanggal untuk filter rentang `tanggal_from`/`tanggal_to` (None = tidak didukung).
    pub date_column: Option<&'static str>,
    /// ORDER BY bawaan, juga dipakai sebagai pemutus seri agar urutan halaman stabil.
    pub tie_breaker: &'static str,
}

/// Menyisipkan `\`, `%`, dan `_` agar input user dicari apa adanya oleh ILIKE.
fn escape_like(raw: &str) -> String {
    raw.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")
}

/// Kondisi scope dari pemanggil (mis. "hanya milik user ini") didorong lebih dulu oleh `scope`
/// setelah `WHERE TRUE`; search dan filter ditambahkan dengan AND.
fn push_where(
    qb: &mut QueryBuilder<Postgres>,
    spec: &ListSpec,
    q: &PageQuery,
    scope: &(dyn Fn(&mut QueryBuilder<Postgres>) + Sync),
) {
    qb.push(" WHERE ").push(spec.base);
    scope(qb);
    if !q.q.is_empty() && !spec.search.is_empty() {
        let pattern = format!("%{}%", escape_like(&q.q));
        qb.push(" AND (");
        for (i, col) in spec.search.iter().enumerate() {
            if i > 0 {
                qb.push(" OR ");
            }
            qb.push(*col).push(" ILIKE ").push_bind(pattern.clone()).push(" ESCAPE '\\'");
        }
        qb.push(")");
    }
    for (key, value) in &q.filters {
        // Kunci yang tidak ada di whitelist diabaikan, bukan dipercaya.
        if let Some((_, expr)) = spec.filters.iter().find(|(k, _)| *k == key.as_str()) {
            qb.push(" AND ").push(*expr).push(" = ").push_bind(value.clone());
        }
    }
    if let Some(col) = spec.date_column {
        if let Some(from) = q.tanggal_from {
            qb.push(" AND ").push(col).push(" >= ").push_bind(from);
        }
        if let Some(to) = q.tanggal_to {
            qb.push(" AND ").push(col).push(" <= ").push_bind(to);
        }
    }
}

/// Menjalankan count + halaman data dengan kondisi yang sama.
pub async fn fetch_page<T>(
    pool: &PgPool,
    spec: &ListSpec,
    q: &PageQuery,
    scope: &(dyn Fn(&mut QueryBuilder<Postgres>) + Sync),
    map: fn(&PgRow) -> Result<T, AppError>,
) -> Result<Page<T>, AppError> {
    let mut count = QueryBuilder::<Postgres>::new(format!("SELECT count(*) {}", spec.from));
    push_where(&mut count, spec, q, scope);
    let total: i64 = count.build_query_scalar().fetch_one(pool).await?;

    let mut qb = QueryBuilder::<Postgres>::new(format!("SELECT {} {}", spec.columns, spec.from));
    push_where(&mut qb, spec, q, scope);
    qb.push(" ORDER BY ");
    if let Some((_, expr)) = q
        .sort_by
        .as_deref()
        .and_then(|key| spec.sort.iter().find(|(k, _)| *k == key))
    {
        qb.push(*expr).push(if q.desc { " DESC" } else { " ASC" }).push(", ");
    }
    qb.push(spec.tie_breaker);
    qb.push(" LIMIT ").push_bind(i64::from(q.per_page));
    qb.push(" OFFSET ").push_bind(q.offset());

    let rows = qb.build().fetch_all(pool).await?;
    Ok(Page { items: rows.iter().map(map).collect::<Result<_, _>>()?, total })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SPEC: ListSpec = ListSpec {
        from: "FROM users u",
        base: "TRUE",
        columns: "u.id",
        search: &["u.nama", "u.email"],
        sort: &[("name", "u.nama")],
        filters: &[("jobs", "u.jobs")],
        date_column: None,
        tie_breaker: "u.id DESC",
    };

    fn sql(q: &PageQuery) -> String {
        let mut qb = QueryBuilder::<Postgres>::new("SELECT 1");
        push_where(&mut qb, &SPEC, q, &|qb| {
            qb.push(" AND u.role = 3");
        });
        qb.sql().as_str().to_string()
    }

    #[test]
    fn like_wildcards_are_escaped() {
        assert_eq!(escape_like("50%_a\\b"), "50\\%\\_a\\\\b");
    }

    #[test]
    fn where_clause_is_built_from_whitelist_only() {
        let q = PageQuery {
            q: "budi".into(),
            filters: [("jobs".to_string(), "Magang".to_string()), ("evil; DROP".to_string(), "x".to_string())].into(),
            ..Default::default()
        };
        let s = sql(&q);
        assert_eq!(
            s,
            "SELECT 1 WHERE TRUE AND u.role = 3 AND (u.nama ILIKE $1 ESCAPE '\\' OR u.email ILIKE $2 ESCAPE '\\') AND u.jobs = $3"
        );
        assert!(!s.contains("DROP"));
    }

    #[test]
    fn empty_query_adds_no_conditions() {
        assert_eq!(sql(&PageQuery::default()), "SELECT 1 WHERE TRUE AND u.role = 3");
    }
}
