package service

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"time"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
)

const (
	MaxFacesPerUser  = 1
	maxFaceLabelSize = 60
)

// VerifyFaceTemplates ensures a user has at least one registered face template
// and checks candidate descriptor against all registered templates.
func VerifyFaceTemplates(
	candidate []float64,
	templates [][]float64,
	faceRequired bool,
	threshold float64,
) (*float64, bool, error) {
	if len(templates) == 0 {
		return nil, false, apperror.BadRequestKey("attendance.face_not_registered")
	}
	if len(candidate) == 0 {
		if faceRequired {
			return nil, false, apperror.BadRequestKey("attendance.face_required")
		}
		return nil, false, nil
	}
	score, matched := BestFaceDistance(candidate, templates)
	if !matched {
		if faceRequired {
			return nil, false, apperror.ForbiddenKey("attendance.face_failed")
		}
		return nil, false, nil
	}
	if score <= threshold {
		return &score, true, nil
	}
	if faceRequired {
		return &score, false, apperror.ForbiddenKey("attendance.face_failed")
	}
	return &score, false, nil
}

func (s *AppServices) verifyAttendanceFace(ctx context.Context, userID string, candidate []float64) (*float64, bool, error) {
	usr, err := s.Users.FindByID(ctx, userID)
	if err != nil {
		return nil, false, err
	}
	if usr == nil {
		return nil, false, apperror.UnauthorizedKey("common.user_not_found")
	}
	templates, err := s.UserFaceEmbeddings(ctx, usr)
	if err != nil {
		return nil, false, err
	}
	return VerifyFaceTemplates(candidate, templates, s.Config.FaceRequired, s.Config.FaceMatchThreshold)
}
// BestFaceDistance returns the minimum Euclidean distance between a candidate descriptor
// and all stored embeddings for a user. Returns (distance, true) when at least one valid template exists.
func BestFaceDistance(candidate []float64, templates [][]float64) (float64, bool) {
	best := math.Inf(1)
	matched := false
	for _, tpl := range templates {
		if len(tpl) == 0 || len(tpl) != len(candidate) {
			continue
		}
		d := core.FaceDistance(candidate, tpl)
		if d < best {
			best = d
			matched = true
		}
	}
	if !matched {
		return 0, false
	}
	return best, true
}

func (s *AppServices) ensureLegacyFaceMigrated(ctx context.Context, userID string) ([]domain.UserFace, error) {
	faces, err := s.Faces.ListByUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	if len(faces) > 0 || s.Users == nil {
		return faces, nil
	}
	usr, err := s.Users.FindByID(ctx, userID)
	if err != nil || usr == nil || len(usr.FaceEmbedding) == 0 {
		return faces, err
	}
	createdAt := time.Now().UTC()
	if usr.FaceEnrolledAt != nil {
		if parsed, parseErr := time.ParseInLocation("2006-01-02 15:04:05", *usr.FaceEnrolledAt, core.JakartaLocation()); parseErr == nil {
			createdAt = parsed.UTC()
		}
	}
	legacy := domain.UserFace{
		ID:        core.NewObjectIDHex(),
		UserID:    userID,
		Label:     "Wajah #1",
		PhotoKey:  usr.PhotoProfile,
		Embedding: usr.FaceEmbedding,
		CreatedAt: createdAt,
	}
	if _, err := s.Faces.Insert(ctx, legacy); err != nil {
		return nil, err
	}
	return []domain.UserFace{legacy}, nil
}

func (s *AppServices) UserFaceEmbeddings(ctx context.Context, usr *domain.User) ([][]float64, error) {
	var templates [][]float64
	if s.Faces != nil && usr != nil {
		faces, err := s.ensureLegacyFaceMigrated(ctx, usr.ID)
		if err != nil {
			return nil, err
		}
		for _, f := range faces {
			if len(f.Embedding) > 0 {
				templates = append(templates, f.Embedding)
			}
		}
	}
	if len(templates) == 0 && usr != nil && len(usr.FaceEmbedding) > 0 {
		templates = append(templates, usr.FaceEmbedding)
	}
	return templates, nil
}

func (s *AppServices) ListUserFaces(ctx context.Context, userID string) ([]dto.FaceTemplateView, error) {
	faces, err := s.ensureLegacyFaceMigrated(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]dto.FaceTemplateView, 0, len(faces))
	for _, f := range faces {
		photoURL := ""
		if f.PhotoKey != "" && s.Storage != nil {
			photoURL = s.Storage.PhotoURL(ctx, f.PhotoKey)
		}
		out = append(out, dto.FaceTemplateView{
			ID:        f.ID,
			Label:     f.Label,
			PhotoURL:  photoURL,
			CreatedAt: f.CreatedAt,
		})
	}
	return out, nil
}

func (s *AppServices) EnrollUserFace(
	ctx context.Context,
	userID, label string,
	descriptor []float64,
	photoBytes []byte,
) (dto.FaceTemplateView, error) {
	existing, err := s.ensureLegacyFaceMigrated(ctx, userID)
	if err != nil {
		return dto.FaceTemplateView{}, err
	}
	if len(existing) >= MaxFacesPerUser {
		return dto.FaceTemplateView{}, apperror.BadRequestKey("profile.face_limit_reached", MaxFacesPerUser)
	}

	cleanLabel := sanitizeNote(label, maxFaceLabelSize)
	if cleanLabel == "" {
		cleanLabel = fmt.Sprintf("Wajah #%d", len(existing)+1)
	}

	photoKey := ""
	if len(photoBytes) > 0 && s.Storage != nil && s.Storage.Enabled() {
		if ct, ext, ok := SniffImage(photoBytes); ok {
			k := FaceKey(userID, ext)
			if err := s.Storage.Put(ctx, k, photoBytes, ct); err != nil {
				slog.Warn("⚠️ gagal mengunggah foto template wajah", "error", err)
			} else {
				photoKey = k
			}
		}
	}

	now := time.Now().UTC()
	faceID, err := s.Faces.Insert(ctx, domain.UserFace{
		UserID:    userID,
		Label:     cleanLabel,
		PhotoKey:  photoKey,
		Embedding: descriptor,
		CreatedAt: now,
	})
	if err != nil {
		if photoKey != "" && s.Storage != nil {
			s.Storage.Delete(ctx, photoKey)
		}
		return dto.FaceTemplateView{}, err
	}

	enrolledAt := core.NowJakarta().Format("2006-01-02 15:04:05")
	if err := s.Users.UpdateFields(ctx, userID, map[string]any{
		"face_embedding":   descriptor,
		"face_enrolled_at": enrolledAt,
	}); err != nil {
		slog.Warn("⚠️ gagal menyinkronkan users.face_embedding", "user_id", userID, "error", err)
	}

	photoURL := ""
	if photoKey != "" && s.Storage != nil {
		photoURL = s.Storage.PhotoURL(ctx, photoKey)
	}
	return dto.FaceTemplateView{
		ID:        faceID,
		Label:     cleanLabel,
		PhotoURL:  photoURL,
		CreatedAt: now,
	}, nil
}

func (s *AppServices) DeleteUserFace(ctx context.Context, userID, faceID string) (string, error) {
	faces, err := s.ensureLegacyFaceMigrated(ctx, userID)
	if err != nil {
		return "", err
	}
	var target *domain.UserFace
	for i := range faces {
		if faces[i].ID == faceID {
			target = &faces[i]
			break
		}
	}
	if target == nil {
		return "", apperror.BadRequestKey("profile.face_not_found")
	}

	deleted, err := s.Faces.DeleteByID(ctx, userID, faceID)
	if err != nil {
		return "", err
	}
	if !deleted {
		return "", apperror.BadRequestKey("profile.face_not_found")
	}
	if strings.HasPrefix(target.PhotoKey, FacePrefix) && s.Storage != nil {
		s.Storage.Delete(ctx, target.PhotoKey)
	}

	remaining, err := s.Faces.ListByUser(ctx, userID)
	if err != nil {
		return target.Label, err
	}
	if len(remaining) == 0 {
		if err := s.Users.UpdateFields(ctx, userID, map[string]any{
			"face_embedding":   []float64{},
			"face_enrolled_at": nil,
		}); err != nil {
			return target.Label, err
		}
	} else {
		latest := remaining[0]
		if err := s.Users.UpdateFields(ctx, userID, map[string]any{
			"face_embedding":   latest.Embedding,
			"face_enrolled_at": latest.CreatedAt.In(core.JakartaLocation()).Format("2006-01-02 15:04:05"),
		}); err != nil {
			return target.Label, err
		}
	}
	return target.Label, nil
}
