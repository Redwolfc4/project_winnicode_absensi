package service

import (
	"context"
	"strings"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
)

func (s *AppServices) ToPublicUser(ctx context.Context, doc domain.User) domain.UserPublic {
	return doc.ToPublic(s.Storage.PhotoURL(ctx, doc.PhotoProfile))
}

func (s *AppServices) GetUserProfile(ctx context.Context, userID string) (domain.UserPublic, error) {
	user, err := s.Users.FindByID(ctx, userID)
	if err != nil {
		return domain.UserPublic{}, err
	}
	if user == nil {
		return domain.UserPublic{}, apperror.UnauthorizedKey("common.user_not_found")
	}
	return s.ToPublicUser(ctx, *user), nil
}

func (s *AppServices) GetDashboard(ctx context.Context, userID string, q domain.PageQuery, includeAdmins bool) (dto.DashboardResponse, error) {
	current, err := s.Users.FindByID(ctx, userID)
	if err != nil {
		return dto.DashboardResponse{}, err
	}
	if current == nil {
		return dto.DashboardResponse{}, apperror.UnauthorizedKey("common.user_not_found")
	}

	if current.Role == 3 {
		latest, err := s.Attendance.FindLatestByUser(ctx, userID)
		if err != nil {
			return dto.DashboardResponse{}, err
		}
		today := core.JakartaDate(core.NowJakarta())
		sudahMasuk := false
		sudahKeluar := false
		if latest != nil {
			if d, err := core.ParseTanggalIndoEn(latest.TanggalHadir); err == nil && d.Equal(today) {
				sudahMasuk = latest.WaktuHadir != ""
				sudahKeluar = latest.WaktuKeluar != ""
			}
		}
		var latestPayload *dto.TodayLatestAttendance
		if latest != nil {
			latestPayload = &dto.TodayLatestAttendance{
				ID:           latest.ID,
				StatusHadir:  latest.StatusHadir,
				WaktuHadir:   latest.WaktuHadir,
				WaktuKeluar:  latest.WaktuKeluar,
				TanggalHadir: latest.TanggalHadir,
			}
		}
		return dto.DashboardResponse{
			Result: "success",
			User:   s.ToPublicUser(ctx, *current),
			TodayStatus: &dto.TodayStatusResponse{
				SudahMasuk:  sudahMasuk,
				SudahKeluar: sudahKeluar,
				Latest:      latestPayload,
			},
		}, nil
	}

	mask := current.Role == 2
	var page domain.Page[domain.User]
	if includeAdmins && current.Role == 1 {
		page, err = s.Users.SearchAll(ctx, q)
	} else {
		page, err = s.Users.SearchStaff(ctx, q)
	}
	if err != nil {
		return dto.DashboardResponse{}, err
	}

	var rangeCounts map[string][4]int64
	startDate, hasStart := parseDateParam(q.Filters["start"])
	endDate, hasEnd := parseDateParam(q.Filters["end"])
	if hasStart && hasEnd && !startDate.After(endDate) {
		labels := rangeDateLabels(startDate, endDate)
		ids := make([]string, 0, len(page.Items))
		for _, u := range page.Items {
			ids = append(ids, u.ID)
		}
		rangeCounts, err = s.Attendance.CountsByUser(ctx, ids, labels)
		if err != nil {
			return dto.DashboardResponse{}, err
		}
	}

	list := make([]domain.UserPublic, 0, len(page.Items))
	for _, doc := range page.Items {
		u := s.ToPublicUser(ctx, doc)
		if rangeCounts != nil {
			c := rangeCounts[doc.ID]
			u.Absen = domain.AbsenCounts{
				Hadir:      c[0],
				Telat:      c[1],
				TidakHadir: c[2],
				Libur:      c[3],
			}
		}
		if mask {
			u.NIK = MaskTail(u.NIK)
			u.NoHP = MaskTail(u.NoHP)
			u.Alamat = ""
		}
		list = append(list, u)
	}

	total := page.Total
	pageNum := q.Page
	perPage := q.PerPage
	return dto.DashboardResponse{
		Result:         "success",
		User:           s.ToPublicUser(ctx, *current),
		KaryawanMagang: list,
		Total:          &total,
		Page:           &pageNum,
		PerPage:        &perPage,
	}, nil
}

func MaskTail(value string) string {
	runes := []rune(value)
	if len(runes) <= 4 {
		return strings.Repeat("*", len(runes))
	}
	return strings.Repeat("*", len(runes)-4) + string(runes[len(runes)-4:])
}

func CSVCell(value string) string {
	guard := false
	if len(value) > 0 {
		switch value[0] {
		case '=', '+', '-', '@', '\t', '\r':
			guard = true
		}
	}
	cell := value
	if guard {
		cell = "'" + value
	}
	if guard || strings.ContainsAny(cell, ",\"\n\r") {
		cell = `"` + strings.ReplaceAll(cell, `"`, `""`) + `"`
	}
	return cell
}
