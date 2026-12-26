package service

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
	"absensiku/internal/core"
	"absensiku/internal/data"
	"absensiku/internal/domain"
)

const (
	OTPTTLMinutes         = 15
	MaxOTPAttempts        = 5
	AccessTTLMinutes      = 15
	SessionTTLDays        = 7
	RefreshReuseGraceSecs = 30
)

var dummyPasswordHash = core.HashPassword("bukan-password-pengguna")

type RefreshOutput struct {
	UUIDToken  string
	RefreshRaw string
}

type SignInOutput struct {
	UUIDToken  string
	RefreshRaw string
	User       domain.UserPublic
}

func sessionExpiry() time.Time {
	return time.Now().UTC().Add(time.Duration(SessionTTLDays) * 24 * time.Hour)
}

func (s *AppServices) EnsureDefaultAdmin(ctx context.Context) error {
	if !s.Config.SeedDefaultAdmin {
		return nil
	}
	if !s.Config.AppEnv.SeedAllowed() {
		slog.Warn("⚠️ SEED_DEFAULT_ADMIN diabaikan di luar development/staging", "env", s.Config.AppEnv)
		return nil
	}
	existing, err := s.Users.FindDefaultAdmin(ctx)
	if err != nil {
		return err
	}
	if existing != nil {
		return nil
	}
	password := s.Config.DefaultAdminPassword
	if password == "" {
		slog.Warn("⚠️ SEED_DEFAULT_ADMIN=true tetapi DEFAULT_ADMIN_PASSWORD kosong; admin default tidak dibuat")
		return nil
	}
	if s.Config.AppEnv != config.EnvDevelopment {
		if err := core.ValidatePasswordPolicy(password); err != nil {
			return apperror.InternalMsg(fmt.Sprintf("DEFAULT_ADMIN_PASSWORD: %v", err))
		}
	}
	_, err = s.Users.Insert(ctx, domain.User{
		Nama:         data.DefaultAdminName,
		Email:        data.DefaultAdminEmail,
		Password:     core.HashPassword(password),
		Departement:  data.DefaultAdminDept,
		Jobs:         data.DefaultAdminJob,
		Role:         1,
		PhotoProfile: data.DefaultAvatarURL,
		NIP:          core.GenerateNIP(core.NowJakarta()),
	})
	return err
}

func (s *AppServices) SignIn(ctx context.Context, email, password, jobs string) (*SignInOutput, error) {
	if strings.TrimSpace(email) == "" {
		return nil, apperror.BadRequestKey("auth.email_required")
	}
	if password == "" {
		return nil, apperror.BadRequestKey("auth.password_required")
	}
	canonJobs := CanonicalJob(jobs)
	if canonJobs == "" || strings.EqualFold(canonJobs, "none") {
		return nil, apperror.BadRequestKey("auth.jobs_required")
	}

	_ = s.EnsureDefaultAdmin(ctx)

	foundUser, err := s.Users.FindByEmailAndJobs(ctx, strings.ToLower(strings.TrimSpace(email)), canonJobs)
	if err != nil {
		return nil, err
	}
	if foundUser == nil || !core.VerifyPassword(password, foundUser.Password) {
		if foundUser == nil {
			_ = core.VerifyPassword(password, dummyPasswordHash)
		}
		return nil, apperror.UnauthorizedKey("auth.invalid_credentials")
	}

	if core.PasswordNeedsUpgrade(foundUser.Password) {
		if err := s.Users.UpdateFields(ctx, foundUser.ID, map[string]any{
			"password": core.HashPassword(password),
		}); err != nil {
			slog.Warn("⚠️ gagal upgrade hash password ke Argon2", "error", err)
		}
	}

	if foundUser.Jobs == "Magang" || foundUser.Jobs == "Karyawan" {
		if foundUser.MulaiKerja == "" || foundUser.AkhirKerja == "" {
			return nil, apperror.ForbiddenKey("auth.account_pending")
		}
		active, err := core.CekTanggalKerja(foundUser.MulaiKerja, foundUser.AkhirKerja)
		if err != nil {
			return nil, apperror.BadRequestKey("auth.invalid_work_date", err)
		}
		if !active {
			return nil, apperror.ForbiddenKey("auth.account_expired_or_unstarted")
		}
	} else if foundUser.Jobs != "Admin" && foundUser.Jobs != "Sub Admin" {
		return nil, apperror.BadRequestKey("auth.wrong_jobs")
	}

	jwtStr, err := core.CreateAccessJWT(foundUser.ID, foundUser.Jobs, foundUser.Role, s.Config.SecretKey, AccessTTLMinutes)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	uuidToken := core.StringToUUIDLike(jwtStr)
	refreshRaw, err := s.issueSession(ctx, foundUser.ID, uuid.NewString(), sessionExpiry())
	if err != nil {
		return nil, err
	}
	return &SignInOutput{
		UUIDToken:  uuidToken,
		RefreshRaw: refreshRaw,
		User:       s.ToPublicUser(ctx, *foundUser),
	}, nil
}

func (s *AppServices) issueSession(ctx context.Context, userID, familyID string, expiresAt time.Time) (string, error) {
	raw := strings.ReplaceAll(uuid.NewString(), "-", "") + strings.ReplaceAll(uuid.NewString(), "-", "")
	err := s.Sessions.Insert(ctx, domain.SessionRecord{
		TokenHash:        core.SHA256Hex(raw),
		FamilyID:         familyID,
		UserID:           userID,
		SessionExpiresAt: expiresAt,
		Used:             false,
	})
	if err != nil {
		return "", err
	}
	return raw, nil
}

func (s *AppServices) RefreshSession(ctx context.Context, raw string) (*RefreshOutput, error) {
	unauth := func() error { return apperror.UnauthorizedKey("auth.session_ended") }
	hash := core.SHA256Hex(raw)
	doc, err := s.Sessions.FindByHash(ctx, hash)
	if err != nil {
		return nil, err
	}
	if doc == nil {
		return nil, unauth()
	}

	now := time.Now().UTC()
	if !doc.SessionExpiresAt.After(now) {
		_ = s.Sessions.DeleteFamily(ctx, doc.FamilyID)
		return nil, unauth()
	}
	if doc.Used {
		withinGrace := doc.UsedAt != nil && now.Sub(*doc.UsedAt).Seconds() < RefreshReuseGraceSecs
		if !withinGrace {
			_ = s.Sessions.DeleteFamily(ctx, doc.FamilyID)
		}
		return nil, unauth()
	}
	ok, err := s.Sessions.MarkUsed(ctx, hash)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, unauth()
	}

	user, err := s.Users.FindByID(ctx, doc.UserID)
	if err != nil {
		return nil, err
	}
	if user == nil {
		_ = s.Sessions.DeleteFamily(ctx, doc.FamilyID)
		return nil, unauth()
	}

	access, err := core.CreateAccessJWT(doc.UserID, user.Jobs, user.Role, s.Config.SecretKey, AccessTTLMinutes)
	if err != nil {
		return nil, apperror.Internal(err)
	}
	refreshRaw, err := s.issueSession(ctx, doc.UserID, doc.FamilyID, doc.SessionExpiresAt)
	if err != nil {
		return nil, err
	}
	return &RefreshOutput{
		UUIDToken:  core.StringToUUIDLike(access),
		RefreshRaw: refreshRaw,
	}, nil
}

func (s *AppServices) RevokeSession(ctx context.Context, raw string) error {
	doc, err := s.Sessions.FindByHash(ctx, core.SHA256Hex(raw))
	if err != nil {
		return err
	}
	if doc != nil {
		return s.Sessions.DeleteFamily(ctx, doc.FamilyID)
	}
	return nil
}

func (s *AppServices) ChangePassword(ctx context.Context, userID, oldPW, newPW, confirmPW string) error {
	if newPW == "" || newPW != confirmPW {
		return apperror.BadRequestKey("auth.password_mismatch")
	}
	if err := core.ValidatePasswordPolicy(newPW); err != nil {
		return err
	}
	limiterKey := "change-password:" + userID
	if err := s.Limiter.EnsureAllowed(ctx, limiterKey); err != nil {
		return err
	}
	user, err := s.Users.FindByID(ctx, userID)
	if err != nil {
		return err
	}
	if user == nil {
		return apperror.UnauthorizedKey("common.user_not_found")
	}
	if !core.VerifyPassword(oldPW, user.Password) {
		s.Limiter.RecordFailure(ctx, limiterKey)
		return apperror.BadRequestKey("auth.old_password_wrong")
	}
	s.Limiter.Clear(ctx, limiterKey)
	return s.Users.UpdateFields(ctx, userID, map[string]any{
		"password": core.HashPassword(newPW),
	})
}

func randomSixDigitOTP() string {
	var b [4]byte
	_, _ = rand.Read(b[:])
	n := binary.BigEndian.Uint32(b[:]) % 1_000_000
	return fmt.Sprintf("%06d", n)
}

func (s *AppServices) RequestForgetOTP(ctx context.Context, email, jobs string) (string, error) {
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	limiterKey := "forget:" + emailNorm
	if err := s.Limiter.EnsureAllowed(ctx, limiterKey); err != nil {
		return "", err
	}
	s.Limiter.RecordFailure(ctx, limiterKey)

	jti := uuid.NewString()
	user, err := s.Users.FindByEmailAndJobs(ctx, emailNorm, CanonicalJob(jobs))
	if err != nil {
		return "", err
	}
	if user != nil {
		otp := randomSixDigitOTP()
		expiresAt := time.Now().UTC().Add(time.Duration(OTPTTLMinutes) * time.Minute)
		if err := s.Resets.Insert(ctx, domain.ResetRecord{
			JTI:       jti,
			Email:     user.Email,
			OTPDigest: core.OTPDigest(s.Config.SecretKey, jti, otp),
			Attempts:  0,
			Used:      false,
			ExpiresAt: expiresAt,
		}); err != nil {
			return "", err
		}
		if err := SendResetOTP(ctx, s.Config, user.Email, otp); err != nil {
			slog.Error("❌ gagal mengirim OTP reset password", "error", err)
		}
	}
	tok, err := core.CreateResetToken(jti, s.Config.SecretKey, OTPTTLMinutes)
	if err != nil {
		return "", apperror.Internal(err)
	}
	return tok, nil
}

func (s *AppServices) ResetPasswordWithOTP(ctx context.Context, token, otp, newPW string) error {
	if newPW == "" {
		return apperror.BadRequestKey("auth.new_password_required")
	}
	if err := core.ValidatePasswordPolicy(newPW); err != nil {
		return err
	}
	invalid := func() error { return apperror.BadRequestKey("auth.otp_invalid_or_expired") }

	claims, err := core.DecodeResetToken(token, s.Config.SecretKey)
	if err != nil {
		return invalid()
	}
	limiterKey := "reset:" + claims.JTI
	if err := s.Limiter.EnsureAllowed(ctx, limiterKey); err != nil {
		return err
	}
	record, err := s.Resets.FindByJTI(ctx, claims.JTI)
	if err != nil {
		return err
	}
	if record == nil || record.Used || !record.ExpiresAt.After(time.Now().UTC()) {
		return invalid()
	}

	given := core.OTPDigest(s.Config.SecretKey, claims.JTI, strings.TrimSpace(otp))
	if !core.ConstantTimeEq([]byte(given), []byte(record.OTPDigest)) {
		s.Limiter.RecordFailure(ctx, limiterKey)
		attempts, err := s.Resets.IncrementAttempts(ctx, claims.JTI)
		if err != nil {
			return err
		}
		if attempts >= MaxOTPAttempts {
			_, _ = s.Resets.MarkUsed(ctx, claims.JTI)
		}
		return apperror.BadRequestKey("auth.otp_wrong")
	}

	ok, err := s.Resets.MarkUsed(ctx, claims.JTI)
	if err != nil {
		return err
	}
	if !ok {
		return invalid()
	}
	s.Limiter.Clear(ctx, limiterKey)
	return s.Users.UpdatePasswordByEmail(ctx, record.Email, core.HashPassword(newPW))
}
