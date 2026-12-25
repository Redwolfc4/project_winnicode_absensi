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
