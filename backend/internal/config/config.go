package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type AppEnv string

const (
	EnvDevelopment AppEnv = "development"
	EnvStaging     AppEnv = "staging"
	EnvProduction  AppEnv = "production"
)

func (e AppEnv) IsProduction() bool {
	return e == EnvProduction
}

func (e AppEnv) SeedAllowed() bool {
	return e == EnvDevelopment || e == EnvStaging
}

func ParseAppEnv(raw string) AppEnv {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "development", "dev":
		return EnvDevelopment
	case "staging", "stg":
		return EnvStaging
	case "production", "prod":
		return EnvProduction
	default:
		panic(fmt.Sprintf("APP_ENV tidak dikenal: %q (isi: development | staging | production)", raw))
	}
}

func ResolveOrigin(baseURL, corsOrigin string) (string, string) {
	clean := func(v string) string {
		return strings.TrimRight(strings.TrimSpace(v), "/")
	}
	base := clean(baseURL)
	cors := clean(corsOrigin)
	if base == "" {
		if cors != "" {
			base = cors
		} else {
			base = "http://localhost:3000"
		}
	}
	if cors == "" {
		cors = base
	}
	return base, cors
}

type AppConfig struct {
	DatabaseURL            string
	RedisURL               string
	AMQPURL                string
	SecretKey              string
	MinioEndpoint          string
	MinioPublicEndpoint    string
	MinioBucket            string
	MinioDocumentsBucket   string
	MinioAccessKey         string
	MinioSecretKey         string
	MinioRegion            string
	PhotoURLTTLSecs        uint32
	Port                   uint16
	AppEnv                 AppEnv
	CorsOrigin             string
	BaseURL                string
	BackofficeUsername     string
	BackofficePasswordHash string
	SeedDefaultAdmin       bool
	DefaultAdminPassword   string
	SMTPHost               string
	SMTPPort               uint16
	SMTPUser               string
	SMTPPassword           string
	SMTPFrom               string
	TrustProxy             bool
	OfficeLatitude         float64
	OfficeLongitude        float64
	OfficeRadiusM          float64
	FaceRequired           bool
	RequireGeofence        bool
	FaceMatchThreshold     float64
	EnableAPIDocs          bool
}

func Load() AppConfig {
	// Load local .env and/or repo-root .env without overriding existing process env vars.
	// Call Load per file because godotenv.Load stops on the first missing file.
	_ = godotenv.Load(".env")
	_ = godotenv.Load("../.env")

	secretKey := os.Getenv("SECRET_KEY")
	trimmedSecret := strings.TrimSpace(secretKey)
	if trimmedSecret == "" || secretKey == "dev-secret-key-change-in-production" || strings.HasPrefix(secretKey, "CHANGE-ME") {
		panic("SECRET_KEY wajib diisi dengan nilai acak (generate: openssl rand -hex 32)")
	}

	appEnv := ParseAppEnv(os.Getenv("APP_ENV"))
	baseURL, corsOrigin := ResolveOrigin(os.Getenv("BASE_URL"), os.Getenv("CORS_ORIGIN"))
	if appEnv.IsProduction() && !strings.HasPrefix(baseURL, "https://") && !strings.HasPrefix(corsOrigin, "https://") {
		panic("APP_ENV=production wajib BASE_URL/CORS_ORIGIN https://")
	}

	strictEnv := appEnv == EnvStaging || appEnv == EnvProduction

	enableDocs := true
	if v, ok := os.LookupEnv("ENABLE_API_DOCS"); ok && strings.TrimSpace(v) != "" {
		enableDocs = strings.EqualFold(strings.TrimSpace(v), "true")
	}

	port := uint16(8080)
	if v := strings.TrimSpace(os.Getenv("PORT")); v != "" {
		if parsed, err := strconv.ParseUint(v, 10, 16); err == nil && parsed > 0 {
			port = uint16(parsed)
		}
	}

	smtpPort := uint16(587)
	if v := strings.TrimSpace(os.Getenv("SMTP_PORT")); v != "" {
		if parsed, err := strconv.ParseUint(v, 10, 16); err == nil && parsed > 0 {
			smtpPort = uint16(parsed)
		}
	}

	ttl := uint32(3600)
	if v := strings.TrimSpace(os.Getenv("PHOTO_URL_TTL_SECS")); v != "" {
		if parsed, err := strconv.ParseUint(v, 10, 32); err == nil && parsed > 0 {
			ttl = uint32(parsed)
			if ttl > 604800 {
				ttl = 604800
			}
		}
	}

	radius := 100.0
	if v := strings.TrimSpace(os.Getenv("OFFICE_RADIUS_M")); v != "" {
		if parsed, err := strconv.ParseFloat(v, 64); err == nil && parsed > 0 {
			radius = parsed
		}
	}

	faceThreshold := 0.6
	if v := strings.TrimSpace(os.Getenv("FACE_MATCH_THRESHOLD")); v != "" {
		if parsed, err := strconv.ParseFloat(v, 64); err == nil && parsed > 0 {
			faceThreshold = parsed
		}
	}

	officeLat, _ := strconv.ParseFloat(strings.TrimSpace(os.Getenv("OFFICE_LATITUDE")), 64)
	officeLng, _ := strconv.ParseFloat(strings.TrimSpace(os.Getenv("OFFICE_LONGITUDE")), 64)

	envFlag := func(name string, def bool) bool {
		if v, ok := os.LookupEnv(name); ok && strings.TrimSpace(v) != "" {
			return strings.EqualFold(strings.TrimSpace(v), "true")
		}
		return def
	}

	minioBucket := strings.TrimSpace(os.Getenv("MINIO_BUCKET"))
	if minioBucket == "" {
		minioBucket = "absensiku"
	}
	minioDocsBucket := strings.TrimSpace(os.Getenv("MINIO_DOCUMENTS_BUCKET"))
	if minioDocsBucket == "" {
		minioDocsBucket = "employee-documents"
	}
	minioRegion := strings.TrimSpace(os.Getenv("MINIO_REGION"))
	if minioRegion == "" {
		minioRegion = "us-east-1"
	}
	boUser := strings.TrimSpace(os.Getenv("BACKOFFICE_USERNAME"))
	if boUser == "" {
		boUser = "backoffice"
	}
	boPassHash := strings.TrimSpace(os.Getenv("BACKOFFICE_PASSWORD_HASH"))
	if boPassHash == "" {
		boPassHash = strings.TrimSpace(os.Getenv("BACKOFFICE_PASSWORD_SHA256"))
	}

	return AppConfig{
		DatabaseURL:            strings.TrimSpace(os.Getenv("DATABASE_URL")),
		RedisURL:               strings.TrimSpace(os.Getenv("REDIS_URL")),
		AMQPURL:                strings.TrimSpace(os.Getenv("AMQP_URL")),
		SecretKey:              secretKey,
		MinioEndpoint:          strings.TrimRight(strings.TrimSpace(os.Getenv("MINIO_ENDPOINT")), "/"),
		MinioPublicEndpoint:    strings.TrimRight(strings.TrimSpace(os.Getenv("MINIO_PUBLIC_ENDPOINT")), "/"),
		MinioBucket:            minioBucket,
		MinioDocumentsBucket:   minioDocsBucket,
		MinioAccessKey:         strings.TrimSpace(os.Getenv("MINIO_ACCESS_KEY")),
		MinioSecretKey:         strings.TrimSpace(os.Getenv("MINIO_SECRET_KEY")),
		MinioRegion:            minioRegion,
		PhotoURLTTLSecs:        ttl,
		Port:                   port,
		AppEnv:                 appEnv,
		CorsOrigin:             corsOrigin,
		BaseURL:                baseURL,
		BackofficeUsername:     boUser,
		BackofficePasswordHash: boPassHash,
		SeedDefaultAdmin:       strings.EqualFold(strings.TrimSpace(os.Getenv("SEED_DEFAULT_ADMIN")), "true"),
		DefaultAdminPassword:   os.Getenv("DEFAULT_ADMIN_PASSWORD"),
		SMTPHost:               strings.TrimSpace(os.Getenv("SMTP_HOST")),
		SMTPPort:               smtpPort,
		SMTPUser:               strings.TrimSpace(os.Getenv("SMTP_USER")),
		SMTPPassword:           os.Getenv("SMTP_PASSWORD"),
		SMTPFrom:               strings.TrimSpace(os.Getenv("SMTP_FROM")),
		TrustProxy:             strings.EqualFold(strings.TrimSpace(os.Getenv("TRUST_PROXY")), "true"),
		OfficeLatitude:         officeLat,
		OfficeLongitude:        officeLng,
		OfficeRadiusM:          radius,
		FaceRequired:           envFlag("FACE_REQUIRED", strictEnv),
		RequireGeofence:        envFlag("REQUIRE_GEOFENCE", strictEnv),
		FaceMatchThreshold:     faceThreshold,
		EnableAPIDocs:          enableDocs,
	}
}

func (c AppConfig) IsHTTPS() bool {
	return strings.HasPrefix(c.BaseURL, "https://") || strings.HasPrefix(c.CorsOrigin, "https://")
}

func (c AppConfig) OfficeConfigured() bool {
	return c.OfficeLatitude != 0.0 || c.OfficeLongitude != 0.0
}

