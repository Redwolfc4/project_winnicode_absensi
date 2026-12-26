package seed

import (
	"log/slog"
	"strings"

	"absensiku/internal/config"
)

// 🛡️ canRunSeeder memastikan seeder demo hanya berjalan di environment development dan staging.
// Di production, seeder dilewati agar data produksi tidak tercampur data demo.
func canRunSeeder(appEnv config.AppEnv) bool {
	env := config.AppEnv(strings.ToLower(strings.TrimSpace(string(appEnv))))
	switch env {
	case config.EnvDevelopment, config.EnvStaging:
		return true
	case config.EnvProduction:
		slog.Info("⏭️  Seeder dilewati pada environment production", "app_env", appEnv)
		return false
	default:
		slog.Warn("⚠️  APP_ENV tidak dikenal, seeder dilewati demi keamanan", "app_env", appEnv)
		return false
	}
}
