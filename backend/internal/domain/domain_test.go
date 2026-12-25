package domain

import (
	"strings"
	"testing"
)

func setFromSlice(items ...string) map[string]struct{} {
	m := make(map[string]struct{}, len(items))
	for _, it := range items {
		m[it] = struct{}{}
	}
	return m
}

func TestRbacResolveAndCatalog(t *testing.T) {
	r := ResolvePermissions(setFromSlice("absensi.read", "absensi.write"), setFromSlice(), setFromSlice("absensi.write"))
	if len(r.Effective) != 1 || r.Effective[0] != "absensi.read" {
		t.Fatalf("unexpected effective: %v", r.Effective)
	}

	r2 := ResolvePermissions(setFromSlice("absensi.read"), setFromSlice("users.read"), setFromSlice())
	if len(r2.Effective) != 2 {
		t.Fatalf("expected grant to add permission: %v", r2.Effective)
	}

	r3 := ResolvePermissions(setFromSlice(), setFromSlice("tasks.manage"), setFromSlice("tasks.manage"))
	for _, k := range r3.Effective {
		if k == "tasks.manage" {
			t.Fatal("revoke must override grant")
		}
	}

	seen := map[string]bool{}
	for _, p := range Catalog {
		if seen[p.Key] {
			t.Fatalf("duplicate catalog key: %s", p.Key)
		}
		seen[p.Key] = true
	}
	if len(SuperuserRoleKeys()) != len(Catalog) {
		t.Fatal("superuser must have all catalog permissions")
	}
}

func TestProfileValidation(t *testing.T) {
	setField := func(field, raw string) (ProfileFields, error) {
		var f ProfileFields
		err := f.Set(field, raw)
		return f, err
	}

	f, err := setField("nama", "  Budi Santoso ")
	if err != nil || f.Nama == nil || *f.Nama != "Budi Santoso" {
		t.Fatalf("expected trimmed name, got %+v err=%v", f.Nama, err)
	}
	if _, err := setField("nama", "   "); err == nil {
		t.Fatal("blank name must fail")
	}
	if _, err := setField("nama", strings.Repeat("é", ProfileNameMax)); err != nil {
		t.Fatalf("rune-length check failed: %v", err)
	}
	if _, err := setField("nama", strings.Repeat("a", ProfileNameMax+1)); err == nil {
		t.Fatal("oversized name must fail")
	}
	if _, err := setField("nama", "<script>alert(1)</script>"); err == nil {
		t.Fatal("markup must be rejected")
	}
	if _, err := setField("alamat", "Jl. Mawar 1\nRT 02"); err != nil {
		t.Fatalf("newline in address must be allowed: %v", err)
	}
	if _, err := setField("nik", "3201010101010001"); err != nil {
		t.Fatalf("valid nik rejected: %v", err)
	}
	if _, err := setField("nik", "12345"); err == nil {
		t.Fatal("short nik must fail")
	}
	if _, err := setField("no_hp", "081234567890"); err != nil {
		t.Fatalf("valid phone rejected: %v", err)
	}
	if _, err := setField("no_hp", "+6281234567"); err == nil {
		t.Fatal("non-digit phone must fail")
	}
	if _, err := setField("photo_profile", "avatars/other/x.png"); err == nil {
		t.Fatal("unknown field must fail")
	}
}

func TestPagingNormalization(t *testing.T) {
	q := ParsePageQuery(map[string]string{"page": "0", "per_page": "999"}, nil)
	if q.Page != 1 || q.PerPage != 10 {
		t.Fatalf("expected defaults, got page=%d per_page=%d", q.Page, q.PerPage)
	}
	q = ParsePageQuery(map[string]string{"page": "3", "per_page": "25", "jobs": "Magang", "evil": "x", "sort_dir": "DESC"}, []string{"jobs"})
	if q.Page != 3 || q.PerPage != 25 || q.Offset() != 50 || !q.Desc || len(q.Filters) != 1 || q.Filters["jobs"] != "Magang" {
		t.Fatalf("unexpected query: %+v", q)
	}
}

