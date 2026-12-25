package router_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"absensiku/internal/config"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/router"
)

func TestPublicAndProtectedRoutes(t *testing.T) {
	state := &httptransport.AppState{
		Config: config.AppConfig{
			SecretKey:     "test-secret-key-0123456789abcdef",
			CorsOrigin:    "http://localhost:3000",
			BaseURL:       "http://localhost:3000",
			EnableAPIDocs: true,
		},
	}
	app := router.NewApp(state)

	t.Run("Positive/PublicRoutesAccessible", func(t *testing.T) {
		resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/waktu-jakarta", nil))
		if err != nil || resp.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for /api/waktu-jakarta, got %d err=%v", resp.StatusCode, err)
		}

		respDocs, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/docs/openapi.json", nil))
		if err != nil || respDocs.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for /api/docs/openapi.json, got %d err=%v", respDocs.StatusCode, err)
		}

		reqLogin := httptest.NewRequest(http.MethodPost, "/api/auth/sign-in", strings.NewReader("{invalid"))
		reqLogin.Header.Set("Content-Type", "application/json")
		respLogin, err := app.Test(reqLogin)
		if err != nil || respLogin.StatusCode != http.StatusBadRequest {
			t.Fatalf("expected 400 from sign-in handler, got %d err=%v", respLogin.StatusCode, err)
		}
	})

	t.Run("Negative/ProtectedRoutesRejectUnauthenticatedAndForgedToken", func(t *testing.T) {
		for _, tc := range []struct {
			method string
			path   string
		}{
			{http.MethodGet, "/api/dashboard"},
			{http.MethodGet, "/api/auth/me"},
			{http.MethodGet, "/api/riwayat-kehadiran"},
			{http.MethodGet, "/api/tasks"},
			{http.MethodGet, "/api/notifications"},
			{http.MethodGet, "/api/rbac/me/permissions"},
		} {
			r, err := app.Test(httptest.NewRequest(tc.method, tc.path, nil))
			if err != nil || r.StatusCode != http.StatusUnauthorized {
				t.Fatalf("expected 401 for %s %s, got %d err=%v", tc.method, tc.path, r.StatusCode, err)
			}
		}

		forged := httptest.NewRequest(http.MethodGet, "/api/dashboard", nil)
		forged.Header.Set("Authorization", "Bearer invalid.jwt.token")
		r, err := app.Test(forged)
		if err != nil || r.StatusCode != http.StatusUnauthorized {
			t.Fatalf("expected 401 for forged token, got %d err=%v", r.StatusCode, err)
		}

		// /api/health with disconnected DB reports 503 + per-service breakdown
		respHealth, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/health", nil))
		if err != nil || respHealth.StatusCode != http.StatusServiceUnavailable {
			t.Fatalf("expected 503 for /api/health without DB, got %d err=%v", respHealth.StatusCode, err)
		}
		var healthBody map[string]any
		if err := json.NewDecoder(respHealth.Body).Decode(&healthBody); err != nil {
			t.Fatalf("decode health body err: %v", err)
		}
		svcs, ok := healthBody["services"].(map[string]any)
		if !ok || svcs["postgres"] == nil || svcs["redis"] == nil || svcs["rabbitmq"] == nil || svcs["minio"] == nil {
			t.Fatalf("expected all 4 services in /api/health, got %+v", healthBody["services"])
		}
	})
}

func TestHTTPLocaleSwitching(t *testing.T) {
	state := &httptransport.AppState{
		Config: config.AppConfig{
			SecretKey:  "test-secret-key-0123456789abcdef",
			CorsOrigin: "http://localhost:3000",
			BaseURL:    "http://localhost:3000",
		},
	}
	app := router.NewApp(state)

	decodeMsg := func(resp *http.Response) string {
		t.Helper()
		var body map[string]any
		if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
			t.Fatalf("decode response json failed: %v", err)
		}
		msg, _ := body["msg"].(string)
		return msg
	}

	t.Run("Positive/LocaleHeaderAndQueryNegotiation", func(t *testing.T) {
		cases := []struct {
			name       string
			langHeader string
			query      string
			wantLang   string
			want401    string
			want400    string
			want404    string
		}{
			{
				name:     "DefaultID",
				wantLang: "id",
				want401:  "Anda telah logout",
				want400:  "Payload login tidak valid",
				want404:  "Endpoint tidak ditemukan",
			},
			{
				name:       "EnglishHeader",
				langHeader: "en",
				wantLang:   "en",
				want401:    "You have been logged out",
				want400:    "Invalid login payload",
				want404:    "Endpoint not found",
			},
			{
				name:       "ChineseHeader",
				langHeader: "zh",
				wantLang:   "zh",
				want401:    "您已退出登录",
				want400:    "登录请求参数无效",
				want404:    "未找到接口",
			},
			{
				name:       "ChinaAliasHeader",
				langHeader: "china",
				wantLang:   "zh",
				want401:    "您已退出登录",
				want400:    "登录请求参数无效",
				want404:    "未找到接口",
			},
			{
				name:       "QueryOverridesHeader",
				langHeader: "en",
				query:      "?lang=zh",
				wantLang:   "zh",
				want401:    "您已退出登录",
				want400:    "登录请求参数无效",
				want404:    "未找到接口",
			},
		}

		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				req401 := httptest.NewRequest(http.MethodGet, "/api/dashboard"+tc.query, nil)
				if tc.langHeader != "" {
					req401.Header.Set("X-Lang", tc.langHeader)
				}
				resp401, err := app.Test(req401)
				if err != nil || resp401.StatusCode != http.StatusUnauthorized {
					t.Fatalf("expected 401, got %v err=%v", resp401.StatusCode, err)
				}
				if got := resp401.Header.Get("Content-Language"); got != tc.wantLang {
					t.Fatalf("Content-Language got %q, want %q", got, tc.wantLang)
				}
				if got := decodeMsg(resp401); got != tc.want401 {
					t.Fatalf("401 msg got %q, want %q", got, tc.want401)
				}

				req400 := httptest.NewRequest(http.MethodPost, "/api/auth/sign-in"+tc.query, strings.NewReader("{invalid"))
				req400.Header.Set("Content-Type", "application/json")
				if tc.langHeader != "" {
					req400.Header.Set("X-Lang", tc.langHeader)
				}
				resp400, err := app.Test(req400)
				if err != nil || resp400.StatusCode != http.StatusBadRequest {
					t.Fatalf("expected 400, got %v err=%v", resp400.StatusCode, err)
				}
				if got := decodeMsg(resp400); got != tc.want400 {
					t.Fatalf("400 msg got %q, want %q", got, tc.want400)
				}

				req404 := httptest.NewRequest(http.MethodGet, "/does-not-exist"+tc.query, nil)
				if tc.langHeader != "" {
					req404.Header.Set("X-Lang", tc.langHeader)
				}
				resp404, err := app.Test(req404)
				if err != nil || resp404.StatusCode != http.StatusNotFound {
					t.Fatalf("expected 404, got %v err=%v", resp404.StatusCode, err)
				}
				if got := decodeMsg(resp404); got != tc.want404 {
					t.Fatalf("404 msg got %q, want %q", got, tc.want404)
				}
			})
		}
	})

	t.Run("Negative/UnsupportedLocaleFallsBackToID", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/does-not-exist", nil)
		req.Header.Set("X-Lang", "mars-language")
		resp, err := app.Test(req)
		if err != nil || resp.StatusCode != http.StatusNotFound {
			t.Fatalf("expected 404, got %v err=%v", resp.StatusCode, err)
		}
		if got := resp.Header.Get("Content-Language"); got != "id" {
			t.Fatalf("expected fallback Content-Language=id, got %q", got)
		}
		if got := decodeMsg(resp); got != "Endpoint tidak ditemukan" {
			t.Fatalf("expected fallback Indonesian 404 msg, got %q", got)
		}
	})
}
