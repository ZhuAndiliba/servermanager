//go:build !linux

package probe

import (
	"errors"

	"servermanager/backend/internal/telemetry"
)

// Collector is a stub on non-Linux platforms.
type Collector struct{}

// NewCollector creates a collector; sampling is unavailable on this platform.
func NewCollector() *Collector { return &Collector{} }

// Collect returns an unsupported-platform error.
func (*Collector) Collect() (telemetry.Sample, error) {
	return telemetry.Sample{}, errors.New("probe: collection is only supported on Linux")
}
