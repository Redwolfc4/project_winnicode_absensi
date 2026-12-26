package domain

import "time"

type AbsenCounts struct {
	Hadir      int64 `json:"hadir"`
	Telat      int64 `json:"telat"`
	TidakHadir int64 `json:"tidak_hadir"`
	Libur      int64 `json:"libur"`
}

type User struct {
	ID              string
	Nama            string
	Email           string
	Password        string
	Departement     string
	Jobs            string
	Role            int32
	PhotoProfile    string
	NIP             string
	NIK             string
	NoHP            string
	Alamat          string
	AsalSekolah     string
	MulaiKerja      string
	AkhirKerja      string
	WaktuAwalKerja  string
	WaktuAkhirKerja string
	Absen           AbsenCounts
	RoleID          *string
	DepartmentID    *string
	FaceEmbedding   []float64
	FaceEnrolledAt  *string
}

type UserPublic struct {
	ID              string      `json:"id"`
	Nama            string      `json:"nama"`
	Email           string      `json:"email"`
	Departement     string      `json:"departement"`
	Jobs            string      `json:"jobs"`
	Role            int32       `json:"role"`
	PhotoProfile    string      `json:"photo_profile"`
	NIP             string      `json:"nip"`
	NIK             string      `json:"nik"`
	NoHP            string      `json:"no_hp"`
	Alamat          string      `json:"alamat"`
	AsalSekolah     string      `json:"asal_sekolah"`
	MulaiKerja      string      `json:"mulai_kerja"`
	AkhirKerja      string      `json:"akhir_kerja"`
	WaktuAwalKerja  string      `json:"waktu_awal_kerja"`
	WaktuAkhirKerja string      `json:"waktu_akhir_kerja"`
	Absen           AbsenCounts `json:"absen"`
	FaceEnrolled    bool        `json:"face_enrolled"`
	FaceEnrolledAt  *string     `json:"face_enrolled_at"`
}

func (u User) ToPublic(photoURL string) UserPublic {
	return UserPublic{
		ID:              u.ID,
		Nama:            u.Nama,
		Email:           u.Email,
		Departement:     u.Departement,
		Jobs:            u.Jobs,
		Role:            u.Role,
		PhotoProfile:    photoURL,
		NIP:             u.NIP,
		NIK:             u.NIK,
		NoHP:            u.NoHP,
		Alamat:          u.Alamat,
		AsalSekolah:     u.AsalSekolah,
		MulaiKerja:      u.MulaiKerja,
		AkhirKerja:      u.AkhirKerja,
		WaktuAwalKerja:  u.WaktuAwalKerja,
		WaktuAkhirKerja: u.WaktuAkhirKerja,
		Absen:           u.Absen,
		FaceEnrolled:    len(u.FaceEmbedding) > 0,
		FaceEnrolledAt:  u.FaceEnrolledAt,
	}
}

type Department struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Role struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	DepartmentID string `json:"department_id"`
}

type Permission struct {
	ID           string  `json:"id"`
	Key          string  `json:"key"`
	Module       string  `json:"module"`
	DepartmentID *string `json:"department_id,omitempty"`
	AdminOnly    bool    `json:"admin_only"`
}

type UserPermission struct {
	UserID       string `json:"user_id"`
	PermissionID string `json:"permission_id"`
	Effect       string `json:"effect"`
}

type Absen struct {
	ID             string
	UserID         string
	StatusHadir    any
	WaktuHadir     string
	WaktuKeluar    string
	KetKeluar      any
	TanggalHadir   string
	PhotoKey       string
	FaceScore      *float64
	FaceVerified   bool
	Latitude       *float64
	Longitude      *float64
	AccuracyM      *float64
	DistanceM      *float64
	LocationStatus string
	LocationName   string
	TanggalISO     *time.Time
	CatatanKeluar  string
}

type AttendanceRow struct {
	Doc         Absen
	Nama        string
	Jobs        string
	Departement string
}

type DayStat struct {
	Date       string `json:"date"`
	Hadir      int64  `json:"hadir"`
	Telat      int64  `json:"telat"`
	TidakHadir int64  `json:"tidak_hadir"`
	Libur      int64  `json:"libur"`
}

type Task struct {
	ID              string  `json:"id"`
	UserID          *string `json:"user_id,omitempty"`
	Email           string  `json:"email"`
	TaskName        string  `json:"task_name"`
	DescriptionTask string  `json:"description_task"`
	LinkInput       string  `json:"link_input"`
	Deadline        string  `json:"deadline"`
	Status          string  `json:"status"`
	Jobs            string  `json:"jobs"`
	Departement     string  `json:"departement"`
	ProgressLink    string  `json:"progress_link"`
	ProgressNote    string  `json:"progress_note"`
}

type Faq struct {
	ID        string `json:"id"`
	NoTicket  string `json:"no_ticket"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	Message   string `json:"message"`
	Status    string `json:"status"`
	CreatedAt string `json:"created_at"`
}

type ResetRecord struct {
	JTI       string
	Email     string
	OTPDigest string
	Attempts  int32
	Used      bool
	ExpiresAt time.Time
}

type SessionRecord struct {
	TokenHash        string
	FamilyID         string
	UserID           string
	SessionExpiresAt time.Time
	Used             bool
	UsedAt           *time.Time
}

type Notification struct {
	ID        string    `json:"id"`
	UserID    string    `json:"user_id"`
	Title     string    `json:"title"`
	Body      string    `json:"body"`
	Read      bool      `json:"read"`
	CreatedAt time.Time `json:"created_at"`
}

const (
	ActivityEntityTasks      = "tasks"
	ActivityEntityAttendance = "absen_magang"
	ActivityEntitySupport    = "faq"
	ActivityEntityUsers      = "users"
)

// IsValidActivityEntity validates whether an entity_type belongs to the supported timeline tables.
func IsValidActivityEntity(entityType string) bool {
	switch entityType {
	case ActivityEntityTasks, ActivityEntityAttendance, ActivityEntitySupport, ActivityEntityUsers:
		return true
	default:
		return false
	}
}

type ActivityLog struct {
	ID         string    `json:"id"`
	EntityType string    `json:"entity_type"`
	EntityID   string    `json:"entity_id"`
	Action     string    `json:"action"`
	FromStatus string    `json:"from_status"`
	ToStatus   string    `json:"to_status"`
	ActorID    string    `json:"actor_id"`
	ActorName  string    `json:"actor_name"`
	ActorEmail string    `json:"actor_email"`
	ActorRole  string    `json:"actor_role"`
	Note       string    `json:"note"`
	CreatedAt  time.Time `json:"created_at"`
}

type UserFace struct {
	ID        string    `json:"id"`
	UserID    string    `json:"user_id"`
	Label     string    `json:"label"`
	PhotoKey  string    `json:"photo_key"`
	Embedding []float64 `json:"embedding"`
	CreatedAt time.Time `json:"created_at"`
}
