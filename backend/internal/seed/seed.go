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
}

// Run combines all per-menu seeders idempotently in dependency order.
func Run(ctx context.Context, pool *pgxpool.Pool, svc *service.AppServices, rbac *repository.RbacRepo) (Summary, error) {
	var summary Summary

	userByEmail, usersCreated, err := seedUsers(ctx, svc, rbac)
	if err != nil {
		return summary, err
	}
	summary.UsersCreated = usersCreated

	overridesCreated, err := seedRbac(ctx, pool, rbac, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.OverridesCreated = overridesCreated

	attendanceCreated, err := seedAttendance(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.AttendanceCreated = attendanceCreated

	tasksCreated, err := seedTasks(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.TasksCreated = tasksCreated

	supportCreated, err := seedSupport(ctx, pool, svc)
	if err != nil {
		return summary, err
	}
	summary.SupportCreated = supportCreated

	notificationsCreated, err := seedNotifications(ctx, pool, svc, userByEmail)
	if err != nil {
		return summary, err
	}
	summary.NotificationsCreated = notificationsCreated

	return summary, nil
}

