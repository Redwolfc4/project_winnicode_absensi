use axum::{
    extract::DefaultBodyLimit,
    http::{header, HeaderValue, Method},
    middleware,
    routing::{get, post},
    Router,
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::{
    docs::openapi::{openapi_json, swagger_ui},
    http::{
        handlers::{attendance, auth, cron, dashboard, health, notifications, profiles, rbac, support, tasks, uploads},
        security,
    },
    AppState,
};

pub fn build_routes(state: AppState) -> Router {
    // Dokumentasi API hanya di-mount bila diaktifkan (default: dev saja, lihat config).
    let docs = if state.config.enable_api_docs {
        Router::new()
            .route("/apidocs", get(swagger_ui))
            .route("/api/docs", get(swagger_ui))
            .route("/api/docs/openapi.json", get(openapi_json))
    } else {
        Router::new()
    };
    let security_state = state.clone();

    let origin = state
        .config
        .cors_origin
        .parse::<HeaderValue>()
        .unwrap_or_else(|_| {
            HeaderValue::from_str(&state.config.base_url)
                .unwrap_or_else(|_| HeaderValue::from_static("http://localhost:3000"))
        });

    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::CONTENT_TYPE, header::AUTHORIZATION, header::ACCEPT])
        .allow_credentials(true);

    Router::new()
        // Landing page (HTML statis dari backend)
        .route("/", get(crate::landing::page))
        // System
        .route("/health", get(health::health))
        .route("/api/health", get(health::health))
        .route("/waktu-jakarta", get(health::waktu_jakarta))
        .route("/api/waktu-jakarta", get(health::waktu_jakarta))
        // Auth
        .route("/api/auth/sign-in", post(auth::sign_in))
        .route("/api/auth/logout", get(auth::logout).post(auth::logout))
        .route("/api/auth/refresh", post(auth::refresh))
        .route("/api/auth/me", get(auth::me))
        .route("/api/auth/change-password", post(auth::change_password))
        .route("/api/auth/forget", post(auth::forget_password))
        .route("/api/auth/forget/otp", post(auth::forget_password_otp))
        // Dashboard & Attendance
        .route("/api/dashboard", get(dashboard::get_dashboard))
        .route("/api/dashboard/stats", get(dashboard::get_stats))
        .route("/api/dashboard/departments", get(dashboard::get_departments))
        .route("/api/dashboard/ws", get(dashboard::stats_socket))
        .route("/api/dashboard/absen", post(dashboard::post_absen))
        .route("/api/dashboard/admin/add", post(dashboard::admin_add_user))
        .route("/api/dashboard/admin/edit", post(dashboard::admin_edit_user))
        .route(
            "/api/dashboard/admin/delete/{id}",
            post(dashboard::admin_delete_user),
        )
        .route("/api/dashboard/export", get(dashboard::export_users))
        .route("/api/dashboard/export/csv", get(dashboard::export_users))
        .route(
            "/api/dashboard/admin/bulk-delete",
            post(dashboard::bulk_delete_users),
        )
        // Attendance History
        .route("/api/riwayat-kehadiran", get(attendance::list_attendance))
        .route(
            "/api/riwayat-kehadiran/edit",
            post(attendance::edit_attendance),
        )
        .route(
            "/api/riwayat-kehadiran/delete",
            post(attendance::delete_attendance),
        )
        .route("/api/riwayat-kehadiran/export", get(attendance::export_attendance))
        .route(
            "/api/riwayat-kehadiran/bulk-delete",
            post(attendance::bulk_delete_attendance),
        )
        // Tasks
        .route("/api/tasks", get(tasks::list_tasks))
        .route("/api/tasks/add", post(tasks::add_task))
        .route("/api/tasks/edit", post(tasks::edit_task))
        .route("/api/tasks/delete", post(tasks::delete_task))
        .route("/api/tasks/export", get(tasks::export_tasks))
        .route("/api/tasks/bulk-delete", post(tasks::bulk_delete_tasks))
        .route("/api/tasks/user/update", post(tasks::user_submit_task))
        // Profiles
        .route(
            "/api/profiles",
            // Foto maks 2 MB + field teks; batas bawaan axum (2 MB) akan memotong foto yang sah.
            get(profiles::get_profile)
                .post(profiles::update_profile)
                .layer(DefaultBodyLimit::max(3 * 1024 * 1024)),
        )
        .route("/api/profiles/face", post(profiles::enroll_face))
        // Dokumen/lampiran: batas 5 MB + overhead multipart
        .route(
            "/api/uploads/document",
            post(uploads::upload_document).layer(DefaultBodyLimit::max(6 * 1024 * 1024)),
        )
        .route("/api/uploads/document/{user}/{file}", get(uploads::open_document))
        // Support / FAQ
        .route("/api/ask", post(support::ask))
        .route("/api/riwayat-bantuan", get(support::list_support_tickets))
        .route("/api/riwayat-bantuan/export", get(support::export_support_tickets))
        .route(
            "/api/update-status-bantuan",
            post(support::update_support_status),
        )
        // RBAC: permission efektif sendiri, katalog, dan pengelolaan role/override
        .route("/api/rbac/me/permissions", get(rbac::my_permissions))
        .route("/api/rbac/catalog", get(rbac::catalog))
        .route("/api/rbac/roles/{id}/permissions", post(rbac::set_role_permissions))
        .route(
            "/api/rbac/users/{id}/permissions",
            get(rbac::get_user_permissions).post(rbac::set_user_overrides),
        )
        // Notifikasi: daftar/tandai dibaca, publish ke antrean, dan stream SSE (subscriber)
        .route("/api/notifications", get(notifications::list).post(notifications::publish))
        .route("/api/notifications/broadcast", post(notifications::broadcast))
        .route("/api/notifications/read-all", post(notifications::mark_all_read))
        .route("/api/notifications/stream", get(notifications::stream))
        .route("/api/notifications/{id}/read", post(notifications::mark_read))
        // Cron
        .route("/api/cron_task", get(cron::cron_task))
        // Backoffice (login terpisah): API docs, browser database, CRUD, export, ER
        .merge(crate::backoffice::router())
        .merge(docs)
        .layer(cors)
        .layer(middleware::from_fn_with_state(
            security_state,
            security::security_headers,
        ))
        .layer(TraceLayer::new_for_http())
        .fallback(crate::landing::not_found)
        .with_state(state)
}

