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

// 🔔 Query cek duplikasi & normalisasi judul notifikasi selamat datang.
const (
	queryNotificationExists           = `SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = $1 AND title = $2)`
	queryNormalizeWelcomeNotification = `UPDATE notifications SET title = 'Selamat datang di AbsensiKu' WHERE title = 'Selamat datang di AbsensiKu (Go Fiber)'`
)

type notificationSeedSpec struct {
	Title string
	Body  string
	Read  bool
	Age   time.Duration
}

// 🔔 Daftar notifikasi awal untuk admin & user demo.
var defaultNotificationSpecs = []notificationSeedSpec{
	{
		Title: "Selamat datang di AbsensiKu",
		Body:  "Data awal untuk dashboard, absensi, tugas, bantuan, dan RBAC berhasil disiapkan.",
		Read:  false,
		Age:   15 * time.Minute,
	},
	{
		Title: "Pengingat Jadwal Kerja WIB",
		Body:  "Jam kerja standar berlangsung pukul 08.00 - 17.00 WIB. Jangan lupa absen masuk dan keluar.",
		Read:  true,
		Age:   24 * time.Hour,
	},
}

// 🔔 seedNotifications seeds read and unread notifications for admin and demo users.
func seedNotifications(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, userByEmail map[string]domain.User) (int, error) {
	if _, err := pool.Exec(ctx, queryNormalizeWelcomeNotification); err != nil {
		return 0, apperror.Internal(err)
	}
	notifRepo := repository.NewNotificationRepo(pool)
	targets := make([]domain.User, 0, len(userByEmail)+1)
	if admin, err := svc.Users.FindDefaultAdmin(ctx); err == nil && admin != nil {
		targets = append(targets, *admin)
	}
	for _, u := range userByEmail {
		targets = append(targets, u)
	}

	created := 0
	for _, u := range targets {
		for _, item := range defaultNotificationSpecs {
			var exists bool
			if err := pool.QueryRow(ctx, queryNotificationExists, u.ID, item.Title).Scan(&exists); err != nil {
				return created, apperror.Internal(err)
			}
			if exists {
				continue
			}
			if _, err := notifRepo.Insert(ctx, domain.Notification{
				UserID:    u.ID,
				Title:     item.Title,
				Body:      item.Body,
				Read:      item.Read,
				CreatedAt: time.Now().UTC().Add(-item.Age),
			}); err != nil {
				return created, err
			}
			created++
		}
	}
	return created, nil
}
