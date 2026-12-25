package apperror

import (
	"errors"
	"log/slog"
	"net/http"
	"sync/atomic"

	"github.com/gofiber/fiber/v2"
)

var prodMode atomic.Bool

// SetProduction configures whether internal error messages are redacted.
func SetProduction(prod bool) {
	prodMode.Store(prod)
}

type Kind int

const (
	KindBadRequest Kind = iota
	KindUnauthorized
	KindForbidden
	KindTooManyRequests
	KindInternal
)

type AppError struct {
	Kind    Kind
	Message string
	Err     error
}

func (e *AppError) Error() string {
	if e.Message != "" {
		return e.Message
	}
	if e.Err != nil {
		return e.Err.Error()
	}
	return "unknown error"
}

func (e *AppError) Unwrap() error {
	return e.Err
}

func BadRequest(msg string) *AppError {
	return &AppError{Kind: KindBadRequest, Message: msg}
}

func Unauthorized(msg string) *AppError {
	return &AppError{Kind: KindUnauthorized, Message: msg}
}

func Forbidden(msg string) *AppError {
	return &AppError{Kind: KindForbidden, Message: msg}
}

func TooManyRequests(msg string) *AppError {
	return &AppError{Kind: KindTooManyRequests, Message: msg}
}

func Internal(err error) *AppError {
	if err == nil {
		return &AppError{Kind: KindInternal, Message: "Terjadi kesalahan internal"}
	}
	return &AppError{Kind: KindInternal, Message: err.Error(), Err: err}
}

func InternalMsg(msg string) *AppError {
	return &AppError{Kind: KindInternal, Message: msg}
}

func RedactInternal(msg string, production bool) string {
	if production {
		return "Terjadi kesalahan internal"
	}
	return msg
}

// FiberErrorHandler translates AppError and Fiber errors to the unified JSON contract.
func FiberErrorHandler(c *fiber.Ctx, err error) error {
	var appErr *AppError
	if errors.As(err, &appErr) {
		switch appErr.Kind {
		case KindBadRequest:
			return c.Status(http.StatusBadRequest).JSON(fiber.Map{
				"result": "error",
				"msg":    appErr.Message,
			})
		case KindUnauthorized:
			return c.Status(http.StatusUnauthorized).JSON(fiber.Map{
				"result":   "error",
				"msg":      appErr.Message,
				"redirect": "/sign-in",
			})
		case KindForbidden:
			return c.Status(http.StatusForbidden).JSON(fiber.Map{
				"result": "error",
				"msg":    appErr.Message,
			})
		case KindTooManyRequests:
			return c.Status(http.StatusTooManyRequests).JSON(fiber.Map{
				"result": "error",
				"msg":    appErr.Message,
			})
		case KindInternal:
			slog.Error("internal error", "error", appErr.Message)
			return c.Status(http.StatusInternalServerError).JSON(fiber.Map{
				"result": "error",
				"msg":    RedactInternal(appErr.Message, prodMode.Load()),
			})
		}
	}

	var fiberErr *fiber.Error
	if errors.As(err, &fiberErr) {
		if fiberErr.Code == http.StatusNotFound {
			return c.Status(http.StatusNotFound).JSON(fiber.Map{
				"result": "error",
				"msg":    "Endpoint tidak ditemukan",
			})
		}
		return c.Status(fiberErr.Code).JSON(fiber.Map{
			"result": "error",
			"msg":    fiberErr.Message,
		})
	}

	slog.Error("unhandled error", "error", err)
	return c.Status(http.StatusInternalServerError).JSON(fiber.Map{
		"result": "error",
		"msg":    RedactInternal(err.Error(), prodMode.Load()),
	})
}

