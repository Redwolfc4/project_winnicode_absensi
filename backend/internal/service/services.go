package service

import (
	"absensiku/internal/config"
	"absensiku/internal/repository"
)

type AppServices struct {
	Users      *repository.UserRepo
	Attendance *repository.AttendanceRepo
	Tasks      *repository.CachedTaskRepo
	Support    *repository.CachedSupportRepo
	Activity   *repository.ActivityRepo
	Resets     *repository.ResetRepo
	Sessions   *repository.SessionRepo
	Rbac       *repository.RbacRepo
	Limiter    *RateLimiter
	Storage    *Storage
	Config     config.AppConfig
}
