package probe

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"servermanager/backend/internal/telemetry"
)

var tokenPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// ReadTokenFile keeps the credential out of the command line and logs.
func ReadTokenFile(path string) (string, error) {
	if path == "" {
		return "", errors.New("-token-file is required")
	}
	file, err := os.Open(path)
	if err != nil {
		return "", errors.New("cannot open agent token file")
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, 129))
	if err != nil || len(raw) > 128 {
		return "", errors.New("cannot read agent token file")
	}
	token := strings.TrimSpace(string(raw))
	if !tokenPattern.MatchString(token) {
		return "", errors.New("agent token must be 64 lowercase hexadecimal characters")
	}
	return token, nil
}

type Reporter struct {
	endpoint string
	token    string
	client   *http.Client
}

func NewReporter(baseURL, serverID, token string) (*Reporter, error) {
	if !telemetry.ValidServerID(serverID) {
		return nil, errors.New("invalid registered server ID")
	}
	if !tokenPattern.MatchString(token) {
		return nil, errors.New("invalid agent token format")
	}
	u, err := url.Parse(baseURL)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || (u.Path != "" && u.Path != "/") || u.RawPath != "" {
		return nil, errors.New("server URL must be an origin, without credentials, a path, query or fragment")
	}
	ip := net.ParseIP(u.Hostname())
	if u.Scheme != "https" && !(u.Scheme == "http" && ip != nil && ip.IsLoopback()) {
		return nil, errors.New("server URL must use HTTPS (HTTP is allowed only for a numeric loopback address)")
	}
	u.Path = "/api/v1/agents/" + serverID + "/samples"
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	return &Reporter{endpoint: u.String(), token: token, client: &http.Client{
		Transport: transport, Timeout: 10 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}, nil
}

func (r *Reporter) Report(ctx context.Context, sample telemetry.Sample) error {
	body, err := json.Marshal(sample)
	if err != nil {
		return errors.New("cannot encode sample")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.endpoint, bytes.NewReader(body))
	if err != nil {
		return errors.New("cannot create sample request")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+r.token)
	res, err := r.client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errors.New("sample request failed (check connectivity and TLS)")
	}
	defer res.Body.Close()
	// Drain a bounded error response for connection reuse, without trusting or logging its contents.
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	switch res.StatusCode {
	case http.StatusNoContent:
		return nil
	case http.StatusUnauthorized:
		return telemetry.ErrUnauthorized
	default:
		return fmt.Errorf("sample rejected: HTTP %d", res.StatusCode)
	}
}
