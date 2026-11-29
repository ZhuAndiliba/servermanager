package api_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"servermanager/backend/internal/api"
	"servermanager/backend/internal/telemetry"
)

func TestIngestPostgres(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to a disposable PostgreSQL database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("test_ingest_%d", time.Now().UnixNano())
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	}()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	for _, name := range []string{"001_init.sql", "002_optional_metrics.sql"} {
		sql, err := os.ReadFile(filepath.Join("..", "..", "migrations", name))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			t.Fatal(err)
		}
	}
	// Fixed fixtures, confined to this test schema.
	token := strings.Repeat("a", 64)
	_, err = pool.Exec(ctx, `INSERT INTO servers(id,name,hostname,agent_token_hash) VALUES('a','A','a',$1),('b','B','b',$2)`, telemetry.TokenHash(token), telemetry.TokenHash(strings.Repeat("b", 64)))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(api.NewRouter(telemetry.Postgres{Pool: pool}))
	defer srv.Close()
	post := func(id, payload string, want int) {
		t.Helper()
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, srv.URL+"/api/v1/agents/"+id+"/samples", strings.NewReader(payload))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		res, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("%s: got %d, want %d", id, res.StatusCode, want)
		}
	}
	const body = `{"cpu_percent":12.5,"mem_used_bytes":7,"mem_total_bytes":10,"disk_used_bytes":40,"disk_total_bytes":100}`
	post("a", body, 204)
	post("b", body, 401)
	post("a", `{}`, 400)
	var first time.Time
	err = pool.QueryRow(ctx, `SELECT s.last_heartbeat_at FROM servers s JOIN metric_samples m ON s.id=m.server_id WHERE s.id='a' AND m.sampled_at=s.last_heartbeat_at AND m.cpu_percent=12.5 AND m.mem_used_bytes=7 AND m.disk_used_bytes=40 AND m.net_rx_bytes IS NULL AND m.load1 IS NULL`).Scan(&first)
	if err != nil {
		t.Fatal(err)
	}
	// Force the sample insert to fail; even the heartbeat update must roll back.
	if _, err := pool.Exec(ctx, `ALTER TABLE metric_samples ADD CONSTRAINT force_fail CHECK (cpu_percent < 13)`); err != nil {
		t.Fatal(err)
	}
	post("a", strings.Replace(body, "12.5", "14", 1), 503)
	var count int
	var unchanged, untouched bool
	err = pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM metric_samples), (SELECT last_heartbeat_at=$1 FROM servers WHERE id='a'), (SELECT last_heartbeat_at IS NULL FROM servers WHERE id='b')`, first).Scan(&count, &unchanged, &untouched)
	if err != nil || count != 1 || !unchanged || !untouched {
		t.Fatalf("rows=%d unchanged=%v untouched=%v err=%v", count, unchanged, untouched, err)
	}
}
