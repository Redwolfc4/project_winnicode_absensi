package migrations

import (
	"context"
	"sort"

	"github.com/jackc/pgx/v5"
)

// Migration defines a single schema migration step written in Go.
type Migration struct {
	ID string
	Up func(ctx context.Context, tx pgx.Tx) error
}

var registry []Migration

func register(m Migration) {
	registry = append(registry, m)
}

// All returns all registered Go migrations sorted by ID.
func All() []Migration {
	out := make([]Migration, len(registry))
	copy(out, registry)
	sort.Slice(out, func(i, j int) bool {
		return out[i].ID < out[j].ID
	})
	return out
}

