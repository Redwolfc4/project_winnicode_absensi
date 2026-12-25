package service

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
)

func TestCSVCellAndMaskTail(t *testing.T) {
	if got := CSVCell(`=HYPERLINK("x")`); got != `"'=HYPERLINK(""x"")"` {
		t.Fatalf("unexpected csv formula guard: %s", got)
	}
	if got := CSVCell("Budi, S.Kom"); got != `"Budi, S.Kom"` {
		t.Fatalf("unexpected csv comma quote: %s", got)
	}
	if got := MaskTail("3271012345678901"); got != "************8901" {
		t.Fatalf("unexpected mask tail: %s", got)
	}
}

func TestExportCSVAndXLSX(t *testing.T) {
	table := ExportTable{
		Headers: []string{"No", "Nama"},
		Rows:    [][]string{{"1", "Budi, S.Kom"}},
	}
	csvBytes := RenderCSV(table)
	if !bytes.HasPrefix(csvBytes, []byte{0xEF, 0xBB, 0xBF}) {
		t.Fatal("CSV must start with UTF-8 BOM")
	}
	if !strings.Contains(string(csvBytes), `"Budi, S.Kom"`) {
		t.Fatal("CSV must quote comma-containing cells")
	}
	xlsxBytes, err := RenderXLSX(table)
	if err != nil {
		t.Fatalf("RenderXLSX: %v", err)
	}
	if len(xlsxBytes) < 4 || !bytes.Equal(xlsxBytes[:4], []byte("PK\x03\x04")) {
		t.Fatal("XLSX output must be a zip workbook")
	}
}

func TestSniffImageAndDocument(t *testing.T) {
	if ct, ext, ok := SniffDocument([]byte("%PDF-1.7 ...")); !ok || ct != "application/pdf" || ext != "pdf" {
		t.Fatalf("expected pdf, got %s %s %v", ct, ext, ok)
	}
	if ct, ext, ok := SniffImage([]byte("\x89PNG\r\n\x1a\nrest")); !ok || ct != "image/png" || ext != "png" {
		t.Fatalf("expected png, got %s %s %v", ct, ext, ok)
	}
	if _, _, ok := SniffDocument([]byte("<script>alert(1)</script>")); ok {
		t.Fatal("script must be rejected")
	}
}

func TestRateLimiterInMemory(t *testing.T) {
	ctx := context.Background()
	limiter := NewRateLimiter(config.EnvProduction, nil)
	key := "signin:user@example.com:Magang"
	for i := uint32(0); i < MaxFailures-1; i++ {
		limiter.RecordFailure(ctx, key)
		if err := limiter.EnsureAllowed(ctx, key); err != nil {
			t.Fatalf("unexpected lock at attempt %d: %v", i, err)
		}
	}
	limiter.RecordFailure(ctx, key)
	err := limiter.EnsureAllowed(ctx, key)
	var appErr *apperror.AppError
	if !errors.As(err, &appErr) || appErr.Kind != apperror.KindTooManyRequests {
		t.Fatalf("expected 429 TooManyRequests, got %v", err)
	}
	limiter.Clear(ctx, key)
	if err := limiter.EnsureAllowed(ctx, key); err != nil {
		t.Fatalf("expected unlock after Clear: %v", err)
	}
}

