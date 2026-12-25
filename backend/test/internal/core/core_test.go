package core_test

import (
	"encoding/base64"
	"errors"
	"math"
	"strings"
	"testing"
	"time"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
)

func TestPasswordHashingAndVerify(t *testing.T) {
	t.Run("Positive/SHA256AndArgon2", func(t *testing.T) {
		expected := "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9"
		if got := core.LegacySHA256Hex("admin123"); got != expected {
			t.Fatalf("expected %s, got %s", expected, got)
		}
		if !core.VerifyPassword("admin123", expected) {
			t.Fatal("expected legacy admin123 password to verify")
		}

		a := core.HashPassword("Sandi#2026")
		b := core.HashPassword("Sandi#2026")
		if !strings.HasPrefix(a, "$argon2id$") {
			t.Fatalf("expected argon2id PHC prefix, got %s", a)
		}
		if a == b {
			t.Fatal("expected random salt to produce distinct hashes")
		}
		if !core.VerifyPassword("Sandi#2026", a) {
			t.Fatal("expected argon2 password to verify")
		}
		if core.PasswordNeedsUpgrade(a) {
			t.Fatal("argon2 hash should not need upgrade")
		}
	})

	t.Run("Negative/WrongPasswordAndMalformedHash", func(t *testing.T) {
		legacy := core.LegacySHA256Hex("admin123")
		if core.VerifyPassword("wrong", legacy) {
			t.Fatal("expected wrong SHA-256 password to fail")
		}
		if core.VerifyPassword("", legacy) {
			t.Fatal("expected empty password to fail")
		}
		if !core.PasswordNeedsUpgrade(core.LegacySHA256Hex("Lama#2025")) {
			t.Fatal("legacy sha256 hash should require upgrade")
		}

		hashed := core.HashPassword("Sandi#2026")
		if core.VerifyPassword("Sandi#2027", hashed) {
			t.Fatal("expected wrong argon2 password to fail")
		}
		for _, badHash := range []string{"", "$argon2id$invalid", "$argon2id$v=99$m=0,t=0,p=0$aa$bb", "not-a-hash"} {
			if core.VerifyPassword("Sandi#2026", badHash) {
				t.Fatalf("expected malformed hash %q to fail verification", badHash)
			}
		}
	})
}

func TestResetTokenAndJWTRoundtrip(t *testing.T) {
	t.Run("Positive/ValidTokensAndDigests", func(t *testing.T) {
		tok, err := core.CreateResetToken("jti-123", "secret-x", 15)
		if err != nil {
			t.Fatalf("CreateResetToken: %v", err)
		}
		claims, err := core.DecodeResetToken(tok, "secret-x")
		if err != nil || claims.JTI != "jti-123" {
			t.Fatalf("DecodeResetToken failed: claims=%v err=%v", claims, err)
		}
		parts := strings.Split(tok, ".")
		payloadBytes, _ := base64.RawURLEncoding.DecodeString(parts[1])
		if strings.Contains(string(payloadBytes), "otp") {
			t.Fatal("reset token payload must not contain otp")
		}

		d1 := core.OTPDigest("secret-x", "jti-123", "123456")
		if d1 == core.OTPDigest("secret-x", "jti-123", "123457") || d1 == core.OTPDigest("secret-x", "jti-999", "123456") {
			t.Fatal("otp digest collision")
		}
		if strings.Contains(d1, "123456") {
			t.Fatal("otp digest must not expose plaintext otp")
		}

		original := "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig"
		encoded := core.StringToUUIDLike(original)
		if !strings.Contains(encoded, "-") {
			t.Fatal("expected dashed uuid-like format")
		}
		decoded, err := core.UUIDLikeToString(encoded)
		if err != nil || decoded != original {
			t.Fatalf("roundtrip mismatch: decoded=%q err=%v", decoded, err)
		}

		secret := "super-secret-key"
		jwtTok, err := core.CreateAccessJWT("5f8c0c8b3b9b5c002f3e93e5", "Magang", 3, secret, 24*60)
		if err != nil {
			t.Fatalf("CreateAccessJWT: %v", err)
		}
		jwtClaims, err := core.DecodeJWT(jwtTok, secret)
		if err != nil {
			t.Fatalf("DecodeJWT: %v", err)
		}
		if jwtClaims.UserID != "5f8c0c8b3b9b5c002f3e93e5" || jwtClaims.Jobs != "Magang" || jwtClaims.Role != 3 {
			t.Fatalf("unexpected claims: %+v", jwtClaims)
		}
	})

	t.Run("Negative/TamperedOrWrongSecretTokens", func(t *testing.T) {
		tok, _ := core.CreateResetToken("jti-123", "secret-x", 15)
		if _, err := core.DecodeResetToken(tok, "lain"); err == nil {
			t.Fatal("expected decode with wrong secret to fail")
		}
		if _, err := core.DecodeResetToken("not-a-jwt", "secret-x"); err == nil {
			t.Fatal("expected malformed reset token to fail")
		}

		jwtTok, _ := core.CreateAccessJWT("5f8c0c8b3b9b5c002f3e93e5", "Magang", 3, "secret-a", 60)
		if _, err := core.DecodeJWT(jwtTok, "secret-b"); err == nil {
			t.Fatal("expected access JWT with wrong secret to fail")
		}
		if _, err := core.DecodeJWT("", "secret-a"); err == nil {
			t.Fatal("expected empty JWT to fail")
		}
		if _, err := core.UUIDLikeToString("not-valid-base64!!!"); err == nil {
			t.Fatal("expected invalid UUID-like string decode to fail")
		}
	})
}

func TestCSRFAndDocsTokens(t *testing.T) {
	secret := "test-csrf-and-docs-secret-key"

	t.Run("Positive/CSRFCookieAndDocsJWTRoundtrip", func(t *testing.T) {
		tok := core.CreateCSRFToken(secret)
		if !core.VerifyCSRFToken(tok, secret) {
			t.Fatalf("expected newly created CSRF token to verify: %q", tok)
		}

		docsTok, err := core.CreateDocsToken("5f8c0c8b3b9b5c002f3e93e5", 1, true, secret, 60)
		if err != nil {
			t.Fatalf("CreateDocsToken: %v", err)
		}
		claims, err := core.DecodeDocsToken(docsTok, secret)
		if err != nil || claims.Role != 1 || !claims.KeyVerified {
			t.Fatalf("unexpected docs claims: %+v err=%v", claims, err)
		}
	})

	t.Run("Negative/TamperedCSRFAndWrongSecretDocsJWT", func(t *testing.T) {
		tok := core.CreateCSRFToken(secret)
		if core.VerifyCSRFToken(tok, "wrong-secret") {
			t.Fatal("expected wrong secret CSRF verification to fail")
		}
		if core.VerifyCSRFToken(tok+"x", secret) || core.VerifyCSRFToken("invalid.token", secret) || core.VerifyCSRFToken("", secret) {
			t.Fatal("expected tampered or empty CSRF token to fail")
		}

		docsTok, _ := core.CreateDocsToken("5f8c0c8b3b9b5c002f3e93e5", 1, true, secret, 60)
		if _, err := core.DecodeDocsToken(docsTok, "wrong-secret"); err == nil {
			t.Fatal("expected wrong secret docs token decode to fail")
		}
	})
}

func TestObjectIDHex(t *testing.T) {
	t.Run("Positive/GenerateAndParse", func(t *testing.T) {
		a := core.NewObjectIDHex()
		b := core.NewObjectIDHex()
		if !core.IsValidObjectID(a) || !core.IsValidObjectID(b) {
			t.Fatalf("generated invalid ObjectID hex: %s %s", a, b)
		}
		if a == b {
			t.Fatal("expected distinct ObjectIDs")
		}
		upper := "  5F8C0C8B3B9B5C002F3E93E5 "
		parsed, err := core.ParseObjectID(upper, "label.user_id")
		if err != nil || parsed != "5f8c0c8b3b9b5c002f3e93e5" {
			t.Fatalf("expected trimmed lowercase ObjectID, got %q err=%v", parsed, err)
		}
	})

	t.Run("Negative/InvalidHexLengthOrChars", func(t *testing.T) {
		for _, bad := range []string{"", "bad-id", "5f8c0c8b3b9b5c002f3e93e", "5f8c0c8b3b9b5c002f3e93ez"} {
			if core.IsValidObjectID(bad) {
				t.Fatalf("expected %q to be invalid ObjectID", bad)
			}
			_, err := core.ParseObjectID(bad, "label.user_id")
			var appErr *apperror.AppError
			if !errors.As(err, &appErr) || appErr.Kind != apperror.KindBadRequest {
				t.Fatalf("expected BadRequest AppError for %q, got %v", bad, err)
			}
			if got := appErr.LocalizedMessage("zh"); !strings.Contains(got, "用户 ID") {
				t.Fatalf("expected zh label translation, got %q", got)
			}
		}
	})
}

func TestPasswordPolicyAndEmail(t *testing.T) {
	t.Run("Positive/StrongPasswordAndValidEmails", func(t *testing.T) {
		if err := core.ValidatePasswordPolicy("Sandi#2026"); err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		for _, okEmail := range []string{"nama@gmail.com", "a.b@mail.co.id"} {
			if !core.IsValidEmail(okEmail) {
				t.Fatalf("expected valid email %q to pass", okEmail)
			}
		}
	})

	t.Run("Negative/WeakPasswordsAndBadEmails", func(t *testing.T) {
		cases := []struct {
			pw    string
			msgID string
			msgEN string
			msgZH string
		}{
			{"Ab1!", "Password minimal 8 karakter", "Password must be at least 8 characters", "密码至少需要 8 个字符"},
			{"abcdef1!", "Password harus mengandung huruf besar (A-Z)", "Password must contain an uppercase letter (A-Z)", "密码必须包含大写字母 (A-Z)"},
			{"ABCDEF1!", "Password harus mengandung huruf kecil (a-z)", "Password must contain a lowercase letter (a-z)", "密码必须包含小写字母 (a-z)"},
			{"Abcdefg!", "Password harus mengandung angka (0-9)", "Password must contain a number (0-9)", "密码必须包含数字 (0-9)"},
			{"Abcdef12", "Password harus mengandung simbol (!@#$%^&*)", "Password must contain a symbol (!@#$%^&*)", "密码必须包含特殊符号 (!@#$%^&*)"},
		}
		for _, tc := range cases {
			err := core.ValidatePasswordPolicy(tc.pw)
			if err == nil || err.Error() != tc.msgID {
				t.Fatalf("password %q: expected %q, got %v", tc.pw, tc.msgID, err)
			}
			var appErr *apperror.AppError
			if !errors.As(err, &appErr) {
				t.Fatalf("expected AppError for %q", tc.pw)
			}
			if got := appErr.LocalizedMessage("en"); got != tc.msgEN {
				t.Fatalf("password %q en: got %q, want %q", tc.pw, got, tc.msgEN)
			}
			if got := appErr.LocalizedMessage("zh"); got != tc.msgZH {
				t.Fatalf("password %q zh: got %q, want %q", tc.pw, got, tc.msgZH)
			}
		}

		for _, bad := range []string{"", "tanpa-at.com", "ganda@@mail.com", "nodomain@com", "spasi @mail.com", "@mail.com", "user@.com", "user@domain."} {
			if core.IsValidEmail(bad) {
				t.Fatalf("expected invalid email %q to fail", bad)
			}
		}
	})
}

func TestTimeGeoHelpers(t *testing.T) {
	t.Run("Positive/DatesHaversineAndFaceDistance", func(t *testing.T) {
		parsed, err := core.ParseTanggalIndoEn("12 may 2003")
		if err != nil || parsed.Format("2006-01-02") != "2003-05-12" {
			t.Fatalf("ParseTanggalIndoEn lowercase failed: %v %v", parsed, err)
		}

		today := time.Date(2026, 12, 14, 10, 0, 0, 0, core.JakartaLocation())
		if ok, err := core.CekTanggalKerjaAt("01 December 2026", "31 December 2026", today); err != nil || !ok {
			t.Fatalf("expected in-range: ok=%v err=%v", ok, err)
		}

		if d := core.HaversineM(-6.233, 107.089, -6.233, 107.089); d != 0 {
			t.Fatalf("expected 0, got %v", d)
		}
		oneDeg := core.HaversineM(0, 0, 1, 0)
		if oneDeg < 111000 || oneDeg > 111400 {
			t.Fatalf("unexpected 1 deg lat distance: %v", oneDeg)
		}
		if d := core.FaceDistance([]float64{1, 2}, []float64{1, 2}); d != 0 {
			t.Fatalf("expected 0 face distance, got %v", d)
		}
		if d := core.FaceDistance([]float64{1, 0}, []float64{0, 1}); math.Abs(d-math.Sqrt2) > 1e-9 {
			t.Fatalf("expected sqrt(2), got %v", d)
		}
	})

	t.Run("Negative/OutOfRangeDatesAndInvalidFaceVectors", func(t *testing.T) {
		if _, err := core.ParseTanggalIndoEn("32 InvalidMonth 2026"); err == nil {
			t.Fatal("expected invalid date string to fail")
		}
		today := time.Date(2026, 12, 14, 10, 0, 0, 0, core.JakartaLocation())
		if ok, err := core.CekTanggalKerjaAt("01 January 2026", "30 November 2026", today); err != nil || ok {
			t.Fatalf("expected out-of-range: ok=%v err=%v", ok, err)
		}
		if _, err := core.CekTanggalKerjaAt("bad-start", "31 December 2026", today); err == nil {
			t.Fatal("expected invalid start date to fail")
		}
		if d := core.FaceDistance([]float64{1}, []float64{1, 2}); !math.IsInf(d, 1) {
			t.Fatalf("expected +Inf for mismatched length, got %v", d)
		}
		if d := core.FaceDistance(nil, nil); !math.IsInf(d, 1) {
			t.Fatalf("expected +Inf for empty face vectors, got %v", d)
		}
	})
}
