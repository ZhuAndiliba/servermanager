-- Phase 1 only measures CPU, memory and the root filesystem.
-- Do not represent unreported network/load data as real zero readings.
ALTER TABLE metric_samples
    ALTER COLUMN net_rx_bytes DROP NOT NULL, ALTER COLUMN net_rx_bytes DROP DEFAULT,
    ALTER COLUMN net_tx_bytes DROP NOT NULL, ALTER COLUMN net_tx_bytes DROP DEFAULT,
    ALTER COLUMN load1 DROP NOT NULL, ALTER COLUMN load1 DROP DEFAULT;
