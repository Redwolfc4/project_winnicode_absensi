package i18n_test

import (
	"context"
	"strings"
	"testing"

	"absensiku/internal/i18n"
)

func TestNormalizeLocale(t *testing.T) {
	t.Run("Positive/SupportedLocalesAndAliases", func(t *testing.T) {
		cases := []struct {
			raw  string
			want string
		}{
			{"id", "id"},
			{"id-ID,id;q=0.9,en;q=0.8", "id"},
			{"en", "en"},
			{"en-US,en;q=0.9", "en"},
			{"zh", "zh"},
			{"zh-CN", "zh"},
			{"china", "zh"},
			{"China", "zh"},
			{"cn", "zh"},
		}
		for _, tc := range cases {
			if got := i18n.NormalizeLocale(tc.raw); got != tc.want {
				t.Fatalf("NormalizeLocale(%q): got %q, want %q", tc.raw, got, tc.want)
			}
		}

		if got := i18n.ResolveRequestLocale("china", "en", "id"); got != "zh" {
			t.Fatalf("expected query param priority -> zh, got %q", got)
		}
		if got := i18n.ResolveRequestLocale("", "en", "zh-CN"); got != "en" {
			t.Fatalf("expected X-Lang priority -> en, got %q", got)
		}
		if got := i18n.ResolveRequestLocale("", "", "zh-CN,zh;q=0.9"); got != "zh" {
			t.Fatalf("expected Accept-Language fallback -> zh, got %q", got)
		}
	})

	t.Run("Negative/UnknownOrEmptyFallbackToDefault", func(t *testing.T) {
		for _, bad := range []string{"", "   ", "fr-FR", "jp", "unknown-locale"} {
			if got := i18n.NormalizeLocale(bad); got != i18n.DefaultLocale {
				t.Fatalf("NormalizeLocale(%q): expected default %q, got %q", bad, i18n.DefaultLocale, got)
			}
		}
		if got := i18n.ResolveRequestLocale("", "", "fr-FR"); got != "id" {
			t.Fatalf("expected unsupported header to fall back to id, got %q", got)
		}
	})
}

func TestLocaleCatalogParity(t *testing.T) {
	t.Run("Positive/AllLocalesAlignedWithDefault", func(t *testing.T) {
		idDict := i18n.Catalog("id")
		if len(idDict) == 0 {
			t.Fatal("id catalog is empty")
		}
		for _, lang := range []string{"en", "zh"} {
			dict := i18n.Catalog(lang)
			if len(dict) == 0 {
				t.Fatalf("%s catalog is empty", lang)
			}
			for key, val := range idDict {
				translated, ok := dict[key]
				if !ok {
					t.Errorf("locale %s missing key %q", lang, key)
					continue
				}
				if strings.TrimSpace(translated) == "" {
					t.Errorf("locale %s has empty translation for key %q (id=%q)", lang, key, val)
				}
				if strings.Count(val, "%") != strings.Count(translated, "%") {
					t.Errorf("locale %s key %q format specifier mismatch: id=%q vs %s=%q", lang, key, val, lang, translated)
				}
			}
			for key := range dict {
				if _, ok := idDict[key]; !ok {
					t.Errorf("locale %s has extra key %q missing from id", lang, key)
				}
			}
		}
	})

	t.Run("Negative/MissingKeyAndNilContext", func(t *testing.T) {
		if got := i18n.TLang("en", "nonexistent.translation.key"); got != "nonexistent.translation.key" {
			t.Fatalf("expected raw key fallback, got %q", got)
		}
		// Ensure nil context never panics and resolves via DefaultLocale ("id").
		var nilCtx context.Context
		if got := i18n.FromContext(nilCtx); got != "id" {
			t.Fatalf("expected id from nil context, got %q", got)
		}
	})
}

func TestTranslateAndKeyArg(t *testing.T) {
	t.Run("Positive/LocalizedKeyAndNestedArg", func(t *testing.T) {
		ctxZH := i18n.WithLocale(context.Background(), "china")
		if got := i18n.T(ctxZH, "validation.field_required", i18n.KeyArg("label.name")); got != "姓名 不能为空" {
			t.Fatalf("unexpected zh translation: %q", got)
		}
		ctxEN := i18n.WithLocale(context.Background(), "en")
		if got := i18n.T(ctxEN, "validation.field_required", i18n.KeyArg("label.name")); got != "Name is required" {
			t.Fatalf("unexpected en translation: %q", got)
		}
		if got := i18n.T(context.Background(), "validation.field_required", i18n.KeyArg("label.name")); got != "Nama wajib diisi" {
			t.Fatalf("unexpected default translation: %q", got)
		}
	})

	t.Run("Negative/UnsupportedLocaleUsesIndonesian", func(t *testing.T) {
		if got := i18n.TLang("de-DE", "validation.field_required", i18n.KeyArg("label.name")); got != "Nama wajib diisi" {
			t.Fatalf("expected fallback to id translation, got %q", got)
		}
	})
}
