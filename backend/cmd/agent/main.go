package main

import (
	"context"
	"flag"
	"log"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	serverURL := flag.String("server", "http://127.0.0.1:8080", "serverd base URL")
	serverID := flag.String("id", "local-host", "registered server ID")
	interval := flag.Duration("interval", 15*time.Second, "telemetry report interval")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	log.Printf("agent started (id=%s, server=%s, interval=%s)", *serverID, *serverURL, *interval)

	ticker := time.NewTicker(*interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			log.Println("agent stopped")
			return
		case <-ticker.C:
			// Next step: collect CPU/memory/disk/network metrics and POST to serverd.
			log.Printf("heartbeat tick (id=%s)", *serverID)
		}
	}
}
