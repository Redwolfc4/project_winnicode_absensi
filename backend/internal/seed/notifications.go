package seed

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/apperror"
	"absensiku/internal/domain"
	"absensiku/internal/repository"
	"absensiku/internal/service"
)

// 🔔 Query cek duplikasi notifikasi berdasarkan user_id & judul.
const queryNotificationExists = `SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = $1 AND title = $2)`

// 🔔 seedNotifications seeds read and unread notifications for admin and demo users.
func seedNotifications(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, userByEmail map[string]domain.User) (int, error) {
	notifRepo := repository.NewNotificationRepo(pool)
	targets := make([]domain.User, 0, len(userByEmail)+1)
	if admin, err := svc.Users.FindDefaultAdmin(ctx); err == nil && admin != nil {
		targets = append(targets, *admin)
	}
	for _, u := range userByEmail {
		targets = append(targets, u)
	}

	items := []struct {
		title string
		body  string
		read  bool
		age   time.Duration
	}{
		{
			title: "Selamat datang di AbsensiKu (Go Fiber)",
			body:  "Data awal untuk dashboard, absensi, tugas, bantuan, dan RBAC berhasil disiapkan.",
			read:  false,
			age:   15 * time.Minute,
		},
		{
			title: "Pengingat Jadwal Kerja WIB",
			body:  "Jam kerja standar berlangsung pukul 08.00 - 17.00 WIB. Jangan lupa absen masuk dan keluar.",
			read:  true,
			age:   24 * time.Hour,
		},
	}

	created := 0
	for _, u := range targets {
		for _, item := range items {
			var exists bool
			if err := pool.QueryRow(ctx, queryNotificationExists, u.ID, item.title).Scan(&exists); err != nil {
				return created, apperror.Internal(err)
			}
			if exists {
				continue
			}
			if _, err := notifRepo.Insert(ctx, domain.Notification{
				UserID:    u.ID,
				Title:     item.title,
				Body:      item.body,
				Read:      item.read,
				CreatedAt: time.Now().UTC().Add(-item.age),
			}); err != nil {
				return created, err
			}
			created++
		}
	}
	return created, nil
}
