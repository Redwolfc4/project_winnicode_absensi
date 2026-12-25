package service_test

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
	"absensiku/internal/core"
	"absensiku/internal/service"
)

func TestCSVCellAndMaskTail(t *testing.T) {
	t.Run("Positive/PlainAndCommaQuotingAndMask", func(t *testing.T) {
		if got := service.CSVCell("Budi Santoso"); got != "Budi Santoso" {
			t.Fatalf("unexpected plain cell: %q", got)
		}
		if got := service.CSVCell("Budi, S.Kom"); got != `"Budi, S.Kom"` {
			t.Fatalf("unexpected csv comma quote: %s", got)
		}
		if got := service.MaskTail("3271012345678901"); got != "************8901" {
			t.Fatalf("unexpected mask tail: %s", got)
		}
	})

	t.Run("Negative/FormulaInjectionAndShortMask", func(t *testing.T) {
		for _, dangerous := range []string{`=HYPERLINK("x")`, `+cmd|' /C calc'!A0`, `-1+1`, `@SUM(1+1)`} {
			got := service.CSVCell(dangerous)
			if !strings.HasPrefix(got, `"'`) {
				t.Fatalf("formula %q was not neutralized: %q", dangerous, got)
			}
		}
		if got := service.MaskTail("12"); got != "**" {
			t.Fatalf("expected short value fully masked without panic, got %q", got)
		}
		if got := service.MaskTail(""); got != "" {
			t.Fatalf("expected empty value masked cleanly, got %q", got)
		}
	})
}

func TestExportCSVAndXLSX(t *testing.T) {
	t.Run("Positive/RenderCSVAndXLSXAndValidIDs", func(t *testing.T) {
		table := service.ExportTable{
			Headers: []string{"No", "Nama"},
			Rows:    [][]string{{"1", "Budi, S.Kom"}},
		}
		csvBytes := service.RenderCSV(table)
		if !bytes.HasPrefix(csvBytes, []byte{0xEF, 0xBB, 0xBF}) {
			t.Fatal("CSV must start with UTF-8 BOM")
		}
		if !strings.Contains(string(csvBytes), `"Budi, S.Kom"`) {
			t.Fatal("CSV must quote comma-containing cells")
		}
		xlsxBytes, err := service.RenderXLSX(table)
		if err != nil {
			t.Fatalf("RenderXLSX: %v", err)
		}
		if len(xlsxBytes) < 4 || !bytes.Equal(xlsxBytes[:4], []byte("PK\x03\x04")) {
			t.Fatal("XLSX output must be a zip workbook")
		}

		id1 := core.NewObjectIDHex()
		id2 := core.NewObjectIDHex()
		ids, err := service.ParseExportIDs(id1 + "," + id2 + "," + id1)
		if err != nil || len(ids) != 2 {
			t.Fatalf("expected 2 deduplicated IDs, got %v err=%v", ids, err)
		}
	})

	t.Run("Negative/InvalidOrOversizedExportAndBulkIDs", func(t *testing.T) {
		if _, err := service.ParseExportIDs("not-an-object-id"); err == nil {
			t.Fatal("expected invalid export ID to fail")
		}
		if _, err := service.ParseBulkIDs([]string{"bad-id"}); err == nil {
			t.Fatal("expected invalid bulk ID to fail")
		}
		tooMany := make([]string, service.BulkDeleteMax+1)
		for i := range tooMany {
			tooMany[i] = core.NewObjectIDHex()
		}
		_, err := service.ParseBulkIDs(tooMany)
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.Kind != apperror.KindBadRequest {
			t.Fatalf("expected BadRequest AppError for bulk limit, got %v", err)
		}
	})
}

func TestLanguageCanonicalization(t *testing.T) {
	t.Run("Positive/MultilingualEnums", func(t *testing.T) {
		if got := service.CanonicalJob("intern"); got != "Magang" {
			t.Fatalf("expected Magang, got %q", got)
		}
		if got := service.CanonicalJob("员工"); got != "Karyawan" {
			t.Fatalf("expected Karyawan, got %q", got)
		}
		if got := service.CanonicalAttendanceAction("check-out"); got != "Keluar" {
			t.Fatalf("expected Keluar, got %q", got)
		}
		if code, ok := service.AttendanceStatusCode("迟到"); !ok || code != 2 {
			t.Fatalf("expected status 2 for 迟到, got %d ok=%v", code, ok)
		}
		if got := service.CanonicalSupportStatus("completed"); got != "Selesai" {
			t.Fatalf("expected Selesai, got %q", got)
		}
	})

	t.Run("Negative/InvalidStatusCodesAndUnknownValues", func(t *testing.T) {
		for _, bad := range []any{0, 5, -1, "unknown", nil} {
			if code, ok := service.AttendanceStatusCode(bad); ok {
				t.Fatalf("expected status %v to be rejected, got code=%d", bad, code)
			}
		}
		if got := service.CanonicalJob("HackerRole"); got != "HackerRole" {
			t.Fatalf("unknown job must remain unmapped, got %q", got)
		}
	})
}

func TestSniffImageAndDocument(t *testing.T) {
	t.Run("Positive/ValidPDFAndPNG", func(t *testing.T) {
		if ct, ext, ok := service.SniffDocument([]byte("%PDF-1.7 ...")); !ok || ct != "application/pdf" || ext != "pdf" {
			t.Fatalf("expected pdf, got %s %s %v", ct, ext, ok)
		}
		if ct, ext, ok := service.SniffImage([]byte("\x89PNG\r\n\x1a\nrest")); !ok || ct != "image/png" || ext != "png" {
			t.Fatalf("expected png, got %s %s %v", ct, ext, ok)
		}
	})

	t.Run("Negative/ScriptAndExecutablePayloadsRejected", func(t *testing.T) {
		for _, payload := range [][]byte{
			[]byte("<script>alert(1)</script>"),
			[]byte("MZ\x90\x00"),
			[]byte(""),
			[]byte("plain text file"),
		} {
			if _, _, ok := service.SniffDocument(payload); ok {
				t.Fatalf("unsafe/invalid document %q must be rejected", payload)
			}
			if _, _, ok := service.SniffImage(payload); ok {
				t.Fatalf("unsafe/invalid image %q must be rejected", payload)
			}
		}
	})
}

func TestRateLimiterInMemory(t *testing.T) {
	ctx := context.Background()
	limiter := service.NewRateLimiter(config.EnvProduction, nil)
	key := "signin:user@example.com:Magang"

	t.Run("Positive/UnderLimitAndClear", func(t *testing.T) {
		for i := uint32(0); i < service.MaxFailures-1; i++ {
			limiter.RecordFailure(ctx, key)
			if err := limiter.EnsureAllowed(ctx, key); err != nil {
				t.Fatalf("unexpected lock at attempt %d: %v", i, err)
			}
		}
		limiter.Clear(ctx, key)
		if err := limiter.EnsureAllowed(ctx, key); err != nil {
			t.Fatalf("expected allowed after Clear: %v", err)
		}
	})

	t.Run("Negative/ExceededTriggers429Localized", func(t *testing.T) {
		limiter.Clear(ctx, key)
		for i := uint32(0); i < service.MaxFailures; i++ {
			limiter.RecordFailure(ctx, key)
		}
		err := limiter.EnsureAllowed(ctx, key)
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.Kind != apperror.KindTooManyRequests {
			t.Fatalf("expected 429 TooManyRequests, got %v", err)
		}
		if got := appErr.LocalizedMessage("zh"); !strings.Contains(got, "分钟") {
			t.Fatalf("expected zh rate limit message, got %q", got)
		}
		limiter.Clear(ctx, key)
	})
}

func TestCheckServicesHealth(t *testing.T) {
	ctx := context.Background()

	t.Run("Positive/DisabledOptionalServicesMarkSafeState", func(t *testing.T) {
		checks := service.CheckServices(ctx, config.AppConfig{}, nil, nil, nil, nil, nil)
		for _, name := range []string{"redis", "rabbitmq", "minio"} {
			st := checks[name]
			if !st.Healthy || st.Status != "disabled" || st.Msg == "" {
				t.Fatalf("service %s expected healthy+disabled with msg, got %+v", name, st)
			}
		}
	})

	t.Run("Negative/MissingPostgresAndUnreachableOptionalServicesReportErrors", func(t *testing.T) {
		cfg := config.AppConfig{
			RedisURL:      "redis://127.0.0.1:6399/0",
			AMQPURL:       "amqp://127.0.0.1:5699/",
			MinioEndpoint: "http://127.0.0.1:9099",
		}
		initErrs := map[string]string{
			"redis":    "dial tcp 127.0.0.1:6399: connect: connection refused",
			"rabbitmq": "dial tcp 127.0.0.1:5699: connect: connection refused",
		}
		checks := service.CheckServices(ctx, cfg, nil, nil, nil, nil, initErrs)
		for _, name := range service.ServiceOrder {
			st := checks[name]
			if st.Healthy || st.Status != "unhealthy" || st.Error == "" || st.Msg == "" {
				t.Fatalf("service %s expected unhealthy with error+msg, got %+v", name, st)
			}
		}
		if !strings.Contains(checks["redis"].Error, "6399") {
			t.Fatalf("expected exact redis dial error preserved, got %q", checks["redis"].Error)
		}
		if !strings.Contains(checks["rabbitmq"].Error, "5699") {
			t.Fatalf("expected exact rabbitmq dial error preserved, got %q", checks["rabbitmq"].Error)
		}
	})
}

func TestTaskWorkflowTransitions(t *testing.T) {
	t.Run("Positive/SequentialStepProgression", func(t *testing.T) {
		cases := []struct {
			cur      string
			wantNext string
			wantStep int
		}{
			{"Pending", "Submitted", 2},
			{"Submitted", "Diterima", 3},
			{"Diterima", "Selesai", 4},
		}
		for _, tc := range cases {
			next, step, err := service.NextTaskStatus(tc.cur)
			if err != nil || next != tc.wantNext || step != tc.wantStep {
				t.Fatalf("NextTaskStatus(%q): got (%q, %d, %v), want (%q, %d, nil)", tc.cur, next, step, err, tc.wantNext, tc.wantStep)
			}
			canon, err := service.ValidateTaskStatus(next)
			if err != nil || canon != tc.wantNext {
				t.Fatalf("ValidateTaskStatus(%q) failed: %q err=%v", next, canon, err)
			}
		}
	})

	t.Run("Negative/CompletedTaskAndUnknownStatusRejected", func(t *testing.T) {
		if _, _, err := service.NextTaskStatus("Selesai"); err == nil {
			t.Fatal("expected error when advancing completed task")
		}
		if _, err := service.ValidateTaskStatus("UnknownStatus"); err == nil {
			t.Fatal("expected unknown status to fail validation")
		}
	})
}
