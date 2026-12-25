package repository

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
)

type ListSpec struct {
	From       string
	Base       string
	Columns    string
	Search     []string
	Sort       map[string]string
	Filters    map[string]string
	DateColumn string
	TieBreaker string
}

type sqlBuilder struct {
	sb   strings.Builder
	args []any
}

func newSQLBuilder(initial string) *sqlBuilder {
	b := &sqlBuilder{}
	b.sb.WriteString(initial)
	return b
}

func (b *sqlBuilder) Write(s string) {
	b.sb.WriteString(s)
}

func (b *sqlBuilder) Bind(v any) string {
	b.args = append(b.args, v)
	return fmt.Sprintf("$%d", len(b.args))
}

func EscapeLike(raw string) string {
	r := strings.ReplaceAll(raw, `\`, `\\`)
	r = strings.ReplaceAll(r, `%`, `\%`)
	r = strings.ReplaceAll(r, `_`, `\_`)
	return r
}

func BuildWhere(b *sqlBuilder, spec ListSpec, q domain.PageQuery, scope func(*sqlBuilder)) {
	b.Write(" WHERE ")
	b.Write(spec.Base)
	if scope != nil {
		scope(b)
	}
	if q.Q != "" && len(spec.Search) > 0 {
		pattern := "%" + EscapeLike(q.Q) + "%"
		b.Write(" AND (")
		for i, col := range spec.Search {
			if i > 0 {
				b.Write(" OR ")
			}
			ph := b.Bind(pattern)
			b.Write(col)
			b.Write(" ILIKE ")
			b.Write(ph)
			b.Write(` ESCAPE '\'`)
		}
		b.Write(")")
	}
	for key, val := range q.Filters {
		if expr, ok := spec.Filters[key]; ok {
			ph := b.Bind(val)
			b.Write(" AND ")
			b.Write(expr)
			b.Write(" = ")
			b.Write(ph)
		}
	}
	if spec.DateColumn != "" {
		if q.TanggalFrom != nil {
			ph := b.Bind(*q.TanggalFrom)
			b.Write(" AND ")
			b.Write(spec.DateColumn)
			b.Write(" >= ")
			b.Write(ph)
		}
		if q.TanggalTo != nil {
			ph := b.Bind(*q.TanggalTo)
			b.Write(" AND ")
			b.Write(spec.DateColumn)
			b.Write(" <= ")
			b.Write(ph)
		}
	}
}

func FetchPage[T any](
	ctx context.Context,
	pool *pgxpool.Pool,
	spec ListSpec,
	q domain.PageQuery,
	scope func(*sqlBuilder),
	scan func(pgx.Row) (T, error),
) (domain.Page[T], error) {
	countB := newSQLBuilder(fmt.Sprintf("SELECT count(*) %s", spec.From))
	BuildWhere(countB, spec, q, scope)
	var total int64
	if err := pool.QueryRow(ctx, countB.sb.String(), countB.args...).Scan(&total); err != nil {
		return domain.Page[T]{}, apperror.Internal(err)
	}

	dataB := newSQLBuilder(fmt.Sprintf("SELECT %s %s", spec.Columns, spec.From))
	BuildWhere(dataB, spec, q, scope)
	dataB.Write(" ORDER BY ")
	if expr, ok := spec.Sort[q.SortBy]; ok && q.SortBy != "" {
		dataB.Write(expr)
		if q.Desc {
			dataB.Write(" DESC, ")
		} else {
			dataB.Write(" ASC, ")
		}
	}
	dataB.Write(spec.TieBreaker)
	limitPh := dataB.Bind(int64(q.PerPage))
	offsetPh := dataB.Bind(q.Offset())
	dataB.Write(" LIMIT ")
	dataB.Write(limitPh)
	dataB.Write(" OFFSET ")
	dataB.Write(offsetPh)

	rows, err := pool.Query(ctx, dataB.sb.String(), dataB.args...)
	if err != nil {
		return domain.Page[T]{}, apperror.Internal(err)
	}
	defer rows.Close()

	items := make([]T, 0)
	for rows.Next() {
		item, err := scan(rows)
		if err != nil {
			return domain.Page[T]{}, apperror.Internal(err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return domain.Page[T]{}, apperror.Internal(err)
	}
	return domain.Page[T]{Items: items, Total: total}, nil
}

