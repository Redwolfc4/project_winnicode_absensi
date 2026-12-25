package handlers

import (
	"encoding/json"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"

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

func resolveTargetFaceUserID(callerID string, callerRole int32, requestedUserID string) (string, error) {
	callerOID, err := core.ParseObjectID(callerID, "label.user_id")
	if err != nil {
		return "", err
	}
	req := strings.TrimSpace(requestedUserID)
	if req == "" || req == callerOID {
		return callerOID, nil
	}
	if callerRole > 2 {
		return "", apperror.ForbiddenKey("rbac.permission_denied", "users.manage")
	}
	return core.ParseObjectID(req, "label.user_id")
}

func (h ProfilesHandler) ListFaces(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := resolveTargetFaceUserID(claims.UserID, claims.Role, c.Query("user_id"))
	if err != nil {
		return err
	}
	if oid != claims.UserID {
		if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "users.read"); err != nil {
			return err
		}
	}
	items, err := h.State.Services.ListUserFaces(c.UserContext(), oid)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.FaceListResponse{
		Result:   "success",
		Items:    items,
		MaxFaces: service.MaxFacesPerUser,
	})
}

func (h ProfilesHandler) EnrollFace(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	var body dto.EnrollFaceRequest
	var photoBytes []byte

	ct := strings.ToLower(c.Get(fiber.HeaderContentType))
	if strings.Contains(ct, "multipart/form-data") {
		form, err := c.MultipartForm()
		if err != nil {
			return apperror.BadRequestKey("common.invalid_form", err)
		}
		if vals := form.Value["user_id"]; len(vals) > 0 {
			body.UserID = vals[0]
		}
		if vals := form.Value["consent"]; len(vals) > 0 {
			parsedConsent, _ := strconv.ParseBool(strings.TrimSpace(vals[0]))
			body.Consent = parsedConsent
		}
		if vals := form.Value["label"]; len(vals) > 0 {
			body.Label = vals[0]
		}
		if vals := form.Value["descriptor"]; len(vals) > 0 {
			if err := json.Unmarshal([]byte(vals[0]), &body.Descriptor); err != nil {
				return apperror.BadRequestKey("profile.face_data_invalid")
			}
		}
		if files := form.File["photo"]; len(files) > 0 {
			raw, err := readMultipartFile(files[0], service.MaxPhotoBytes, "attendance.photo_too_large", "attendance.photo_read_failed")
			if err != nil {
				return err
			}
			photoBytes = raw
		}
	} else {
		if err := c.BodyParser(&body); err != nil {
			return apperror.BadRequestKey("common.invalid_payload")
		}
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
	oid, err := resolveTargetFaceUserID(claims.UserID, claims.Role, body.UserID)
	if err != nil {
		return err
	}
	if oid != claims.UserID {
		if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "users.manage"); err != nil {
			return err
		}
	}
	ctx := c.UserContext()
	created, err := h.State.Services.EnrollUserFace(ctx, oid, body.Label, body.Descriptor, photoBytes)
	if err != nil {
		return err
	}
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, oid, "face_enrolled", "", "", actor, created.Label)
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, oid, "face_enrolled", oid)
	if oid != claims.UserID {
		h.State.Services.EnqueueUserNotification(oid, "Wajah Didaftarkan Admin", created.Label+" · oleh "+actor.Name)
	}
	return c.Status(http.StatusOK).JSON(dto.EnrollFaceResponse{
		Result:       "success",
		Msg:          i18n.T(ctx, "profile.face_enrolled"),
		FaceEnrolled: true,
		Face:         &created,
	})
}

func (h ProfilesHandler) DeleteFace(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	userID, err := resolveTargetFaceUserID(claims.UserID, claims.Role, c.Query("user_id"))
	if err != nil {
		return err
	}
	if userID != claims.UserID {
		if err := middleware.RequirePermission(c, h.State.Services.Users, h.State.Rbac, claims, "users.manage"); err != nil {
			return err
		}
	}
	faceID, err := core.ParseObjectID(c.Params("id"), "label.user_id")
	if err != nil {
		return apperror.BadRequestKey("profile.face_not_found")
	}
	ctx := c.UserContext()
	deletedLabel, err := h.State.Services.DeleteUserFace(ctx, userID, faceID)
	if err != nil {
		return err
	}
	actor := h.State.Services.ResolveActor(ctx, claims.UserID, claims.Jobs)
	h.State.Services.RecordActivity(ctx, domain.ActivityEntityUsers, userID, "face_deleted", "", "", actor, deletedLabel)
	h.State.Services.Realtime.PublishEntityChange(domain.ActivityEntityUsers, userID, "face_deleted", userID)
	if userID != claims.UserID {
		h.State.Services.EnqueueUserNotification(userID, "Data Wajah Dihapus Admin", deletedLabel+" · oleh "+actor.Name)
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    i18n.T(ctx, "profile.face_deleted"),
	})
}
