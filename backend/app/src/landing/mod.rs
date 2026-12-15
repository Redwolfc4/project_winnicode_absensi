//! Landing page yang disajikan langsung oleh backend di `/landing`.

use axum::{extract::State, response::Html};

use crate::AppState;

const LANDING_HTML: &str = include_str!("landing.html");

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
}
