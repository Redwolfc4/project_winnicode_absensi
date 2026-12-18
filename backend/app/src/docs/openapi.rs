use axum::{
    extract::State,
    http::StatusCode,
    response::{Html, IntoResponse},
    Json,
};
use serde_json::{json, Value};

use crate::{config::AppEnv, error::AppError, http::auth::AuthUser, AppState};

const L10N_JOBS: &str = "Menerima nilai id/en/zh: Magang|Intern|实习生, Karyawan|Employee|员工, Sub Admin|Sub-Admin|子管理员, Admin|Administrator|管理员. Disimpan sebagai nilai kanonik Indonesia.";
const L10N_ABSEN: &str = "Menerima action id/en/zh: Masuk|Check In|上班, Keluar|Check Out|下班; status_hadir: 1|Hadir|Present|出席, 2|Telat|Late|迟到, 3|Tidak Hadir|Absent|缺席, 4|Libur|Leave|休假.";
const L10N_TASK: &str = "Menerima status id/en/zh: Diterima|Accepted|接受, Pending|待处理, Selesai|Done|已完成.";
const L10N_SUPPORT: &str = "Menerima status id/en/zh: Diproses|Processing|处理中, Selesai|Done|Completed|已完成.";
const L10N_STATUS_HADIR: &str = "Menerima status_hadir id/en/zh: 1|Hadir|Present|出席, 2|Telat|Late|迟到, 3|Tidak Hadir|Absent|缺席, 4|Libur|Leave|休假.";

/// `Option<AuthUser>` bukan extractor di Axum 0.8; wrapper ini mencoba
/// `AuthUser` dan menghasilkan `None` bila tidak ada sesi yang valid.
pub(crate) struct OptionalAuthUser(pub(crate) Option<AuthUser>);

impl axum::extract::FromRequestParts<AppState> for OptionalAuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Ok(Self(AuthUser::from_request_parts(parts, state).await.ok()))
    }
}

/// Docs are public in development/staging; in production they require an
/// authenticated superuser session (the account configured via env/DB).
fn require_docs_access(state: &AppState, auth: Option<AuthUser>) -> Result<(), AppError> {
    if state.config.app_env == AppEnv::Production {
        auth.ok_or_else(|| {
            AppError::unauthorized("Dokumentasi API production hanya untuk superuser")
        })?
        .require_superuser()?;
    }
    Ok(())
}

/// Serve the OpenAPI 3.0.3 specification JSON.
pub async fn openapi_json(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
) -> Result<impl IntoResponse, AppError> {
    require_docs_access(&state, auth.0)?;
    Ok((StatusCode::OK, Json(build_openapi_spec(&state.config.base_url))))
}

/// Serve interactive Swagger UI at `/apidocs` and `/api/docs`.
pub async fn swagger_ui(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
) -> Result<impl IntoResponse, AppError> {
    require_docs_access(&state, auth.0)?;
    Ok(Html(
        r##"<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AbsensiKu API — Swagger Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; }
    .swagger-ui .topbar { background: #1e1b2e; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = () => {
      SwaggerUIBundle({
        url: "/api/docs/openapi.json",
        dom_id: "#swagger-ui",
        deepLinking: true,
        persistAuthorization: true
      });
    };
  </script>
</body>
</html>"##,
    ))
}

fn err_resp(desc: &str, msg_example: &str) -> Value {
    json!({
        "description": desc,
        "content": {
            "application/json": {
                "schema": { "$ref": "#/components/schemas/ErrorResponse" },
                "example": { "result": "error", "msg": msg_example }
            }
        }
    })
}

/// Parameter query daftar server-side (lihat `domain::paging::PageQuery`).
fn list_params(filters: &[(&str, &str)]) -> Value {
    let mut params = vec![
        json!({ "name": "q", "in": "query", "description": "Kata kunci (cari di kolom utama, tanpa membedakan huruf besar/kecil)", "schema": { "type": "string", "maxLength": 100 } }),
        json!({ "name": "sort_by", "in": "query", "description": "Kolom urut (daftar putih per endpoint; nilai lain diabaikan)", "schema": { "type": "string" } }),
        json!({ "name": "sort_dir", "in": "query", "schema": { "type": "string", "enum": ["asc", "desc"], "default": "asc" } }),
        json!({ "name": "page", "in": "query", "schema": { "type": "integer", "minimum": 1, "default": 1 } }),
        json!({ "name": "per_page", "in": "query", "description": "Jumlah per halaman; nilai di luar daftar dipakai 10", "schema": { "type": "integer", "enum": [10, 25, 50, 100], "default": 10 } }),
    ];
    for (name, description) in filters {
        params.push(json!({ "name": name, "in": "query", "description": description, "schema": { "type": "string" } }));
    }
    Value::Array(params)
}

fn dashboard_params() -> Value {
    let mut v = list_params(&[
        ("jobs", "Filter jenis kerja: Magang | Karyawan (| Admin | Sub Admin)"),
        ("department", "Filter departemen"),
    ]);
    if let Value::Array(items) = &mut v {
        items.push(json!({ "name": "scope", "in": "query", "description": "`all` = sertakan Admin/Sub Admin (hanya berlaku untuk Superuser)", "schema": { "type": "string", "enum": ["all"] } }));
    }
    v
}

fn unauth_resp() -> Value {
    json!({
        "description": "Unauthorized — token tidak ada, kadaluarsa, atau tidak valid",
        "content": {
            "application/json": {
                "schema": { "$ref": "#/components/schemas/UnauthorizedResponse" },
                "example": {
                    "result": "error",
                    "msg": "Anda telah logout",
                    "redirect": "/sign-in"
                }
            }
        }
    })
}

fn forbidden_resp(msg_example: &str) -> Value {
    err_resp("Forbidden — hak akses tidak mencukupi", msg_example)
}

/// Build the OpenAPI 3.0.3 document whose success and error examples match runtime handlers.
pub fn build_openapi_spec(base_url: &str) -> Value {
    let mut paths = serde_json::Map::new();
    for section in [
        paths_system_and_auth(),
        paths_dashboard_and_attendance(),
        paths_tasks_admin_support(),
        paths_rbac_notifications(),
    ] {
        if let Value::Object(map) = section {
            paths.extend(map);
        }
    }

    json!({
        "openapi": "3.0.3",
        "info": {
            "title": "AbsensiKu API (Rust + Axum)",
            "version": "1.0.0",
            "description": "Dokumentasi resmi API AbsensiKu PT. Winnicode Garuda Teknologi. Setiap contoh response sukses dan error telah disesuaikan dengan output JSON aktual dari server Rust."
        },
        "servers": [
            { "url": base_url, "description": "Origin publik frontend (BASE_URL); API tersedia pada path /api yang sama" }
        ],
        "components": {
            "securitySchemes": {
                "bearerAuth": {
                    "type": "http",
                    "scheme": "bearer",
                    "description": "Token dari field `token` pada response `/api/auth/sign-in`"
                },
                "cookieAuth": {
                    "type": "apiKey",
                    "in": "cookie",
                    "name": "token_key"
                }
            },
            "schemas": {
                "ErrorResponse": {
                    "type": "object",
                    "required": ["result", "msg"],
                    "properties": {
                        "result": { "type": "string", "example": "error" },
                        "msg": { "type": "string", "example": "Terjadi kesalahan" }
                    }
                },
                "UnauthorizedResponse": {
                    "type": "object",
                    "required": ["result", "msg", "redirect"],
                    "properties": {
                        "result": { "type": "string", "example": "error" },
                        "msg": { "type": "string", "example": "Anda telah logout" },
                        "redirect": { "type": "string", "example": "/sign-in" }
                    }
                },
                "UserPublic": {
                    "type": "object",
                    "properties": {
                        "id": { "type": "string", "example": "675d12ab34cd56ef78901234" },
                        "nama": { "type": "string", "example": "admin" },
                        "email": { "type": "string", "example": "admin@gmail.com" },
                        "departement": { "type": "string", "example": "Superuser" },
                        "jobs": { "type": "string", "example": "Admin" },
                        "role": { "type": "integer", "example": 1 },
                        "photo_profile": { "type": "string", "example": "http://localhost:9000/absensiku/avatars/5f8c0c8b3b9b5c002f3e93e5/9b1a2c3d.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=minioadmin%2F20261215%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20261215T000000Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host&X-Amz-Signature=..." },
                        "absen": {
                            "type": "object",
                            "properties": {
                                "hadir": { "type": "integer", "example": 12 },
                                "telat": { "type": "integer", "example": 1 },
                                "tidak_hadir": { "type": "integer", "example": 0 },
                                "libur": { "type": "integer", "example": 0 }
                            }
                        }
                    }
                }
            }
        },
        "paths": paths
    })
}

fn auth_security() -> Value {
    json!([{ "bearerAuth": [] }, { "cookieAuth": [] }])
}

fn paths_rbac_notifications() -> Value {
    let auth_sec = auth_security();
    let ok = json!({ "description": "Berhasil", "content": { "application/json": { "example": { "result": "success" } } } });
    let obj = json!({ "type": "object" });
    json!({
        "/api/rbac/me/permissions": {
            "get": { "tags": ["RBAC"], "summary": "Permission efektif akun yang login", "security": auth_sec,
                "responses": { "200": { "description": "Berhasil", "content": { "application/json": { "example": { "result": "success", "permissions": ["absensi.read"] } } } }, "401": unauth_resp() } }
        },
        "/api/rbac/catalog": {
            "get": { "tags": ["RBAC"], "summary": "Katalog permission, departemen, dan role (butuh rbac.manage)", "security": auth_sec,
                "responses": { "200": ok.clone(), "401": unauth_resp(), "403": forbidden_resp("Anda tidak memiliki izin: rbac.manage") } }
        },
        "/api/rbac/roles/{id}/permissions": {
            "post": { "tags": ["RBAC"], "summary": "Ganti permission sebuah role (butuh rbac.manage)", "security": auth_sec,
                "parameters": [{ "name": "id", "in": "path", "required": true, "schema": { "type": "string" } }],
                "requestBody": { "required": true, "content": { "application/json": { "schema": obj.clone() } } },
                "responses": { "200": ok.clone(), "401": unauth_resp(), "403": forbidden_resp("Permission role Superuser tidak dapat diubah") } }
        },
        "/api/rbac/users/{id}/permissions": {
            "get": { "tags": ["RBAC"], "summary": "Permission efektif sebuah akun beserta sumbernya", "security": auth_sec,
                "parameters": [{ "name": "id", "in": "path", "required": true, "schema": { "type": "string" } }],
                "responses": { "200": ok.clone(), "401": unauth_resp() } },
            "post": { "tags": ["RBAC"], "summary": "Ganti override personal sebuah akun (grant/revoke)", "security": auth_sec,
                "parameters": [{ "name": "id", "in": "path", "required": true, "schema": { "type": "string" } }],
                "requestBody": { "required": true, "content": { "application/json": { "schema": obj.clone() } } },
                "responses": { "200": ok.clone(), "401": unauth_resp() } }
        },
        "/api/notifications": {
            "get": { "tags": ["Notifikasi"], "summary": "Daftar notifikasi milik user yang login", "security": auth_sec,
                "responses": { "200": ok.clone(), "401": unauth_resp() } },
            "post": { "tags": ["Notifikasi"], "summary": "Kirim notifikasi ke satu user (butuh admin.manage)", "security": auth_sec,
                "requestBody": { "required": true, "content": { "application/json": { "schema": obj.clone() } } },
                "responses": { "202": ok.clone(), "401": unauth_resp(), "403": forbidden_resp("Anda tidak memiliki izin: admin.manage") } }
        },
        "/api/notifications/broadcast": {
            "post": { "tags": ["Notifikasi"], "summary": "Broadcast notifikasi ke banyak user (butuh admin.manage)", "security": auth_sec,
                "requestBody": { "required": true, "content": { "application/json": { "schema": obj.clone() } } },
                "responses": { "202": ok.clone(), "401": unauth_resp(), "403": forbidden_resp("Anda tidak memiliki izin: admin.manage") } }
        },
        "/api/notifications/read-all": {
            "post": { "tags": ["Notifikasi"], "summary": "Tandai semua notifikasi sebagai dibaca", "security": auth_sec,
                "responses": { "200": ok.clone(), "401": unauth_resp() } }
        },
        "/api/notifications/{id}/read": {
            "post": { "tags": ["Notifikasi"], "summary": "Tandai satu notifikasi sebagai dibaca", "security": auth_sec,
                "parameters": [{ "name": "id", "in": "path", "required": true, "schema": { "type": "string" } }],
                "responses": { "200": ok.clone(), "401": unauth_resp() } }
        },
        "/api/notifications/stream": {
            "get": { "tags": ["Notifikasi"], "summary": "Stream SSE notifikasi real-time", "security": auth_sec,
                "responses": { "200": { "description": "text/event-stream", "content": { "text/event-stream": { "schema": { "type": "string" } } } }, "401": unauth_resp() } }
        },
        "/api/profiles/face": {
            "post": { "tags": ["Profil"], "summary": "Daftarkan/Perbarui template wajah", "security": auth_sec,
                "responses": { "200": ok.clone(), "401": unauth_resp() } }
        }
    })
}

fn paths_system_and_auth() -> Value {
    let auth_sec = auth_security();
    json!({
            "/health": {
                "get": {
                    "tags": ["System"],
                    "summary": "Health check server & koneksi MongoDB",
                    "responses": {
                        "200": {
                            "description": "Server dan MongoDB terhubung",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "status": "ok",
                                "database": "connected",
                                "time_wib": "2026-12-14 19:05:00"
                            }}}
                        },
                        "503": {
                            "description": "MongoDB tidak terhubung",
                            "content": { "application/json": { "example": {
                                "result": "error",
                                "status": "degraded",
                                "database": "disconnected",
                                "time_wib": "2026-12-14 19:05:00"
                            }}}
                        }
                    }
                }
            },
            "/waktu-jakarta": {
                "get": {
                    "tags": ["System"],
                    "summary": "Waktu server saat ini dalam WIB (Asia/Jakarta)",
                    "responses": {
                        "200": {
                            "description": "Berhasil mengambil waktu WIB",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "dateTime": "2026-12-14 19:05:00"
                            }}}
                        }
                    }
                }
            },
            "/api/auth/sign-in": {
                "post": {
                    "tags": ["Autentikasi"],
                    "summary": "Login Admin, Sub Admin, Karyawan, atau Magang",
                    "requestBody": {
                        "required": true,
                        "description": L10N_JOBS,
                        "content": { "application/json": { "example": {
                            "email": "admin@gmail.com",
                            "password": "admin123",
                            "jobs": "Admin"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Login berhasil (cookie `token_key` dan `refresh_token` diset otomatis)",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "redirect": "/dashboard",
                                "msg": "Login berhasil!",
                                "user": { "$ref": "#/components/schemas/UserPublic" }
                            }}}
                        },
                        "400": err_resp("Input tidak valid", "Email tidak boleh kosong"),
                        "401": err_resp("Kredensial salah", "Password Salah"),
                        "403": forbidden_resp("Akun kamu kadaluarsa atau waktu bekerjamu belum dimulai!")
                    }
                }
            },
            "/api/auth/me": {
                "get": {
                    "tags": ["Autentikasi"],
                    "summary": "Ambil profil user yang sedang login",
                    "security": auth_sec,
                    "responses": {
                        "200": {
                            "description": "Data user ditemukan",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "user": { "$ref": "#/components/schemas/UserPublic" }
                            }}}
                        },
                        "401": unauth_resp()
                    }
                }
            },
            "/api/auth/refresh": {
                "post": {
                    "tags": ["Autentikasi"],
                    "summary": "Tukar refresh token (cookie refresh_token) menjadi access token baru; refresh token dirotasi",
                    "responses": {
                        "200": {
                            "description": "Sesi diperbarui (cookie token_key dan refresh_token diganti)",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Sesi diperbarui"
                            }}}
                        },
                        "401": err_resp("Sesi berakhir, silakan login kembali", "Sesi berakhir, silakan login kembali")
                    }
                }
            },
            "/api/auth/logout": {
                "post": {
                    "tags": ["Autentikasi"],
                    "summary": "Logout dan hapus cookie sesi",
                    "responses": {
                        "200": {
                            "description": "Logout berhasil",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "redirect": "/sign-in",
                                "msg": "Logout berhasil"
                            }}}
                        }
                    }
                }
            },
            "/api/auth/change-password": {
                "post": {
                    "tags": ["Autentikasi"],
                    "summary": "Ubah password akun yang sedang login",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "content": { "application/json": { "example": {
                            "password_lama": "admin123",
                            "password_baru": "admin456",
                            "konfirmasi_password": "admin456"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Password berhasil diubah",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Password berhasil diubah"
                            }}}
                        },
                        "400": err_resp("Password lama salah / konfirmasi tidak cocok", "Password lama salah"),
                        "401": unauth_resp()
                    }
                }
            },
            "/api/auth/forget": {
                "post": {
                    "tags": ["Autentikasi"],
                    "summary": "Minta OTP reset password",
                    "requestBody": {
                        "required": true,
                        "description": L10N_JOBS,
                        "content": { "application/json": { "example": {
                            "email": "budi@gmail.com",
                            "jobs": "Magang"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Token OTP berhasil dibuat",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Kode OTP sudah dikirim ke email Anda (berlaku 15 menit)",
                                "token": "eyJhbGciOiJIUzI1NiJ9..."
                            }}}
                        },
                        "400": err_resp("Email/jobs tidak ditemukan", "Email atau jobs tidak ditemukan")
                    }
                }
            },
            "/api/auth/forget/otp": {
                "post": {
                    "tags": ["Autentikasi"],
                    "summary": "Verifikasi OTP dan set password baru",
                    "requestBody": {
                        "required": true,
                        "content": { "application/json": { "example": {
                            "token": "eyJhbGciOiJIUzI1NiJ9...",
                            "otp": "482910",
                            "password_baru": "passwordbaru123"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Password berhasil direset",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Password berhasil direset",
                                "redirect": "/sign-in"
                            }}}
                        },
                        "400": err_resp("OTP salah atau kadaluarsa", "Kode OTP salah")
                    }
                }
            }
    })
}

fn paths_dashboard_and_attendance() -> Value {
    let auth_sec = auth_security();
    json!({
            "/api/dashboard": {
                "get": {
                    "tags": ["Dashboard"],
                    "summary": "Data dashboard sesuai role (Karyawan/Magang atau Admin/Sub Admin)",
                    "security": auth_sec,
                    "parameters": dashboard_params(),
                    "responses": {
                        "200": {
                            "description": "Berhasil memuat dashboard",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "total": 1, "page": 1, "per_page": 10,
                                "user": { "$ref": "#/components/schemas/UserPublic" },
                                "today_status": { "sudah_masuk": true, "sudah_keluar": false, "latest": null }
                            }}}
                        },
                        "401": unauth_resp()
                    }
                }
            },
            "/api/dashboard/absen": {
                "post": {
                    "tags": ["Dashboard"],
                    "summary": "Catat absen masuk atau keluar",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_ABSEN,
                        "content": { "application/json": { "example": {
                            "status_hadir": "1",
                            "action": "Masuk"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Kehadiran dicatat (atau `result: \"unsuccess\"` jika sudah absen hari ini)",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Kehadiran berhasil dicatat",
                                "redirect": "/dashboard"
                            }}}
                        },
                        "400": err_resp("Input tidak valid", "Riwayat absen tidak ditemukan"),
                        "401": unauth_resp()
                    }
                }
            },
            "/api/dashboard/admin/add": {
                "post": {
                    "tags": ["Dashboard"],
                    "summary": "Tambah akun Karyawan/Magang oleh Admin",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_JOBS,
                        "content": { "application/json": { "example": {
                            "nama": "Budi Santoso",
                            "email": "budi@gmail.com",
                            "password": "password123",
                            "jobs": "Magang",
                            "departement": "IT"
                        }}}
                    },
                    "responses": {
                        "201": {
                            "description": "Akun ditambahkan",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Akun berhasil ditambahkan"
                            }}}
                        },
                        "400": err_resp("Email sudah ada", "Email sudah terdaftar"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/dashboard/admin/edit": {
                "post": {
                    "tags": ["Dashboard"],
                    "summary": "Edit data Karyawan/Magang oleh Admin",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_JOBS,
                        "content": { "application/json": { "example": {
                            "id": "675d12ab34cd56ef78901234",
                            "jobs": "Karyawan"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Data user diperbarui",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Data user berhasil diperbarui"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID user tidak valid"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/dashboard/admin/delete/{id}": {
                "post": {
                    "tags": ["Dashboard"],
                    "summary": "Hapus akun Karyawan/Magang oleh Admin",
                    "security": auth_sec,
                    "parameters": [{ "name": "id", "in": "path", "required": true, "schema": { "type": "string" } }],
                    "responses": {
                        "200": {
                            "description": "User dihapus",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "User berhasil dihapus"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID user tidak valid"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/dashboard/export/csv": {
                "get": {
                    "tags": ["Dashboard"],
                    "summary": "Ekspor rekap Karyawan/Magang ke CSV",
                    "security": auth_sec,
                    "responses": {
                        "200": { "description": "File CSV", "content": { "text/csv": {} } },
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/dashboard/stats": {
                "get": {
                    "tags": ["Dashboard"],
                    "summary": "Ringkasan kehadiran untuk grafik (Admin/Sub Admin)",
                    "description": "Rekap hadir/telat/tidak hadir/libur per tanggal (14 tanggal terakhir), total periode, dan tanggal terakhir.",
                    "security": auth_sec,
                    "responses": {
                        "200": {
                            "description": "Statistik",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "staff_total": 12,
                                "days": [{ "date": "15 december 2026", "hadir": 8, "telat": 2, "tidak_hadir": 1, "libur": 0 }],
                                "totals": { "hadir": 8, "telat": 2, "tidak_hadir": 1, "libur": 0 },
                                "latest": { "date": "15 december 2026", "hadir": 8, "telat": 2, "tidak_hadir": 1, "libur": 0 }
                            }}}
                        },
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/dashboard/ws": {
                "get": {
                    "tags": ["Dashboard"],
                    "summary": "WebSocket statistik dashboard (Admin/Sub Admin)",
                    "description": "Upgrade ke WebSocket (cookie `token_key`). Server mengirim JSON yang sama dengan `/api/dashboard/stats` saat tersambung, lalu setiap data berubah (dicek berkala per koneksi, tanpa pub/sub). Klien dapat mengirim teks `refresh` untuk meminta data saat itu juga. Koneksi ditutup server setelah 10 menit; sambungkan ulang.",
                    "security": auth_sec,
                    "responses": {
                        "101": { "description": "Switching Protocols" },
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/dashboard/departments": {
                "get": {
                    "tags": ["Dashboard"],
                    "summary": "Daftar departemen unik untuk opsi filter (Admin/Sub Admin)",
                    "security": auth_sec,
                    "responses": {
                        "200": {
                            "description": "Departemen",
                            "content": { "application/json": { "example": { "result": "success", "items": ["IT", "HR"] } } }
                        },
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/riwayat-kehadiran": {
                "get": {
                    "tags": ["Riwayat Kehadiran"],
                    "summary": "Daftar riwayat kehadiran",
                    "security": auth_sec,
                    "parameters": list_params(&[("status", "Status hadir: 1 Hadir, 2 Telat, 3 Tidak Hadir, 4 Libur"), ("jobs", "Filter jenis kerja pemilik (Admin/Sub Admin)")]),
                    "responses": {
                        "200": {
                            "description": "Daftar riwayat kehadiran",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "total": 1, "page": 1, "per_page": 10,
                                "items": [{
                                    "id": "675d12ab34cd56ef78901236",
                                    "user_id": "675d12ab34cd56ef78901234",
                                    "nama": "Budi Santoso",
                                    "jobs": "Magang",
                                    "departement": "IT",
                                    "status_hadir": "1",
                                    "waktu_hadir": "08.05",
                                    "waktu_keluar": "17.00",
                                    "ket_keluar": "1",
                                    "tanggal_hadir": "14 december 2026"
                                }]
                            }}}
                        },
                        "401": unauth_resp()
                    }
                }
            },
            "/api/riwayat-kehadiran/edit": {
                "post": {
                    "tags": ["Riwayat Kehadiran"],
                    "summary": "Ubah status_hadir oleh Admin",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_STATUS_HADIR,
                        "content": { "application/json": { "example": { "id": "675d12ab34cd56ef78901236", "status_hadir": 1 } } }
                    },
                    "responses": {
                        "200": {
                            "description": "Berhasil diperbarui",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Riwayat absen berhasil diperbarui"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID riwayat tidak valid"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/riwayat-kehadiran/delete": {
                "post": {
                    "tags": ["Riwayat Kehadiran"],
                    "summary": "Hapus riwayat kehadiran oleh Admin",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "content": { "application/json": { "example": { "id": "675d12ab34cd56ef78901236" } } }
                    },
                    "responses": {
                        "200": {
                            "description": "Berhasil dihapus",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Riwayat absen berhasil dihapus"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID riwayat tidak valid"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            }
    })
}

fn paths_tasks_admin_support() -> Value {
    let auth_sec = auth_security();
    json!({
            "/api/tasks": {
                "get": {
                    "tags": ["Tugas"],
                    "summary": "Daftar tugas sesuai role",
                    "security": auth_sec,
                    "parameters": list_params(&[("status", "Pending | Diterima | Selesai")]),
                    "responses": {
                        "200": {
                            "description": "Daftar tugas",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "total": 1, "page": 1, "per_page": 10,
                                "items": [{
                                    "id": "675d12ab34cd56ef78901237",
                                    "email": "budi@gmail.com",
                                    "task_name": "Integrasi API",
                                    "description_task": "Hubungkan frontend Next.js ke Axum",
                                    "link_input": "https://github.com/...",
                                    "deadline": "2026-12-20T17:00",
                                    "status": "Pending",
                                    "jobs": "Magang",
                                    "departement": "IT",
                                    "progress_link": "",
                                    "progress_note": ""
                                }]
                            }}}
                        },
                        "401": unauth_resp()
                    }
                }
            },
            "/api/tasks/add": {
                "post": {
                    "tags": ["Tugas"],
                    "summary": "Buat tugas baru oleh Admin",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_JOBS,
                        "content": { "application/json": { "example": {
                            "taskName": "Integrasi API",
                            "description_task": "Hubungkan frontend Next.js ke Axum",
                            "deadline": "2026-12-20T17:00",
                            "send_to_user": "budi@gmail.com"
                        }}}
                    },
                    "responses": {
                        "201": {
                            "description": "Tugas dibuat",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Tugas berhasil dibuat"
                            }}}
                        },
                        "400": err_resp("Field wajib kosong", "Nama tugas dan email penerima wajib diisi"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/tasks/edit": {
                "post": {
                    "tags": ["Tugas"],
                    "summary": "Update status/detail tugas oleh Admin",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_TASK,
                        "content": { "application/json": { "example": {
                            "id": "675d12ab34cd56ef78901237",
                            "status": "Diterima"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Tugas diperbarui",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Tugas berhasil diperbarui"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID tugas tidak valid"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/tasks/delete": {
                "post": {
                    "tags": ["Tugas"],
                    "summary": "Hapus tugas oleh Admin",
                    "security": auth_sec,
                    "responses": {
                        "200": {
                            "description": "Tugas dihapus",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Tugas berhasil dihapus"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID tugas tidak valid"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/tasks/user/update": {
                "post": {
                    "tags": ["Tugas"],
                    "summary": "Kirim progres tugas oleh Karyawan/Magang",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "content": { "application/json": { "example": {
                            "id": "675d12ab34cd56ef78901237",
                            "progress_link": "https://github.com/...",
                            "progress_note": "Selesai dikerjakan"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Progres terkirim",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Progress tugas berhasil dikirim"
                            }}}
                        },
                        "400": err_resp("ID tidak valid", "ID tugas tidak valid"),
                        "401": unauth_resp()
                    }
                }
            },
            "/api/profiles": {
                "get": {
                    "tags": ["Profil"],
                    "summary": "Ambil profil saya",
                    "security": auth_sec,
                    "responses": {
                        "200": {
                            "description": "Profil user",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "user": { "$ref": "#/components/schemas/UserPublic" }
                            }}}
                        },
                        "401": unauth_resp()
                    }
                },
                "post": {
                    "tags": ["Profil"],
                    "summary": "Perbarui profil saya (satu submit multipart/form-data; foto baru hanya tersimpan saat submit ini)",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "content": { "multipart/form-data": { "schema": {
                            "type": "object",
                            "properties": {
                                "nama": { "type": "string", "maxLength": 100 },
                                "nik": { "type": "string", "pattern": "^\\d{16}$", "description": "Kosong atau 16 digit" },
                                "no_hp": { "type": "string", "pattern": "^\\d{8,15}$", "description": "Kosong atau 8-15 digit" },
                                "alamat": { "type": "string", "maxLength": 255 },
                                "asal_sekolah": { "type": "string", "maxLength": 100 },
                                "image": { "type": "string", "format": "binary", "description": "PNG/JPG/WEBP, maks 2 MB (opsional)" }
                            }
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Profil diperbarui",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Profil berhasil diperbarui",
                                "url": null
                            }}}
                        },
                        "400": err_resp("Validasi gagal", "NIK harus 16 digit angka"),
                        "401": unauth_resp()
                    }
                }
            },
            "/api/ask": {
                "post": {
                    "tags": ["Bantuan"],
                    "summary": "Kirim tiket bantuan / pertanyaan",
                    "requestBody": {
                        "required": true,
                        "content": { "application/json": { "example": {
                            "name": "Budi",
                            "email": "budi@gmail.com",
                            "message": "Tidak bisa absen masuk"
                        }}}
                    },
                    "responses": {
                        "201": {
                            "description": "Tiket dibuat",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "no_ticket": "TKT-A1B2C3D4",
                                "msg": "Pertanyaan/bantuan berhasil dikirim"
                            }}}
                        },
                        "400": err_resp("Field wajib kosong", "Nama, email, dan pesan wajib diisi")
                    }
                }
            },
            "/api/riwayat-bantuan": {
                "get": {
                    "tags": ["Bantuan"],
                    "summary": "Daftar tiket bantuan (Admin/Sub Admin)",
                    "security": auth_sec,
                    "parameters": list_params(&[("status", "Menunggu | Diproses | Selesai")]),
                    "responses": {
                        "200": {
                            "description": "Daftar tiket",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "total": 1, "page": 1, "per_page": 10,
                                "items": [{
                                    "id": "675d12ab34cd56ef78901238",
                                    "no_ticket": "TKT-A1B2C3D4",
                                    "name": "Budi",
                                    "email": "budi@gmail.com",
                                    "message": "Tidak bisa absen masuk",
                                    "status": "Menunggu",
                                    "created_at": "2026-12-14 19:00:00"
                                }]
                            }}}
                        },
                        "401": unauth_resp(),
                        "403": forbidden_resp("Anda tidak memiliki akses")
                    }
                }
            },
            "/api/update-status-bantuan": {
                "post": {
                    "tags": ["Bantuan"],
                    "summary": "Update status tiket bantuan (Diproses / Selesai)",
                    "security": auth_sec,
                    "requestBody": {
                        "required": true,
                        "description": L10N_SUPPORT,
                        "content": { "application/json": { "example": {
                            "id": "675d12ab34cd56ef78901238",
                            "status": "Diproses"
                        }}}
                    },
                    "responses": {
                        "200": {
                            "description": "Status diperbarui",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "msg": "Status bantuan diubah menjadi Diproses"
                            }}}
                        },
                        "400": err_resp("Status atau ID tidak valid", "Status harus Diproses atau Selesai"),
                        "401": unauth_resp(),
                        "403": forbidden_resp("Hanya Admin Superuser yang dapat mengakses fitur ini")
                    }
                }
            },
            "/api/cron_task": {
                "get": {
                    "tags": ["Cron"],
                    "summary": "Tandai tidak hadir otomatis bagi user role 3 melewati jam kerja",
                    "responses": {
                        "200": {
                            "description": "Cron selesai dijalankan",
                            "content": { "application/json": { "example": {
                                "result": "success",
                                "marked_absent": 0
                            }}}
                        }
                    }
                }
            }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn openapi_spec_documents_all_routes_and_exact_error_examples() {
        let spec = build_openapi_spec("http://localhost:3000");
        assert_eq!(spec["openapi"], "3.0.3");
        let paths = spec["paths"].as_object().expect("paths object");
        for expected in [
            "/health",
            "/waktu-jakarta",
            "/api/auth/sign-in",
            "/api/auth/me",
            "/api/auth/logout",
            "/api/auth/refresh",
            "/api/auth/change-password",
            "/api/auth/forget",
            "/api/auth/forget/otp",
            "/api/dashboard",
            "/api/dashboard/absen",
            "/api/dashboard/admin/add",
            "/api/dashboard/admin/edit",
            "/api/dashboard/admin/delete/{id}",
            "/api/dashboard/export/csv",
            "/api/dashboard/stats",
            "/api/dashboard/ws",
            "/api/dashboard/departments",
            "/api/riwayat-kehadiran",
            "/api/riwayat-kehadiran/edit",
            "/api/riwayat-kehadiran/delete",
            "/api/tasks",
            "/api/tasks/add",
            "/api/tasks/edit",
            "/api/tasks/delete",
            "/api/tasks/user/update",
            "/api/profiles",
            "/api/ask",
            "/api/riwayat-bantuan",
            "/api/update-status-bantuan",
            "/api/cron_task",
            "/api/rbac/me/permissions",
            "/api/rbac/catalog",
            "/api/rbac/roles/{id}/permissions",
            "/api/rbac/users/{id}/permissions",
            "/api/notifications",
            "/api/notifications/broadcast",
            "/api/notifications/read-all",
            "/api/notifications/{id}/read",
            "/api/notifications/stream",
            "/api/profiles/face",
        ] {
            assert!(paths.contains_key(expected), "Missing OpenAPI path: {expected}");
        }

        // Verify 401 example matches AppError::Unauthorized shape
        let unauth_ex = &spec["paths"]["/api/auth/me"]["get"]["responses"]["401"]["content"]
            ["application/json"]["example"];
        assert_eq!(unauth_ex["result"], "error");
        assert_eq!(unauth_ex["redirect"], "/sign-in");
    }
}
