package seed

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/service"
)

const (
	// 📅 Query insert catatan absensi demo (idempoten per user & tanggal).
	queryInsertAttendanceSeed = `
INSERT INTO absen_magang (
    id, user_id, status_hadir, waktu_hadir, waktu_keluar, ket_keluar, tanggal_hadir,
    photo_key, face_score, face_verified, latitude, longitude, accuracy_m, distance_m,
    location_status, tanggal_iso, catatan_keluar
) VALUES ($1,$2,$3,$4,$5,$6,$7,'',NULL,$8,$9,$10,$11,$12,$13,$14,$15)
ON CONFLICT (user_id, tanggal_hadir) DO NOTHING`

	// 📊 Query update counter kehadiran pada tabel users.
	queryIncAbsenHadir      = `UPDATE users SET absen_hadir = absen_hadir + 1 WHERE id = $1`
	queryIncAbsenTelat      = `UPDATE users SET absen_telat = absen_telat + 1 WHERE id = $1`
	queryIncAbsenTidakHadir = `UPDATE users SET absen_tidak_hadir = absen_tidak_hadir + 1 WHERE id = $1`
	queryIncAbsenLibur      = `UPDATE users SET absen_libur = absen_libur + 1 WHERE id = $1`
)

type attendanceDayTemplate struct {
	daysAgo        int
	status         int32
	counterCol     string
	waktuHadir     string
	waktuKeluar    string
	ketKeluar      any
	locationStatus string
	distanceM      *float64
	catatanKeluar  string
}

var (
	seedDistNear = 42.5
	seedDistFar  = 820.0

	// 👤 Daftar email peserta demo yang dibuatkan riwayat absensi.
	defaultAttendanceStaffEmails = []string{
		"andi.karyawan@absensiku.test",
		"siti.karyawan@absensiku.test",
		"budi.magang@absensiku.test",
		"rina.magang@absensiku.test",
		"dimas.magang@absensiku.test",
	}

	// 📅 Template riwayat absensi 6 hari terakhir per peserta.
	defaultAttendanceTemplates = []attendanceDayTemplate{
		{daysAgo: 6, status: 1, counterCol: "absen_hadir", waktuHadir: "07.52", waktuKeluar: "17.05", ketKeluar: 1, locationStatus: "kantor", distanceM: &seedDistNear, catatanKeluar: "Menyelesaikan setup environment"},
		{daysAgo: 5, status: 1, counterCol: "absen_hadir", waktuHadir: "07.58", waktuKeluar: "17.02", ketKeluar: 1, locationStatus: "kantor", distanceM: &seedDistNear, catatanKeluar: "Standup harian dan review PR"},
		{daysAgo: 4, status: 2, counterCol: "absen_telat", waktuHadir: "08.24", waktuKeluar: "17.15", ketKeluar: 1, locationStatus: "di_luar", distanceM: &seedDistFar, catatanKeluar: "Kunjungan klien pagi"},
		{daysAgo: 3, status: 1, counterCol: "absen_hadir", waktuHadir: "07.55", waktuKeluar: "17.01", ketKeluar: 1, locationStatus: "kantor", distanceM: &seedDistNear, catatanKeluar: "Implementasi modul laporan"},
		{daysAgo: 2, status: 4, counterCol: "absen_libur", waktuHadir: "08.00", waktuKeluar: "", ketKeluar: "", locationStatus: "tanpa_lokasi", distanceM: nil, catatanKeluar: "Cuti bersama / libur"},
		{daysAgo: 1, status: 3, counterCol: "absen_tidak_hadir", waktuHadir: "17.01", waktuKeluar: "", ketKeluar: "", locationStatus: "", distanceM: nil, catatanKeluar: ""},
	}
)

func attendanceCounterSQL(col string) string {
	switch col {
	case "absen_hadir":
		return queryIncAbsenHadir
	case "absen_telat":
		return queryIncAbsenTelat
	case "absen_tidak_hadir":
		return queryIncAbsenTidakHadir
	case "absen_libur":
		return queryIncAbsenLibur
	default:
		return ""
	}
}

// 📅 seedAttendance seeds the past 6 days of attendance history for /riwayat-kehadiran and dashboard charts.
func seedAttendance(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, userByEmail map[string]domain.User) (int, error) {
	today := core.JakartaDate(core.NowJakarta())

	officeLat := svc.Config.OfficeLatitude
	officeLng := svc.Config.OfficeLongitude
	if officeLat == 0 && officeLng == 0 {
		officeLat = -6.2330147
		officeLng = 107.0887432
	}

	created := 0
	for uIdx, email := range defaultAttendanceStaffEmails {
		u, ok := userByEmail[email]
		if !ok {
			continue
		}
		for tIdx, tpl := range defaultAttendanceTemplates {
			status := tpl.status
			counterCol := tpl.counterCol
			if (uIdx+tIdx)%5 == 0 && tpl.daysAgo == 1 {
				status = 1
				counterCol = "absen_hadir"
			}
			targetDay := today.AddDate(0, 0, -tpl.daysAgo)
			tanggalLabel := core.FormatDateLabel(targetDay)
			tanggalISO := time.Date(targetDay.Year(), targetDay.Month(), targetDay.Day(), 0, 0, 0, 0, time.UTC)

			statusRaw, _ := json.Marshal(status)
			ketRaw, _ := json.Marshal(tpl.ketKeluar)
			var latPtr, lngPtr, accPtr *float64
			if tpl.distanceM != nil {
				latVal := officeLat
				lngVal := officeLng
				accVal := 12.0
				latPtr = &latVal
				lngPtr = &lngVal
				accPtr = &accVal
			}

			tx, err := pool.Begin(ctx)
			if err != nil {
				return created, apperror.Internal(err)
			}
			tag, err := tx.Exec(
				ctx,
				queryInsertAttendanceSeed,
				core.NewObjectIDHex(), u.ID, statusRaw, tpl.waktuHadir, tpl.waktuKeluar, ketRaw, tanggalLabel,
				status == 1 || status == 2, latPtr, lngPtr, accPtr, tpl.distanceM,
				tpl.locationStatus, tanggalISO, tpl.catatanKeluar,
			)
			if err != nil {
				_ = tx.Rollback(ctx)
				return created, apperror.Internal(err)
			}
			if tag.RowsAffected() > 0 {
				if cSQL := attendanceCounterSQL(counterCol); cSQL != "" {
					if _, err := tx.Exec(ctx, cSQL, u.ID); err != nil {
						_ = tx.Rollback(ctx)
						return created, apperror.Internal(err)
					}
				}
				created++
			}
			if err := tx.Commit(ctx); err != nil {
				return created, apperror.Internal(err)
			}
		}
	}
	return created, nil
}
