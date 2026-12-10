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

/** Software stack (layers bottom to top) or a conceptual hardware board. */
export type TwinPerspective = 'stack' | 'hardware';

export type Vec3 = [number, number, number];

export interface ScenePart {
  size: Vec3;
  position: Vec3;
  /** Parts with the same index move together in the exploded view; below 0 stays put. */
  layerIndex: number;
  failing: boolean;
}

export interface SceneBlock extends ScenePart {
  segment: TwinSegment;
}

export interface SceneLabel {
  key: string;
  text: string;
  className: string;
  anchor: Vec3;
  layerIndex: number;
  /** left: the label ends at the anchor; top: the label sits above it. */
  align: 'left' | 'top';
}

export interface TwinScene {
  board?: { size: Vec3; position: Vec3 };
  outlines: ScenePart[];
  blocks: SceneBlock[];
  labels: SceneLabel[];
  /** Height of one layer; the exploded view adds `explodedGap` between layers. */
  layerHeight: number;
  collapsedGap: number;
  explodedGap: number;
  /** Direction from the model towards the starting camera position. */
  viewDirection: Vec3;
}

const STACK = { width: 12, depth: 3.2, height: 0.55, segmentGap: 0.12 };
const BOARD = { width: 14, thickness: 0.25, depth: 9 };

/** Geometry for the 3D twin, kept apart from three.js so it can be tested.
 * Sizes come from measured counts only. The hardware view is a conceptual
 * layout: positions and shapes do not describe the physical board. */
export function planTwinScene(layers: readonly TwinLayer[], perspective: TwinPerspective): TwinScene {
  return perspective === 'hardware' ? planHardware(layers.find((l) => l.id === 'hardware')) : planStack(layers);
}

function planStack(layers: readonly TwinLayer[]): TwinScene {
  const { width, depth, height, segmentGap } = STACK;
  const scene: TwinScene = {
    outlines: [],
    blocks: [],
    labels: [],
    layerHeight: height,
    collapsedGap: 0.35,
    explodedGap: 1.4,
    viewDirection: [11, 7, 21],
  };
  layers.forEach((layer, li) => {
    const failing = layer.state === 'failing';
    scene.labels.push({
      key: layer.id,
      text: layer.label,
      className: layer.state,
      anchor: [-width / 2 - 0.4, 0, depth / 2],
      layerIndex: li,
      align: 'left',
    });
    if (layer.segments.length === 0) {
      scene.outlines.push({ size: [width, height, depth], position: [0, 0, 0], layerIndex: li, failing });
      return;
    }
    const widths = segmentWidths(layer.segments, width, segmentGap);
    let x = -width / 2;
    layer.segments.forEach((segment, si) => {
      const w = widths[si] ?? 0;
      scene.blocks.push({ segment, size: [w, height, depth], position: [x + w / 2, 0, 0], layerIndex: li, failing });
      x += w + segmentGap;
    });
  });
  return scene;
}

function planHardware(layer: TwinLayer | undefined): TwinScene {
  const top = BOARD.thickness / 2;
  const scene: TwinScene = {
    board: { size: [BOARD.width, BOARD.thickness, BOARD.depth], position: [0, 0, 0] },
    outlines: [],
    blocks: [],
    labels: [],
    // Components lift off the board in the exploded view.
    layerHeight: 0,
    collapsedGap: 0,
    explodedGap: 2,
    // Higher than the stack view, so parts at the back stay visible.
    viewDirection: [7, 12, 13],
  };
  const segments = layer?.segments ?? [];
  if (segments.length === 0) {
    scene.outlines.push({
      size: [BOARD.width - 1, 0.5, BOARD.depth - 1],
      position: [0, top + 0.25, 0],
      layerIndex: 1,
      failing: layer?.state === 'failing',
    });
    scene.labels.push({
      key: 'hardware',
      text: layer?.state === 'failing' ? 'Hardware: latest collection failed' : 'Hardware: not collected',
      className: layer?.state ?? 'not_collected',
      anchor: [0, top + 0.6, 0],
      layerIndex: 1,
      align: 'top',
    });
    return scene;
  }
  const failing = layer?.state === 'failing';
  const place = (segment: TwinSegment, size: Vec3, x: number, z: number) => {
    const position: Vec3 = [x, top + size[1] / 2, z];
    scene.blocks.push({ segment, size, position, layerIndex: 1, failing });
    scene.labels.push({
      key: segment.id,
      text: segment.label,
      className: 'part',
      anchor: [x, top + size[1] + 0.1, z],
      layerIndex: 1,
      align: 'top',
    });
  };
  const left = -BOARD.width / 2 + 1;
  // Rows: graphics at the back, processor and memory in the middle, disks and anything else at the front.
  const rear: TwinSegment[] = [];
  const front: TwinSegment[] = [];
  for (const s of segments) {
    if (s.id === 'cpu') place(s, [2.6, 0.5, 2.6], -3.5, -0.6);
    else if (s.id === 'memory') {
      // Length follows the square root of the measured GiB, capped to the board.
      const length = Math.min(6, 1 + Math.sqrt(Math.max(s.count, 1)) * 0.9);
      place(s, [length, 0.35, 0.8], 0.5 + length / 2, -0.6);
    } else if (s.id.startsWith('gpu:')) rear.push(s);
    else front.push(s);
  }
  rear.forEach((s, i) => {
    place(s, [2.6, 0.3, 0.9], 1.8 + (i % 2) * 3, -3.3 - Math.floor(i / 2) * 1.3);
  });
  front.forEach((s, i) => {
    place(s, [2.4, 0.35, 1.2], left + 1.2 + (i % 4) * 3, 2.3 + Math.floor(i / 4) * 1.5);
  });
  // The board wraps the parts with a margin, so it grows with more disks or adapters.
  const MARGIN = 1;
  const x0 = Math.min(...scene.blocks.map((b) => b.position[0] - b.size[0] / 2)) - MARGIN;
  const x1 = Math.max(...scene.blocks.map((b) => b.position[0] + b.size[0] / 2)) + MARGIN;
  const z0 = Math.min(...scene.blocks.map((b) => b.position[2] - b.size[2] / 2)) - MARGIN;
  const z1 = Math.max(...scene.blocks.map((b) => b.position[2] + b.size[2] / 2)) + MARGIN;
  scene.board = { size: [x1 - x0, BOARD.thickness, z1 - z0], position: [(x0 + x1) / 2, 0, (z0 + z1) / 2] };
  return scene;
}
