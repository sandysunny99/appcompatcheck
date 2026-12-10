import { describe, expect, it } from 'vitest';
import { buildTwin, segmentWidths } from './twin';
import type { Provenance, Service, Snapshot, Status, SystemProfile } from '../types';

const prov = (platform: string): Provenance => ({
  snapshot_id: 1,
  source: 'test',
  platform,
  collected_at: 0,
  last_seen_at: 0,
  missing: [],
});

const profile: SystemProfile = {
  platform: 'win32',
  hostname: 'h',
  os: {
    system: 'Windows',
    release: '11',
    version: '10.0.26300',
    architecture: 'AMD64',
    windows: { product_name: 'Windows 11 Pro', display_version: '26H2', full_build: '26300.1', edition_id: null },
  },
  cpu: { model: 'CPU', physical_cores: 4, logical_cores: 8, max_mhz: null },
  memory: { total_bytes: 16 * 2 ** 30, swap_total_bytes: 0 },
  boot_time: 0,
  disks: [
    { mountpoint: 'C:\\', filesystem: 'NTFS', total_bytes: 512 * 2 ** 30, used_bytes: 0, free_bytes: 0, percent: 95 },
  ],
};

const svc = (name: string, status: string): Service => ({
  name,
  display_name: null,
  status,
  start_type: null,
  executable: null,
});

const status = (tasks: Status['tasks']): Status => ({
  version: 't',
  gateway_platform: 'win32',
  collector_running: true,
  tasks,
  latest_metric_at: null,
  snapshots: {},
  settings: {},
  data_dir: 'x',
});

describe('buildTwin', () => {
  it('builds layers from Windows snapshots with measured amounts', () => {
    const services: Snapshot<Service[]> = {
      data: [svc('a', 'running'), svc('b', 'running'), svc('c', 'stopped')],
      provenance: prov('win32'),
    };
    const layers = buildTwin({ system: { data: profile, provenance: prov('win32') }, services });
    expect(layers.map((l) => l.id)).toEqual(['hardware', 'windows', 'drivers', 'services', 'apps']);
    const hw = layers[0]?.segments ?? [];
    expect(hw.find((s) => s.id === 'memory')).toMatchObject({ count: 16, unit: 'GiB' });
    expect(hw.find((s) => s.id === 'disk:C:\\')?.tone).toBe('review');
    expect(layers[3]?.segments.map((s) => [s.label, s.count])).toEqual([
      ['Running', 2],
      ['Stopped', 1],
    ]);
    expect(layers[4]?.state).toBe('not_collected');
  });

  it('never uses data from another platform', () => {
    const layers = buildTwin({
      system: { data: { ...profile, platform: 'linux' }, provenance: prov('linux') },
      services: { data: [svc('a', 'running')], provenance: prov('linux') },
    });
    expect(layers.every((l) => l.segments.length === 0 && l.state === 'not_collected')).toBe(true);
  });

  it('marks a layer whose latest collection failed', () => {
    const layers = buildTwin({
      status: status([
        { task: 'services', last_success_at: 1, last_duration_ms: 1, last_error: 'x', last_error_at: 2 },
      ]),
    });
    expect(layers.find((l) => l.id === 'services')?.state).toBe('failing');
  });

  it('shows incidents only once the event log was collected', () => {
    const events = { total: 0, critical: 0, top: [] };
    const base = { system: { data: profile, provenance: prov('win32') }, events };
    expect(buildTwin(base)[1]?.segments.map((s) => s.id)).toEqual(['os']);
    const collected = buildTwin({
      ...base,
      status: status([
        { task: 'events', last_success_at: 1, last_duration_ms: 1, last_error: null, last_error_at: null },
      ]),
    });
    expect(collected[1]?.segments.find((s) => s.id === 'incidents')).toMatchObject({ count: 0, tone: 'healthy' });
  });
});

describe('segmentWidths', () => {
  it('fills the width minus gaps and keeps small groups visible', () => {
    const seg = (count: number) => ({
      id: String(count),
      label: '',
      count,
      unit: '',
      detail: '',
      tone: 'info' as const,
      route: 'apps' as const,
    });
    const widths = segmentWidths([seg(400), seg(1)], 10, 0.5);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(9.5);
    expect(widths[1]).toBeGreaterThan(0.2);
  });
});
