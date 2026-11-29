package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"servermanager/backend/internal/telemetry"
)

const (
	tokenA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	tokenB = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"
	bodyOK = `{"cpu_percent":21.5,"mem_used_bytes":0,"mem_total_bytes":9007199254740993,"disk_used_bytes":10,"disk_total_bytes":10}`
)

type fakeStore struct {
	hashes map[string]string
	err    error
	calls  int
	rows   map[string][]telemetry.Sample
}

func (s *fakeStore) Record(_ context.Context, id, hash string, sample telemetry.Sample) error {
	s.calls++
	if want, ok := s.hashes[id]; !ok || want != hash {
		return fmt.Errorf("credential lookup: %w", telemetry.ErrUnauthorized)
	}
	if s.err != nil {
		return s.err
	}
	s.rows[id] = append(s.rows[id], sample)
	return nil
}

func sampleRequest(id, auth, contentType, body string) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "/api/v1/agents/"+id+"/samples", strings.NewReader(body))
	if auth != "" {
		r.Header.Set("Authorization", auth)
	}
	if contentType != "" {
		r.Header.Set("Content-Type", contentType)
	}
	return r
}

func TestRecordSample(t *testing.T) {
	const privateError = "private database connection details"
	for _, tc := range []struct {
		name, id, auth string
		storeErr       error
		status         int
	}{
		{"first host", "host-A", "Bearer " + tokenA, nil, 204},
		{"second host", "host_B", "bearer " + tokenB, nil, 204},
		{"first credential on second host", "host_B", "Bearer " + tokenA, nil, 401},
		{"second credential on first host", "host-A", "Bearer " + tokenB, nil, 401},
		{"unknown host", "other", "Bearer " + tokenA, nil, 401},
		{"storage failure", "host-A", "Bearer " + tokenA, errors.New(privateError), 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := &fakeStore{
				hashes: map[string]string{"host-A": telemetry.TokenHash(tokenA), "host_B": telemetry.TokenHash(tokenB)},
				err:    tc.storeErr,
				rows:   make(map[string][]telemetry.Sample),
			}
			w := httptest.NewRecorder()
			NewRouter(s).ServeHTTP(w, sampleRequest(tc.id, tc.auth, "application/json; charset=utf-8", bodyOK))
			if w.Code != tc.status || s.calls != 1 {
				t.Fatalf("status=%d calls=%d; want %d and 1", w.Code, s.calls, tc.status)
			}
			if tc.status == 204 {
				want := telemetry.Sample{CPUPercent: 21.5, MemUsedBytes: 0, MemTotalBytes: 9007199254740993, DiskUsedBytes: 10, DiskTotalBytes: 10}
				rows := s.rows[tc.id]
				if len(rows) != 1 || rows[0] != want || w.Body.Len() != 0 {
					t.Fatalf("unexpected stored samples or response body: %+v, %q", rows, w.Body.String())
				}
			} else if len(s.rows) != 0 {
				t.Fatal("failed request persisted a sample")
			}
			if tc.status == 401 && w.Header().Get("WWW-Authenticate") != "Bearer" {
				t.Error("missing bearer challenge")
			}
			for _, secret := range []string{tokenA, tokenB, telemetry.TokenHash(tokenA), telemetry.TokenHash(tokenB), privateError, "credential lookup"} {
				if strings.Contains(w.Body.String(), secret) {
					t.Fatal("response exposed credentials or internal details")
				}
			}
		})
	}
}

func TestInvalidSample(t *testing.T) {
	extra := func(field string) string { return strings.TrimSuffix(bodyOK, "}") + "," + field + "}" }
	for _, tc := range []struct{ name, body string }{
		{"empty", ""}, {"truncated", bodyOK[:len(bodyOK)-1]}, {"array", "[]"}, {"null", "null"}, {"scalar", "1"},
		{"missing field", strings.Replace(bodyOK, `"mem_used_bytes":0,`, "", 1)},
		{"null cpu", strings.Replace(bodyOK, "21.5", "null", 1)},
		{"null bytes", strings.Replace(bodyOK, `"mem_used_bytes":0`, `"mem_used_bytes":null`, 1)},
		{"string number", strings.Replace(bodyOK, "21.5", `"21.5"`, 1)},
		{"unknown field", extra(`"other":1`)}, {"sample time", extra(`"sampled_at":"2026-01-01"`)},
		{"network field", extra(`"net_rx_bytes":1`)}, {"load field", extra(`"load_1m":0`)},
		{"wrong case", strings.Replace(bodyOK, "cpu_percent", "CPU_PERCENT", 1)},
		{"duplicate field", extra(`"cpu_percent":42`)}, {"second object", bodyOK + " {}"}, {"trailing junk", bodyOK + "x"},
		{"cpu negative", strings.Replace(bodyOK, "21.5", "-0.1", 1)}, {"cpu over 100", strings.Replace(bodyOK, "21.5", "100.1", 1)},
		{"cpu overflow", strings.Replace(bodyOK, "21.5", "1e999", 1)},
		{"fractional capacity", strings.Replace(bodyOK, "9007199254740993", "10.5", 1)},
		{"capacity overflow", strings.Replace(bodyOK, "9007199254740993", "9223372036854775808", 1)},
		{"zero memory total", strings.Replace(bodyOK, "9007199254740993", "0", 1)},
		{"negative disk used", strings.Replace(bodyOK, `"disk_used_bytes":10`, `"disk_used_bytes":-1`, 1)},
		{"disk used over total", strings.Replace(bodyOK, `"disk_total_bytes":10`, `"disk_total_bytes":9`, 1)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			requireRejected(t, sampleRequest("node", "Bearer "+tokenA, "application/json", tc.body), 400)
		})
	}
}

func TestSampleRequestBoundaries(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(*http.Request)
		status int
	}{
		{"ID starts with dash", func(r *http.Request) { r.URL.Path = "/api/v1/agents/-node/samples" }, 400},
		{"ID too long", func(r *http.Request) { r.URL.Path = "/api/v1/agents/" + strings.Repeat("a", 65) + "/samples" }, 400},
		{"missing credential", func(r *http.Request) { r.Header.Del("Authorization") }, 401},
		{"wrong scheme", func(r *http.Request) { r.Header.Set("Authorization", "Basic "+tokenA) }, 401},
		{"uppercase hex", func(r *http.Request) { r.Header.Set("Authorization", "Bearer "+strings.ToUpper(tokenA)) }, 401},
		{"short token", func(r *http.Request) { r.Header.Set("Authorization", "Bearer "+tokenA[1:]) }, 401},
		{"nonhex token", func(r *http.Request) { r.Header.Set("Authorization", "Bearer g"+tokenA[1:]) }, 401},
		{"duplicate credentials", func(r *http.Request) { r.Header.Add("Authorization", "Bearer "+tokenB) }, 401},
		{"missing content type", func(r *http.Request) { r.Header.Del("Content-Type") }, 415},
		{"non JSON content type", func(r *http.Request) { r.Header.Set("Content-Type", "text/plain") }, 415},
		{"wrong method", func(r *http.Request) { r.Method = http.MethodGet }, 405},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := sampleRequest("node", "Bearer "+tokenA, "application/json", bodyOK)
			tc.change(r)
			requireRejected(t, r, tc.status)
		})
	}
	t.Run("oversize without content length", func(t *testing.T) {
		r := sampleRequest("node", "Bearer "+tokenA, "application/json", bodyOK+strings.Repeat(" ", maxSampleBytes+1-len(bodyOK)))
		r.ContentLength = -1
		requireRejected(t, r, 413)
	})
}

func requireRejected(t *testing.T, r *http.Request, status int) {
	t.Helper()
	s := &fakeStore{}
	w := httptest.NewRecorder()
	NewRouter(s).ServeHTTP(w, r)
	if w.Code != status || s.calls != 0 {
		t.Fatalf("status=%d calls=%d; want %d and zero store calls", w.Code, s.calls, status)
	}
}

func TestHealth(t *testing.T) {
	w := httptest.NewRecorder()
	NewRouter(nil).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"status":"ok"`) {
		t.Fatalf("health check: %d %q", w.Code, w.Body.String())
	}
}
