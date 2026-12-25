package core

import (
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type Claims struct {
	UserID string `json:"_id"`
	Jobs   string `json:"jobs"`
	Role   int32  `json:"role"`
	jwt.RegisteredClaims
}

type ResetClaims struct {
	JTI string `json:"jti"`
	jwt.RegisteredClaims
}

type DocsClaims struct {
	UserID      string `json:"_id"`
	Role        int32  `json:"role"`
	KeyVerified bool   `json:"key_verified"`
	jwt.RegisteredClaims
}

func parseHS256Claims(tokenStr, secret string, dst jwt.Claims) error {
	tok, err := jwt.ParseWithClaims(tokenStr, dst, func(t *jwt.Token) (any, error) {
		if t.Method.Alg() != jwt.SigningMethodHS256.Alg() {
			return nil, errors.New("unexpected signing method")
		}
		return []byte(secret), nil
	})
	if err != nil || !tok.Valid {
		return errors.New("invalid token")
	}
	return nil
}

func StringToUUIDLike(data string) string {
	encoded := base64.RawURLEncoding.EncodeToString([]byte(data))
	slice := func(start, end int) string {
		if start >= len(encoded) {
			return ""
		}
		if end > len(encoded) {
			end = len(encoded)
		}
		return encoded[start:end]
	}
	rest := ""
	if len(encoded) > 20 {
		rest = encoded[20:]
	}
	return fmt.Sprintf("%s-%s-%s-%s-%s", slice(0, 8), slice(8, 12), slice(12, 16), slice(16, 20), rest)
}

func UUIDLikeToString(uuidLike string) (string, error) {
	cleaned := strings.ReplaceAll(uuidLike, "-", "")
	bytes, err := base64.RawURLEncoding.DecodeString(cleaned)
	if err != nil {
		return "", err
	}
	return string(bytes), nil
}

func CreateAccessJWT(userID, jobs string, role int32, secret string, ttlMinutes int64) (string, error) {
	claims := Claims{
		UserID: userID,
		Jobs:   jobs,
		Role:   role,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().UTC().Add(time.Duration(ttlMinutes) * time.Minute)),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return tok.SignedString([]byte(secret))
}

func DecodeJWT(tokenStr, secret string) (*Claims, error) {
	claims := &Claims{}
	if err := parseHS256Claims(tokenStr, secret, claims); err != nil {
		return nil, errors.New("invalid token")
	}
	return claims, nil
}

func CreateResetToken(jti, secret string, ttlMinutes int64) (string, error) {
	claims := ResetClaims{
		JTI: jti,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().UTC().Add(time.Duration(ttlMinutes) * time.Minute)),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return tok.SignedString([]byte(secret))
}

func DecodeResetToken(tokenStr, secret string) (*ResetClaims, error) {
	claims := &ResetClaims{}
	if err := parseHS256Claims(tokenStr, secret, claims); err != nil {
		return nil, errors.New("invalid reset token")
	}
	return claims, nil
}

func CreateDocsToken(userID string, role int32, keyVerified bool, secret string, ttlMinutes int64) (string, error) {
	claims := DocsClaims{
		UserID:      userID,
		Role:        role,
		KeyVerified: keyVerified,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().UTC().Add(time.Duration(ttlMinutes) * time.Minute)),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return tok.SignedString([]byte(secret))
}

func DecodeDocsToken(tokenStr, secret string) (*DocsClaims, error) {
	claims := &DocsClaims{}
	if err := parseHS256Claims(tokenStr, secret, claims); err != nil {
		return nil, errors.New("invalid docs token")
	}
	return claims, nil
}
