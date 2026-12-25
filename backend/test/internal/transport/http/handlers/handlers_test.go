package handlers_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/transport/http/handlers"
)

func TestCheckedLinkAndSafeSegment(t *testing.T) {
	t.Run("Positive/ValidLinksAndSegments", func(t *testing.T) {
		if got, err := handlers.CheckedLink("  ", "label.attachment"); err != nil || got != "" {
			t.Fatalf("empty link failed: %q %v", got, err)
		}
		if _, err := handlers.CheckedLink("https://contoh.id/a", "label.attachment"); err != nil {
			t.Fatalf("https link rejected: %v", err)
		}
		if _, err := handlers.CheckedLink("http://contoh.id/a", "label.attachment"); err != nil {
			t.Fatalf("http link rejected: %v", err)
		}
		if _, err := handlers.CheckedLink("/api/uploads/document/abc/def.pdf", "label.attachment"); err != nil {
			t.Fatalf("internal upload link rejected: %v", err)
		}

		if !handlers.SafeSegment("675d12ab34cd56ef78901234") || !handlers.SafeSegment("0b9a-4c.pdf") {
			t.Fatal("valid path segment rejected")
		}
	})

	t.Run("Negative/UnsafeLinksAndPathTraversal", func(t *testing.T) {
		tooLong := "https://contoh.id/" + strings.Repeat("a", 500)
		for _, bad := range []string{"javascript:alert(1)", "data:text/html;base64,AAA", "//evil.example/x", "https://contoh.id/\nx", tooLong} {
			if _, err := handlers.CheckedLink(bad, "label.attachment"); err == nil {
				t.Fatalf("bad link %q must be rejected", bad)
			}
		}

		for _, bad := range []string{"..", ".hidden", "a/b", "", "a%2fb", strings.Repeat("a", 65)} {
			if handlers.SafeSegment(bad) {
				t.Fatalf("unsafe segment %q accepted", bad)
			}
		}
	})
}

func TestFiberErrorContract(t *testing.T) {
	app := fiber.New(fiber.Config{ErrorHandler: apperror.FiberErrorHandler})
	app.Get("/bad", func(c *fiber.Ctx) error {
		return apperror.BadRequestKey("auth.email_required")
	})
	app.Get("/unauth", func(c *fiber.Ctx) error {
		return apperror.UnauthorizedKey("common.logged_out")
	})
	app.Get("/forbid", func(c *fiber.Ctx) error {
		return apperror.ForbiddenKey("common.forbidden")
	})

	decode := func(resp *http.Response) map[string]any {
		t.Helper()
		var body map[string]any
		if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
			t.Fatalf("decode json failed: %v", err)
		}
		return body
	}

	t.Run("Positive/LocalizedErrorContracts", func(t *testing.T) {
		// Default (id)
		respID, err := app.Test(httptest.NewRequest(http.MethodGet, "/bad", nil))
		if err != nil || respID.StatusCode != http.StatusBadRequest {
			t.Fatalf("expected 400, got %v err=%v", respID.StatusCode, err)
		}
		bodyID := decode(respID)
		if bodyID["result"] != "error" || bodyID["msg"] != "Email tidak boleh kosong" {
			t.Fatalf("unexpected default bad request json: %+v", bodyID)
		}

		// English via X-Lang
		reqEN := httptest.NewRequest(http.MethodGet, "/bad", nil)
		reqEN.Header.Set("X-Lang", "en")
		respEN, err := app.Test(reqEN)
		if err != nil || respEN.StatusCode != http.StatusBadRequest {
			t.Fatalf("expected 400, got %v err=%v", respEN.StatusCode, err)
		}
		if bodyEN := decode(respEN); bodyEN["msg"] != "Email cannot be empty" {
			t.Fatalf("unexpected en json: %+v", bodyEN)
		}

		// Chinese via X-Lang: china
		reqZH := httptest.NewRequest(http.MethodGet, "/forbid", nil)
		reqZH.Header.Set("X-Lang", "china")
		respZH, err := app.Test(reqZH)
		if err != nil || respZH.StatusCode != http.StatusForbidden {
			t.Fatalf("expected 403, got %v err=%v", respZH.StatusCode, err)
		}
		if bodyZH := decode(respZH); bodyZH["msg"] != "您没有访问权限" {
			t.Fatalf("unexpected zh json: %+v", bodyZH)
		}
	})

	t.Run("Negative/UnauthorizedRedirectAndProductionRedaction", func(t *testing.T) {
		respUnauth, err := app.Test(httptest.NewRequest(http.MethodGet, "/unauth", nil))
		if err != nil || respUnauth.StatusCode != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %v err=%v", respUnauth.StatusCode, err)
		}
		bodyUnauth := decode(respUnauth)
		if bodyUnauth["result"] != "error" || bodyUnauth["redirect"] != "/sign-in" {
			t.Fatalf("unexpected unauthorized json: %+v", bodyUnauth)
		}

		if got := apperror.RedactInternal("secret db stacktrace", true, "en"); got != "An internal error occurred" {
			t.Fatalf("expected redacted production error in en, got %q", got)
		}
		if got := apperror.RedactInternal("secret db stacktrace", false, "en"); got != "secret db stacktrace" {
			t.Fatalf("expected raw non-production error, got %q", got)
		}
	})
}
