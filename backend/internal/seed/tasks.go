package seed

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/service"
)

// 📋 Query cek duplikasi tugas berdasarkan email & judul tugas.
const queryTaskExists = `SELECT EXISTS (SELECT 1 FROM tasks WHERE email = $1 AND task_name = $2)`

type taskSeedSpec struct {
	Email           string
	TaskName        string
	DescriptionTask string
	LinkInput       string
	DeadlineDays    int
	Status          string
	Jobs            string
	Departement     string
	ProgressLink    string
	ProgressNote    string
}

// 📋 Daftar data awal tugas demo per tahap workflow.
var defaultTaskSpecs = []taskSeedSpec{
	{
		Email:           "andi.karyawan@absensiku.test",
		TaskName:        "Migrasi Endpoint RBAC ke Go Fiber",
		DescriptionTask: "Memastikan seluruh endpoint permission role dan override kompatibel dengan frontend.",
		LinkInput:       "https://github.com/RedwolfC4/project_winnicode_absensi",
		DeadlineDays:    5,
		Status:          "Selesai",
		Jobs:            "Karyawan",
		Departement:     "IT",
		ProgressLink:    "https://github.com/RedwolfC4/project_winnicode_absensi/pulls",
		ProgressNote:    "Seluruh endpoint RBAC dan unit test sudah lulus.",
	},
	{
		Email:           "budi.magang@absensiku.test",
		TaskName:        "Integrasi Kamera Absensi & Geofence",
		DescriptionTask: "Uji coba check-in wajah dan validasi radius kantor di halaman dashboard.",
		LinkInput:       "https://docs.absensiku.local/panduan-absen",
		DeadlineDays:    3,
		Status:          "Submitted",
		Jobs:            "Magang",
		Departement:     "IT",
		ProgressLink:    "https://github.com/RedwolfC4/project_winnicode_absensi/issues",
		ProgressNote:    "Sudah diuji di Chrome desktop & mobile, menunggu review pembimbing.",
	},
	{
		Email:           "rina.magang@absensiku.test",
		TaskName:        "Audit Konsistensi Desain Halaman Riwayat",
		DescriptionTask: "Periksa responsivitas tabel, filter tanggal WIB, dan modal detail bukti absensi.",
		LinkInput:       "https://www.figma.com/community",
		DeadlineDays:    4,
		Status:          "Diterima",
		Jobs:            "Magang",
		Departement:     "UI/UX",
	},
	{
		Email:           "dimas.magang@absensiku.test",
		TaskName:        "Penyusunan Konten Onboarding Karyawan Baru",
		DescriptionTask: "Siapkan ringkasan alur absensi, pengajuan tugas, dan kontak bantuan.",
		DeadlineDays:    7,
		Status:          "Pending",
		Jobs:            "Magang",
		Departement:     "Marketing",
	},
	{
		Email:           "siti.karyawan@absensiku.test",
		TaskName:        "Rekapitulasi Kehadiran Bulanan Departemen HRD",
		DescriptionTask: "Ekspor data kehadiran ke XLSX dan verifikasi catatan keterlambatan.",
		DeadlineDays:    2,
		Status:          "Pending",
		Jobs:            "Karyawan",
		Departement:     "HRD",
	},
	{
		Email:           "budi.magang@absensiku.test",
		TaskName:        "Dokumentasi API OpenAPI & Swagger",
		DescriptionTask: "Lengkapi contoh payload untuk login, absen masuk, dan update tugas.",
		LinkInput:       "http://localhost:8080/apidocs",
		DeadlineDays:    6,
		Status:          "Pending",
		Jobs:            "Magang",
		Departement:     "IT",
	},
}

// 📋 seedTasks seeds demo task records for /task across Pending, Diterima, Submitted, and Selesai.
func seedTasks(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, userByEmail map[string]domain.User) (int, error) {
	today := core.JakartaDate(core.NowJakarta())
	created := 0
	for _, sp := range defaultTaskSpecs {
		var exists bool
		if err := pool.QueryRow(ctx, queryTaskExists, sp.Email, sp.TaskName).Scan(&exists); err != nil {
			return created, apperror.Internal(err)
		}
		if exists {
			continue
		}
		ts := domain.Task{
			Email:           sp.Email,
			TaskName:        sp.TaskName,
			DescriptionTask: sp.DescriptionTask,
			LinkInput:       sp.LinkInput,
			Deadline:        core.FormatDateLabel(today.AddDate(0, 0, sp.DeadlineDays)),
			Status:          sp.Status,
			Jobs:            sp.Jobs,
			Departement:     sp.Departement,
			ProgressLink:    sp.ProgressLink,
			ProgressNote:    sp.ProgressNote,
		}
		if u, ok := userByEmail[ts.Email]; ok {
			uid := u.ID
			ts.UserID = &uid
		}
		if err := svc.Tasks.Insert(ctx, ts); err != nil {
			return created, err
		}
		created++
	}
	return created, nil
}
