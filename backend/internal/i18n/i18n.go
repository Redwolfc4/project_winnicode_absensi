package i18n

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"path/filepath"
	"strings"
)

//go:embed locales/*.json
var localeFS embed.FS

const DefaultLocale = "id"

// KeyArg marks a formatting argument that is itself a translation key and
// should be resolved in the target locale before formatting.
type KeyArg string

type ctxKey struct{}

var catalogs = mustLoadCatalogs()

func mustLoadCatalogs() map[string]map[string]string {
	loaded := make(map[string]map[string]string)
	entries, err := fs.ReadDir(localeFS, "locales")
	if err != nil {
		panic(fmt.Sprintf("failed to read i18n locales dir: %v", err))
	}
	for _, entry := range entries {
		if entry.IsDir() || filepath.Ext(entry.Name()) != ".json" {
			continue
		}
		lang := strings.TrimSuffix(entry.Name(), ".json")
		raw, err := fs.ReadFile(localeFS, "locales/"+entry.Name())
		if err != nil {
			panic(fmt.Sprintf("failed to read locale %s: %v", entry.Name(), err))
		}
		var dict map[string]string
		if err := json.Unmarshal(raw, &dict); err != nil {
			panic(fmt.Sprintf("failed to parse locale %s: %v", entry.Name(), err))
		}
		loaded[lang] = dict
	}
	if _, ok := loaded[DefaultLocale]; !ok {
		panic("missing default locale id.json")
	}
	return loaded
}

// NormalizeLocale maps language codes and aliases (e.g. "china", "cn", "zh-CN")
// to a supported catalog key ("id", "en", "zh"), defaulting to DefaultLocale.
func NormalizeLocale(raw string) string {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" {
		return DefaultLocale
	}
	for _, part := range strings.Split(cleaned, ",") {
		tag := strings.TrimSpace(strings.SplitN(part, ";", 2)[0])
		if tag == "" {
			continue
		}
		switch tag {
		case "id", "id-id", "in", "ind", "indonesia", "indonesian":
			return "id"
		case "en", "en-us", "en-gb", "eng", "english":
			return "en"
		case "zh", "zh-cn", "zh-hans", "zh-tw", "zh-hant", "cn", "china", "chinese":
			return "zh"
		}
		base := strings.SplitN(tag, "-", 2)[0]
		base = strings.SplitN(base, "_", 2)[0]
		if _, ok := catalogs[base]; ok {
			return base
		}
	}
	return DefaultLocale
}

// WithLocale attaches a normalized locale to ctx.
func WithLocale(ctx context.Context, lang string) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, ctxKey{}, NormalizeLocale(lang))
}

// FromContext extracts the active locale from ctx, defaulting to "id".
func FromContext(ctx context.Context) string {
	if ctx == nil {
		return DefaultLocale
	}
	if lang, ok := ctx.Value(ctxKey{}).(string); ok && lang != "" {
		return NormalizeLocale(lang)
	}
	return DefaultLocale
}

// T translates key using the locale in ctx.
func T(ctx context.Context, key string, args ...any) string {
	return TLang(FromContext(ctx), key, args...)
}

// TLang translates key using lang (falling back to DefaultLocale, then key).
func TLang(lang, key string, args ...any) string {
	norm := NormalizeLocale(lang)
	tmpl, ok := catalogs[norm][key]
	if !ok {
		tmpl, ok = catalogs[DefaultLocale][key]
		if !ok {
			tmpl = key
		}
	}
	if len(args) == 0 {
		return tmpl
	}
	resolved := make([]any, len(args))
	for i, arg := range args {
		if ka, isKey := arg.(KeyArg); isKey {
			resolved[i] = TLang(norm, string(ka))
		} else {
			resolved[i] = arg
		}
	}
	return fmt.Sprintf(tmpl, resolved...)
}

// ResolveRequestLocale picks the normalized locale using priority:
// explicit query parameter -> X-Lang header -> Accept-Language header -> DefaultLocale.
func ResolveRequestLocale(queryLang, headerXLang, acceptLang string) string {
	for _, candidate := range []string{queryLang, headerXLang, acceptLang} {
		if strings.TrimSpace(candidate) != "" {
			return NormalizeLocale(candidate)
		}
	}
	return DefaultLocale
}

// Catalog returns a copy of the registered translation map for lang.
func Catalog(lang string) map[string]string {
	norm := NormalizeLocale(lang)
	src := catalogs[norm]
	out := make(map[string]string, len(src))
	for k, v := range src {
		out[k] = v
	}
	return out
}

// Keys returns all registered keys for a locale (primarily for testing).
func Keys(lang string) []string {
	norm := NormalizeLocale(lang)
	dict := catalogs[norm]
	out := make([]string, 0, len(dict))
	for k := range dict {
		out = append(out, k)
	}
	return out
}
