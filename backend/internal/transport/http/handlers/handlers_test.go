package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
)

func TestCheckedLinkAndSafeSegment(t *testing.T) {
	if got, err := CheckedLink("  ", "x"); err != nil || got != "" {
		t.Fatalf("empty link failed: %q %v", got, err)
	}
	if _, err := CheckedLink("https://contoh.id/a", "x"); err != nil {
		t.Fatalf("https link rejected: %v", err)
	}
	if _, err := CheckedLink("/api/uploads/document/abc/def.pdf", "x"); err != nil {
		t.Fatalf("internal upload link rejected: %v", err)
	}
	for _, bad := range []string{"javascript:alert(1)", "data:text/html;base64,AAA", "//evil.example/x"} {
		if _, err := CheckedLink(bad, "x"); err == nil {
			t.Fatalf("bad link %q must be rejected", bad)
		}
	}

	if !SafeSegment("675d12ab34cd56ef78901234") || !SafeSegment("0b9a-4c.pdf") {
		t.Fatal("valid path segment rejected")
	}
	for _, bad := range []string{"..", "a/b", "", "a%2fb"} {
		if SafeSegment(bad) {
			t.Fatalf("unsafe segment %q accepted", bad)
		}
	}
}

func TestFiberErrorContract(t *testing.T) {
	app := fiber.New(fiber.Config{ErrorHandler: apperror.FiberErrorHandler})
	app.Get("/bad", func(c *fiber.Ctx) error {
		return apperror.BadRequest("Email tidak boleh kosong")
	})
	app.Get("/unauth", func(c *fiber.Ctx) error {
		return apperror.Unauthorized("Anda telah logout")
	})

	resp1, err := app.Test(httptest.NewRequest(http.MethodGet, "/bad", nil))
	if err != nil || resp1.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400, got %v err=%v", resp1.StatusCode, err)
	}
	var body1 map[string]any
	_ = json.NewDecoder(resp1.Body).Decode(&body1)
	if body1["result"] != "error" || body1["msg"] != "Email tidak boleh kosong" {
		t.Fatalf("unexpected bad request json: %+v", body1)
	}

	resp2, err := app.Test(httptest.NewRequest(http.MethodGet, "/unauth", nil))
	if err != nil || resp2.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %v err=%v", resp2.StatusCode, err)
	}
	var body2 map[string]any
	_ = json.NewDecoder(resp2.Body).Decode(&body2)
	if body2["result"] != "error" || body2["redirect"] != "/sign-in" {
		t.Fatalf("unexpected unauthorized json: %+v", body2)
	}
}

