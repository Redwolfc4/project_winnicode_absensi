package router

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"absensiku/internal/config"
	httptransport "absensiku/internal/transport/http"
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
	app := NewApp(state)

	// Public time endpoint must NOT be blocked by /api group middleware.
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/waktu-jakarta", nil))
	if err != nil {
		t.Fatalf("waktu-jakarta err: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 for /api/waktu-jakarta, got %d", resp.StatusCode)
	}

	// Public OpenAPI docs must NOT require auth in development.
	respDocs, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/docs/openapi.json", nil))
	if err != nil {
		t.Fatalf("openapi err: %v", err)
	}
	if respDocs.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 for /api/docs/openapi.json, got %d", respDocs.StatusCode)
	}

	// Protected endpoint without cookie/bearer must return 401.
	respDash, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/dashboard", nil))
	if err != nil {
		t.Fatalf("dashboard err: %v", err)
	}
	if respDash.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated /api/dashboard, got %d", respDash.StatusCode)
	}

	// Public sign-in route must reach handler (400 on empty body, not 401 from auth middleware).
	reqLogin := httptest.NewRequest(http.MethodPost, "/api/auth/sign-in", strings.NewReader("{invalid"))
	reqLogin.Header.Set("Content-Type", "application/json")
	respLogin, err := app.Test(reqLogin)
	if err != nil {
		t.Fatalf("sign-in err: %v", err)
	}
	if respLogin.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 from sign-in handler, got %d", respLogin.StatusCode)
	}
}

