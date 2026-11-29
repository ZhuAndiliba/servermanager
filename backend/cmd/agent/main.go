package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"os/signal"
	"runtime"
	"syscall"
	"time"

	"servermanager/backend/internal/probe"
	"servermanager/backend/internal/telemetry"
)

func main() {
	serverURL := flag.String("server", "http://127.0.0.1:8080", "serverd origin (HTTPS for non-loopback hosts)")
	serverID := flag.String("id", "", "registered server ID")
	tokenFile := flag.String("token-file", "", "path to the per-host token file")
	interval := flag.Duration("interval", 15*time.Second, "telemetry report interval (at least 1s)")
	flag.Parse()

	if runtime.GOOS != "linux" {
		log.Fatal("metric collection is supported on Linux only")
	}
	if flag.NArg() != 0 || *interval < time.Second {
		log.Fatal("use named flags and an interval of at least 1s")
	}
	token, err := probe.ReadTokenFile(*tokenFile)
	if err != nil {
		log.Fatal(err)
	}
	reporter, err := probe.NewReporter(*serverURL, *serverID, token)
	if err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	log.Printf("agent started (id=%s, interval=%s)", *serverID, *interval)
	if err := run(ctx, *interval, probe.NewCollector().Collect, reporter.Report); err != nil {
		log.Fatal(err)
	}
	log.Println("agent stopped")
}

func run(ctx context.Context, interval time.Duration, collect func() (telemetry.Sample, error), report func(context.Context, telemetry.Sample) error) error {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for ctx.Err() == nil {
		sample, err := collect()
		switch {
		case errors.Is(err, probe.ErrWarmup):
			// CPU needs two readings. The first one only sets the baseline.
		case err != nil:
			log.Printf("sample skipped: %v", err)
		default:
			if err := report(ctx, sample); err != nil && ctx.Err() == nil {
				if errors.Is(err, telemetry.ErrUnauthorized) {
					return errors.New("server rejected agent credentials; check the registered ID and token file")
				}
				log.Printf("report failed: %v", err)
			}
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
	return nil
}
