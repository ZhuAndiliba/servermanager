package probe

import "errors"

// ErrWarmup means a CPU baseline was set and another reading is needed.
var ErrWarmup = errors.New("probe: CPU baseline initialized")
