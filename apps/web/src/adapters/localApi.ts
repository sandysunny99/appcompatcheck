import type { DataSource } from './source';
import { GatewayError } from './source';
import { readSse } from '../lib/sse';
import type {
  AuditEntry,
  CollectorDiagnostics,
  CompatibilityReport,
  EventSummary,
  IncidentTimeline,
  MetricHistory,
  MetricSample,
  PreUpdateReport,
  SnapshotDiff,
  SnapshotMeta,
  SystemEvent,
} from '../types';

/** Talks to the AppCompatCheck gateway on the same loopback origin. */
export class LocalApiSource implements DataSource {
  constructor(private readonly token: string) {}

  private async get<T>(path: string): Promise<T> {
    const response = await fetch(path, { headers: { Authorization: `Bearer ${this.token}` } });
    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const body = (await response.json()) as { error?: string; detail?: unknown };
        if (typeof body.error === 'string') message = body.error;
        else if (typeof body.detail === 'string') message = body.detail;
      } catch {
        // keep the status message
      }
      throw new GatewayError(message, response.status);
    }
    return (await response.json()) as T;
  }

  status = () => this.get<Awaited<ReturnType<DataSource['status']>>>('/api/status');
  system = () => this.get<Awaited<ReturnType<DataSource['system']>>>('/api/system');
  processes = () => this.get<Awaited<ReturnType<DataSource['processes']>>>('/api/processes');
  drivers = () => this.get<Awaited<ReturnType<DataSource['drivers']>>>('/api/drivers');
  kernelDrivers = () => this.get<Awaited<ReturnType<DataSource['kernelDrivers']>>>('/api/kernel-drivers');
  services = () => this.get<Awaited<ReturnType<DataSource['services']>>>('/api/services');

  apps = (query?: string) =>
    this.get<Awaited<ReturnType<DataSource['apps']>>>(`/api/apps${query ? `?q=${encodeURIComponent(query)}` : ''}`);

  events = async (days: number, category?: string) => {
    const params = new URLSearchParams({ days: String(days) });
    if (category) params.set('category', category);
    return (await this.get<{ data: SystemEvent[] }>(`/api/events?${params.toString()}`)).data;
  };
  eventSummary = async (days: number, category?: string) => {
    const params = new URLSearchParams({ days: String(days) });
    if (category) params.set('category', category);
    return (await this.get<{ data: EventSummary }>(`/api/events/summary?${params.toString()}`)).data;
  };

  metricHistory = async (minutes: number, buckets = 300) =>
    (
      await this.get<{ data: MetricHistory }>(
        `/api/metrics/history?minutes=${String(minutes)}&buckets=${String(buckets)}`,
      )
    ).data;
  metrics = async (minutes: number) =>
    (await this.get<{ data: MetricSample[] }>(`/api/metrics?minutes=${minutes}`)).data;

  snapshotHistory = async (kind: string) =>
    (await this.get<{ data: SnapshotMeta[] }>(`/api/snapshots/${encodeURIComponent(kind)}`)).data;

  compare = async (kind: string, before: number, after: number) =>
    (await this.get<{ data: SnapshotDiff }>(`/api/compare/${encodeURIComponent(kind)}?before=${before}&after=${after}`))
      .data;

  diagnostics = async (hours: number) =>
    (await this.get<{ data: CollectorDiagnostics }>(`/api/collector/diagnostics?hours=${hours}`)).data;
  incidentTimeline = async (days: number) =>
    (await this.get<{ data: IncidentTimeline }>(`/api/incidents/timeline?days=${days}`)).data;
  compatibility = async () => (await this.get<{ data: CompatibilityReport }>('/api/compatibility')).data;
  preUpdate = async (build: string) =>
    (await this.get<{ data: PreUpdateReport }>(`/api/compatibility/preupdate?build=${encodeURIComponent(build)}`)).data;
  audit = async () => (await this.get<{ data: AuditEntry[] }>('/api/audit')).data;

  async streamMetrics(onSample: (sample: MetricSample) => void, signal: AbortSignal): Promise<void> {
    const response = await fetch('/api/metrics/stream', {
      headers: { Authorization: `Bearer ${this.token}`, Accept: 'text/event-stream' },
      signal,
    });
    if (!response.ok || !response.body) throw new GatewayError('Live stream unavailable', response.status);
    await readSse(response.body, (message) => {
      if (message.event === 'metric') onSample(JSON.parse(message.data) as MetricSample);
    });
  }
}
