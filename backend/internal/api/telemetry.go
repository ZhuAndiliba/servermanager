package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"

	"servermanager/backend/internal/telemetry"
)

const maxSampleBytes = 4 << 10

var (
	bearerPattern = regexp.MustCompile(`^(?i:Bearer) +([0-9a-f]{64})$`)
)

func recordSample(store telemetry.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		serverID := r.PathValue("serverID")
		if !telemetry.ValidServerID(serverID) {
			http.Error(w, "invalid server ID", http.StatusBadRequest)
			return
		}

		auth := r.Header.Values("Authorization")
		if len(auth) != 1 {
			unauthorized(w)
			return
		}
		match := bearerPattern.FindStringSubmatch(auth[0])
		if match == nil {
			unauthorized(w)
			return
		}

		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if len(r.Header.Values("Content-Type")) != 1 || err != nil || mediaType != "application/json" {
			http.Error(w, "expected application/json", http.StatusUnsupportedMediaType)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSampleBytes))
		if err != nil {
			var tooLarge *http.MaxBytesError
			if errors.As(err, &tooLarge) {
				http.Error(w, "sample too large", http.StatusRequestEntityTooLarge)
			} else {
				http.Error(w, "invalid request body", http.StatusBadRequest)
			}
			return
		}
		sample, ok := parseSample(body)
		if !ok {
			http.Error(w, "invalid sample", http.StatusBadRequest)
			return
		}
		if store == nil {
			http.Error(w, "storage unavailable", http.StatusServiceUnavailable)
			return
		}
		err = store.Record(r.Context(), serverID, telemetry.TokenHash(match[1]), sample)
		switch {
		case err == nil:
			w.WriteHeader(http.StatusNoContent)
		case errors.Is(err, telemetry.ErrUnauthorized):
			unauthorized(w)
		default:
			http.Error(w, "storage unavailable", http.StatusServiceUnavailable)
		}
	}
}

func unauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", "Bearer")
	http.Error(w, "unauthorized", http.StatusUnauthorized)
}

func parseSample(body []byte) (telemetry.Sample, bool) {
	var s telemetry.Sample
	d := json.NewDecoder(bytes.NewReader(body))
	d.UseNumber() // Keep byte counts exact, including values above 2^53.
	if t, err := d.Token(); err != nil || t != json.Delim('{') {
		return s, false
	}
	// Struct decoding accepts case-insensitive keys and silently overwrites duplicates.
	seen := make(map[string]bool, 5)
	for d.More() {
		t, err := d.Token()
		key, ok := t.(string)
		if err != nil || !ok || seen[key] {
			return s, false
		}
		seen[key] = true
		t, err = d.Token()
		n, ok := t.(json.Number)
		if err != nil || !ok {
			return s, false
		}
		switch key {
		case "cpu_percent":
			s.CPUPercent, err = n.Float64()
		case "mem_used_bytes":
			s.MemUsedBytes, err = n.Int64()
		case "mem_total_bytes":
			s.MemTotalBytes, err = n.Int64()
		case "disk_used_bytes":
			s.DiskUsedBytes, err = n.Int64()
		case "disk_total_bytes":
			s.DiskTotalBytes, err = n.Int64()
		default:
			return s, false
		}
		if err != nil {
			return s, false
		}
	}
	if t, err := d.Token(); err != nil || t != json.Delim('}') || len(seen) != 5 {
		return s, false
	}
	if _, err := d.Token(); err != io.EOF {
		return s, false
	}
	return s, s.CPUPercent >= 0 && s.CPUPercent <= 100 &&
		validCapacity(s.MemUsedBytes, s.MemTotalBytes) && validCapacity(s.DiskUsedBytes, s.DiskTotalBytes)
}

func validCapacity(used, total int64) bool {
	return total > 0 && used >= 0 && used <= total
}
