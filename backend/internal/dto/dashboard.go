package dto

import "absensiku/internal/domain"

type AdminAddUserRequest struct {
	Nama            string `json:"nama"`
	Email           string `json:"email"`
	Password        string `json:"password"`
	Jobs            string `json:"jobs"`
	Departement     string `json:"departement"`
	NIP             string `json:"nip"`
	NIK             string `json:"nik"`
	NoHP            string `json:"no_hp"`
	Alamat          string `json:"alamat"`
	AsalSekolah     string `json:"asal_sekolah"`
	MulaiKerja      string `json:"mulai_kerja"`
	AkhirKerja      string `json:"akhir_kerja"`
	WaktuAwalKerja  string `json:"waktu_awal_kerja"`
	WaktuAkhirKerja string `json:"waktu_akhir_kerja"`
}

type AdminEditUserRequest struct {
	ID              string  `json:"id"`
	Nama            *string `json:"nama"`
	Departement     *string `json:"departement"`
	Jobs            *string `json:"jobs"`
	NIK             *string `json:"nik"`
	NoHP            *string `json:"no_hp"`
	Alamat          *string `json:"alamat"`
	AsalSekolah     *string `json:"asal_sekolah"`
	MulaiKerja      *string `json:"mulai_kerja"`
	AkhirKerja      *string `json:"akhir_kerja"`
	WaktuAwalKerja  *string `json:"waktu_awal_kerja"`
	WaktuAkhirKerja *string `json:"waktu_akhir_kerja"`
}

type DepartmentsResponse struct {
	Result string   `json:"result"`
	Items  []string `json:"items"`
}

type DashboardTotals struct {
	Hadir      int64 `json:"hadir"`
	Telat      int64 `json:"telat"`
	TidakHadir int64 `json:"tidak_hadir"`
	Libur      int64 `json:"libur"`
}

type DashboardStatsResponse struct {
	Result     string           `json:"result"`
	StaffTotal int64            `json:"staff_total"`
	Days       []domain.DayStat `json:"days"`
	Totals     DashboardTotals  `json:"totals"`
	Latest     *domain.DayStat  `json:"latest"`
}

type TodayLatestAttendance struct {
	ID           string `json:"id"`
	StatusHadir  any    `json:"status_hadir"`
	WaktuHadir   string `json:"waktu_hadir"`
	WaktuKeluar  string `json:"waktu_keluar"`
	TanggalHadir string `json:"tanggal_hadir"`
}

type TodayStatusResponse struct {
	SudahMasuk  bool                   `json:"sudah_masuk"`
	SudahKeluar bool                   `json:"sudah_keluar"`
	Latest      *TodayLatestAttendance `json:"latest"`
}

type DashboardResponse struct {
	Result         string               `json:"result"`
	User           domain.UserPublic    `json:"user"`
	TodayStatus    *TodayStatusResponse `json:"today_status,omitempty"`
	KaryawanMagang []domain.UserPublic  `json:"karyawan_magang,omitempty"`
	Total          *int64               `json:"total,omitempty"`
	Page           *uint32              `json:"page,omitempty"`
	PerPage        *uint32              `json:"per_page,omitempty"`
}
