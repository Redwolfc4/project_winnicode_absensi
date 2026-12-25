package handlers

import (
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type ProfilesHandler struct {
	State *httptransport.AppState
}

func (h ProfilesHandler) GetProfile(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	user, err := h.State.Services.GetUserProfile(c.UserContext(), oid)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MeResponse{
		Result: "success",
		User:   user,
	})
}

func (h ProfilesHandler) UpdateProfile(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}

	form, err := c.MultipartForm()
	if err != nil {
		return apperror.BadRequest(fmt.Sprintf("Form tidak valid: %v", err))
	}

	var fields domain.ProfileFields
	for name, vals := range form.Value {
		if len(vals) == 0 {
			continue
		}
		if err := fields.Set(name, vals[0]); err != nil {
			return err
		}
	}

	type photoData struct {
		bytes       []byte
		contentType string
		ext         string
	}
	var photo *photoData
	if files := form.File["image"]; len(files) > 0 {
		if len(files) > 1 {
			return apperror.BadRequest("Hanya satu foto yang diizinkan")
		}
		fh := files[0]
		if fh.Size > service.MaxPhotoBytes {
			return apperror.BadRequest("Ukuran foto maksimal 2 MB")
		}
		f, err := fh.Open()
		if err != nil {
			return apperror.BadRequest("Gagal membaca foto")
		}
		raw, err := io.ReadAll(io.LimitReader(f, service.MaxPhotoBytes+1))
		_ = f.Close()
		if err != nil {
			return apperror.BadRequest("Gagal membaca foto")
		}
		if len(raw) > service.MaxPhotoBytes {
			return apperror.BadRequest("Ukuran foto maksimal 2 MB")
		}
		ct, ext, ok := service.SniffImage(raw)
		if !ok {
			return apperror.BadRequest("Format foto harus PNG, JPG, atau WEBP")
		}
		photo = &photoData{bytes: raw, contentType: ct, ext: ext}
	}

	if photo != nil && !h.State.Services.Storage.Enabled() {
		return apperror.BadRequest("Penyimpanan foto profil (MinIO) belum dikonfigurasi di environment")
	}

	ctx := c.UserContext()
	var newKey *string
	if photo != nil {
		k := service.AvatarKey(claims.UserID, photo.ext)
		if err := h.State.Services.Storage.Put(ctx, k, photo.bytes, photo.contentType); err != nil {
			slog.Error("gagal mengunggah foto ke MinIO", "error", err)
			return apperror.InternalMsg("Gagal mengunggah foto ke penyimpanan")
		}
		newKey = &k
	}

	oldPhoto := ""
	if newKey != nil {
		if u, err := h.State.Services.Users.FindByID(ctx, oid); err == nil && u != nil {
			oldPhoto = u.PhotoProfile
		}
	}

	setFields := map[string]any{}
	if fields.Nama != nil {
		setFields["nama"] = *fields.Nama
	}
	if fields.NIK != nil {
		setFields["nik"] = *fields.NIK
	}
	if fields.NoHP != nil {
		setFields["no_hp"] = *fields.NoHP
	}
	if fields.Alamat != nil {
		setFields["alamat"] = *fields.Alamat
	}
	if fields.AsalSekolah != nil {
		setFields["asal_sekolah"] = *fields.AsalSekolah
	}
	if newKey != nil {
		setFields["photo_profile"] = *newKey
	}

	if err := h.State.Services.Users.UpdateFields(ctx, oid, setFields); err != nil {
		if newKey != nil {
			h.State.Services.Storage.Delete(ctx, *newKey)
		}
		return err
	}

	if newKey != nil && service.IsStorageKey(oldPhoto) && oldPhoto != *newKey {
		h.State.Services.Storage.Delete(ctx, oldPhoto)
	}

	var photoURL *string
	if newKey != nil {
		u := h.State.Services.Storage.PhotoURL(ctx, *newKey)
		photoURL = &u
	}

	return c.Status(http.StatusOK).JSON(dto.UpdateProfileResponse{
		Result: "success",
		Msg:    "Profil berhasil diperbarui",
		URL:    photoURL,
	})
}

func (h ProfilesHandler) EnrollFace(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	var body dto.EnrollFaceRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	if !body.Consent {
		return apperror.BadRequest("Persetujuan perekaman wajah diperlukan")
	}
	if len(body.Descriptor) != 128 {
		return apperror.BadRequest("Data wajah tidak valid")
	}
	for _, v := range body.Descriptor {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return apperror.BadRequest("Data wajah tidak valid")
		}
	}
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	if err := h.State.Services.Users.UpdateFields(c.UserContext(), oid, map[string]any{
		"face_embedding":   body.Descriptor,
		"face_enrolled_at": core.NowJakarta().Format("2006-01-02 15:04:05"),
	}); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.EnrollFaceResponse{
		Result:       "success",
		Msg:          "Wajah berhasil didaftarkan",
		FaceEnrolled: true,
	})
}
