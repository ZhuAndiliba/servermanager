package probe

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"servermanager/backend/internal/telemetry"
)

var testToken = strings.Repeat("a", 64)

func TestReporterSendsOnlySample(t *testing.T) {
	var path, auth, contentType, method string
	var payload map[string]float64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, auth, contentType, method = r.URL.Path, r.Header.Get("Authorization"), r.Header.Get("Content-Type"), r.Method
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			http.Error(w, "invalid body", 400)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	reporter, err := NewReporter(server.URL, "lab-01", testToken)
	if err != nil {
		t.Fatal(err)
	}
	sample := telemetry.Sample{CPUPercent: 10.5, MemUsedBytes: 4, MemTotalBytes: 8, DiskUsedBytes: 7, DiskTotalBytes: 10}
	if err := reporter.Report(context.Background(), sample); err != nil {
		t.Fatal(err)
	}
	if method != http.MethodPost || path != "/api/v1/agents/lab-01/samples" || auth != "Bearer "+testToken || contentType != "application/json" {
		t.Fatal("unexpected request metadata")
	}
	want := map[string]float64{"cpu_percent": 10.5, "mem_used_bytes": 4, "mem_total_bytes": 8, "disk_used_bytes": 7, "disk_total_bytes": 10}
	if !reflect.DeepEqual(payload, want) {
		t.Fatalf("got %v, want %v", payload, want)
	}
}

func TestReporterRejectsUnsafeDestinations(t *testing.T) {
	for _, origin := range []string{"http://example.test", "http://localhost", "https://me:secret@example.test", "https://example.test/prefix", "https://example.test/?token=x", "https://example.test/#fragment"} {
		if _, err := NewReporter(origin, "lab-01", testToken); err == nil {
			t.Errorf("accepted %q", origin)
		}
	}
}

func TestReporterVerifiesTLS(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	reporter, err := NewReporter(server.URL, "lab-01", testToken)
	if err != nil {
		t.Fatal(err)
	}
	if err := reporter.Report(context.Background(), telemetry.Sample{}); err == nil {
		t.Fatal("accepted a server certificate that is not trusted")
	}
	reporter.client.Transport = server.Client().Transport
	if err := reporter.Report(context.Background(), telemetry.Sample{}); err != nil {
		t.Fatalf("report with a trusted certificate: %v", err)
	}
}

func TestReportErrorsDoNotFollowRedirectOrEchoResponse(t *testing.T) {
	var followed bool
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { followed = true; w.WriteHeader(204) }))
	defer other.Close()
	for _, status := range []int{http.StatusTemporaryRedirect, http.StatusUnauthorized, http.StatusServiceUnavailable} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Location", other.URL)
			w.WriteHeader(status)
			_, _ = io.WriteString(w, r.Header.Get("Authorization"))
		}))
		reporter, err := NewReporter(server.URL, "lab-01", testToken)
		if err != nil {
			server.Close()
			t.Fatal(err)
		}
		err = reporter.Report(context.Background(), telemetry.Sample{})
		server.Close()
		if err == nil || strings.Contains(err.Error(), testToken) {
			t.Fatalf("unexpected error for HTTP %d", status)
		}
		if (status == 401) != errors.Is(err, telemetry.ErrUnauthorized) {
			t.Fatalf("incorrect authentication error for %d", status)
		}
	}
	other.Close()
	if followed {
		t.Fatal("followed a redirect")
	}
}

func TestReadTokenFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "agent.token")
	if err := os.WriteFile(path, []byte(testToken+"\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if token, err := ReadTokenFile(path); err != nil || token != testToken {
		t.Fatal("could not load token")
	}
	if err := os.WriteFile(path, []byte(testToken+strings.Repeat(" ", 129)), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadTokenFile(path); err == nil {
		t.Fatal("accepted oversized token file")
	}
}
