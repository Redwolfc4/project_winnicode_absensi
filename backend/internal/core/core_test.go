package core

import (
	"encoding/base64"
	"math"
	"strings"
	"testing"
	"time"
)

func TestLegacySHA256AndVerify(t *testing.T) {
	expected := "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9"
	if got := LegacySHA256Hex("admin123"); got != expected {
		t.Fatalf("expected %s, got %s", expected, got)
	}
	if !VerifyPassword("admin123", expected) {
		t.Fatal("expected legacy admin123 password to verify")
	}
	if VerifyPassword("wrong", expected) {
		t.Fatal("expected wrong password to fail")
	}
}

func TestArgon2HashAndVerify(t *testing.T) {
	a := HashPassword("Sandi#2026")
	b := HashPassword("Sandi#2026")
	if !strings.HasPrefix(a, "$argon2id$") {
		t.Fatalf("expected argon2id PHC prefix, got %s", a)
	}
	if a == b {
		t.Fatal("expected random salt to produce distinct hashes")
	}
	if !VerifyPassword("Sandi#2026", a) {
		t.Fatal("expected argon2 password to verify")
	}
	if VerifyPassword("Sandi#2027", a) {
		t.Fatal("expected wrong argon2 password to fail")
	}
	if PasswordNeedsUpgrade(a) {
		t.Fatal("argon2 hash should not need upgrade")
	}
	if !PasswordNeedsUpgrade(LegacySHA256Hex("Lama#2025")) {
		t.Fatal("legacy sha256 hash should need upgrade")
	}
}

func TestResetTokenAndOTPDigest(t *testing.T) {
	tok, err := CreateResetToken("jti-123", "secret-x", 15)
	if err != nil {
		t.Fatalf("CreateResetToken: %v", err)
	}
	claims, err := DecodeResetToken(tok, "secret-x")
	if err != nil || claims.JTI != "jti-123" {
		t.Fatalf("DecodeResetToken failed: claims=%v err=%v", claims, err)
	}
	if _, err := DecodeResetToken(tok, "lain"); err == nil {
		t.Fatal("expected decode with wrong secret to fail")
	}
	parts := strings.Split(tok, ".")
	payloadBytes, _ := base64.RawURLEncoding.DecodeString(parts[1])
	if strings.Contains(string(payloadBytes), "otp") {
		t.Fatal("reset token payload must not contain otp")
	}
	d1 := OTPDigest("secret-x", "jti-123", "123456")
	if d1 == OTPDigest("secret-x", "jti-123", "123457") || d1 == OTPDigest("secret-x", "jti-999", "123456") {
		t.Fatal("otp digest collision")
	}
	if strings.Contains(d1, "123456") {
		t.Fatal("otp digest must not expose plaintext otp")
	}
}

func TestUUIDLikeAndJWTRoundtrip(t *testing.T) {
	original := "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig"
	encoded := StringToUUIDLike(original)
	if !strings.Contains(encoded, "-") {
		t.Fatal("expected dashed uuid-like format")
	}
	decoded, err := UUIDLikeToString(encoded)
	if err != nil || decoded != original {
		t.Fatalf("roundtrip mismatch: decoded=%q err=%v", decoded, err)
	}

	secret := "super-secret-key"
	jwtTok, err := CreateJWT("5f8c0c8b3b9b5c002f3e93e5", "Magang", 3, secret, 24)
	if err != nil {
		t.Fatalf("CreateJWT: %v", err)
	}
	claims, err := DecodeJWT(jwtTok, secret)
	if err != nil {
		t.Fatalf("DecodeJWT: %v", err)
	}
	if claims.UserID != "5f8c0c8b3b9b5c002f3e93e5" || claims.Jobs != "Magang" || claims.Role != 3 {
		t.Fatalf("unexpected claims: %+v", claims)
	}
}

func TestObjectIDHex(t *testing.T) {
	a := NewObjectIDHex()
	b := NewObjectIDHex()
	if !IsValidObjectID(a) || !IsValidObjectID(b) {
		t.Fatalf("generated invalid ObjectID hex: %s %s", a, b)
	}
	if a == b {
		t.Fatal("expected distinct ObjectIDs")
	}
	if _, err := ParseObjectID("bad-id", "ID"); err == nil {
		t.Fatal("expected invalid id to fail")
	}
}

func TestPasswordPolicyAndEmail(t *testing.T) {
	if err := ValidatePasswordPolicy("Sandi#2026"); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	cases := []struct {
		pw  string
		msg string
	}{
		{"Ab1!", "Password minimal 8 karakter"},
		{"abcdef1!", "Password harus mengandung huruf besar (A-Z)"},
		{"ABCDEF1!", "Password harus mengandung huruf kecil (a-z)"},
		{"Abcdefg!", "Password harus mengandung angka (0-9)"},
		{"Abcdef12", "Password harus mengandung simbol (!@#$%^&*)"},
	}
	for _, tc := range cases {
		err := ValidatePasswordPolicy(tc.pw)
		if err == nil || err.Error() != tc.msg {
			t.Fatalf("password %q: expected %q, got %v", tc.pw, tc.msg, err)
		}
	}

	if !IsValidEmail("nama@gmail.com") || !IsValidEmail("a.b@mail.co.id") {
		t.Fatal("expected valid emails to pass")
	}
	for _, bad := range []string{"", "tanpa-at.com", "ganda@@mail.com", "nodomain@com", "spasi @mail.com", "@mail.com"} {
		if IsValidEmail(bad) {
			t.Fatalf("expected invalid email %q to fail", bad)
		}
	}
}

func TestTimeGeoHelpers(t *testing.T) {
	if !IsValidDatetimeFormat("2026-12-14T18:30") || IsValidDatetimeFormat("2026-12-14 18:30") {
		t.Fatal("datetime format check failed")
	}
	if got, err := FormatTime("08.30"); err != nil || got != "08:30" {
		t.Fatalf("FormatTime failed: %q %v", got, err)
	}
	if got, err := FormatDate("12 May 2003"); err != nil || got != "2003-05-12" {
		t.Fatalf("FormatDate failed: %q %v", got, err)
	}
	if got, err := FormatDate("12 may 2003"); err != nil || got != "2003-05-12" {
		t.Fatalf("FormatDate lowercase failed: %q %v", got, err)
	}

	today := time.Date(2026, 12, 14, 10, 0, 0, 0, jakartaLoc)
	if ok, err := CekTanggalKerjaAt("01 December 2026", "31 December 2026", today); err != nil || !ok {
		t.Fatalf("expected in-range: ok=%v err=%v", ok, err)
	}
	if ok, err := CekTanggalKerjaAt("01 January 2026", "30 November 2026", today); err != nil || ok {
		t.Fatalf("expected out-of-range: ok=%v err=%v", ok, err)
	}

	if d := HaversineM(-6.233, 107.089, -6.233, 107.089); d != 0 {
		t.Fatalf("expected 0, got %v", d)
	}
	oneDeg := HaversineM(0, 0, 1, 0)
	if oneDeg < 111000 || oneDeg > 111400 {
		t.Fatalf("unexpected 1 deg lat distance: %v", oneDeg)
	}
	if d := FaceDistance([]float64{1, 2}, []float64{1, 2}); d != 0 {
		t.Fatalf("expected 0 face distance, got %v", d)
	}
	if d := FaceDistance([]float64{1, 0}, []float64{0, 1}); math.Abs(d-math.Sqrt2) > 1e-9 {
		t.Fatalf("expected sqrt(2), got %v", d)
	}
	if d := FaceDistance([]float64{1}, []float64{1, 2}); !math.IsInf(d, 1) {
		t.Fatalf("expected +Inf for mismatched length, got %v", d)
	}
}

