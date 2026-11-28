package config

import "os"

// Config holds runtime settings for serverd.
type Config struct {
	Addr          string
	DatabaseURL   string
	AgentToken    string
	ClaudeBin     string
	ClaudeWorkdir string
}

// Load reads configuration from environment variables with local dev defaults.
func Load() Config {
	return Config{
		Addr:          envOr("SERVERD_ADDR", ":8080"),
		DatabaseURL:   envOr("DATABASE_URL", "postgres://servermanager:servermanager@127.0.0.1:5432/servermanager?sslmode=disable"),
		AgentToken:    envOr("AGENT_TOKEN", "dev-agent-token-change-me"),
		ClaudeBin:     envOr("CLAUDE_BIN", "claude"),
		ClaudeWorkdir: envOr("CLAUDE_WORKDIR", "."),
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
