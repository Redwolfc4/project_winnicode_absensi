package migrations_test

import (
	"strings"
	"testing"

	"absensiku/migrations"
)

func TestTableSpecsAndIdempotency(t *testing.T) {
	expectedTables := []string{
		"departments",
		"roles",
		"permissions",
		"users",
		"role_permissions",
		"user_permissions",
		"absen_magang",
		"tasks",
		"faq",
		"password_resets",
		"sessions",
		"notifications",
		"activity_logs",
		"user_faces",
	}

	t.Run("Positive/AllTablesPresentInDependencyOrderAndIdempotent", func(t *testing.T) {
		specs := migrations.TableSpecs()
		if len(specs) != len(expectedTables) {
			t.Fatalf("expected %d table specs, got %d", len(expectedTables), len(specs))
		}
		for i, wantName := range expectedTables {
			spec := specs[i]
			if spec.Name != wantName {
				t.Fatalf("index %d: expected table %q, got %q", i, wantName, spec.Name)
			}
			if len(spec.Queries) == 0 {
				t.Fatalf("table %q has no DDL queries", spec.Name)
			}
			joined := strings.Join(spec.Queries, "\n")
			if !strings.Contains(joined, "CREATE TABLE IF NOT EXISTS "+wantName) {
				t.Fatalf("table %q DDL must use CREATE TABLE IF NOT EXISTS", wantName)
			}
			for _, line := range strings.Split(joined, "\n") {
				trimmed := strings.TrimSpace(line)
				if strings.HasPrefix(trimmed, "CREATE INDEX ") && !strings.HasPrefix(trimmed, "CREATE INDEX IF NOT EXISTS ") {
					t.Fatalf("table %q index DDL must use IF NOT EXISTS: %s", wantName, trimmed)
				}
				if strings.HasPrefix(trimmed, "ALTER TABLE ") && strings.Contains(trimmed, "ADD COLUMN ") && !strings.Contains(trimmed, "ADD COLUMN IF NOT EXISTS ") {
					t.Fatalf("table %q ALTER DDL must use ADD COLUMN IF NOT EXISTS: %s", wantName, trimmed)
				}
			}
		}

		all := migrations.All()
		if len(all) != 5 || all[0].ID != "0001_init" || all[1].ID != "0002_attendance_tanggal_iso" || all[2].ID != "0003_activity_logs" || all[3].ID != "0004_user_faces" || all[4].ID != "0005_user_nip_and_location_name" {
			t.Fatalf("unexpected registered migrations: %+v", all)
		}
	})

	t.Run("Negative/NoUnsafeDropOrDestructiveDDL", func(t *testing.T) {
		for _, spec := range migrations.TableSpecs() {
			upper := strings.ToUpper(strings.Join(spec.Queries, "\n"))
			if strings.Contains(upper, "DROP TABLE") || strings.Contains(upper, "TRUNCATE ") {
				t.Fatalf("table %q spec must not contain destructive DDL", spec.Name)
			}
		}
	})
}
