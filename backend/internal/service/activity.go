package service

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
)

// ActivityActor identifies who triggered a table/status change for timeline logs.
type ActivityActor struct {
	ID    string
	Name  string
	Email string
	Role  string
}

// AttendanceStatusText converts raw attendance codes (1..4 / strings) into readable status labels.
func AttendanceStatusText(v any) string {
	switch strings.TrimSpace(fmt.Sprint(v)) {
	case "1", "Hadir":
		return "Hadir"
	case "2", "Telat":
		return "Telat"
	case "3", "0", "Tidak Hadir":
		return "Tidak Hadir"
	case "4", "Libur":
		return "Libur"
	default:
		if v == nil {
			return ""
		}
		return strings.TrimSpace(fmt.Sprint(v))
	}
}

// ResolveActor looks up full user identity for timeline attribution, with safe fallback when omitted.
func (s *AppServices) ResolveActor(ctx context.Context, userID, fallbackRole string) ActivityActor {
	actor := ActivityActor{ID: userID, Role: fallbackRole}
	if s != nil && s.Users != nil && strings.TrimSpace(userID) != "" {
		if u, err := s.Users.FindByID(ctx, userID); err == nil && u != nil {
			actor.Name = u.Nama
			actor.Email = u.Email
			actor.Role = u.Jobs
		}
	}
	if actor.Name == "" {
		actor.Name = fallbackRole
		if actor.Name == "" {
			actor.Name = "Sistem"
		}
	}
	return actor
}

// RecordActivity appends a timeline event for an entity without breaking callers if logging is unavailable.
func (s *AppServices) RecordActivity(
	ctx context.Context,
	entityType, entityID, action, fromStatus, toStatus string,
	actor ActivityActor,
	note string,
) {
	if s == nil || s.Activity == nil || !domain.IsValidActivityEntity(entityType) || strings.TrimSpace(entityID) == "" {
		return
	}
	entry := domain.ActivityLog{
		EntityType: entityType,
		EntityID:   entityID,
		Action:     strings.TrimSpace(action),
		FromStatus: strings.TrimSpace(fromStatus),
		ToStatus:   strings.TrimSpace(toStatus),
		ActorID:    strings.TrimSpace(actor.ID),
		ActorName:  strings.TrimSpace(actor.Name),
		ActorEmail: strings.TrimSpace(actor.Email),
		ActorRole:  strings.TrimSpace(actor.Role),
		Note:       sanitizeNote(note, 300),
		CreatedAt:  time.Now().UTC(),
	}
	if err := s.Activity.Record(ctx, entry); err != nil {
		slog.Warn("⚠️ gagal mencatat timeline aktivitas", "entity_type", entityType, "entity_id", entityID, "error", err)
	}
}

// ListEntityTimeline returns ordered activity history for an entity after verifying caller access.
func (s *AppServices) ListEntityTimeline(
	ctx context.Context,
	callerID string,
	callerRole int32,
	entityType, entityID string,
) ([]dto.ActivityLogItemResponse, error) {
	if !domain.IsValidActivityEntity(entityType) {
		return nil, apperror.BadRequestKey("activity.invalid_entity")
	}
	oid, err := core.ParseObjectID(entityID, "label.user_id")
	if err != nil {
		return nil, apperror.BadRequestKey("activity.invalid_id")
	}

	if callerRole > 2 {
		switch entityType {
		case domain.ActivityEntityUsers:
			if callerID != oid {
				return nil, apperror.ForbiddenKey("activity.forbidden")
			}
		case domain.ActivityEntityTasks:
			task, err := s.Tasks.FindByID(ctx, oid)
			if err != nil {
				return nil, err
			}
			if task == nil {
				return []dto.ActivityLogItemResponse{}, nil
			}
			callerEmail := ""
			if u, err := s.Users.FindByID(ctx, callerID); err == nil && u != nil {
				callerEmail = u.Email
			}
			isOwner := (task.UserID != nil && *task.UserID == callerID) ||
				(task.UserID == nil && callerEmail != "" && task.Email == callerEmail)
			if !isOwner {
				return nil, apperror.ForbiddenKey("activity.forbidden")
			}
		case domain.ActivityEntityAttendance:
			att, err := s.Attendance.FindByID(ctx, oid)
			if err != nil {
				return nil, err
			}
			if att != nil && att.UserID != callerID {
				return nil, apperror.ForbiddenKey("activity.forbidden")
			}
		case domain.ActivityEntitySupport:
			return nil, apperror.ForbiddenKey("activity.forbidden")
		}
	}

	rows, err := s.Activity.ListByEntity(ctx, entityType, oid, 100)
	if err != nil {
		return nil, err
	}
	items := make([]dto.ActivityLogItemResponse, 0, len(rows))
	for _, r := range rows {
		items = append(items, dto.ActivityLogItemResponse{
			ID:         r.ID,
			EntityType: r.EntityType,
			EntityID:   r.EntityID,
			Action:     r.Action,
			FromStatus: r.FromStatus,
			ToStatus:   r.ToStatus,
			ActorID:    r.ActorID,
			ActorName:  r.ActorName,
			ActorEmail: r.ActorEmail,
			ActorRole:  r.ActorRole,
			Note:       r.Note,
			CreatedAt:  r.CreatedAt,
		})
	}
	return items, nil
}
