package service

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"

	"absensiku/internal/apperror"
	"absensiku/internal/config"
)

const (
	MaxFailures         uint32 = 5
	IPSignInMaxFailures uint32 = 30
	AskPerIP            uint32 = 10
	FailureWindow              = 15 * time.Minute
	LockFor                    = 15 * time.Minute
	pruneAt                    = 10_000
)

type rlEntry struct {
	failures    uint32
	windowStart time.Time
	lockedUntil time.Time
}

type RateLimiter struct {
	mu                 sync.Mutex
	entries            map[string]*rlEntry
	accountMaxFailures uint32
	redis              *redis.Client
}

func NewRateLimiter(appEnv config.AppEnv, redisClient *redis.Client) *RateLimiter {
	mult := uint32(1)
	if appEnv == config.EnvDevelopment {
		mult = 3
	}
	return &RateLimiter{
		entries:            make(map[string]*rlEntry),
		accountMaxFailures: MaxFailures * mult,
		redis:              redisClient,
	}
}

func rlFailKey(key string) string { return "rl:fail:" + key }
func rlLockKey(key string) string { return "rl:lock:" + key }

func tooManyRequests(minutes int64) error {
	if minutes < 1 {
		minutes = 1
	}
	return apperror.TooManyRequests(fmt.Sprintf("Terlalu banyak percobaan. Coba lagi dalam %d menit.", minutes))
}

func (r *RateLimiter) EnsureAllowed(ctx context.Context, key string) error {
	if r.redis != nil {
		ttl, err := r.redis.TTL(ctx, rlLockKey(key)).Result()
		if err == nil {
			if ttl > 0 {
				mins := int64(math.Ceil(ttl.Seconds() / 60.0))
				return tooManyRequests(mins)
			}
			// ttl == -1 means key exists without expiration; ttl == -2 means key doesn't exist
			if ttl == -1 {
				return tooManyRequests(int64(math.Ceil(LockFor.Seconds() / 60.0)))
			}
			return nil
		}
		slog.Warn("redis ensure_allowed gagal, fallback in-memory", "key", key, "error", err)
	}
	return r.ensureAllowedMemory(key)
}

func (r *RateLimiter) ensureAllowedMemory(key string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	if e, ok := r.entries[key]; ok && !e.lockedUntil.IsZero() && e.lockedUntil.After(now) {
		mins := int64(math.Ceil(e.lockedUntil.Sub(now).Seconds() / 60.0))
		return tooManyRequests(mins)
	}
	return nil
}

func (r *RateLimiter) RecordFailure(ctx context.Context, key string) {
	r.RecordFailureMax(ctx, key, r.accountMaxFailures)
}

func (r *RateLimiter) Hit(ctx context.Context, key string, max uint32) error {
	if err := r.EnsureAllowed(ctx, key); err != nil {
		return err
	}
	r.RecordFailureMax(ctx, key, max)
	return nil
}

func (r *RateLimiter) RecordFailureMax(ctx context.Context, key string, max uint32) {
	if r.redis != nil {
		if err := r.recordFailureRedis(ctx, key, max); err == nil {
			return
		} else {
			slog.Warn("redis record_failure gagal, fallback in-memory", "key", key, "error", err)
		}
	}
	r.recordFailureMemory(key, max)
}

func (r *RateLimiter) recordFailureRedis(ctx context.Context, key string, max uint32) error {
	count, err := r.redis.Incr(ctx, rlFailKey(key)).Result()
	if err != nil {
		return err
	}
	if count == 1 {
		if err := r.redis.Expire(ctx, rlFailKey(key), FailureWindow).Err(); err != nil {
			return err
		}
	}
	if count >= int64(max) {
		if err := r.redis.Set(ctx, rlLockKey(key), "1", LockFor).Err(); err != nil {
			return err
		}
		_ = r.redis.Del(ctx, rlFailKey(key)).Err()
	}
	return nil
}

func (r *RateLimiter) recordFailureMemory(key string, max uint32) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	if len(r.entries) > pruneAt {
		for k, e := range r.entries {
			locked := !e.lockedUntil.IsZero() && e.lockedUntil.After(now)
			active := !e.windowStart.IsZero() && now.Sub(e.windowStart) < FailureWindow
			if !locked && !active {
				delete(r.entries, k)
			}
		}
	}
	e, ok := r.entries[key]
	if !ok {
		e = &rlEntry{}
		r.entries[key] = e
	}
	if e.windowStart.IsZero() || now.Sub(e.windowStart) >= FailureWindow {
		e.windowStart = now
		e.failures = 0
	}
	e.failures++
	if e.failures >= max {
		e.lockedUntil = now.Add(LockFor)
		e.failures = 0
		e.windowStart = time.Time{}
	}
}

func (r *RateLimiter) Clear(ctx context.Context, key string) {
	r.mu.Lock()
	delete(r.entries, key)
	r.mu.Unlock()
	if r.redis != nil {
		_ = r.redis.Del(ctx, rlFailKey(key), rlLockKey(key)).Err()
	}
}

