package service

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"absensiku/internal/config"
)

const (
	PhotoPrefix      = "avatars/"
	FacePrefix       = "faces/"
	AttendancePrefix = "attendance/"
	DocumentPrefix   = "documents/"
	MaxPhotoBytes    = 2 * 1024 * 1024
	MaxDocumentBytes = 5 * 1024 * 1024
)

type Storage struct {
	internal   *minio.Client
	public     *minio.Client
	bucket     string
	docsBucket string
	region     string
	ttl        time.Duration
}

func newMinioClient(endpoint, accessKey, secretKey, region string) *minio.Client {
	if strings.TrimSpace(endpoint) == "" || strings.TrimSpace(accessKey) == "" || strings.TrimSpace(secretKey) == "" {
		return nil
	}
	u, err := url.Parse(endpoint)
	if err != nil || u.Host == "" {
		return nil
	}
	client, err := minio.New(u.Host, &minio.Options{
		Creds:        credentials.NewStaticV4(accessKey, secretKey, ""),
		Secure:       strings.EqualFold(u.Scheme, "https"),
		Region:       region,
		BucketLookup: minio.BucketLookupPath,
	})
	if err != nil {
		return nil
	}
	return client
}

func NewStorage(cfg config.AppConfig) *Storage {
	pubEndpoint := cfg.MinioPublicEndpoint
	if pubEndpoint == "" {
		pubEndpoint = cfg.MinioEndpoint
	}
	internal := newMinioClient(cfg.MinioEndpoint, cfg.MinioAccessKey, cfg.MinioSecretKey, cfg.MinioRegion)
	public := newMinioClient(pubEndpoint, cfg.MinioAccessKey, cfg.MinioSecretKey, cfg.MinioRegion)
	if public == nil {
		public = internal
	}
	return &Storage{
		internal:   internal,
		public:     public,
		bucket:     cfg.MinioBucket,
		docsBucket: cfg.MinioDocumentsBucket,
		region:     cfg.MinioRegion,
		ttl:        time.Duration(cfg.PhotoURLTTLSecs) * time.Second,
	}
}

func (s *Storage) Enabled() bool {
	return s != nil && s.internal != nil
}

func (s *Storage) CheckHealth(ctx context.Context) error {
	if !s.Enabled() {
		return nil
	}
	checkCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	for _, bucket := range []string{s.bucket, s.docsBucket} {
		if strings.TrimSpace(bucket) == "" {
			continue
		}
		if _, err := s.internal.BucketExists(checkCtx, bucket); err != nil {
			return err
		}
	}
	return nil
}

func (s *Storage) EnsureBuckets(ctx context.Context) {
	if !s.Enabled() {
		return
	}
	for _, bucket := range []string{s.bucket, s.docsBucket} {
		if strings.TrimSpace(bucket) == "" {
			continue
		}
		exists, err := s.internal.BucketExists(ctx, bucket)
		if err == nil && exists {
			continue
		}
		if err := s.internal.MakeBucket(ctx, bucket, minio.MakeBucketOptions{Region: s.region}); err != nil {
			slog.Warn("⚠️ gagal membuat bucket", "bucket", bucket, "error", err)
			continue
		}
		slog.Info("✅ bucket dibuat", "bucket", bucket)
	}
}

func (s *Storage) Put(ctx context.Context, key string, data []byte, contentType string) error {
	if !s.Enabled() {
		return fmt.Errorf("storage belum dikonfigurasi")
	}
	_, err := s.internal.PutObject(ctx, s.bucket, key, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{
		ContentType: contentType,
	})
	return err
}

func (s *Storage) PutDocument(ctx context.Context, key string, data []byte, contentType string) error {
	if !s.Enabled() {
		return fmt.Errorf("storage belum dikonfigurasi")
	}
	_, err := s.internal.PutObject(ctx, s.docsBucket, key, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{
		ContentType: contentType,
	})
	return err
}

func (s *Storage) Presign(ctx context.Context, key string) (string, error) {
	client := s.public
	if client == nil {
		client = s.internal
	}
	if client == nil {
		return "", fmt.Errorf("storage belum dikonfigurasi")
	}
	u, err := client.PresignedGetObject(ctx, s.bucket, key, s.ttl, nil)
	if err != nil {
		return "", err
	}
	return u.String(), nil
}

func (s *Storage) PresignDocument(ctx context.Context, key string) (string, error) {
	client := s.public
	if client == nil {
		client = s.internal
	}
	if client == nil {
		return "", fmt.Errorf("storage belum dikonfigurasi")
	}
	u, err := client.PresignedGetObject(ctx, s.docsBucket, key, s.ttl, nil)
	if err != nil {
		return "", err
	}
	return u.String(), nil
}

func (s *Storage) Delete(ctx context.Context, key string) {
	if !s.Enabled() || !IsStorageKey(key) {
		return
	}
	_ = s.internal.RemoveObject(ctx, s.bucket, key, minio.RemoveObjectOptions{})
}

func (s *Storage) PhotoURL(ctx context.Context, stored string) string {
	if IsStorageKey(stored) {
		if u, err := s.Presign(ctx, stored); err == nil {
			return u
		}
	}
	return stored
}

func IsStorageKey(stored string) bool {
	return strings.HasPrefix(stored, PhotoPrefix) ||
		strings.HasPrefix(stored, FacePrefix) ||
		strings.HasPrefix(stored, AttendancePrefix)
}

func SniffImage(data []byte) (contentType, ext string, ok bool) {
	if bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")) {
		return "image/png", "png", true
	}
	if bytes.HasPrefix(data, []byte{0xFF, 0xD8, 0xFF}) {
		return "image/jpeg", "jpg", true
	}
	if len(data) >= 12 && bytes.Equal(data[0:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
		return "image/webp", "webp", true
	}
	return "", "", false
}

func SniffDocument(data []byte) (contentType, ext string, ok bool) {
	if bytes.HasPrefix(data, []byte("%PDF-")) {
		return "application/pdf", "pdf", true
	}
	return SniffImage(data)
}

func AvatarKey(userID, ext string) string {
	return fmt.Sprintf("%s%s/%s.%s", PhotoPrefix, userID, uuid.NewString(), ext)
}

func FaceKey(userID, ext string) string {
	return fmt.Sprintf("%s%s/%s.%s", FacePrefix, userID, uuid.NewString(), ext)
}

func AttendanceKey(userID, ext string) string {
	return fmt.Sprintf("%s%s/%s.%s", AttendancePrefix, userID, uuid.NewString(), ext)
}

func DocumentKey(userID, ext string) string {
	return fmt.Sprintf("%s%s/%s.%s", DocumentPrefix, userID, uuid.NewString(), ext)
}
