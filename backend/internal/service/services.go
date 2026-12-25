package service

import (
	amqp "github.com/rabbitmq/amqp091-go"

	"absensiku/internal/config"
	"absensiku/internal/repository"
)

type AppServices struct {
	Users      *repository.UserRepo
	Faces      *repository.FaceRepo
	Attendance *repository.AttendanceRepo
	Tasks      *repository.CachedTaskRepo
	Support    *repository.CachedSupportRepo
	Activity   *repository.ActivityRepo
	Realtime   *RealtimeHub
	AMQP       func() *amqp.Connection
	Resets     *repository.ResetRepo
	Sessions   *repository.SessionRepo
	Rbac       *repository.RbacRepo
	Limiter    *RateLimiter
	Storage    *Storage
	Config     config.AppConfig
}
