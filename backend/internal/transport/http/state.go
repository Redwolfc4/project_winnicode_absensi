package httptransport

import (
	"log/slog"
	"strings"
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

// EnsureAMQP returns an open RabbitMQ connection, lazily reconnecting if closed or initially unavailable.
func (s *AppState) EnsureAMQP() *amqp.Connection {
	s.amqpMu.RLock()
	if s.amqp != nil && !s.amqp.IsClosed() {
		conn := s.amqp
		s.amqpMu.RUnlock()
		return conn
	}
	s.amqpMu.RUnlock()

	if strings.TrimSpace(s.Config.AMQPURL) == "" {
		return nil
	}

	s.amqpMu.Lock()
	defer s.amqpMu.Unlock()
	if s.amqp != nil && !s.amqp.IsClosed() {
		return s.amqp
	}
	conn, err := amqp.Dial(s.Config.AMQPURL)
	if err != nil {
		slog.Warn("⚠️ RabbitMQ tidak terjangkau", "error", err)
		return nil
	}
	s.amqp = conn
	return conn
}
