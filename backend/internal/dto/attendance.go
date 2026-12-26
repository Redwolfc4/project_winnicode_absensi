package dto

type EditAttendanceRequest struct {
	ID          string `json:"id"`
	StatusHadir any    `json:"status_hadir"`
}

type DeleteAttendanceRequest struct {
	ID string `json:"id"`
}

type AttendanceItemResponse struct {
	ID             string   `json:"id"`
	UserID         string   `json:"user_id"`
	Nama           string   `json:"nama"`
	Jobs           string   `json:"jobs"`
	Departement    string   `json:"departement"`
	StatusHadir    any      `json:"status_hadir"`
	WaktuHadir     string   `json:"waktu_hadir"`
	WaktuKeluar    string   `json:"waktu_keluar"`
	KetKeluar      any      `json:"ket_keluar"`
	TanggalHadir   string   `json:"tanggal_hadir"`
	PhotoURL       *string  `json:"photo_url"`
	FaceVerified   bool     `json:"face_verified"`
	FaceScore      *float64 `json:"face_score"`
	Latitude       *float64 `json:"latitude"`
	Longitude      *float64 `json:"longitude"`
	AccuracyM      *float64 `json:"accuracy_m"`
	DistanceM      *float64 `json:"distance_m"`
	LocationStatus string   `json:"location_status"`
	LocationName   string   `json:"location_name"`
	TanggalISO     *string  `json:"tanggal_iso"`
	CatatanKeluar  string   `json:"catatan_keluar"`
}

type AttendanceListResponse struct {
	Result  string                   `json:"result"`
	Items   []AttendanceItemResponse `json:"items"`
	Total   int64                    `json:"total"`
	Page    uint32                   `json:"page"`
	PerPage uint32                   `json:"per_page"`
}
