//! Parameter daftar server-side (search, filter, sort, paginasi) yang dipakai semua endpoint daftar.

use std::collections::{BTreeMap, HashMap};

use chrono::NaiveDate;

use serde::{Deserialize, Serialize};

pub const PER_PAGE_OPTIONS: [u32; 4] = [10, 25, 50, 100];
const DEFAULT_PER_PAGE: u32 = 10;
const SEARCH_MAX_CHARS: usize = 100;
const FILTER_MAX_CHARS: usize = 100;

/// Query daftar yang sudah dinormalkan. Nama kolom TIDAK pernah berasal dari sini:
/// `sort_by` dan kunci filter hanyalah kunci yang dipetakan ke kolom oleh `ListSpec` (whitelist).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PageQuery {
    pub q: String,
    pub sort_by: Option<String>,
    pub desc: bool,
    pub page: u32,
    pub per_page: u32,
    pub filters: BTreeMap<String, String>,
    /// Rentang tanggal inklusif `tanggal_from`..=`tanggal_to` (YYYY-MM-DD, WIB).
    pub tanggal_from: Option<NaiveDate>,
    pub tanggal_to: Option<NaiveDate>,
}

impl PageQuery {
    /// Membaca `q`, `sort_by`, `sort_dir`, `page`, `per_page`, dan kunci filter yang diizinkan.
    /// Nilai buruk jatuh ke default (bukan error) agar tautan lama tidak rusak.
    pub fn from_params(params: &HashMap<String, String>, filter_keys: &[&str]) -> Self {
        let number = |key: &str| params.get(key).and_then(|v| v.trim().parse::<u32>().ok());
        let per_page = number("per_page")
            .filter(|n| PER_PAGE_OPTIONS.contains(n))
            .unwrap_or(DEFAULT_PER_PAGE);
        let filters = filter_keys
            .iter()
            .filter_map(|key| {
                let value = params.get(*key)?.trim();
                (!value.is_empty() && value.chars().count() <= FILTER_MAX_CHARS)
                    .then(|| ((*key).to_string(), value.to_string()))
            })
            .collect();
        let date = |key: &str| {
            params
                .get(key)
                .and_then(|v| NaiveDate::parse_from_str(v.trim(), "%Y-%m-%d").ok())
        };
        Self {
            tanggal_from: date("tanggal_from"),
            tanggal_to: date("tanggal_to"),
            q: params
                .get("q")
                .map(|v| v.trim().chars().take(SEARCH_MAX_CHARS).collect())
                .unwrap_or_default(),
            sort_by: params.get("sort_by").map(|v| v.trim().to_string()).filter(|v| !v.is_empty()),
            desc: params.get("sort_dir").is_some_and(|v| v.eq_ignore_ascii_case("desc")),
            page: number("page").filter(|n| *n >= 1).unwrap_or(1),
            per_page,
            filters,
        }
    }

    pub fn offset(&self) -> i64 {
        i64::from(self.page.saturating_sub(1)) * i64::from(self.per_page)
    }

    /// Kunci stabil untuk cache hasil daftar.
    pub fn cache_key(&self) -> String {
        format!(
            "{}|{}|{}|{}|{}|{:?}|{:?}|{:?}",
            self.q,
            self.sort_by.as_deref().unwrap_or(""),
            self.desc,
            self.page,
            self.per_page,
            self.filters,
            self.tanggal_from,
            self.tanggal_to
        )
    }
}

/// Satu halaman hasil beserta total baris yang cocok dengan search/filter (bukan total tabel).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub total: i64,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn defaults_and_clamping() {
        let q = PageQuery::from_params(&params(&[]), &[]);
        assert_eq!((q.page, q.per_page, q.desc, q.q.as_str()), (1, 10, false, ""));
        let q = PageQuery::from_params(&params(&[("page", "0"), ("per_page", "999")]), &[]);
        assert_eq!((q.page, q.per_page), (1, 10));
        let q = PageQuery::from_params(&params(&[("page", "-3"), ("per_page", "abc")]), &[]);
        assert_eq!((q.page, q.per_page), (1, 10));
        let q = PageQuery::from_params(&params(&[("page", "3"), ("per_page", "25")]), &[]);
        assert_eq!((q.page, q.per_page, q.offset()), (3, 25, 50));
    }

    #[test]
    fn only_whitelisted_filter_keys_are_read_and_blank_values_dropped() {
        let q = PageQuery::from_params(
            &params(&[("jobs", "Magang"), ("status", " "), ("evil", "x")]),
            &["jobs", "status"],
        );
        assert_eq!(q.filters.len(), 1);
        assert_eq!(q.filters["jobs"], "Magang");
    }

    #[test]
    fn search_is_trimmed_and_capped_and_sort_dir_parsed() {
        let q = PageQuery::from_params(&params(&[("q", &format!("  {}  ", "a".repeat(500))), ("sort_dir", "DESC")]), &[]);
        assert_eq!(q.q.chars().count(), SEARCH_MAX_CHARS);
        assert!(q.desc);
        let q = PageQuery::from_params(&params(&[("sort_dir", "sideways")]), &[]);
        assert!(!q.desc);
    }

    #[test]
    fn cache_key_differs_per_query() {
        let a = PageQuery::from_params(&params(&[("q", "a")]), &[]);
        let b = PageQuery::from_params(&params(&[("q", "b")]), &[]);
        assert_ne!(a.cache_key(), b.cache_key());
    }
}
