package domain

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"absensiku/internal/apperror"
	"absensiku/internal/i18n"
)

const (
	ProfileNameMax    = 100
	ProfileSchoolMax  = 100
	ProfileAddressMax = 255
	ProfileNIKLen     = 16
	ProfilePhoneMin   = 8
	ProfilePhoneMax   = 15
)

type ProfileFields struct {
	Nama        *string
	NIK         *string
	NoHP        *string
	Alamat      *string
	AsalSekolah *string
}

func (p *ProfileFields) Set(field, raw string) error {
	switch field {
	case "nama":
		v, err := plainText(raw, "label.name", ProfileNameMax, true)
		if err != nil {
			return err
		}
		p.Nama = &v
	case "nik":
		v, err := validateNIK(raw)
		if err != nil {
			return err
		}
		p.NIK = &v
	case "no_hp":
		v, err := validatePhone(raw)
		if err != nil {
			return err
		}
		p.NoHP = &v
	case "alamat":
		v, err := plainText(raw, "label.address", ProfileAddressMax, false)
		if err != nil {
			return err
		}
		p.Alamat = &v
	case "asal_sekolah":
		v, err := plainText(raw, "label.school", ProfileSchoolMax, false)
		if err != nil {
			return err
		}
		p.AsalSekolah = &v
	default:
		return apperror.BadRequestKey("validation.field_unknown", field)
	}
	return nil
}

func plainText(raw, labelKey string, max int, required bool) (string, error) {
	value := strings.TrimSpace(raw)
	if required && value == "" {
		return "", apperror.BadRequestKey("validation.field_required", i18n.KeyArg(labelKey))
	}
	if utf8.RuneCountInString(value) > max {
		return "", apperror.BadRequestKey("validation.field_max_chars", i18n.KeyArg(labelKey), max)
	}
	for _, r := range value {
		if (unicode.IsControl(r) && r != '\n') || r == '<' || r == '>' {
			return "", apperror.BadRequestKey("validation.field_disallowed_chars", i18n.KeyArg(labelKey))
		}
	}
	return value, nil
}

func validateNIK(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value != "" && (len(value) != ProfileNIKLen || !isASCIIDigits(value)) {
		return "", apperror.BadRequestKey("validation.nik_digits")
	}
	return value, nil
}

func validatePhone(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value != "" && (len(value) < ProfilePhoneMin || len(value) > ProfilePhoneMax || !isASCIIDigits(value)) {
		return "", apperror.BadRequestKey("validation.phone_digits", ProfilePhoneMin, ProfilePhoneMax)
	}
	return value, nil
}

func isASCIIDigits(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}
