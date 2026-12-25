package dto

import "absensiku/internal/domain"

type SignInRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Jobs     string `json:"jobs"`
}

type SignInResponse struct {
	Result   string            `json:"result"`
	Redirect string            `json:"redirect"`
	Msg      string            `json:"msg"`
	User     domain.UserPublic `json:"user"`
}

type MeResponse struct {
	Result string            `json:"result"`
	User   domain.UserPublic `json:"user"`
}

type ChangePasswordRequest struct {
	PasswordLama       string `json:"password_lama"`
	PasswordBaru       string `json:"password_baru"`
	KonfirmasiPassword string `json:"konfirmasi_password"`
}

type ForgetRequest struct {
	Email string `json:"email"`
	Jobs  string `json:"jobs"`
}

type ForgetResponse struct {
	Result string `json:"result"`
	Msg    string `json:"msg"`
	Token  string `json:"token"`
}

type ForgetOtpRequest struct {
	Token        string `json:"token"`
	OTP          string `json:"otp"`
	PasswordBaru string `json:"password_baru"`
}

