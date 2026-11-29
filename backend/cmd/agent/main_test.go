package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"servermanager/backend/internal/probe"
	"servermanager/backend/internal/telemetry"
)

func TestRunSkipsMissingSamplesAndRecovers(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	var collected, reported int
	err := run(ctx, time.Millisecond, func() (telemetry.Sample, error) {
		collected++
		switch collected {
		case 1:
			return telemetry.Sample{}, probe.ErrWarmup
		case 2:
			return telemetry.Sample{}, errors.New("memory unavailable")
		default:
			return telemetry.Sample{CPUPercent: float64(collected)}, nil
		}
	}, func(_ context.Context, sample telemetry.Sample) error {
		reported++
		if sample.CPUPercent != float64(reported+2) {
			t.Fatalf("unexpected report: %+v", sample)
		}
		if reported == 1 {
			return errors.New("temporary failure")
		}
		cancel()
		return nil
	})
	if err != nil || reported != 2 {
		t.Fatalf("reported %d; error: %v", reported, err)
	}
}

func TestRunStopsOnRejectedCredentials(t *testing.T) {
	err := run(context.Background(), time.Second, func() (telemetry.Sample, error) {
		return telemetry.Sample{}, nil
	}, func(context.Context, telemetry.Sample) error { return telemetry.ErrUnauthorized })
	if err == nil {
		t.Fatal("expected agent to stop on authentication failure")
	}
}
