package handlers

import (
	"log/slog"
	"math"
	"net/http"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

type ProfilesHandler struct {
	State *httptransport.AppState
}

func (h ProfilesHandler) GetProfile(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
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
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}

	form, err := c.MultipartForm()
	if err != nil {
		return apperror.BadRequestKey("common.invalid_form", err)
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
			return apperror.BadRequestKey("profile.single_photo_only")
		}
		raw, err := readMultipartFile(files[0], service.MaxPhotoBytes, "attendance.photo_too_large", "attendance.photo_read_failed")
		if err != nil {
			return err
		}
		ct, ext, ok := service.SniffImage(raw)
		if !ok {
			return apperror.BadRequestKey("profile.photo_format")
		}
		photo = &photoData{bytes: raw, contentType: ct, ext: ext}
	}

	if photo != nil && !h.State.Services.Storage.Enabled() {
		return apperror.BadRequestKey("profile.storage_not_configured")
	}

	ctx := c.UserContext()
	var newKey *string
	if photo != nil {
		k := service.AvatarKey(claims.UserID, photo.ext)
		if err := h.State.Services.Storage.Put(ctx, k, photo.bytes, photo.contentType); err != nil {
			slog.Error("gagal mengunggah foto ke MinIO", "error", err)
			return apperror.InternalKey("profile.photo_upload_failed")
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
	var changedFields []string
	if fields.Nama != nil {
		setFields["nama"] = *fields.Nama
		changedFields = append(changedFields, "nama")
	}
	if fields.NIK != nil {
		setFields["nik"] = *fields.NIK
		changedFields = append(changedFields, "nik")
	}
	if fields.NoHP != nil {
		setFields["no_hp"] = *fields.NoHP
		changedFields = append(changedFields, "no_hp")
	}
	if fields.Alamat != nil {
		setFields["alamat"] = *fields.Alamat
		changedFields = append(changedFields, "alamat")
	}
	if fields.AsalSekolah != nil {
		setFields["asal_sekolah"] = *fields.AsalSekolah
		changedFields = append(changedFields, "asal_sekolah")
	}
	if newKey != nil {
		setFields["photo_profile"] = *newKey
		changedFields = append(changedFields, "foto_profil")
	}

	if err := h.State.Services.Users.UpdateFields(ctx, oid, setFields); err != nil {
		if newKey != nil {
			h.State.Services.Storage.Delete(ctx, *newKey)
		}
		return err
	}
	if len(changedFields) > 0 {
		actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
		note := ""
		for i, f := range changedFields {
			if i > 0 {
				note += ", "
			}
			note += f
		}
		h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, oid, "updated", "", "", actor, note)
		h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, oid, "updated", oid)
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
		Msg:    i18n.T(ctx, "profile.updated"),
		URL:    photoURL,
	})
}

func (h ProfilesHandler) EnrollFace(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	var body dto.EnrollFaceRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequestKey("common.invalid_payload")
	}
	if !body.Consent {
		return apperror.BadRequestKey("profile.face_consent_required")
	}
	if len(body.Descriptor) != 128 {
		return apperror.BadRequestKey("profile.face_data_invalid")
	}
	for _, v := range body.Descriptor {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return apperror.BadRequestKey("profile.face_data_invalid")
		}
	}
	oid, err := core.ParseObjectID(claims.UserID, "label.user_id")
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	if err := h.State.Services.Users.UpdateFields(ctx, oid, map[string]any{
		"face_embedding":   body.Descriptor,
		"face_enrolled_at": core.NowJakarta().Format("2006-01-02 15:04:05"),
	}); err != nil {
		return err
	}
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, oid, "face_enrolled", "", "", actor, "")
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, oid, "face_enrolled", oid)
	return c.Status(http.StatusOK).JSON(dto.EnrollFaceResponse{
		Result:       "success",
		Msg:          i18n.T(ctx, "profile.face_enrolled"),
		FaceEnrolled: true,
	})
}
