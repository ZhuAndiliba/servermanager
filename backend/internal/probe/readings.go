package probe

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"math"
	"strconv"
	"strings"
)

// /proc/stat reports user, nice, system, idle, iowait, irq, softirq, steal,
// then guest and guest_nice, which are already included in user and nice.
type cpuTimes [8]uint64

func parseCPUStat(r io.Reader) (cpuTimes, error) {
	s := bufio.NewScanner(r)
	if !s.Scan() {
		if err := s.Err(); err != nil {
			return cpuTimes{}, err
		}
		return cpuTimes{}, errors.New("missing aggregate CPU line")
	}
	fields := strings.Fields(s.Text())
	var times cpuTimes
	if len(fields) < 1+len(times) || fields[0] != "cpu" {
		return cpuTimes{}, errors.New("missing or incomplete aggregate CPU line")
	}
	for i := range times {
		value, err := strconv.ParseUint(fields[i+1], 10, 64)
		if err != nil {
			return cpuTimes{}, fmt.Errorf("invalid CPU counter %d: %w", i+1, err)
		}
		times[i] = value
	}
	return times, nil
}

type cpuBaseline struct {
	previous cpuTimes
	ready    bool
}

func (c *cpuBaseline) percent(current cpuTimes) (float64, error) {
	previous, ready := c.previous, c.ready
	c.previous, c.ready = current, true
	if !ready {
		return 0, ErrWarmup
	}

	// Subtract in integers for exact deltas, then sum as floats so even
	// deltas whose sum exceeds uint64 can be used to calculate a ratio.
	var busy, idle float64
	for i, value := range current {
		if value < previous[i] {
			return 0, fmt.Errorf("CPU counter %d decreased: %w", i+1, ErrWarmup)
		}
		delta := float64(value - previous[i])
		if i == 3 || i == 4 { // idle and iowait
			idle += delta
		} else {
			busy += delta
		}
	}
	total := busy + idle
	if total == 0 {
		return 0, errors.New("CPU counters did not advance")
	}
	return busy / total * 100, nil
}

func parseMeminfo(r io.Reader) (usedBytes, totalBytes int64, err error) {
	const kib = 1024
	var total, available uint64
	var haveTotal, haveAvailable bool
	s := bufio.NewScanner(r)
	for s.Scan() {
		key, value, _ := strings.Cut(s.Text(), ":")
		var amount *uint64
		var seen *bool
		switch key {
		case "MemTotal":
			amount, seen = &total, &haveTotal
		case "MemAvailable":
			amount, seen = &available, &haveAvailable
		default:
			continue
		}
		if *seen {
			return 0, 0, fmt.Errorf("duplicate %s", key)
		}
		fields := strings.Fields(value)
		if len(fields) != 2 || fields[1] != "kB" {
			return 0, 0, fmt.Errorf("invalid %s: expected a number in kB", key)
		}
		n, err := strconv.ParseUint(fields[0], 10, 64)
		if err != nil {
			return 0, 0, fmt.Errorf("invalid %s: %w", key, err)
		}
		*amount, *seen = n, true
	}
	if err := s.Err(); err != nil {
		return 0, 0, err
	}
	if !haveTotal || !haveAvailable {
		return 0, 0, errors.New("missing MemTotal or MemAvailable")
	}
	if total == 0 || total > math.MaxInt64/kib || available > total {
		return 0, 0, errors.New("invalid MemTotal or MemAvailable range")
	}
	return int64((total - available) * kib), int64(total * kib), nil
}

func diskBytes(fragmentSize, nominalBlockSize int64, blocks, free uint64) (usedBytes, totalBytes int64, err error) {
	blockSize := fragmentSize
	if blockSize == 0 {
		blockSize = nominalBlockSize
	}
	if blockSize <= 0 || blocks == 0 || free > blocks {
		return 0, 0, errors.New("invalid filesystem block counts or size")
	}
	if blocks > uint64(math.MaxInt64/blockSize) {
		return 0, 0, errors.New("filesystem size exceeds int64 bytes")
	}
	// Bfree includes reserved blocks. The sample's ratio is used/total,
	// whereas df's Use% uses used/(used+Bavail), excluding that reserve.
	return int64(blocks-free) * blockSize, int64(blocks) * blockSize, nil
}
