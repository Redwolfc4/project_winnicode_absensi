package service

import (
	"encoding/json"
	"strconv"
	"strings"
)

func CanonicalJob(value string) string {
	trimmed := strings.TrimSpace(value)
	switch strings.ToLower(trimmed) {
	case "magang", "intern", "internship", "实习", "实习生":
		return "Magang"
	case "karyawan", "employee", "staff", "pegawai", "员工", "职员":
		return "Karyawan"
	case "sub admin", "sub-admin", "subadmin", "子管理员":
		return "Sub Admin"
	case "admin", "administrator", "管理员":
		return "Admin"
	default:
		return trimmed
	}
}

func CanonicalAttendanceAction(value string) string {
	trimmed := strings.TrimSpace(value)
	switch strings.ToLower(trimmed) {
	case "masuk", "check in", "check-in", "checkin", "in", "上班":
		return "Masuk"
	case "keluar", "check out", "check-out", "checkout", "out", "下班":
		return "Keluar"
	default:
		return trimmed
	}
}

func CanonicalAttendanceStatus(value string) string {
	trimmed := strings.TrimSpace(value)
	switch strings.ToLower(trimmed) {
	case "1", "hadir", "present", "attend", "出席":
		return "1"
	case "2", "telat", "late", "迟到":
		return "2"
	case "3", "tidak hadir", "alpha", "absent", "缺席":
		return "3"
	case "4", "libur", "leave", "off", "休假", "休息":
		return "4"
	default:
		return trimmed
	}
}

func AttendanceStatusCode(value any) (int32, bool) {
	var parsed int32
	switch v := value.(type) {
	case float64:
		parsed = int32(v)
	case int64:
		parsed = int32(v)
	case int32:
		parsed = v
	case int:
		parsed = int32(v)
	case json.Number:
		i, err := v.Int64()
		if err != nil {
			return 0, false
		}
		parsed = int32(i)
	case string:
		i, err := strconv.ParseInt(CanonicalAttendanceStatus(v), 10, 32)
		if err != nil {
			return 0, false
		}
		parsed = int32(i)
	default:
		return 0, false
	}
	if parsed >= 1 && parsed <= 4 {
		return parsed, true
	}
	return 0, false
}

func CanonicalSupportStatus(value string) string {
	trimmed := strings.TrimSpace(value)
	switch strings.ToLower(trimmed) {
	case "diproses", "processing", "in progress", "in-progress", "处理中":
		return "Diproses"
	case "selesai", "done", "completed", "complete", "finished", "已完成", "完成":
		return "Selesai"
	default:
		return trimmed
	}
}

func CanonicalTaskStatus(value string) string {
	trimmed := strings.TrimSpace(value)
	switch strings.ToLower(trimmed) {
	case "diterima", "accepted", "accept", "已接受", "接受":
		return "Diterima"
	case "pending", "待处理", "待审核":
		return "Pending"
	case "selesai", "done", "completed", "已完成", "完成":
		return "Selesai"
	case "submitted", "dikirim", "提交", "已提交":
		return "Submitted"
	default:
		return trimmed
	}
}

