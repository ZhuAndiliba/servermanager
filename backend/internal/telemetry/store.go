package telemetry

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"

	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrUnauthorized = errors.New("invalid agent credentials")
var serverIDPattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$`)

func ValidServerID(id string) bool { return serverIDPattern.MatchString(id) }

// TokenHash hashes the ASCII representation of a high-entropy, per-server token.
func TokenHash(token string) string {
	digest := sha256.Sum256([]byte(token))
	return hex.EncodeToString(digest[:])
}

type Sample struct {
	CPUPercent     float64 `json:"cpu_percent"`
	MemUsedBytes   int64   `json:"mem_used_bytes"`
	MemTotalBytes  int64   `json:"mem_total_bytes"`
	DiskUsedBytes  int64   `json:"disk_used_bytes"`
	DiskTotalBytes int64   `json:"disk_total_bytes"`
}

type Store interface {
	Record(context.Context, string, string, Sample) error
}

type Postgres struct{ Pool *pgxpool.Pool }

func (db Postgres) Record(ctx context.Context, id, tokenHash string, s Sample) error {
	// A single statement: a failed INSERT cannot leave the heartbeat updated.
	// Concurrent requests must not move the last heartbeat backwards.
	const query = `WITH accepted AS (
		UPDATE servers SET last_heartbeat_at = GREATEST(last_heartbeat_at, statement_timestamp())
		WHERE id = $1 AND agent_token_hash = $2
		RETURNING id
	) INSERT INTO metric_samples
		(server_id, sampled_at, cpu_percent, mem_used_bytes, mem_total_bytes, disk_used_bytes, disk_total_bytes, net_rx_bytes, net_tx_bytes, load1)
		SELECT id, statement_timestamp(), $3, $4, $5, $6, $7, NULL, NULL, NULL FROM accepted`
	tag, err := db.Pool.Exec(ctx, query, id, tokenHash, s.CPUPercent, s.MemUsedBytes, s.MemTotalBytes, s.DiskUsedBytes, s.DiskTotalBytes)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrUnauthorized
	}
	return nil
}
