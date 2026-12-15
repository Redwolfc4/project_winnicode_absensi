//! Landing page di `/` dan halaman 404 global, keduanya disajikan langsung oleh backend.

use axum::{
    extract::State,
    http::{StatusCode, Uri},
    response::{Html, IntoResponse, Response},
    Json,
};
use serde_json::json;

use crate::AppState;

const LANDING_HTML: &str = include_str!("landing.html");
const NOT_FOUND_HTML: &str = include_str!("not_found.html");

/// Mengisi tautan aplikasi dengan origin publik frontend dari `BASE_URL`.
pub fn render(app_url: &str) -> String {
    LANDING_HTML.replace("{{APP_URL}}", &escape_attr(app_url.trim_end_matches('/')))
}

fn escape_attr(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('"', "&quot;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

pub async fn page(State(state): State<AppState>) -> Html<String> {
    Html(render(&state.config.base_url))
}

/// Fallback untuk semua route yang tidak ada. Path `/api/*` menjawab JSON, selain itu halaman HTML.
pub async fn not_found(uri: Uri) -> Response {
    if uri.path().starts_with("/api/") {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "result": "error", "msg": "Endpoint tidak ditemukan" })),
        )
            .into_response();
    }
    (StatusCode::NOT_FOUND, Html(NOT_FOUND_HTML)).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn render_fills_app_url_and_escapes_it() {
        let html = render("http://localhost:3000/");
        assert!(html.contains("href=\"http://localhost:3000/sign-in\""));
        assert!(!html.contains("{{APP_URL}}"));
        assert!(render("\"><script>").contains("&quot;&gt;&lt;script&gt;"));
    }

    #[tokio::test]
    async fn unknown_paths_get_404_json_for_api_and_html_otherwise() {
        let api = not_found("/api/tidakada".parse().unwrap()).await;
        assert_eq!(api.status(), StatusCode::NOT_FOUND);
        assert!(api.headers()[axum::http::header::CONTENT_TYPE].to_str().unwrap().contains("json"));
        let page = not_found("/tidakada".parse().unwrap()).await;
        assert_eq!(page.status(), StatusCode::NOT_FOUND);
        assert!(page.headers()[axum::http::header::CONTENT_TYPE].to_str().unwrap().contains("text/html"));
    }
}
