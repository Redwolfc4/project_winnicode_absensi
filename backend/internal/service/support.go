package service

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
)

const (
	maxSupportNameChars    = 100
	maxSupportEmailChars   = 254
	maxSupportMessageChars = 2000
)

func (s *AppServices) AskSupport(ctx context.Context, name, email, message string) (string, error) {
	if strings.TrimSpace(name) == "" || strings.TrimSpace(email) == "" || strings.TrimSpace(message) == "" {
		return "", apperror.BadRequest("Nama, email, dan pesan wajib diisi")
	}
	if utf8.RuneCountInString(name) > maxSupportNameChars ||
		utf8.RuneCountInString(email) > maxSupportEmailChars ||
		utf8.RuneCountInString(message) > maxSupportMessageChars {
		return "", apperror.BadRequest("Nama maksimal 100 karakter, email 254, pesan 2000")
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
		return "Tiket bantuan ditandai selesai", nil
	case "Diproses":
		if err := s.Support.UpdateStatus(ctx, id, "Diproses"); err != nil {
			return "", err
		}
		return "Status bantuan diubah menjadi Diproses", nil
	default:
		return "", apperror.BadRequest("Status harus Diproses atau Selesai")
	}
}

