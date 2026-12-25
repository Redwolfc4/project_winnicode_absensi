package domain

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	defaultPerPage = 10
	searchMaxChars = 100
	filterMaxChars = 100
)

var perPageOptions = map[uint32]bool{10: true, 25: true, 50: true, 100: true}

type PageQuery struct {
	Q           string
	SortBy      string
	Desc        bool
	Page        uint32
	PerPage     uint32
	Filters     map[string]string
	TanggalFrom *time.Time
	TanggalTo   *time.Time
}

func DefaultPageQuery() PageQuery {
	return PageQuery{
		Page:    1,
		PerPage: defaultPerPage,
		Filters: map[string]string{},
	}
}

func ParsePageQuery(params map[string]string, filterKeys []string) PageQuery {
	q := DefaultPageQuery()

	if rawPerPage, ok := params["per_page"]; ok {
		if n, err := strconv.ParseUint(strings.TrimSpace(rawPerPage), 10, 32); err == nil {
			if perPageOptions[uint32(n)] {
				q.PerPage = uint32(n)
			}
		}
	}
	if rawPage, ok := params["page"]; ok {
		if n, err := strconv.ParseUint(strings.TrimSpace(rawPage), 10, 32); err == nil && n >= 1 {
			q.Page = uint32(n)
		}
	}

	for _, key := range filterKeys {
		if raw, ok := params[key]; ok {
			val := strings.TrimSpace(raw)
			if val != "" && utf8.RuneCountInString(val) <= filterMaxChars {
				q.Filters[key] = val
			}
		}
	}

	parseDate := func(key string) *time.Time {
		raw, ok := params[key]
		if !ok {
			return nil
		}
		d, err := time.Parse("2006-01-02", strings.TrimSpace(raw))
		if err != nil {
			return nil
		}
		return &d
	}
	q.TanggalFrom = parseDate("tanggal_from")
	q.TanggalTo = parseDate("tanggal_to")

	if rawQ, ok := params["q"]; ok {
		trimmed := strings.TrimSpace(rawQ)
		if utf8.RuneCountInString(trimmed) > searchMaxChars {
			runes := []rune(trimmed)
			trimmed = string(runes[:searchMaxChars])
		}
		q.Q = trimmed
	}

	if rawSort, ok := params["sort_by"]; ok {
		q.SortBy = strings.TrimSpace(rawSort)
	}
	if rawDir, ok := params["sort_dir"]; ok {
		q.Desc = strings.EqualFold(strings.TrimSpace(rawDir), "desc")
	}

	return q
}

func (q PageQuery) Offset() int64 {
	if q.Page <= 1 {
		return 0
	}
	return int64(q.Page-1) * int64(q.PerPage)
}

func (q PageQuery) CacheKey() string {
	keys := make([]string, 0, len(q.Filters))
	for k := range q.Filters {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var fParts []string
	for _, k := range keys {
		fParts = append(fParts, fmt.Sprintf("%s=%s", k, q.Filters[k]))
	}
	fromStr, toStr := "", ""
	if q.TanggalFrom != nil {
		fromStr = q.TanggalFrom.Format("2006-01-02")
	}
	if q.TanggalTo != nil {
		toStr = q.TanggalTo.Format("2006-01-02")
	}
	return fmt.Sprintf("%s|%s|%t|%d|%d|%s|%s|%s",
		q.Q, q.SortBy, q.Desc, q.Page, q.PerPage, strings.Join(fParts, ","), fromStr, toStr)
}

type Page[T any] struct {
	Items []T
	Total int64
}

