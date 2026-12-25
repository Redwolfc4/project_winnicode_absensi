package service

import (
	"context"
	"strconv"
	"strings"
	"time"
	"unicode"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/dto"
	"absensiku/internal/i18n"
)

type AbsenEvidence struct {
	ActorID    string
	ActorRole  string
	Note       string
	Descriptor []float64
	PhotoBytes []byte
	Latitude   *float64
	Longitude  *float64
	AccuracyM  *float64
}

func parseDateParam(raw string) (time.Time, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}, false
	}
	d, err := time.Parse("2006-01-02", raw)
	if err != nil {
		return time.Time{}, false
	}
	return d, true
}

func rangeDateLabels(start, end time.Time) []string {
	var out []string
	for d := start; !d.After(end) && len(out) < 366; d = d.AddDate(0, 0, 1) {
		out = append(out, core.FormatDateLabel(d))
	}
	return out
}

func (s *AppServices) RecordAbsen(ctx context.Context, userID string, statusHadir any, action string, evidence AbsenEvidence) (dto.RedirectMessageResponse, error) {
	now := core.NowJakarta()
	today := core.JakartaDate(now)
	latest, err := s.Attendance.FindLatestByUser(ctx, userID)
	if err != nil {
		return dto.RedirectMessageResponse{}, err
	}

	canonAction := CanonicalAttendanceAction(action)
	isKeluar := canonAction == "Keluar"

	if latest != nil {
		if d, err := core.ParseTanggalIndoEn(latest.TanggalHadir); err == nil && d.Equal(today) {
			if latest.WaktuHadir != "" && !isKeluar {
				return dto.RedirectMessageResponse{
					Result:   "unsuccess",
					Msg:      i18n.T(ctx, "attendance.already_checked_in", latest.TanggalHadir),
					Redirect: "/dashboard",
				}, nil
			}
			if latest.WaktuKeluar != "" && isKeluar {
				return dto.RedirectMessageResponse{
					Result:   "unsuccess",
					Msg:      i18n.T(ctx, "attendance.already_checked_out", latest.TanggalHadir),
					Redirect: "/dashboard",
				}, nil
			}
		}
	}

	var faceScore *float64
	faceVerified := false
	if s.Config.FaceRequired || len(evidence.Descriptor) > 0 {
		usr, err := s.Users.FindByID(ctx, userID)
		if err != nil {
			return dto.RedirectMessageResponse{}, err
		}
		if usr == nil {
			return dto.RedirectMessageResponse{}, apperror.UnauthorizedKey("common.user_not_found")
		}
		if len(usr.FaceEmbedding) == 0 {
			if s.Config.FaceRequired {
				return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.face_not_registered")
			}
		} else if len(evidence.Descriptor) > 0 {
			score := core.FaceDistance(evidence.Descriptor, usr.FaceEmbedding)
			faceScore = &score
			if score <= s.Config.FaceMatchThreshold {
				faceVerified = true
			} else if s.Config.FaceRequired {
				return dto.RedirectMessageResponse{}, apperror.ForbiddenKey("attendance.face_failed")
			}
		} else if s.Config.FaceRequired {
			return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.face_required")
		}
	}

	var distanceM *float64
	locationStatus := ""
	if evidence.Latitude != nil && evidence.Longitude != nil {
		if s.Config.OfficeConfigured() {
			d := core.HaversineM(*evidence.Latitude, *evidence.Longitude, s.Config.OfficeLatitude, s.Config.OfficeLongitude)
			distanceM = &d
			if d <= s.Config.OfficeRadiusM {
				locationStatus = "kantor"
			} else {
				locationStatus = "di_luar"
			}
		}
	} else {
		locationStatus = "tanpa_lokasi"
		if s.Config.RequireGeofence && s.Config.OfficeConfigured() {
			return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.location_required")
		}
	}

	photoKey := ""
	if len(evidence.PhotoBytes) > 0 {
		if len(evidence.PhotoBytes) > MaxPhotoBytes {
			return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.photo_too_large")
		}
		ct, ext, ok := SniffImage(evidence.PhotoBytes)
		if !ok {
			return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.photo_invalid")
		}
		key := AttendanceKey(userID, ext)
		if err := s.Storage.Put(ctx, key, evidence.PhotoBytes, ct); err != nil {
			return dto.RedirectMessageResponse{}, apperror.Internal(err)
		}
		photoKey = key
	}

	waktuStr := core.FormatTimeDot(now)
	tanggalStr := core.FormatDateLabel(now)
	normStatus := normalizeStatusValue(statusHadir)
	actorLookupID := evidence.ActorID
	if actorLookupID == "" {
		actorLookupID = userID
	}
	actor := s.ResolveActor(ctx, actorLookupID, evidence.ActorRole)

	if !isKeluar {
		incField := "absen.telat"
		if s, ok := normStatus.(string); ok && s == "1" {
			incField = "absen.hadir"
		} else if n, ok := normStatus.(int64); ok && n == 1 {
			incField = "absen.hadir"
		} else if n, ok := normStatus.(int32); ok && n == 1 {
			incField = "absen.hadir"
		}
		todayDate := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
		attID := core.NewObjectIDHex()
		if err := s.Attendance.InsertWithCounter(ctx, domain.Absen{
			ID:             attID,
			UserID:         userID,
			StatusHadir:    normStatus,
			WaktuHadir:     waktuStr,
			KetKeluar:      "",
			TanggalHadir:   tanggalStr,
			PhotoKey:       photoKey,
			FaceScore:      faceScore,
			FaceVerified:   faceVerified,
			Latitude:       evidence.Latitude,
			Longitude:      evidence.Longitude,
			AccuracyM:      evidence.AccuracyM,
			DistanceM:      distanceM,
			LocationStatus: locationStatus,
			TanggalISO:     &todayDate,
		}, incField); err != nil {
			return dto.RedirectMessageResponse{}, err
		}
		statusLabel := AttendanceStatusText(normStatus)
		s.RecordActivity(ctx, domain.ActivityEntityAttendance, attID, "checked_in", "", statusLabel, actor, locationStatus)
		s.Realtime.PublishEntityChange(domain.ActivityEntityAttendance, attID, "checked_in", userID)
		if evidence.ActorID != "" && evidence.ActorID != userID {
			s.EnqueueUserNotification(userID, "Absensi Masuk Dicatat Admin", tanggalStr+" ("+statusLabel+") · oleh "+actor.Name)
		}
	} else {
		if latest == nil {
			return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.history_not_found")
		}
		d, err := core.ParseTanggalIndoEn(latest.TanggalHadir)
		if err != nil || !d.Equal(today) || latest.WaktuHadir == "" {
			return dto.RedirectMessageResponse{}, apperror.BadRequestKey("attendance.must_checkin_first")
		}
		extra := map[string]any{}
		if photoKey != "" {
			extra["photo_key"] = photoKey
		}
		if faceScore != nil {
			extra["face_score"] = *faceScore
		}
		if faceVerified {
			extra["face_verified"] = true
		}
		if evidence.Latitude != nil {
			extra["latitude"] = *evidence.Latitude
		}
		if evidence.Longitude != nil {
			extra["longitude"] = *evidence.Longitude
		}
		if evidence.AccuracyM != nil {
			extra["accuracy_m"] = *evidence.AccuracyM
		}
		if distanceM != nil {
			extra["distance_m"] = *distanceM
		}
		if locationStatus != "" {
			extra["location_status"] = locationStatus
		}
		note := sanitizeNote(evidence.Note, 200)
		if note != "" {
			extra["catatan_keluar"] = note
		}
		if err := s.Attendance.UpdateCheckout(ctx, latest.ID, userID, waktuStr, normStatus, extra); err != nil {
			return dto.RedirectMessageResponse{}, err
		}
		statusOutLabel := AttendanceStatusText(normStatus)
		s.RecordActivity(
			ctx,
			domain.ActivityEntityAttendance,
			latest.ID,
			"checked_out",
			AttendanceStatusText(latest.StatusHadir),
			statusOutLabel,
			actor,
			note,
		)
		s.Realtime.PublishEntityChange(domain.ActivityEntityAttendance, latest.ID, "checked_out", userID)
		if evidence.ActorID != "" && evidence.ActorID != userID {
			s.EnqueueUserNotification(userID, "Absensi Keluar Dicatat Admin", tanggalStr+" · oleh "+actor.Name)
		}
	}

	return dto.RedirectMessageResponse{
		Result:   "success",
		Msg:      i18n.T(ctx, "attendance.recorded"),
		Redirect: "/dashboard",
	}, nil
}

func normalizeStatusValue(v any) any {
	switch val := v.(type) {
	case string:
		canon := CanonicalAttendanceStatus(val)
		if canon == "1" {
			return "1"
		}
		if i, err := strconv.ParseInt(canon, 10, 32); err == nil {
			return int32(i)
		}
		return canon
	case float64:
		return int32(val)
	case int64:
		return int32(val)
	case int32:
		return val
	case int:
		return int32(val)
	default:
		return int32(1)
	}
}

func sanitizeNote(raw string, maxRunes int) string {
	trimmed := strings.TrimSpace(raw)
	var out []rune
	for _, r := range trimmed {
		if unicode.IsControl(r) {
			continue
		}
		out = append(out, r)
		if len(out) >= maxRunes {
			break
		}
	}
	return string(out)
}

func (s *AppServices) DashboardStats(ctx context.Context, params map[string]string) (dto.DashboardStatsResponse, error) {
	q := params["q"]
	filters := map[string]string{}
	for _, k := range []string{"jobs", "department"} {
		if v := strings.TrimSpace(params[k]); v != "" {
			filters[k] = v
		}
	}
	hasUserFilter := strings.TrimSpace(q) != "" || len(filters) > 0

	var staffTotal int64
	var onlyUsers []string
	if hasUserFilter {
		var ids []string
		pageNo := uint32(1)
		for {
			pq := domain.PageQuery{
				Q:       q,
				Page:    pageNo,
				PerPage: 100,
				Filters: filters,
			}
			res, err := s.Users.SearchStaff(ctx, pq)
			if err != nil {
				return dto.DashboardStatsResponse{}, err
			}
			staffTotal = res.Total
			for _, u := range res.Items {
				ids = append(ids, u.ID)
			}
			if int64(len(ids)) >= staffTotal || len(res.Items) == 0 {
				break
			}
			pageNo++
		}
		onlyUsers = ids
	} else {
		res, err := s.Users.SearchStaff(ctx, domain.DefaultPageQuery())
		if err != nil {
			return dto.DashboardStatsResponse{}, err
		}
		staffTotal = res.Total
	}

	startDate, hasStart := parseDateParam(params["start"])
	endDate, hasEnd := parseDateParam(params["end"])
	var days []domain.DayStat
	var err error
	if hasStart && hasEnd && !startDate.After(endDate) {
		labels := rangeDateLabels(startDate, endDate)
		rawDays, err := s.Attendance.DailySummaryRange(ctx, labels, onlyUsers)
		if err != nil {
			return dto.DashboardStatsResponse{}, err
		}
		byDate := make(map[string]domain.DayStat, len(rawDays))
		for _, d := range rawDays {
			byDate[d.Date] = d
		}
		days = make([]domain.DayStat, 0, len(labels))
		for _, l := range labels {
			if d, ok := byDate[l]; ok {
				days = append(days, d)
			} else {
				days = append(days, domain.DayStat{Date: l})
			}
		}
	} else {
		days, err = s.Attendance.DailySummary(ctx, 14)
		if err != nil {
			return dto.DashboardStatsResponse{}, err
		}
	}

	var hadirSum, telatSum, tidakSum, liburSum int64
	for _, d := range days {
		hadirSum += d.Hadir
		telatSum += d.Telat
		tidakSum += d.TidakHadir
		liburSum += d.Libur
	}
	var latest *domain.DayStat
	if len(days) > 0 {
		l := days[len(days)-1]
		latest = &l
	}

	return dto.DashboardStatsResponse{
		Result:     "success",
		StaffTotal: staffTotal,
		Days:       days,
		Totals: dto.DashboardTotals{
			Hadir:      hadirSum,
			Telat:      telatSum,
			TidakHadir: tidakSum,
			Libur:      liburSum,
		},
		Latest: latest,
	}, nil
}

func (s *AppServices) ListAttendance(ctx context.Context, role int32, userID string, q domain.PageQuery) ([]dto.AttendanceItemResponse, int64, error) {
	onlyUser := ""
	if role == 3 {
		onlyUser = userID
	}
	page, err := s.Attendance.Search(ctx, q, onlyUser)
	if err != nil {
		return nil, 0, err
	}
	items := make([]dto.AttendanceItemResponse, 0, len(page.Items))
	for _, row := range page.Items {
		items = append(items, s.attendanceRowToDTO(ctx, row.Doc, row.Nama, row.Jobs, row.Departement))
	}
	return items, page.Total, nil
}

func (s *AppServices) attendanceRowToDTO(ctx context.Context, r domain.Absen, nama, jobs, dept string) dto.AttendanceItemResponse {
	var photoURL *string
	if r.PhotoKey != "" {
		u := s.Storage.PhotoURL(ctx, r.PhotoKey)
		photoURL = &u
	}
	var tanggalISO *string
	if r.TanggalISO != nil {
		formatted := r.TanggalISO.Format("2006-01-02")
		tanggalISO = &formatted
	}
	return dto.AttendanceItemResponse{
		ID:             r.ID,
		UserID:         r.UserID,
		Nama:           nama,
		Jobs:           jobs,
		Departement:    dept,
		StatusHadir:    r.StatusHadir,
		WaktuHadir:     r.WaktuHadir,
		WaktuKeluar:    r.WaktuKeluar,
		KetKeluar:      r.KetKeluar,
		TanggalHadir:   r.TanggalHadir,
		PhotoURL:       photoURL,
		FaceVerified:   r.FaceVerified,
		FaceScore:      r.FaceScore,
		Latitude:       r.Latitude,
		Longitude:      r.Longitude,
		AccuracyM:      r.AccuracyM,
		DistanceM:      r.DistanceM,
		LocationStatus: r.LocationStatus,
		TanggalISO:     tanggalISO,
		CatatanKeluar:  r.CatatanKeluar,
	}
}

func (s *AppServices) RunCronAbsent(ctx context.Context) (int, error) {
	now := core.NowJakarta()
	today := core.JakartaDate(now)
	users, err := s.Users.ListByRole(ctx, 3)
	if err != nil {
		return 0, err
	}

	marked := 0
	nowClock := now.Format("15.04")
	for _, u := range users {
		if u.MulaiKerja == "" || u.AkhirKerja == "" {
			continue
		}
		ok, err := core.CekTanggalKerjaAt(u.MulaiKerja, u.AkhirKerja, today)
		if err != nil || !ok {
			continue
		}
		akhirTime, err := time.Parse("15.04", strings.TrimSpace(u.WaktuAkhirKerja))
		if err != nil {
			continue
		}
		if nowClock <= akhirTime.Format("15.04") {
			continue
		}

		latest, err := s.Attendance.FindLatestByUser(ctx, u.ID)
		if err != nil {
			continue
		}
		shouldMark := latest == nil
		if latest != nil {
			if d, err := core.ParseTanggalIndoEn(latest.TanggalHadir); err == nil && d.Before(today) {
				shouldMark = true
			}
		}
		if shouldMark {
			todayDate := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
			attID := core.NewObjectIDHex()
			doc := domain.Absen{
				ID:           attID,
				UserID:       u.ID,
				StatusHadir:  int32(0),
				WaktuHadir:   core.FormatTimeDot(now),
				KetKeluar:    "",
				TanggalHadir: core.FormatDateLabel(now),
				TanggalISO:   &todayDate,
			}
			if err := s.Attendance.InsertWithCounter(ctx, doc, "absen.tidak_hadir"); err == nil {
				s.RecordActivity(ctx, domain.ActivityEntityAttendance, attID, "auto_absent", "", "Tidak Hadir", ActivityActor{
					Name: "Sistem (Cron)",
					Role: "Sistem",
				}, "")
				s.Realtime.PublishEntityChange(domain.ActivityEntityAttendance, attID, "auto_absent", u.ID)
				s.EnqueueUserNotification(u.ID, "Status Kehadiran: Tidak Hadir", core.FormatDateLabel(now)+" · ditandai otomatis oleh sistem")
				marked++
			}
		}
	}
	return marked, nil
}
