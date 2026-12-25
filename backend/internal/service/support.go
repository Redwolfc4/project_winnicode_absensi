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
	err := s.Support.Insert(ctx, domain.Faq{
		NoTicket:  ticket,
		Name:      strings.TrimSpace(name),
		Email:     strings.ToLower(strings.TrimSpace(email)),
		Message:   strings.TrimSpace(message),
		Status:    "Menunggu",
		CreatedAt: core.NowJakarta().Format("2006-01-02 15:04:05"),
	})
	if err != nil {
		return "", err
	}
	return ticket, nil
}

func (s *AppServices) UpdateSupportStatus(ctx context.Context, id, status string) (string, error) {
	switch CanonicalSupportStatus(status) {
	case "Selesai":
		if err := s.Support.UpdateStatus(ctx, id, "Selesai"); err != nil {
			return "", err
		}
		return i18n.T(ctx, "support.status_done"), nil
	case "Diproses":
		if err := s.Support.UpdateStatus(ctx, id, "Diproses"); err != nil {
			return "", err
		}
		return i18n.T(ctx, "support.status_processing"), nil
	default:
		return "", apperror.BadRequestKey("support.status_invalid")
	}
}
