package api

import (
	"encoding/json"
	"net/http"
	"time"

	"servermanager/backend/internal/telemetry"
)

// NewRouter builds the HTTP handler for serverd.
func NewRouter(store telemetry.Store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", handleHealth)
	mux.HandleFunc("POST /api/v1/agents/{serverID}/samples", recordSample(store))
	return mux
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status": "ok",
		"time":   time.Now().UTC().Format(time.RFC3339),
	})
}
