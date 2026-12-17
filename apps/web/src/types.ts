/** Shapes returned by the local gateway (src/appcompat/gateway/app.py). */

export interface Provenance {
  snapshot_id: number;
  source: string;
  platform: string;
  collected_at: number;
  last_seen_at: number;
  missing: string[];
}

export interface Snapshot<T> {
  data: T | null;
  provenance: Provenance | null;
  total?: number;
}

export interface MetricSample {
  ts: number;
  platform: string;
  cpu_percent: number | null;
  memory_percent: number | null;
  memory_used_bytes: number | null;
  memory_total_bytes: number | null;
  disk_read_bps: number | null;
  disk_write_bps: number | null;
  net_sent_bps: number | null;
  net_recv_bps: number | null;
  on_battery: number | null;
  battery_percent: number | null;
}

export interface MetricHistoryPoint {
  /** Start of the bucket (seconds since the epoch). */
  ts: number;
  samples: number;
  cpu_avg: number | null;
  cpu_max: number | null;
  memory_avg: number | null;
  memory_max: number | null;
  disk_read_bps: number | null;
  disk_write_bps: number | null;
  net_recv_bps: number | null;
  net_sent_bps: number | null;
  platform: string | null;
}

export interface MetricHistory {
  since: number;
  until: number;
  bucket_seconds: number;
  points: MetricHistoryPoint[];
}

export interface TaskState {
  task: string;
  last_success_at: number | null;
  last_duration_ms: number | null;
  last_error: string | null;
  last_error_at: number | null;
}

export interface CollectorRun {
  task: string;
  finished_at: number;
  duration_ms: number;
  ok: boolean;
  error: string | null;
}

export interface TaskDiagnostics extends TaskState {
  expected_interval_s: number | null;
  freshness: 'fresh' | 'late' | 'never' | 'not_applicable' | 'unknown';
  runs_ok: number;
  runs_failed: number;
  /** Measured durations of successful runs in the window; null when there were none. */
  duration_ms: { p50: number; p95: number; max: number } | null;
  recent: CollectorRun[];
}

export interface CollectorDiagnostics {
  since: number;
  until: number;
  hours: number;
  late_rule: string;
  tasks: TaskDiagnostics[];
}

export interface SnapshotMeta {
  id: number;
  kind: string;
  collected_at: number;
  last_seen_at: number;
  platform: string;
  source: string;
  item_count: number;
}

export interface Status {
  version: string;
  /** Absent on gateways from before API level 3. */
  api_level?: number;
  gateway_platform: string;
  collector_running: boolean;
  tasks: TaskState[];
  latest_metric_at: number | null;
  snapshots: Record<string, SnapshotMeta | null>;
  settings: Record<string, unknown>;
  data_dir: string;
}

export interface Disk {
  mountpoint: string;
  filesystem: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  percent: number;
}

export interface SystemProfile {
  platform: string;
  hostname: string;
  os: {
    system: string;
    release: string;
    version: string;
    architecture: string;
    windows?: {
      product_name: string | null;
      display_version: string | null;
      full_build: string | null;
      edition_id: string | null;
    };
  };
  cpu: { model: string | null; physical_cores: number | null; logical_cores: number | null; max_mhz: number | null };
  memory: { total_bytes: number; swap_total_bytes: number | null };
  boot_time: number;
  disks: Disk[];
  gpus?: { name: string | null; driver_version: string | null; driver_date: string | null }[];
}

export interface InstalledApp {
  id: string;
  source: string;
  scope: string;
  name: string;
  version: string | null;
  publisher: string | null;
  /** Readable publisher for Store (appx) packages, whose `publisher` is a certificate subject. */
  publisher_name?: string | null;
  install_date?: string | null;
}

export interface ProcessRow {
  pid: number;
  name: string | null;
  executable: string | null;
  status: string | null;
  threads: number | null;
  started_at: number | null;
  cpu_percent: number | null;
  memory_rss_bytes: number;
}

export interface Driver {
  /** Hash of the device instance ID (present in snapshots taken since 2.0.0a2). */
  device_key?: string | null;
  device: string;
  device_class: string | null;
  version: string | null;
  provider: string | null;
  manufacturer: string | null;
  signed: boolean | null;
  date: string | null;
  /** False when Windows reported no INF, version or provider for the device. */
  has_driver?: boolean;
}

export interface Service {
  name: string;
  display_name: string | null;
  status: string | null;
  start_type: string | null;
  executable: string | null;
  /** Registry flags; null when the service key could not be read, absent in older snapshots. */
  delayed_start?: boolean | null;
  trigger_start?: boolean | null;
  depends_on?: string[] | null;
}

export interface EventSummary {
  /** Every stored event in the period, not a page of them. */
  total: number;
  critical: number;
  top: { provider: string; event_id: number; category: string; count: number; last: number }[];
}

export interface SystemEvent {
  id: number;
  log: string;
  record_id: number;
  event_id: number;
  provider: string;
  level: string;
  category: string;
  time_created: number;
  subject: string | null;
  message: string;
}

export interface KernelDriver {
  name: string;
  display_name: string | null;
  type: 'kernel' | 'file_system';
  start_type: string | null;
  /** File name only; the folder is summarised in location. */
  image: string | null;
  location: 'system_drivers' | 'windows' | 'other' | null;
  file_present: boolean | null;
  file_version: string | null;
  company: string | null;
  product: string | null;
}

export type RuleStatus = 'open' | 'mitigated' | 'resolved' | null;

export interface Finding {
  rule_id: string;
  title: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  target: string;
  /** "match": every condition held. "needs_review": identity matched, a version could not be read. */
  outcome: 'match' | 'needs_review';
  item: Record<string, unknown>;
  evidence: Record<string, unknown>;
  reference: string;
  recommendation: string | null;
  source_title: string | null;
  status: RuleStatus;
  last_verified: string | null;
  conditions_not_checked: string[];
  pack: string;
}

export interface RuleSummary {
  id: string;
  title: string;
  target: string;
  severity: Finding['severity'];
  pack: string;
  status: RuleStatus;
  source_title: string | null;
  reference: string;
  last_verified: string | null;
  applicability: 'applies' | 'not_applicable' | 'build_unknown' | 'not_collected';
  findings: number;
  needs_review: number;
}

export interface CoverageRow {
  target: string;
  state: 'not_collected' | 'no_rules' | 'assessed';
  items: number | null;
  rules: number;
  rules_applicable: number;
  findings: number;
  needs_review: number;
}

export interface CompatibilityReport {
  rules_loaded: number;
  rule_problems: string[];
  windows_build: number | null;
  windows_full_build: string | null;
  outcome: 'no_rules' | 'not_assessed' | 'match' | 'needs_review' | 'no_match';
  outcome_text: string;
  coverage: CoverageRow[];
  rules: RuleSummary[];
  findings: Finding[];
  needs_review: Finding[];
}

export interface Incident {
  id: string;
  provider: string;
  event_id: number;
  category: string;
  subject: string | null;
  level: string;
  count: number;
  first: number;
  last: number;
  event_ids: number[];
  /** Ids of changes recorded in the look-back window before `first`. Time only, not cause. */
  changes_before: string[];
}

export interface RecordedChange {
  id: string;
  kind: string;
  before_id: number;
  after_id: number;
  /** The change happened after this time (the old snapshot was last seen)... */
  not_before: number;
  /** ...and no later than this one (the new snapshot was collected). */
  not_after: number;
  added: number;
  removed: number;
  changed: number;
  added_names: string[];
  removed_names: string[];
  changed_names: string[];
  skipped_sources: string[];
}

export interface IncidentTimeline {
  since: number;
  until: number;
  events_read: number;
  events_truncated: boolean;
  gap_seconds: number;
  lookback_seconds: number;
  incidents: Incident[];
  changes: RecordedChange[];
  note: string;
}

/** Read-only pre-update check: the loaded rules at a proposed build against the last collected inventory. */
export interface PreUpdateReport {
  current: {
    windows_build: number | null;
    windows_full_build: string | null;
    outcome: CompatibilityReport['outcome'];
  };
  proposed: {
    windows_build: number;
    /** Null when only the build number was given; rules that need the revision are then "build_unknown". */
    windows_full_build: string | null;
    outcome: CompatibilityReport['outcome'];
    outcome_text: string;
  };
  rules_loaded: number;
  rule_problems: string[];
  coverage: CoverageRow[];
  rules: {
    id: string;
    title: string;
    target: string;
    severity: Finding['severity'];
    reference: string;
    current_applicability: RuleSummary['applicability'] | null;
    proposed_applicability: RuleSummary['applicability'];
    current_findings: number;
    proposed_findings: number;
    proposed_needs_review: number;
  }[];
  new_findings: Finding[];
  cleared_findings: Finding[];
  findings: Finding[];
  needs_review: Finding[];
  limits: string;
}

export interface SnapshotDiff {
  added: Record<string, unknown>[];
  removed: Record<string, unknown>[];
  changed: { key: string; name: string | null; changes: Record<string, { before: unknown; after: unknown }> }[];
  /** Sources that failed in either snapshot; their items are not counted as added or removed. */
  skipped_sources?: string[];
}

export interface AuditEntry {
  id: number;
  ts: number;
  actor: string;
  action: string;
  detail: Record<string, unknown>;
}
