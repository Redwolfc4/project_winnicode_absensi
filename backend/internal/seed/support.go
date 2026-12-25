package seed

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/core"
	"absensiku/internal/domain"
	"absensiku/internal/service"
)

// 🎫 Query cek duplikasi tiket bantuan berdasarkan nomor tiket.
const querySupportTicketExists = `SELECT EXISTS (SELECT 1 FROM faq WHERE no_ticket = $1)`

// 🎫 seedSupport seeds demo support tickets for /riwayat-bantuan across Menunggu, Diproses, and Selesai.
func seedSupport(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices) (int, error) {
	now := core.NowJakarta()
	specs := []domain.Faq{
		{
			NoTicket:  "TKT-SEED0001",
			Name:      "Budi Santoso",
			Email:     "budi.magang@absensiku.test",
			Message:   "Izin bertanya, bagaimana cara memperbarui foto profil jika ukuran file lebih dari 2 MB?",
			Status:    "Selesai",
			CreatedAt: now.Add(-72 * time.Hour).Format("2006-01-02 15:04:05"),
		},
		{
			NoTicket:  "TKT-SEED0002",
			Name:      "Rina Maharani",
			Email:     "rina.magang@absensiku.test",
			Message:   "GPS browser sempat mendeteksi lokasi di luar radius saat cuaca mendung, mohon pengecekan.",
			Status:    "Diproses",
			CreatedAt: now.Add(-36 * time.Hour).Format("2006-01-02 15:04:05"),
		},
		{
			NoTicket:  "TKT-SEED0003",
			Name:      "Dimas Saputra",
			Email:     "dimas.magang@absensiku.test",
			Message:   "Mohon aktifkan ulang akses halaman tugas untuk periode magang bulan ini.",
			Status:    "Menunggu",
			CreatedAt: now.Add(-12 * time.Hour).Format("2006-01-02 15:04:05"),
		},
		{
			NoTicket:  "TKT-SEED0004",
			Name:      "Andi Wijaya",
			Email:     "andi.karyawan@absensiku.test",
			Message:   "Apakah ekspor riwayat kehadiran sudah mendukung format Excel (.xlsx)?",
			Status:    "Selesai",
			CreatedAt: now.Add(-48 * time.Hour).Format("2006-01-02 15:04:05"),
		},
		{
			NoTicket:  "TKT-SEED0005",
			Name:      "Siti Rahmawati",
			Email:     "siti.karyawan@absensiku.test",
			Message:   "Perlu penyesuaian jam kerja shift pagi untuk tim HRD minggu depan.",
			Status:    "Diproses",
			CreatedAt: now.Add(-6 * time.Hour).Format("2006-01-02 15:04:05"),
		},
	}

	created := 0
	for _, fq := range specs {
		var exists bool
		if err := pool.QueryRow(ctx, querySupportTicketExists, fq.NoTicket).Scan(&exists); err != nil {
			return created, apperror.Internal(err)
		}
		if exists {
			continue
		}
		if err := svc.Support.Insert(ctx, fq); err != nil {
			return created, err
		}
		created++
	}
	return created, nil
}
