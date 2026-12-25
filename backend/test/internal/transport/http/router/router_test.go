package router_test

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"absensiku/internal/config"
	"absensiku/internal/core"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/router"
)

func TestPublicAndProtectedRoutes(t *testing.T) {
	secret := "test-secret-key-0123456789abcdef"
	state := &httptransport.AppState{
		Config: config.AppConfig{
			AppEnv:        config.EnvDevelopment,
			SecretKey:     secret,
			CorsOrigin:    "http://localhost:3000",
			BaseURL:       "http://localhost:3000",
			EnableAPIDocs: true,
			DocsAccessKey: "env-docs-key-2026",
		},
	}
	app := router.NewApp(state)

	t.Run("Positive/LandingPageAndAuthenticatedDocs", func(t *testing.T) {
		// Landing page HTML at /
		respHome, err := app.Test(httptest.NewRequest(http.MethodGet, "/", nil))
		if err != nil || respHome.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for /, got %d err=%v", respHome.StatusCode, err)
		}
		homeBytes, _ := io.ReadAll(respHome.Body)
		if !strings.Contains(string(homeBytes), "AbsensiKu Go Fiber API") || !strings.Contains(string(homeBytes), "/apidocs") {
			t.Fatalf("landing page missing expected HTML content")
		}

		// Public time endpoint
		resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/waktu-jakarta", nil))
		if err != nil || resp.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for /api/waktu-jakarta, got %d err=%v", resp.StatusCode, err)
		}

		// Docs accessible ONLY with valid Superuser JWT + matching X-Docs-Key
		superJWT, _ := core.CreateAccessJWT("5f8c0c8b3b9b5c002f3e93e5", "Admin", 1, secret, 60)
		reqDocs := httptest.NewRequest(http.MethodGet, "/api/docs/openapi.json", nil)
		reqDocs.Header.Set("Authorization", "Bearer "+superJWT)
		reqDocs.Header.Set("X-Docs-Key", "env-docs-key-2026")
		respDocs, err := app.Test(reqDocs)
		if err != nil || respDocs.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for authenticated Superuser + X-Docs-Key, got %d err=%v", respDocs.StatusCode, err)
		}

		// Dedicated docs_token cookie also grants /apidocs HTML access
		docsCookie, _ := core.CreateDocsToken("5f8c0c8b3b9b5c002f3e93e5", 1, true, secret, 60)
		reqUI := httptest.NewRequest(http.MethodGet, "/apidocs", nil)
		reqUI.AddCookie(&http.Cookie{Name: "docs_token", Value: docsCookie})
		respUI, err := app.Test(reqUI)
		if err != nil || respUI.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for authenticated /apidocs, got %d err=%v", respUI.StatusCode, err)
		}

		reqLogin := httptest.NewRequest(http.MethodPost, "/api/auth/sign-in", strings.NewReader("{invalid"))
		reqLogin.Header.Set("Content-Type", "application/json")
		respLogin, err := app.Test(reqLogin)
		if err != nil || respLogin.StatusCode != http.StatusBadRequest {
			t.Fatalf("expected 400 from sign-in handler, got %d err=%v", respLogin.StatusCode, err)
		}
	})

	t.Run("Negative/DocsGateProtectedRoutesAndCSRF", func(t *testing.T) {
		// Unauthenticated /apidocs redirects to /apidocs/login, JSON spec returns 401
		respUI, err := app.Test(httptest.NewRequest(http.MethodGet, "/apidocs", nil))
		if err != nil || respUI.StatusCode != http.StatusFound {
			t.Fatalf("expected 302 redirect to /apidocs/login, got %d err=%v", respUI.StatusCode, err)
		}
		respJSON, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/docs/openapi.json", nil))
		if err != nil || respJSON.StatusCode != http.StatusUnauthorized {
			t.Fatalf("expected 401 for unauthenticated openapi.json, got %d err=%v", respJSON.StatusCode, err)
		}

		// Valid Superuser JWT WITHOUT X-Docs-Key must still fail 401
		superJWT, _ := core.CreateAccessJWT("5f8c0c8b3b9b5c002f3e93e5", "Admin", 1, secret, 60)
		reqNoKey := httptest.NewRequest(http.MethodGet, "/api/docs/openapi.json", nil)
		reqNoKey.Header.Set("Authorization", "Bearer "+superJWT)
		respNoKey, _ := app.Test(reqNoKey)
		if respNoKey.StatusCode != http.StatusUnauthorized {
			t.Fatalf("expected 401 when X-Docs-Key missing, got %d", respNoKey.StatusCode)
		}

		// Non-superuser (role=3) even WITH X-Docs-Key must fail 403
		userJWT, _ := core.CreateAccessJWT("5f8c0c8b3b9b5c002f3e93e5", "Magang", 3, secret, 60)
		reqRole3 := httptest.NewRequest(http.MethodGet, "/api/docs/openapi.json", nil)
		reqRole3.Header.Set("Authorization", "Bearer "+userJWT)
		reqRole3.Header.Set("X-Docs-Key", "env-docs-key-2026")
		respRole3, _ := app.Test(reqRole3)
		if respRole3.StatusCode != http.StatusForbidden {
			t.Fatalf("expected 403 for non-superuser accessing docs, got %d", respRole3.StatusCode)
		}

		// CSRF: cross-site Origin rejected 403
		reqCrossOrigin := httptest.NewRequest(http.MethodPost, "/api/auth/sign-in", strings.NewReader("{}"))
		reqCrossOrigin.Header.Set("Origin", "https://evil.example")
		respCross, _ := app.Test(reqCrossOrigin)
		if respCross.StatusCode != http.StatusForbidden {
			t.Fatalf("expected 403 for disallowed Origin, got %d", respCross.StatusCode)
		}

		// CSRF: Sec-Fetch-Site: cross-site rejected 403
		reqFetch := httptest.NewRequest(http.MethodPost, "/api/auth/sign-in", strings.NewReader("{}"))
		reqFetch.Header.Set("Sec-Fetch-Site", "cross-site")
		respFetch, _ := app.Test(reqFetch)
		if respFetch.StatusCode != http.StatusForbidden {
			t.Fatalf("expected 403 for Sec-Fetch-Site: cross-site, got %d", respFetch.StatusCode)
		}

		// CSRF: cookie-authenticated mutation without X-CSRF-Token rejected 403
		reqCookieMut := httptest.NewRequest(http.MethodPost, "/apidocs/logout", nil)
		reqCookieMut.AddCookie(&http.Cookie{Name: "csrf_token", Value: core.CreateCSRFToken(secret)})
		respCookieMut, _ := app.Test(reqCookieMut)
		if respCookieMut.StatusCode != http.StatusForbidden {
			t.Fatalf("expected 403 when X-CSRF-Token missing on docs mutation, got %d", respCookieMut.StatusCode)
		}

		// CSRF: valid double-submit HMAC token passes CSRFGuard
		validCSRF := core.CreateCSRFToken(secret)
		reqValidLogout := httptest.NewRequest(http.MethodPost, "/apidocs/logout", nil)
		reqValidLogout.AddCookie(&http.Cookie{Name: "csrf_token", Value: validCSRF})
		reqValidLogout.Header.Set("X-CSRF-Token", validCSRF)
		respValidLogout, _ := app.Test(reqValidLogout)
		if respValidLogout.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 for valid double-submit CSRF on /apidocs/logout, got %d", respValidLogout.StatusCode)
		}

		for _, tc := range []struct {
			method string
			path   string
		}{
			{http.MethodGet, "/api/dashboard"},
			{http.MethodGet, "/api/auth/me"},
			{http.MethodGet, "/api/riwayat-kehadiran"},
			{http.MethodGet, "/api/tasks"},
			{http.MethodPost, "/api/tasks/advance"},
			{http.MethodGet, "/api/notifications"},
			{http.MethodPost, "/api/notifications"},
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
