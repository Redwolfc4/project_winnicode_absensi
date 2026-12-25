package httptransport

import (
	"sync"

	"github.com/jackc/pgx/v5/pgxpool"
	amqp "github.com/rabbitmq/amqp091-go"

	"absensiku/internal/config"
	"absensiku/internal/repository"
	"absensiku/internal/service"
)

type AppState struct {
	DB            *pgxpool.Pool
	Cache         *repository.Cache
	Config        config.AppConfig
	Services      *service.AppServices
	Rbac          *repository.RbacRepo
	Notifications *repository.NotificationRepo

	amqpMu sync.RWMutex
	amqp   *amqp.Connection
}

func (s *AppState) SetAMQP(conn *amqp.Connection) {
	s.amqpMu.Lock()
	defer s.amqpMu.Unlock()
	s.amqp = conn
}

func (s *AppState) AMQP() *amqp.Connection {
	s.amqpMu.RLock()
	defer s.amqpMu.RUnlock()
	if s.amqp != nil && s.amqp.IsClosed() {
		return nil
	}
	return s.amqp
}

