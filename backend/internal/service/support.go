package service

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/i18n"
)

const (
	maxSupportNameChars    = 100
	maxSupportEmailChars   = 254
	maxSupportMessageChars = 2000
)

func (s *AppServices) AskSupport(ctx context.Context, name, email, message string) (string, error) {
	if strings.TrimSpace(name) == "" || strings.TrimSpace(email) == "" || strings.TrimSpace(message) == "" {
		return "", apperror.BadRequestKey("support.required_fields")
	}
	if utf8.RuneCountInString(name) > maxSupportNameChars ||
		utf8.RuneCountInString(email) > maxSupportEmailChars ||
		utf8.RuneCountInString(message) > maxSupportMessageChars {
		return "", apperror.BadRequestKey("support.field_limits")
	}
	ticket := "TKT-" + strings.ToUpper(uuid.NewString()[:8])
	id := core.NewObjectIDHex()
	cleanName := strings.TrimSpace(name)
	cleanEmail := strings.ToLower(strings.TrimSpace(email))
	err := s.Support.Insert(ctx, domain.Faq{
		ID:        id,
		NoTicket:  ticket,
		Name:      cleanName,
		Email:     cleanEmail,
		Message:   strings.TrimSpace(message),
		Status:    "Menunggu",
		CreatedAt: core.NowJakarta().Format("2006-01-02 15:04:05"),
	})
	if err != nil {
		return "", err
	}
	s.RecordActivity(ctx, domain.ActivityEntitySupport, id, "created", "", "Menunggu", ActivityActor{
		Name:  cleanName,
		Email: cleanEmail,
		Role:  "Pelapor",
	}, ticket)
	s.Realtime.PublishEntityChange(domain.ActivityEntitySupport, id, "created", "")
	s.EnqueueAdminNotification(ctx, "", "Tiket Bantuan Baru ("+ticket+")", cleanName+" ("+cleanEmail+"): "+sanitizeNote(message, 160))
	return ticket, nil
}

func (s *AppServices) UpdateSupportStatus(ctx context.Context, id, status string, actor ActivityActor) (string, error) {
	var existing *domain.Faq
	prevStatus := ""
	if s.Support != nil {
		if f, err := s.Support.FindByID(ctx, id); err == nil && f != nil {
			existing = f
			prevStatus = f.Status
		}
	}
	notifySupportOwner := func(newStatus string) {
		s.Realtime.PublishEntityChange(domain.ActivityEntitySupport, id, "status_changed", "")
		if existing != nil && s.Users != nil {
			if u, err := s.Users.FindByEmail(ctx, existing.Email); err == nil && u != nil && u.ID != actor.ID {
				s.EnqueueUserNotification(u.ID, "Status Bantuan "+existing.NoTicket+": "+newStatus, prevStatus+" → "+newStatus+" · oleh "+actor.Name)
			}
		}
	}
	switch CanonicalSupportStatus(status) {
	case "Selesai":
		if err := s.Support.UpdateStatus(ctx, id, "Selesai"); err != nil {
			return "", err
		}
		s.RecordActivity(ctx, domain.ActivityEntitySupport, id, "status_changed", prevStatus, "Selesai", actor, "")
		notifySupportOwner("Selesai")
		return i18n.T(ctx, "support.status_done"), nil
	case "Diproses":
		if err := s.Support.UpdateStatus(ctx, id, "Diproses"); err != nil {
			return "", err
		}
		s.RecordActivity(ctx, domain.ActivityEntitySupport, id, "status_changed", prevStatus, "Diproses", actor, "")
		notifySupportOwner("Diproses")
		return i18n.T(ctx, "support.status_processing"), nil
	default:
		return "", apperror.BadRequestKey("support.status_invalid")
	}
}
