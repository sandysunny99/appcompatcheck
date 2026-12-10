import { formatBytes } from './format';
import { isFailing } from './health';
import type { Route } from './nav';
import type {
  CompatibilityReport,
  Driver,
  EventSummary,
  InstalledApp,
  KernelDriver,
  Service,
  Snapshot,
  Status,
  SystemProfile,
} from '../types';

export type Tone = 'healthy' | 'info' | 'review' | 'error' | 'none';

/** One block of a layer. `count` sizes the block; it is always a measured number. */
export interface TwinSegment {
  id: string;
  label: string;
  count: number;
  /** What count measures: empty for items, otherwise a unit such as "GiB". */
  unit: string;
  detail: string;
  tone: Tone;
  route: Route;
}

export type LayerState = 'collected' | 'failing' | 'not_collected';

export interface TwinLayer {
  id: string;
  label: string;
  /** Collector sources the layer is built from. */
  sources: string[];
  state: LayerState;
  /** Why the layer is failing or empty, when it is. */
  note: string | null;
  segments: TwinSegment[];
}

export interface TwinInputs {
  status?: Status | null;
  system?: Snapshot<SystemProfile> | null;
  drivers?: Snapshot<Driver[]> | null;
  kernelDrivers?: Snapshot<KernelDriver[]> | null;
  services?: Snapshot<Service[]> | null;
  apps?: Snapshot<InstalledApp[]> | null;
  compatibility?: CompatibilityReport | null;
  /** Event totals for the last `eventDays` days. */
  events?: EventSummary | null;
  eventDays?: number;
}

export const TONE_COLOR: Record<Tone, string> = {
  healthy: '#78ad9c',
  info: '#82a5c9',
  review: '#d2ae73',
  error: '#cf8585',
  none: '#2d3339',
};

/** Data from a Windows snapshot only; anything else is treated as not collected. */
function win<T>(snap: Snapshot<T> | null | undefined): T | null {
  return snap?.provenance?.platform === 'win32' ? snap.data : null;
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/** The endpoint as stacked layers, bottom (hardware) to top (applications).
 * Every number comes from a stored Windows snapshot; nothing is estimated. */
export function buildTwin(input: TwinInputs): TwinLayer[] {
  const tasks = input.status?.tasks ?? [];
  const layerState = (sources: string[], hasData: boolean): { state: LayerState; note: string | null } => {
    const failing = tasks.filter((t) => sources.includes(t.task) && isFailing(t));
    if (failing.length > 0)
      return { state: 'failing', note: `Latest collection failed: ${failing.map((t) => t.task).join(', ')}` };
    if (!hasData) return { state: 'not_collected', note: 'No Windows snapshot stored yet' };
    return { state: 'collected', note: null };
  };
  const matches = (target: string) => (input.compatibility?.findings ?? []).filter((f) => f.target === target).length;
  const reviews = (target: string) =>
    (input.compatibility?.needs_review ?? []).filter((f) => f.target === target).length;
  const findingSegments = (target: string, route: Route): TwinSegment[] => {
    const out: TwinSegment[] = [];
    const m = matches(target);
    const r = reviews(target);
    if (m > 0)
      out.push({
        id: `${target}:match`,
        label: 'Known-issue matches',
        count: m,
        unit: '',
        detail: plural(m, 'match'),
        tone: 'error',
        route,
      });
    if (r > 0)
      out.push({
        id: `${target}:review`,
        label: 'Needs review',
        count: r,
        unit: '',
        detail: `${plural(r, 'item')} matched a rule but a version could not be read`,
        tone: 'review',
        route,
      });
    return out;
  };

  const layers: TwinLayer[] = [];

  // Hardware
  const profile = win(input.system);
  {
    const segments: TwinSegment[] = [];
    if (profile) {
      if (profile.cpu.logical_cores !== null)
        segments.push({
          id: 'cpu',
          label: 'Processor',
          count: profile.cpu.logical_cores,
          unit: 'logical cores',
          detail: `${profile.cpu.model ?? 'Unknown model'}, ${plural(profile.cpu.logical_cores, 'logical core')}`,
          tone: 'info',
          route: 'overview',
        });
      segments.push({
        id: 'memory',
        label: 'Memory',
        count: Math.round(profile.memory.total_bytes / 2 ** 30),
        unit: 'GiB',
        detail: formatBytes(profile.memory.total_bytes),
        tone: 'info',
        route: 'overview',
      });
      for (const d of profile.disks) {
        segments.push({
          id: `disk:${d.mountpoint}`,
          label: `Disk ${d.mountpoint}`,
          count: Math.round(d.total_bytes / 2 ** 30),
          unit: 'GiB',
          detail: `${String(Math.round(d.percent))}% used of ${formatBytes(d.total_bytes)}`,
          tone: d.percent >= 90 ? 'review' : 'info',
          route: 'overview',
        });
      }
      for (const [i, g] of (profile.gpus ?? []).entries()) {
        segments.push({
          id: `gpu:${String(i)}`,
          label: 'Graphics',
          count: 1,
          unit: 'adapter',
          detail: `${g.name ?? 'Unknown adapter'}${g.driver_version ? `, driver ${g.driver_version}` : ''}`,
          tone: 'info',
          route: 'drivers',
        });
      }
    }
    layers.push({
      id: 'hardware',
      label: 'Hardware',
      sources: ['system_profile'],
      ...layerState(['system_profile'], Boolean(profile)),
      segments,
    });
  }

  // Windows
  {
    const w = profile?.os.windows;
    const segments: TwinSegment[] = [];
    if (profile) {
      segments.push({
        id: 'os',
        label: w?.product_name ?? 'Windows',
        count: 1,
        unit: 'installation',
        detail: [w?.display_version, w?.full_build ? `build ${w.full_build}` : null].filter(Boolean).join(', ') || '—',
        tone: 'healthy',
        route: 'command-center',
      });
    }
    const eventTask = tasks.find((t) => t.task === 'events');
    const ev = input.events;
    if (ev && eventTask?.last_success_at) {
      const days = input.eventDays ?? 7;
      segments.push({
        id: 'incidents',
        label: 'Incidents',
        count: ev.total,
        unit: '',
        detail: `${plural(ev.total, 'event')} in ${plural(days, 'day')}${ev.critical ? `, ${String(ev.critical)} critical` : ''}`,
        tone: ev.critical > 0 ? 'error' : ev.total > 0 ? 'review' : 'healthy',
        route: 'incidents',
      });
    }
    layers.push({
      id: 'windows',
      label: 'Windows',
      sources: ['system_profile', 'events'],
      ...layerState(['system_profile', 'events'], Boolean(profile)),
      segments,
    });
  }

  // Drivers
  {
    const devices = win(input.drivers);
    const kernel = win(input.kernelDrivers);
    const segments: TwinSegment[] = [];
    if (devices) {
      const missing = devices.filter((d) => d.has_driver === false).length;
      const withDriver = devices.length - missing;
      if (withDriver > 0)
        segments.push({
          id: 'devices',
          label: 'Devices with a driver',
          count: withDriver,
          unit: '',
          detail: plural(withDriver, 'device'),
          tone: 'healthy',
          route: 'drivers',
        });
      if (missing > 0)
        segments.push({
          id: 'devices:missing',
          label: 'Devices without a driver',
          count: missing,
          unit: '',
          detail: `${plural(missing, 'device')} reported no driver`,
          tone: 'review',
          route: 'drivers',
        });
    }
    if (kernel && kernel.length > 0)
      segments.push({
        id: 'kernel',
        label: 'Kernel drivers',
        count: kernel.length,
        unit: '',
        detail: plural(kernel.length, 'driver'),
        tone: 'info',
        route: 'kernel-drivers',
      });
    segments.push(...findingSegments('kernel_drivers', 'compatibility'));
    layers.push({
      id: 'drivers',
      label: 'Drivers',
      sources: ['drivers', 'kernel_drivers'],
      ...layerState(['drivers', 'kernel_drivers'], Boolean(devices ?? kernel)),
      segments,
    });
  }

  // Services
  {
    const services = win(input.services);
    const segments: TwinSegment[] = [];
    if (services) {
      const running = services.filter((s) => s.status === 'running').length;
      const stopped = services.filter((s) => s.status === 'stopped').length;
      const other = services.length - running - stopped;
      if (running > 0)
        segments.push({
          id: 'svc:running',
          label: 'Running',
          count: running,
          unit: '',
          detail: plural(running, 'service'),
          tone: 'healthy',
          route: 'services',
        });
      if (stopped > 0)
        segments.push({
          id: 'svc:stopped',
          label: 'Stopped',
          count: stopped,
          unit: '',
          detail: plural(stopped, 'service'),
          tone: 'none',
          route: 'services',
        });
      if (other > 0)
        segments.push({
          id: 'svc:other',
          label: 'Starting, stopping or paused',
          count: other,
          unit: '',
          detail: plural(other, 'service'),
          tone: 'review',
          route: 'services',
        });
    }
    segments.push(...findingSegments('services', 'compatibility'));
    layers.push({
      id: 'services',
      label: 'Services',
      sources: ['services'],
      ...layerState(['services'], Boolean(services)),
      segments,
    });
  }

  // Applications
  {
    const apps = win(input.apps);
    const segments: TwinSegment[] = [];
    if (apps) {
      const groups: [string, string, (a: InstalledApp) => boolean][] = [
        ['machine', 'Installed for all users', (a) => a.source === 'registry' && a.scope === 'machine'],
        ['user', 'Installed for this user', (a) => a.source === 'registry' && a.scope !== 'machine'],
        ['appx', 'Store packages', (a) => a.source === 'appx'],
      ];
      for (const [key, label, test] of groups) {
        const n = apps.filter(test).length;
        if (n > 0)
          segments.push({
            id: `apps:${key}`,
            label,
            count: n,
            unit: '',
            detail: plural(n, 'application'),
            tone: 'info',
            route: 'apps',
          });
      }
    }
    segments.push(...findingSegments('installed_apps', 'compatibility'));
    layers.push({
      id: 'apps',
      label: 'Applications',
      sources: ['installed_apps'],
      ...layerState(['installed_apps'], Boolean(apps)),
      segments,
    });
  }

  return layers;
}

/** Block widths along a layer, proportional to the square root of each count so
 * that one large group does not hide the small ones. Sums to `total`. */
export function segmentWidths(segments: readonly TwinSegment[], total: number, gap: number): number[] {
  if (segments.length === 0) return [];
  const weights = segments.map((s) => Math.sqrt(Math.max(s.count, 1)));
  const sum = weights.reduce((a, b) => a + b, 0);
  const usable = total - gap * (segments.length - 1);
  return weights.map((w) => (usable * w) / sum);
}
