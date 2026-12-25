package service

import (
	"crypto/tls"
	"fmt"
	"net/mail"
	"net/smtp"
	"strings"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
)

func SendResetOTP(cfg config.AppConfig, toAddr, otp string) error {
	if strings.TrimSpace(cfg.SMTPHost) == "" || strings.TrimSpace(cfg.SMTPFrom) == "" {
		return apperror.BadRequest("Layanan email belum dikonfigurasi. Hubungi admin untuk reset password.")
	}
	fromParsed, err := mail.ParseAddress(cfg.SMTPFrom)
	if err != nil {
		return apperror.Internal(fmt.Errorf("SMTP_FROM tidak valid: %w", err))
	}
	toParsed, err := mail.ParseAddress(toAddr)
	if err != nil {
		return apperror.BadRequest("Alamat email tujuan tidak valid")
	}

	body := fmt.Sprintf(
		"From: %s\r\nTo: %s\r\nSubject: Kode reset password AbsensiKu\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n"+
			"Kode OTP reset password Anda: %s\n\nKode berlaku 15 menit dan hanya bisa dipakai sekali. "+
			"Jika Anda tidak meminta reset password, abaikan email ini.\n",
		fromParsed.String(),
		toParsed.Address,
		otp,
	)

	addr := fmt.Sprintf("%s:%d", cfg.SMTPHost, cfg.SMTPPort)
	tlsCfg := &tls.Config{ServerName: cfg.SMTPHost, MinVersion: tls.VersionTLS12}

	var client *smtp.Client
	if cfg.SMTPPort == 465 {
		conn, err := tls.Dial("tcp", addr, tlsCfg)
		if err != nil {
			return apperror.Internal(err)
		}
		client, err = smtp.NewClient(conn, cfg.SMTPHost)
		if err != nil {
			_ = conn.Close()
			return apperror.Internal(err)
		}
	} else {
		var err error
		client, err = smtp.Dial(addr)
		if err != nil {
			return apperror.Internal(err)
		}
		if ok, _ := client.Extension("STARTTLS"); !ok {
			_ = client.Close()
			return apperror.InternalMsg("Server SMTP tidak mendukung STARTTLS")
		}
		if err := client.StartTLS(tlsCfg); err != nil {
			_ = client.Close()
			return apperror.Internal(err)
		}
	}
	defer client.Close()

	if cfg.SMTPUser != "" {
		auth := smtp.PlainAuth("", cfg.SMTPUser, cfg.SMTPPassword, cfg.SMTPHost)
		if err := client.Auth(auth); err != nil {
			return apperror.Internal(err)
		}
	}
	if err := client.Mail(fromParsed.Address); err != nil {
		return apperror.Internal(err)
	}
	if err := client.Rcpt(toParsed.Address); err != nil {
		return apperror.Internal(err)
	}
	w, err := client.Data()
	if err != nil {
		return apperror.Internal(err)
	}
	if _, err := w.Write([]byte(body)); err != nil {
		_ = w.Close()
		return apperror.Internal(err)
	}
	if err := w.Close(); err != nil {
		return apperror.Internal(err)
	}
	_ = client.Quit()
	return nil
}

