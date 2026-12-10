-- AppCompatCheck local store, schema version 1.
-- Times are Unix epoch seconds (REAL, UTC).

CREATE TABLE IF NOT EXISTS metric_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL NOT NULL,
  platform TEXT NOT NULL,
  cpu_percent REAL,
  memory_percent REAL,
  memory_used_bytes INTEGER,
  memory_total_bytes INTEGER,
  disk_read_bps REAL,
  disk_write_bps REAL,
  net_sent_bps REAL,
  net_recv_bps REAL,
  on_battery INTEGER,
  battery_percent REAL
);
CREATE INDEX IF NOT EXISTS metric_samples_ts ON metric_samples (ts);

-- Point-in-time inventories (system profile, apps, drivers, services,
-- processes). A snapshot identical to the latest one of its kind only
-- updates last_seen_at, so history records changes rather than repeats.
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  collected_at REAL NOT NULL,
  last_seen_at REAL NOT NULL,
  platform TEXT NOT NULL,
  source TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  item_count INTEGER NOT NULL,
  payload TEXT NOT NULL,
  missing TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS snapshots_kind_time ON snapshots (kind, collected_at);

CREATE TABLE IF NOT EXISTS system_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log TEXT NOT NULL,
  record_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  provider TEXT NOT NULL,
  level TEXT NOT NULL,
  category TEXT NOT NULL,
  time_created REAL NOT NULL,
  subject TEXT,
  message TEXT NOT NULL,
  UNIQUE (log, record_id)
);
CREATE INDEX IF NOT EXISTS system_events_time ON system_events (time_created);

CREATE TABLE IF NOT EXISTS collector_state (
  task TEXT PRIMARY KEY,
  last_success_at REAL,
  last_duration_ms REAL,
  last_error TEXT,
  last_error_at REAL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS audit_log_ts ON audit_log (ts);

-- Added in schema 2: one row per collector run, kept per task up to a fixed
-- count, for the diagnostics view. Only timings and redacted errors.
CREATE TABLE IF NOT EXISTS collector_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task TEXT NOT NULL,
  finished_at REAL NOT NULL,
  duration_ms REAL NOT NULL,
  ok INTEGER NOT NULL,
  error TEXT
);
CREATE INDEX IF NOT EXISTS collector_runs_task_time ON collector_runs (task, finished_at);
