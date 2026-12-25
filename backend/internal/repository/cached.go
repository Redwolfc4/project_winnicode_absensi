package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"

	"absensiku/internal/domain"
)

const (
	cachePrefix = "absensi:cache"
	defaultTTL  = 300 * time.Second
)

type Cache struct {
	redis *redis.Client
}

func NewCache(client *redis.Client) *Cache {
	return &Cache{redis: client}
}

func (c *Cache) Enabled() bool {
	return c != nil && c.redis != nil
}

func (c *Cache) Version(ctx context.Context, group string) uint64 {
	if !c.Enabled() {
		return 0
	}
	val, err := c.redis.Get(ctx, fmt.Sprintf("%s:ver:%s", cachePrefix, group)).Result()
	if err != nil {
		if err != redis.Nil {
			slog.Warn("cache: gagal membaca versi", "group", group, "error", err)
		}
		return 0
	}
	v, _ := strconv.ParseUint(val, 10, 64)
	return v
}

func (c *Cache) Bump(ctx context.Context, group string) {
	if !c.Enabled() {
		return
	}
	if err := c.redis.Incr(ctx, fmt.Sprintf("%s:ver:%s", cachePrefix, group)).Err(); err != nil {
		slog.Warn("cache: gagal menaikkan versi", "group", group, "error", err)
	}
}

func CachedGet[T any](ctx context.Context, c *Cache, group, name string, load func() (T, error)) (T, error) {
	if !c.Enabled() {
		return load()
	}
	ver := c.Version(ctx, group)
	key := fmt.Sprintf("%s:%s:%d:%s", cachePrefix, group, ver, name)
	if raw, err := c.redis.Get(ctx, key).Bytes(); err == nil {
		var hit T
		if err := json.Unmarshal(raw, &hit); err == nil {
			return hit, nil
		}
	}
	val, err := load()
	if err != nil {
		var zero T
		return zero, err
	}
	if payload, err := json.Marshal(val); err == nil {
		_ = c.redis.Set(ctx, key, payload, defaultTTL).Err()
	}
	return val, nil
}

// CachedTaskRepo wraps TaskRepo with versioned Redis cache-aside.
type CachedTaskRepo struct {
	inner *TaskRepo
	cache *Cache
}

func NewCachedTaskRepo(inner *TaskRepo, cache *Cache) *CachedTaskRepo {
	return &CachedTaskRepo{inner: inner, cache: cache}
}

func (r *CachedTaskRepo) FindByID(ctx context.Context, id string) (*domain.Task, error) {
	return CachedGet(ctx, r.cache, "tasks", "id:"+id, func() (*domain.Task, error) {
		return r.inner.FindByID(ctx, id)
	})
}

func (r *CachedTaskRepo) Search(ctx context.Context, q domain.PageQuery, onlyUserID, onlyEmail string) (domain.Page[domain.Task], error) {
	scope := ""
	if onlyUserID != "" || onlyEmail != "" {
		scope = onlyUserID + ":" + onlyEmail
	}
	return CachedGet(ctx, r.cache, "tasks", fmt.Sprintf("search:%s:%s", scope, q.CacheKey()), func() (domain.Page[domain.Task], error) {
		return r.inner.Search(ctx, q, onlyUserID, onlyEmail)
	})
}

func (r *CachedTaskRepo) Insert(ctx context.Context, task domain.Task) error {
	if err := r.inner.Insert(ctx, task); err != nil {
		return err
	}
	r.cache.Bump(ctx, "tasks")
	return nil
}

func (r *CachedTaskRepo) UpdateFields(ctx context.Context, id string, fields map[string]any) error {
	if err := r.inner.UpdateFields(ctx, id, fields); err != nil {
		return err
	}
	r.cache.Bump(ctx, "tasks")
	return nil
}

func (r *CachedTaskRepo) SubmitProgress(ctx context.Context, id, progressLink, progressNote string) error {
	if err := r.inner.SubmitProgress(ctx, id, progressLink, progressNote); err != nil {
		return err
	}
	r.cache.Bump(ctx, "tasks")
	return nil
}

func (r *CachedTaskRepo) DeleteByID(ctx context.Context, id string) error {
	if err := r.inner.DeleteByID(ctx, id); err != nil {
		return err
	}
	r.cache.Bump(ctx, "tasks")
	return nil
}

func (r *CachedTaskRepo) FindByIDs(ctx context.Context, ids []string) ([]domain.Task, error) {
	return r.inner.FindByIDs(ctx, ids)
}

func (r *CachedTaskRepo) DeleteByIDs(ctx context.Context, ids []string) (int64, error) {
	deleted, err := r.inner.DeleteByIDs(ctx, ids)
	if err != nil {
		return 0, err
	}
	r.cache.Bump(ctx, "tasks")
	return deleted, nil
}

// CachedSupportRepo wraps SupportRepo with versioned Redis cache-aside.
type CachedSupportRepo struct {
	inner *SupportRepo
	cache *Cache
}

func NewCachedSupportRepo(inner *SupportRepo, cache *Cache) *CachedSupportRepo {
	return &CachedSupportRepo{inner: inner, cache: cache}
}

func (r *CachedSupportRepo) Insert(ctx context.Context, faq domain.Faq) error {
	if err := r.inner.Insert(ctx, faq); err != nil {
		return err
	}
	r.cache.Bump(ctx, "faq")
	return nil
}

func (r *CachedSupportRepo) Search(ctx context.Context, q domain.PageQuery) (domain.Page[domain.Faq], error) {
	return CachedGet(ctx, r.cache, "faq", "search:"+q.CacheKey(), func() (domain.Page[domain.Faq], error) {
		return r.inner.Search(ctx, q)
	})
}

func (r *CachedSupportRepo) UpdateStatus(ctx context.Context, id, status string) error {
	if err := r.inner.UpdateStatus(ctx, id, status); err != nil {
		return err
	}
	r.cache.Bump(ctx, "faq")
	return nil
}

func (r *CachedSupportRepo) FindByID(ctx context.Context, id string) (*domain.Faq, error) {
	return r.inner.FindByID(ctx, id)
}

func (r *CachedSupportRepo) FindByIDs(ctx context.Context, ids []string) ([]domain.Faq, error) {
	return r.inner.FindByIDs(ctx, ids)
}
