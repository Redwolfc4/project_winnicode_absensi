package handlers

import (
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/dto"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type UploadsHandler struct {
	State *httptransport.AppState
}

func SafeSegment(s string) bool {
	if s == "" || len(s) > 64 || strings.HasPrefix(s, ".") {
		return false
	}
	for i := 0; i < len(s); i++ {
		b := s[i]
		ok := (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9') || b == '-' || b == '.'
		if !ok {
			return false
		}
	}
	return true
}

func (h UploadsHandler) UploadDocument(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	if !h.State.Services.Storage.Enabled() {
		return apperror.BadRequest("Penyimpanan dokumen (MinIO) belum dikonfigurasi")
	}

	form, err := c.MultipartForm()
	if err != nil {
		return apperror.BadRequest(fmt.Sprintf("Form tidak valid: %v", err))
	}
	files := form.File["file"]
	if len(files) == 0 {
		return apperror.BadRequest("File wajib diisi")
	}
	if len(files) > 1 {
		return apperror.BadRequest("Hanya satu file yang diizinkan")
	}

	fh := files[0]
	if fh.Size > service.MaxDocumentBytes {
		return apperror.BadRequest("Ukuran file maksimal 5 MB")
	}
	f, err := fh.Open()
	if err != nil {
		return apperror.BadRequest("Gagal membaca form")
	}
	raw, err := io.ReadAll(io.LimitReader(f, service.MaxDocumentBytes+1))
	_ = f.Close()
	if err != nil {
		return apperror.BadRequest("Gagal membaca form")
	}
	if len(raw) > service.MaxDocumentBytes {
		return apperror.BadRequest("Ukuran file maksimal 5 MB")
	}

	ct, ext, ok := service.SniffDocument(raw)
	if !ok {
		return apperror.BadRequest("Format file harus PDF, PNG, JPG, atau WEBP")
	}

	key := service.DocumentKey(oid, ext)
	if err := h.State.Services.Storage.PutDocument(c.UserContext(), key, raw, ct); err != nil {
		return apperror.InternalMsg(fmt.Sprintf("Gagal menyimpan dokumen: %v", err))
	}
	url := "/api/uploads/document/" + strings.TrimPrefix(key, service.DocumentPrefix)
	return c.Status(http.StatusCreated).JSON(dto.UploadResponse{
		Result: "success",
		Msg:    "File berhasil diunggah",
		URL:    url,
	})
}

func (h UploadsHandler) OpenDocument(c *fiber.Ctx) error {
	user := c.Params("user")
	file := c.Params("file")
	if !SafeSegment(user) || !SafeSegment(file) {
		return apperror.BadRequest("Dokumen tidak valid")
	}
	key := fmt.Sprintf("%s%s/%s", service.DocumentPrefix, user, file)
	presigned, err := h.State.Services.Storage.PresignDocument(c.UserContext(), key)
	if err != nil {
		return apperror.InternalMsg(fmt.Sprintf("Gagal membuat tautan dokumen: %v", err))
	}
	return c.Redirect(presigned, http.StatusTemporaryRedirect)
}
