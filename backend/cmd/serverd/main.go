package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"servermanager/backend/internal/api"
	"servermanager/backend/internal/config"
	"servermanager/backend/internal/telemetry"
)

func main() {
	cfg := config.Load()

	connectCtx, cancelConnect := context.WithTimeout(context.Background(), 5*time.Second)
	pool, err := pgxpool.New(connectCtx, cfg.DatabaseURL)
	if err != nil {
		log.Fatal("invalid database configuration")
	}
	err = pool.Ping(connectCtx)
	cancelConnect()
	if err != nil {
		pool.Close()
		log.Fatal("database unavailable; verify DATABASE_URL and PostgreSQL status")
	}
	defer pool.Close()

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           http.TimeoutHandler(api.NewRouter(telemetry.Postgres{Pool: pool}), 8*time.Second, "request timed out"),
		ReadHeaderTimeout: 3 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      12 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	listener, err := net.Listen("tcp", srv.Addr)
	if err != nil {
		log.Fatalf("serverd listen failed: %v", err)
	}
	log.Printf("serverd listening on %s", listener.Addr())
	go func() {
		if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("serverd failed: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("serverd shutting down")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
}
