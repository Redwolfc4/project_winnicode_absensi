package handlers

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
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
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	if !h.State.Services.Storage.Enabled() {
		return apperror.BadRequestKey("upload.storage_not_configured")
	}

	form, err := c.MultipartForm()
	if err != nil {
		return apperror.BadRequestKey("common.invalid_form", err)
	}
	files := form.File["file"]
	if len(files) == 0 {
		return apperror.BadRequestKey("upload.file_required")
	}
	if len(files) > 1 {
		return apperror.BadRequestKey("upload.single_file_only")
	}

	raw, err := readMultipartFile(files[0], service.MaxDocumentBytes, "upload.file_too_large", "upload.file_read_failed")
	if err != nil {
		return err
	}

	ct, ext, ok := service.SniffDocument(raw)
	if !ok {
		return apperror.BadRequestKey("upload.invalid_format")
	}

	key := service.DocumentKey(oid, ext)
	if err := h.State.Services.Storage.PutDocument(c.UserContext(), key, raw, ct); err != nil {
		return apperror.InternalKey("upload.save_failed", err)
	}
	url := "/api/uploads/document/" + strings.TrimPrefix(key, service.DocumentPrefix)
	return c.Status(http.StatusCreated).JSON(dto.UploadResponse{
		Result: "success",
		Msg:    i18n.T(c.UserContext(), "upload.success"),
		URL:    url,
	})
}

func (h UploadsHandler) OpenDocument(c *fiber.Ctx) error {
	user := c.Params("user")
	file := c.Params("file")
	if !SafeSegment(user) || !SafeSegment(file) {
		return apperror.BadRequestKey("upload.invalid_document")
	}
	key := fmt.Sprintf("%s%s/%s", service.DocumentPrefix, user, file)
	presigned, err := h.State.Services.Storage.PresignDocument(c.UserContext(), key)
	if err != nil {
		return apperror.InternalKey("upload.url_failed", err)
	}
	return c.Redirect(presigned, http.StatusTemporaryRedirect)
}
