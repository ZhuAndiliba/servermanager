package probe

import (
	"errors"
	"strings"
	"testing"
)

func TestParseCPUStat(t *testing.T) {
	const valid = "cpu  100 20 30 400 50 5 6 7 80 10\ncpu0 15 12 11 10 9 8 7 6 5 4\n"
	got, err := parseCPUStat(strings.NewReader(valid))
	want := cpuTimes{100, 20, 30, 400, 50, 5, 6, 7}
	if err != nil || got != want {
		t.Fatalf("parseCPUStat = (%v, %v), want (%v, nil)", got, err, want)
	}
	for _, tc := range []struct {
		name, input string
	}{
		{"empty", ""},
		{"per-core first", "cpu0 1 2 3 4 5 6 7 8\n" + valid},
		{"missing counter", "cpu 1 2 3 4 5 6 7\n"},
		{"invalid counter", "cpu 1 2 3 4 nope 6 7 8\n"},
		{"negative counter", "cpu 1 2 3 4 5 -1 7 8\n"},
		{"overflowing counter", "cpu 18446744073709551616 2 3 4 5 6 7 8\n"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := parseCPUStat(strings.NewReader(tc.input)); err == nil {
				t.Fatal("accepted invalid /proc/stat")
			}
		})
	}
}

func TestCPUPercent(t *testing.T) {
	var c cpuBaseline
	for _, tc := range []struct {
		name, input string
		want        float64
		warmup      bool
		noProgress  bool
	}{
		{name: "initial baseline", input: "cpu 100 20 30 400 50 5 6 7 80 10", warmup: true},
		{name: "guest not double counted and iowait is idle", input: "cpu\t120 25 40 430 60 8 8 7 100 15", want: 50},
		{name: "unchanged", input: "cpu 120 25 40 430 60 8 8 7 100 15", noProgress: true},
		{name: "one counter regresses while total grows", input: "cpu 120 25 40 450 59 8 8 7 100 15", warmup: true},
		{name: "valid zero after rebaseline", input: "cpu 120 25 40 450 60 8 8 7 100 15", want: 0},
		{name: "busy only including steal", input: "cpu 120 25 40 450 60 8 8 8 100 15", want: 100},
	} {
		t.Run(tc.name, func(t *testing.T) {
			times, err := parseCPUStat(strings.NewReader(tc.input))
			if err != nil {
				t.Fatal(err)
			}
			got, err := c.percent(times)
			switch {
			case tc.warmup:
				if !errors.Is(err, ErrWarmup) {
					t.Fatalf("got err %v, want ErrWarmup", err)
				}
			case tc.noProgress:
				if err == nil || errors.Is(err, ErrWarmup) {
					t.Fatalf("got err %v, want a no-progress error", err)
				}
			default:
				if err != nil || got != tc.want {
					t.Fatalf("cpuPercent = (%v, %v), want (%v, nil)", got, err, tc.want)
				}
			}
		})
	}
}

func TestCPUPercentLargeDeltaFromZeroBaseline(t *testing.T) {
	var c cpuBaseline
	if _, err := c.percent(cpuTimes{}); !errors.Is(err, ErrWarmup) {
		t.Fatalf("got err %v, want ErrWarmup", err)
	}
	const maxCounter = 1<<64 - 1
	got, err := c.percent(cpuTimes{maxCounter, 0, 0, maxCounter})
	if err != nil || got != 50 {
		t.Fatalf("cpuPercent = (%v, %v), want (50, nil)", got, err)
	}
}

func TestParseMeminfo(t *testing.T) {
	for _, tc := range []struct {
		name, input string
		used, total int64
		invalid     bool
	}{
		{name: "available not free", input: "MemTotal: 8192 kB\nMemFree: 512 kB\nMemAvailable: 2048 kB\n", used: 6144 * 1024, total: 8192 * 1024},
		{name: "zero available", input: "MemTotal: 8 kB\nMemAvailable: 0 kB\n", used: 8192, total: 8192},
		{name: "zero used", input: "MemAvailable: 8 kB\nMemTotal: 8 kB", used: 0, total: 8192},
		{name: "missing total", input: "MemAvailable: 4 kB\n", invalid: true},
		{name: "missing available", input: "MemTotal: 8 kB\nMemFree: 4 kB\n", invalid: true},
		{name: "duplicate available", input: "MemTotal: 8 kB\nMemAvailable: 0 kB\nMemAvailable: 4 kB\n", invalid: true},
		{name: "wrong unit", input: "MemTotal: 8 B\nMemAvailable: 4 kB\n", invalid: true},
		{name: "missing unit", input: "MemTotal: 8 kB\nMemAvailable: 4\n", invalid: true},
		{name: "negative", input: "MemTotal: 8 kB\nMemAvailable: -1 kB\n", invalid: true},
		{name: "malformed", input: "MemTotal: 8 kB\nMemAvailable: nope kB\n", invalid: true},
		{name: "zero total", input: "MemTotal: 0 kB\nMemAvailable: 0 kB\n", invalid: true},
		{name: "available exceeds total", input: "MemTotal: 8 kB\nMemAvailable: 9 kB\n", invalid: true},
		{name: "byte overflow", input: "MemTotal: 9007199254740992 kB\nMemAvailable: 0 kB\n", invalid: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			used, total, err := parseMeminfo(strings.NewReader(tc.input))
			if (err != nil) != tc.invalid || used != tc.used || total != tc.total {
				t.Fatalf("parseMeminfo = (%d, %d, %v), want (%d, %d), error: %v", used, total, err, tc.used, tc.total, tc.invalid)
			}
		})
	}
}

func TestDiskBytes(t *testing.T) {
	type fsReading struct {
		Frsize, Bsize int64
		Blocks, Bfree uint64
	}
	for _, tc := range []struct {
		name        string
		stat        fsReading
		used, total int64
		invalid     bool
	}{
		{name: "fragment size and reserved blocks", stat: fsReading{Frsize: 1024, Bsize: 4096, Blocks: 10, Bfree: 6}, used: 4096, total: 10240},
		{name: "block size fallback and zero used", stat: fsReading{Bsize: 4096, Blocks: 1, Bfree: 1}, used: 0, total: 4096},
		{name: "zero free", stat: fsReading{Frsize: 1024, Blocks: 1, Bfree: 0}, used: 1024, total: 1024},
		{name: "missing capacity", stat: fsReading{Bsize: 4096}, invalid: true},
		{name: "missing block size", stat: fsReading{Blocks: 1}, invalid: true},
		{name: "negative fragment size", stat: fsReading{Frsize: -1, Bsize: 4096, Blocks: 1}, invalid: true},
		{name: "free exceeds capacity", stat: fsReading{Bsize: 4096, Blocks: 1, Bfree: 2}, invalid: true},
		{name: "byte overflow", stat: fsReading{Bsize: 4096, Blocks: 1 << 51}, invalid: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			used, total, err := diskBytes(tc.stat.Frsize, tc.stat.Bsize, tc.stat.Blocks, tc.stat.Bfree)
			if (err != nil) != tc.invalid || used != tc.used || total != tc.total {
				t.Fatalf("diskBytes = (%d, %d, %v), want (%d, %d), error: %v", used, total, err, tc.used, tc.total, tc.invalid)
			}
		})
	}
}
