/** In-memory DataSource for component tests only. Never imported by the app. */
import type { DataSource } from '../adapters/source';
import type { MetricSample, Snapshot, Status } from '../types';

const empty = <T>(): Snapshot<T> => ({ data: null, provenance: null });

export function fakeSource(overrides: Partial<DataSource> = {}): DataSource {
  const status: Status = {
    version: 'test',
    api_level: 6,
    gateway_platform: 'linux',
    collector_running: true,
    tasks: [],
    latest_metric_at: null,
    snapshots: {},
    settings: { approved_directories: [] },
    data_dir: '/tmp/test',
  };
  return {
    status: () => Promise.resolve(status),
    system: () => Promise.resolve(empty()),
    apps: () => Promise.resolve({ ...empty(), data: [], total: 0 }),
    processes: () => Promise.resolve(empty()),
    drivers: () => Promise.resolve(empty()),
    kernelDrivers: () => Promise.resolve(empty()),
    services: () => Promise.resolve(empty()),
    events: () => Promise.resolve([]),
    eventSummary: () => Promise.resolve({ total: 0, critical: 0, top: [] }),
    metrics: () => Promise.resolve([] as MetricSample[]),
    metricHistory: () => Promise.resolve({ since: 0, until: 0, bucket_seconds: 1, points: [] }),
    streamMetrics: () => new Promise<void>(() => undefined),
    snapshotHistory: () => Promise.resolve([]),
    compare: () => Promise.resolve({ added: [], removed: [], changed: [] }),
    diagnostics: (hours) => Promise.resolve({ since: 0, until: 0, hours, late_rule: '', tasks: [] }),
    incidentTimeline: () =>
      Promise.resolve({
        since: 0,
        until: 0,
        events_read: 0,
        events_truncated: false,
        gap_seconds: 1800,
        lookback_seconds: 86400,
        incidents: [],
        changes: [],
        note: '',
      }),
    compatibility: () =>
      Promise.resolve({
        rules_loaded: 0,
        rule_problems: [],
        windows_build: null,
        windows_full_build: null,
        outcome: 'no_rules',
        outcome_text: 'No rules are loaded, so nothing was assessed.',
        coverage: [],
        rules: [],
        findings: [],
        needs_review: [],
      }),
    preUpdate: () => Promise.reject(new Error('preUpdate not faked in this test')),
    audit: () => Promise.resolve([]),
    ...overrides,
  };
}
