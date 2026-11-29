//go:build linux

package probe

import (
	"fmt"
	"os"
	"syscall"

	"servermanager/backend/internal/telemetry"
)

// Collector tracks the previous CPU reading. Calls to Collect must be sequential.
type Collector struct {
	cpu cpuBaseline
}

// NewCollector creates a collector with no CPU baseline.
func NewCollector() *Collector { return &Collector{} }

// Collect returns a complete sample or an error. The first valid CPU reading
// and any regressed CPU reading establish a baseline without returning a sample.
func (c *Collector) Collect() (telemetry.Sample, error) {
	stat, err := os.Open("/proc/stat")
	if err != nil {
		return telemetry.Sample{}, err
	}
	defer stat.Close()

	times, err := parseCPUStat(stat)
	if err != nil {
		return telemetry.Sample{}, fmt.Errorf("/proc/stat: %w", err)
	}
	cpu, err := c.cpu.percent(times)
	if err != nil {
		return telemetry.Sample{}, err
	}

	meminfo, err := os.Open("/proc/meminfo")
	if err != nil {
		return telemetry.Sample{}, err
	}
	defer meminfo.Close()

	memUsed, memTotal, err := parseMeminfo(meminfo)
	if err != nil {
		return telemetry.Sample{}, fmt.Errorf("/proc/meminfo: %w", err)
	}

	var root syscall.Statfs_t
	if err := syscall.Statfs("/", &root); err != nil {
		return telemetry.Sample{}, fmt.Errorf("statfs /: %w", err)
	}
	diskUsed, diskTotal, err := diskBytes(int64(root.Frsize), int64(root.Bsize), root.Blocks, root.Bfree)
	if err != nil {
		return telemetry.Sample{}, fmt.Errorf("statfs /: %w", err)
	}
	return telemetry.Sample{
		CPUPercent:     cpu,
		MemUsedBytes:   memUsed,
		MemTotalBytes:  memTotal,
		DiskUsedBytes:  diskUsed,
		DiskTotalBytes: diskTotal,
	}, nil
}
