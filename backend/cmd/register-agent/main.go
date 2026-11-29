// Command register-agent provisions a new host. Only the generated token is written to stdout.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"servermanager/backend/internal/config"
	"servermanager/backend/internal/telemetry"
)

func main() {
	id := flag.String("id", "", "unique server ID")
	name := flag.String("name", "", "display name (defaults to ID)")
	hostname := flag.String("hostname", "", "hostname (defaults to ID)")
	flag.Parse()
	if !telemetry.ValidServerID(*id) || flag.NArg() != 0 {
		log.Fatal("provide -id: 1–64 ASCII letters, digits, underscores or hyphens; start with a letter or digit")
	}
	if *name == "" {
		*name = *id
	}
	if *hostname == "" {
		*hostname = *id
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, config.Load().DatabaseURL)
	if err != nil {
		log.Fatal("invalid database configuration")
	}
	defer pool.Close()
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		log.Fatal("cannot generate a secure token")
	}
	token := hex.EncodeToString(secret[:])
	_, err = pool.Exec(ctx, `INSERT INTO servers(id,name,hostname,agent_token_hash) VALUES($1,$2,$3,$4)`, *id, *name, *hostname, telemetry.TokenHash(token))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			log.Fatal("server ID already registered; existing token unchanged")
		}
		log.Fatal("registration failed; check database connectivity and migrations")
	}
	fmt.Println(token)
}
