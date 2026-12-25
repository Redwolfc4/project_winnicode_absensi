package domain

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"absensiku/internal/apperror"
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
		v, err := plainText(raw, "Nama", ProfileNameMax, true)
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
		v, err := plainText(raw, "Alamat", ProfileAddressMax, false)
		if err != nil {
			return err
		}
		p.Alamat = &v
	case "asal_sekolah":
		v, err := plainText(raw, "Asal sekolah / univ", ProfileSchoolMax, false)
		if err != nil {
			return err
		}
		p.AsalSekolah = &v
	default:
		return apperror.BadRequest(fmt.Sprintf("Field tidak dikenal: %s", field))
	}
	return nil
}

func plainText(raw, label string, max int, required bool) (string, error) {
	value := strings.TrimSpace(raw)
	if required && value == "" {
		return "", apperror.BadRequest(fmt.Sprintf("%s wajib diisi", label))
	}
	if utf8.RuneCountInString(value) > max {
		return "", apperror.BadRequest(fmt.Sprintf("%s maksimal %d karakter", label, max))
	}
	for _, r := range value {
		if (unicode.IsControl(r) && r != '\n') || r == '<' || r == '>' {
			return "", apperror.BadRequest(fmt.Sprintf("%s mengandung karakter yang tidak diizinkan", label))
		}
	}
	return value, nil
}

func validateNIK(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value != "" && (len(value) != ProfileNIKLen || !isASCIIDigits(value)) {
		return "", apperror.BadRequest("NIK harus 16 digit angka")
	}
	return value, nil
}

func validatePhone(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value != "" && (len(value) < ProfilePhoneMin || len(value) > ProfilePhoneMax || !isASCIIDigits(value)) {
		return "", apperror.BadRequest(fmt.Sprintf("No. HP harus %d-%d digit angka", ProfilePhoneMin, ProfilePhoneMax))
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

