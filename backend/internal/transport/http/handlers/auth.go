package handlers

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/dto"
	"absensiku/internal/service"
	httptransport "absensiku/internal/transport/http"
	"absensiku/internal/transport/http/middleware"
)

const (
	RefreshCookie = "refresh_token"
	refreshPath   = "/api/auth"
)

type AuthHandler struct {
	State *httptransport.AppState
}

func setSessionCookies(c *fiber.Ctx, secure bool, access, refresh string) {
	c.Cookie(&fiber.Cookie{
		Name:     "token_key",
		Value:    access,
		Path:     "/",
		HTTPOnly: true,
		Secure:   secure,
		SameSite: "Lax",
		MaxAge:   service.AccessTTLMinutes * 60,
	})
	c.Cookie(&fiber.Cookie{
		Name:     RefreshCookie,
		Value:    refresh,
		Path:     refreshPath,
		HTTPOnly: true,
		Secure:   secure,
		SameSite: "Strict",
		MaxAge:   service.SessionTTLDays * 24 * 60 * 60,
	})
}

func (h AuthHandler) SignIn(c *fiber.Ctx) error {
	var body dto.SignInRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload login tidak valid")
	}

	ip := middleware.ClientIP(c, h.State.Config.TrustProxy)
	ipKey := "signin-ip:" + ip
	limitKey := "signin:" + strings.ToLower(strings.TrimSpace(body.Email)) + ":" + strings.TrimSpace(body.Jobs)

	ctx := c.UserContext()
	if err := h.State.Services.Limiter.EnsureAllowed(ctx, ipKey); err != nil {
		return err
	}
	if err := h.State.Services.Limiter.EnsureAllowed(ctx, limitKey); err != nil {
		return err
	}

	out, err := h.State.Services.SignIn(ctx, body.Email, body.Password, body.Jobs)
	if err != nil {
		var appErr *apperror.AppError
		if errors.As(err, &appErr) && appErr.Kind == apperror.KindUnauthorized {
			h.State.Services.Limiter.RecordFailure(ctx, limitKey)
			h.State.Services.Limiter.RecordFailureMax(ctx, ipKey, service.IPSignInMaxFailures)
		}
		return err
	}
	h.State.Services.Limiter.Clear(ctx, limitKey)

	setSessionCookies(c, h.State.Config.IsHTTPS(), out.UUIDToken, out.RefreshRaw)
	return c.Status(http.StatusOK).JSON(dto.SignInResponse{
		Result:   "success",
		Redirect: "/dashboard",
		Msg:      "Login berhasil!",
		User:     out.User,
	})
}

func (h AuthHandler) Refresh(c *fiber.Ctx) error {
	raw := c.Cookies(RefreshCookie)
	if raw == "" {
		return apperror.Unauthorized("Sesi tidak ditemukan, silakan login")
	}
	out, err := h.State.Services.RefreshSession(c.UserContext(), raw)
	if err != nil {
		return err
	}
	setSessionCookies(c, h.State.Config.IsHTTPS(), out.UUIDToken, out.RefreshRaw)
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    "Sesi diperbarui",
	})
}

func (h AuthHandler) Logout(c *fiber.Ctx) error {
	if raw := c.Cookies(RefreshCookie); raw != "" {
		if err := h.State.Services.RevokeSession(c.UserContext(), raw); err != nil {
			slog.Warn("gagal mencabut sesi saat logout", "error", err)
		}
	}
	expired := time.Unix(1, 0)
	c.Cookie(&fiber.Cookie{Name: "token_key", Value: "", Path: "/", Expires: expired, MaxAge: -1, HTTPOnly: true})
	c.Cookie(&fiber.Cookie{Name: "csrf_token", Value: "", Path: "/", Expires: expired, MaxAge: -1, HTTPOnly: true})
	c.Cookie(&fiber.Cookie{Name: RefreshCookie, Value: "", Path: refreshPath, Expires: expired, MaxAge: -1, HTTPOnly: true})
	return c.Status(http.StatusOK).JSON(dto.RedirectMessageResponse{
		Result:   "success",
		Redirect: "/sign-in",
		Msg:      "Logout berhasil",
	})
}

func (h AuthHandler) Me(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	user, err := h.State.Services.GetUserProfile(c.UserContext(), oid)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MeResponse{
		Result: "success",
		User:   user,
	})
}

func (h AuthHandler) ChangePassword(c *fiber.Ctx) error {
	claims := middleware.GetClaims(c)
	oid, err := core.ParseObjectID(claims.UserID, "User ID")
	if err != nil {
		return err
	}
	var body dto.ChangePasswordRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	if err := h.State.Services.ChangePassword(c.UserContext(), oid, body.PasswordLama, body.PasswordBaru, body.KonfirmasiPassword); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.MessageResponse{
		Result: "success",
		Msg:    "Password berhasil diubah",
	})
}

func (h AuthHandler) ForgetPassword(c *fiber.Ctx) error {
	var body dto.ForgetRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	token, err := h.State.Services.RequestForgetOTP(c.UserContext(), body.Email, body.Jobs)
	if err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.ForgetResponse{
		Result: "success",
		Msg:    "Kode OTP sudah dikirim ke email Anda (berlaku 15 menit)",
		Token:  token,
	})
}

func (h AuthHandler) ForgetPasswordOTP(c *fiber.Ctx) error {
	var body dto.ForgetOtpRequest
	if err := c.BodyParser(&body); err != nil {
		return apperror.BadRequest("Payload tidak valid")
	}
	if err := h.State.Services.ResetPasswordWithOTP(c.UserContext(), body.Token, body.OTP, body.PasswordBaru); err != nil {
		return err
	}
	return c.Status(http.StatusOK).JSON(dto.RedirectMessageResponse{
		Result:   "success",
		Msg:      "Password berhasil direset",
		Redirect: "/sign-in",
	})
}
