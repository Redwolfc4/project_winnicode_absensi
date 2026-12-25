package domain_test

import (
	"errors"
	"strings"
	"testing"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
)

func setFromSlice(items ...string) map[string]struct{} {
	m := make(map[string]struct{}, len(items))
	for _, it := range items {
		m[it] = struct{}{}
	}
	return m
}

func TestRbacResolveAndCatalog(t *testing.T) {
	t.Run("Positive/GrantsAndCatalogIntegrity", func(t *testing.T) {
		r := domain.ResolvePermissions(setFromSlice("absensi.read"), setFromSlice("users.read"), setFromSlice())
		if len(r.Effective) != 2 {
			t.Fatalf("expected grant to add permission: %v", r.Effective)
		}

		seen := map[string]bool{}
		for _, p := range domain.Catalog {
			if seen[p.Key] {
				t.Fatalf("duplicate catalog key: %s", p.Key)
			}
			seen[p.Key] = true
		}
		if len(domain.SuperuserRoleKeys()) != len(domain.Catalog) {
			t.Fatal("superuser must have all catalog permissions")
		}
		adminOnly := map[string]bool{}
		for _, p := range domain.Catalog {
			if p.AdminOnly {
				adminOnly[p.Key] = true
			}
		}
		for _, k := range domain.DefaultRoleKeys() {
			if adminOnly[k] {
				t.Fatalf("non-admin DefaultRoleKeys must not include admin permission %q", k)
			}
		}
	})

	t.Run("Negative/RevokeOverridesRoleAndGrant", func(t *testing.T) {
		r := domain.ResolvePermissions(setFromSlice("absensi.read", "absensi.write"), setFromSlice(), setFromSlice("absensi.write"))
		if len(r.Effective) != 1 || r.Effective[0] != "absensi.read" {
			t.Fatalf("unexpected effective after role revoke: %v", r.Effective)
		}

		r2 := domain.ResolvePermissions(setFromSlice(), setFromSlice("tasks.manage"), setFromSlice("tasks.manage"))
		for _, k := range r2.Effective {
			if k == "tasks.manage" {
				t.Fatal("revoke must override grant")
			}
		}

		rEmpty := domain.ResolvePermissions(nil, nil, setFromSlice("tasks.manage"))
		if len(rEmpty.Effective) != 0 {
			t.Fatalf("expected empty effective permissions, got %v", rEmpty.Effective)
		}
	})
}

func TestProfileValidation(t *testing.T) {
	setField := func(field, raw string) (domain.ProfileFields, error) {
		var f domain.ProfileFields
		err := f.Set(field, raw)
		return f, err
	}

	t.Run("Positive/ValidFields", func(t *testing.T) {
		f, err := setField("nama", "  Budi Santoso ")
		if err != nil || f.Nama == nil || *f.Nama != "Budi Santoso" {
			t.Fatalf("expected trimmed name, got %+v err=%v", f.Nama, err)
		}
		if _, err := setField("nama", strings.Repeat("é", domain.ProfileNameMax)); err != nil {
			t.Fatalf("rune-length check failed: %v", err)
		}
		if _, err := setField("alamat", "Jl. Mawar 1\nRT 02"); err != nil {
			t.Fatalf("newline in address must be allowed: %v", err)
		}
		if _, err := setField("alamat", ""); err != nil {
			t.Fatalf("optional address blank must be allowed: %v", err)
		}
		if _, err := setField("nik", "3201010101010001"); err != nil {
			t.Fatalf("valid nik rejected: %v", err)
		}
		if _, err := setField("no_hp", "081234567890"); err != nil {
			t.Fatalf("valid phone rejected: %v", err)
		}
	})

	t.Run("Negative/InvalidOrUnsafeFields", func(t *testing.T) {
		badCases := []struct {
			name   string
			field  string
			raw    string
			wantEN string
		}{
			{"BlankName", "nama", "   ", "Name is required"},
			{"OversizedName", "nama", strings.Repeat("a", domain.ProfileNameMax+1), "Name must be at most 100 characters"},
			{"MarkupInjection", "nama", "<script>alert(1)</script>", "Name contains disallowed characters"},
			{"ControlChar", "alamat", "Jl. Mawar\x00", "Address contains disallowed characters"},
			{"ShortNIK", "nik", "12345", "National ID (NIK) must be 16 digits"},
			{"AlphaNIK", "nik", "320101010101000A", "National ID (NIK) must be 16 digits"},
			{"NonDigitPhone", "no_hp", "+6281234567", "Phone number must be 8-15 digits"},
			{"ShortPhone", "no_hp", "08123", "Phone number must be 8-15 digits"},
			{"UnknownField", "photo_profile", "avatars/other/x.png", "Unknown field: photo_profile"},
		}
		for _, tc := range badCases {
			t.Run(tc.name, func(t *testing.T) {
				_, err := setField(tc.field, tc.raw)
				var appErr *apperror.AppError
				if !errors.As(err, &appErr) || appErr.Kind != apperror.KindBadRequest {
					t.Fatalf("expected BadRequest AppError, got %v", err)
				}
				if got := appErr.LocalizedMessage("en"); got != tc.wantEN {
					t.Fatalf("expected en=%q, got %q", tc.wantEN, got)
				}
			})
		}
	})
}

func TestPagingNormalization(t *testing.T) {
	t.Run("Positive/ValidQueryAndWhitelistedFilters", func(t *testing.T) {
		q := domain.ParsePageQuery(map[string]string{
			"page":     "3",
			"per_page": "25",
			"jobs":     "Magang",
			"sort_dir": "DESC",
		}, []string{"jobs"})
		if q.Page != 3 || q.PerPage != 25 || q.Offset() != 50 || !q.Desc || len(q.Filters) != 1 || q.Filters["jobs"] != "Magang" {
			t.Fatalf("unexpected query: %+v", q)
		}
	})

	t.Run("Negative/OutOfBoundsAndDisallowedFilters", func(t *testing.T) {
		q := domain.ParsePageQuery(map[string]string{
			"page":     "0",
			"per_page": "999",
			"evil":     "DROP TABLE users",
			"sort_dir": "invalid",
		}, []string{"jobs"})
		if q.Page != 1 || q.PerPage != 10 {
			t.Fatalf("expected defaults, got page=%d per_page=%d", q.Page, q.PerPage)
		}
		if _, leaked := q.Filters["evil"]; leaked {
			t.Fatal("non-whitelisted filter key must be dropped")
		}
		if q.Desc {
			t.Fatal("invalid sort_dir must not enable DESC")
		}
	})
}
