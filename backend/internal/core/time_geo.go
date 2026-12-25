package core

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
	_ "time/tzdata"
)

var jakartaLoc *time.Location

func init() {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	jakartaLoc = loc
}

func NowJakarta() time.Time {
	return time.Now().In(jakartaLoc)
}

func JakartaDate(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, jakartaLoc)
}

func FormatDateLabel(t time.Time) string {
	return strings.ToLower(t.Format("02 January 2006"))
}

func FormatTimeDot(t time.Time) string {
	return t.Format("15.04")
}

var datetimeFmtRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$`)

func IsValidDatetimeFormat(value string) bool {
	return datetimeFmtRe.MatchString(value)
}

func FormatTime(value string) (string, error) {
	t, err := time.Parse("15.04", strings.TrimSpace(value))
	if err != nil {
		return "", err
	}
	return t.Format("15:04"), nil
}

func FormatDate(value string) (string, error) {
	d, err := ParseTanggalIndoEn(value)
	if err != nil {
		return "", err
	}
	return d.Format("2006-01-02"), nil
}

// ParseTanggalIndoEn parses "%d %B %Y" case-insensitively (e.g. "15 december 2026").
func ParseTanggalIndoEn(value string) (time.Time, error) {
	trimmed := strings.TrimSpace(value)
	parts := strings.Fields(trimmed)
	if len(parts) == 3 && len(parts[1]) > 0 {
		m := strings.ToLower(parts[1])
		parts[1] = strings.ToUpper(m[:1]) + m[1:]
		trimmed = strings.Join(parts, " ")
	}
	d, err := time.ParseInLocation("2 January 2006", trimmed, jakartaLoc)
	if err != nil {
		return time.Time{}, fmt.Errorf("%s: %w", value, err)
	}
	return JakartaDate(d), nil
}

func CekTanggalKerjaAt(awalStr, akhirStr string, today time.Time) (bool, error) {
	awal, err := ParseTanggalIndoEn(awalStr)
	if err != nil {
		return false, err
	}
	akhir, err := ParseTanggalIndoEn(akhirStr)
	if err != nil {
		return false, err
	}
	t := JakartaDate(today)
	return !t.Before(awal) && !t.After(akhir), nil
}

func CekTanggalKerja(awalStr, akhirStr string) (bool, error) {
	return CekTanggalKerjaAt(awalStr, akhirStr, NowJakarta())
}

func PickDelta(diffMinutes int64) (int64, bool) {
	breakpoints := []int64{30, 25, 20, 15, 10, 5, 0, -5, -10, -15, -20}
	var bpKe *int64
	for _, bp := range breakpoints {
		if diffMinutes <= bp && diffMinutes >= breakpoints[len(breakpoints)-1] {
			v := bp
			bpKe = &v
		}
	}
	if bpKe == nil || *bpKe == 0 {
		return 0, false
	}
	return *bpKe, true
}

func HaversineM(lat1, lon1, lat2, lon2 float64) float64 {
	const earthRadiusM = 6371000.0
	phi1 := lat1 * math.Pi / 180.0
	phi2 := lat2 * math.Pi / 180.0
	dphi := (lat2 - lat1) * math.Pi / 180.0
	dlambda := (lon2 - lon1) * math.Pi / 180.0
	a := math.Pow(math.Sin(dphi/2.0), 2) + math.Cos(phi1)*math.Cos(phi2)*math.Pow(math.Sin(dlambda/2.0), 2)
	if a < 0 {
		a = 0
	} else if a > 1 {
		a = 1
	}
	return 2.0 * earthRadiusM * math.Asin(math.Sqrt(a))
}

func FaceDistance(a, b []float64) float64 {
	if len(a) == 0 || len(a) != len(b) {
		return math.Inf(1)
	}
	var sum float64
	for i := range a {
		d := a[i] - b[i]
		sum += d * d
	}
	return math.Sqrt(sum)
}

