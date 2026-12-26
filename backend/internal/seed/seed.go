package seed

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"absensiku/internal/repository"
	"absensiku/internal/service"
)

type Summary struct {
	UsersCreated         int
	OverridesCreated     int
	AttendanceCreated    int
	TasksCreated         int
	SupportCreated       int
	NotificationsCreated int
	ActivityLogsCreated  int
}

// 🌱 Run combines all per-menu seeders idempotently in dependency order.
func Run(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, rbac *repository.RbacRepo) (Summary, error) {
	var summary Summary
	if !canRunSeeder(svc.Config.AppEnv) {
		return summary, nil
	}

	// 👤 Menu Kelola Pengguna & Dashboard
	userByEmail, usersCreated, err := seedUsers(ctx, svc, rbac)
	if err != nil {
		return summary, err
	}
	summary.UsersCreated = usersCreated

	// 🔐 Menu Kelola Akses RBAC
	overridesCreated, err := seedRbac(ctx, pool, rbac, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.OverridesCreated = overridesCreated

	// 🪪 Jaga aturan 1 akun = maksimal 1 wajah terdaftar
	if err := seedFaces(ctx, pool); err != nil {
		return summary, err
	}

	// 📅 Menu Absensi & Riwayat Kehadiran
	attendanceCreated, err := seedAttendance(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.AttendanceCreated = attendanceCreated

	// 📋 Menu Tugas & Progres
	tasksCreated, err := seedTasks(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.TasksCreated = tasksCreated

	// 🎫 Menu Riwayat Bantuan / FAQ
	supportCreated, err := seedSupport(ctx, pool, svc)
	if err != nil {
		return summary, err
	}
	summary.SupportCreated = supportCreated

	// 🔔 Menu Notifikasi
	notificationsCreated, err := seedNotifications(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.NotificationsCreated = notificationsCreated

	// 🕒 Timeline Aktivitas & Riwayat Status
	activityCreated, err := seedActivityLogs(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.ActivityLogsCreated = activityCreated

	return summary, nil
}
