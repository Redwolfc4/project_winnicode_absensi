package apperror

import (
	"errors"
	"log/slog"
	"net/http"
	"sync/atomic"

	"github.com/gofiber/fiber/v2"

	"absensiku/internal/i18n"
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
	Key     string
	Args    []any
	Err     error
}

func (e *AppError) Error() string {
	return e.LocalizedMessage(i18n.DefaultLocale)
}

// LocalizedMessage renders the error message in lang if Key is set, or falls back to Message.
func (e *AppError) LocalizedMessage(lang string) string {
	if e.Key != "" {
		return i18n.TLang(lang, e.Key, e.Args...)
	}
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

func BadRequestKey(key string, args ...any) *AppError {
	return &AppError{Kind: KindBadRequest, Key: key, Args: args}
}

func Unauthorized(msg string) *AppError {
	return &AppError{Kind: KindUnauthorized, Message: msg}
}

func UnauthorizedKey(key string, args ...any) *AppError {
	return &AppError{Kind: KindUnauthorized, Key: key, Args: args}
}

func Forbidden(msg string) *AppError {
	return &AppError{Kind: KindForbidden, Message: msg}
}

func ForbiddenKey(key string, args ...any) *AppError {
	return &AppError{Kind: KindForbidden, Key: key, Args: args}
}

func TooManyRequests(msg string) *AppError {
	return &AppError{Kind: KindTooManyRequests, Message: msg}
}

func TooManyRequestsKey(key string, args ...any) *AppError {
	return &AppError{Kind: KindTooManyRequests, Key: key, Args: args}
}

func Internal(err error) *AppError {
	if err == nil {
		return &AppError{Kind: KindInternal, Key: "common.internal_error"}
	}
	return &AppError{Kind: KindInternal, Message: err.Error(), Err: err}
}

func InternalMsg(msg string) *AppError {
	return &AppError{Kind: KindInternal, Message: msg}
}

func InternalKey(key string, args ...any) *AppError {
	return &AppError{Kind: KindInternal, Key: key, Args: args}
}

func RedactInternal(msg string, production bool, lang ...string) string {
	if production {
		target := i18n.DefaultLocale
		if len(lang) > 0 && lang[0] != "" {
			target = lang[0]
		}
		return i18n.TLang(target, "common.internal_error")
	}
	return msg
}

func requestLocale(c *fiber.Ctx) string {
	if lang := i18n.FromContext(c.UserContext()); lang != i18n.DefaultLocale {
		return lang
	}
	return i18n.ResolveRequestLocale(
		c.Query("lang"),
		c.Get("X-Lang"),
		c.Get(fiber.HeaderAcceptLanguage),
	)
}

// FiberErrorHandler translates AppError and Fiber errors to the unified JSON contract.
func FiberErrorHandler(c *fiber.Ctx, err error) error {
	lang := requestLocale(c)
	var appErr *AppError
	if errors.As(err, &appErr) {
		msg := appErr.LocalizedMessage(lang)
		switch appErr.Kind {
		case KindBadRequest:
			return c.Status(http.StatusBadRequest).JSON(fiber.Map{
				"result": "error",
				"msg":    msg,
			})
		case KindUnauthorized:
			return c.Status(http.StatusUnauthorized).JSON(fiber.Map{
				"result":   "error",
				"msg":      msg,
				"redirect": "/sign-in",
			})
		case KindForbidden:
			return c.Status(http.StatusForbidden).JSON(fiber.Map{
				"result": "error",
				"msg":    msg,
			})
		case KindTooManyRequests:
			return c.Status(http.StatusTooManyRequests).JSON(fiber.Map{
				"result": "error",
				"msg":    msg,
			})
		case KindInternal:
			slog.Error("internal error", "error", appErr.Error())
			return c.Status(http.StatusInternalServerError).JSON(fiber.Map{
				"result": "error",
				"msg":    RedactInternal(msg, prodMode.Load(), lang),
			})
		}
	}

	var fiberErr *fiber.Error
	if errors.As(err, &fiberErr) {
		if fiberErr.Code == http.StatusNotFound {
			return c.Status(http.StatusNotFound).JSON(fiber.Map{
				"result": "error",
				"msg":    i18n.TLang(lang, "common.endpoint_not_found"),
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
		"msg":    RedactInternal(err.Error(), prodMode.Load(), lang),
	})
}
