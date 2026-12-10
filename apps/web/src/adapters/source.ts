import type {
  AuditEntry,
  CollectorDiagnostics,
  CompatibilityReport,
  Driver,
  EventSummary,
  IncidentTimeline,
  InstalledApp,
  KernelDriver,
  MetricHistory,
  MetricSample,
  PreUpdateReport,
  ProcessRow,
  Service,
  Snapshot,
  SnapshotDiff,
  SnapshotMeta,
  Status,
  SystemEvent,
  SystemProfile,
} from '../types';

/**
 * Where the dashboard gets its data. The local gateway is the only
 * production implementation; a Claude Artifact build would add an MCP-backed
 * one. Tests use an in-memory fake that never ships in the bundle.
 */
export interface DataSource {
  status(): Promise<Status>;
  system(): Promise<Snapshot<SystemProfile>>;
  apps(query?: string): Promise<Snapshot<InstalledApp[]>>;
  processes(): Promise<Snapshot<ProcessRow[]>>;
  drivers(): Promise<Snapshot<Driver[]>>;
  kernelDrivers(): Promise<Snapshot<KernelDriver[]>>;
  services(): Promise<Snapshot<Service[]>>;
  events(days: number, category?: string): Promise<SystemEvent[]>;
  eventSummary(days: number, category?: string): Promise<EventSummary>;
  metrics(minutes: number): Promise<MetricSample[]>;
  metricHistory(minutes: number, buckets?: number): Promise<MetricHistory>;
  streamMetrics(onSample: (sample: MetricSample) => void, signal: AbortSignal): Promise<void>;
  snapshotHistory(kind: string): Promise<SnapshotMeta[]>;
  compare(kind: string, before: number, after: number): Promise<SnapshotDiff>;
  incidentTimeline(days: number): Promise<IncidentTimeline>;
  diagnostics(hours: number): Promise<CollectorDiagnostics>;
  compatibility(): Promise<CompatibilityReport>;
  /** Read-only: the loaded rules at a proposed Windows build such as "26300.10248". */
  preUpdate(build: string): Promise<PreUpdateReport>;
  audit(): Promise<AuditEntry[]>;
}

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'GatewayError';
  }
}
