/** Rendering measurements taken in this browser. Nothing here is estimated:
 * every number comes from requestAnimationFrame timestamps recorded while a
 * 3D view turned its camera once around the model. */
import type { Quality } from './prefs';

export const PERF_KEY = 'atlas.perf';
const KEEP = 20;
/** A frame slower than this is visible as a stutter. */
export const SLOW_FRAME_MS = 50;
export const MEASURE_FRAMES = 120;

export interface FrameStats {
  frames: number;
  durationMs: number;
  p50: number;
  p95: number;
  max: number;
  /** Frames per second over the whole run (frames / duration). */
  fps: number;
  slowFrames: number;
}

export interface RenderMeasurement {
  view: 'twin' | 'network';
  at: string;
  quality: Quality;
  pixelRatio: number;
  width: number;
  height: number;
  /** Objects drawn: twin blocks or network nodes. */
  objects: number;
  /** As the browser reports it; null when hidden. */
  gpu: string | null;
  stats: FrameStats;
}

/** Nearest-rank percentile (the same rule as the collector diagnostics). */
function percentile(sorted: readonly number[], p: number): number {
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1] ?? 0;
}

export function summarizeFrames(intervals: readonly number[]): FrameStats | null {
  if (intervals.length === 0) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const durationMs = intervals.reduce((s, v) => s + v, 0);
  return {
    frames: intervals.length,
    durationMs,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1] ?? 0,
    fps: durationMs > 0 ? (intervals.length * 1000) / durationMs : 0,
    slowFrames: intervals.filter((v) => v > SLOW_FRAME_MS).length,
  };
}

/** Calls `step(k)` once per animation frame, k going from 0 to 1, and returns
 * the time between frames. Returns null if the page was hidden during the run
 * (browsers throttle hidden pages, so those timings would be meaningless). */
export function measureFrames(step: (k: number) => void, frames = MEASURE_FRAMES): Promise<number[] | null> {
  return new Promise((resolve) => {
    if (document.hidden) {
      resolve(null);
      return;
    }
    const intervals: number[] = [];
    let last: number | null = null;
    let i = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        resolve(null);
        return;
      }
      if (last !== null) intervals.push(now - last);
      last = now;
      step(Math.min(1, i / frames));
      i += 1;
      if (i <= frames) requestAnimationFrame(tick);
      else resolve(intervals);
    };
    requestAnimationFrame(tick);
  });
}

/** The GPU name the browser exposes to pages, if any. */
export function webglRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string | null {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name: unknown = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return typeof name === 'string' && name !== '' ? name : null;
}

export function readMeasurements(): RenderMeasurement[] {
  try {
    const raw = localStorage.getItem(PERF_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as RenderMeasurement[]) : [];
  } catch {
    return [];
  }
}

export function saveMeasurement(m: RenderMeasurement): void {
  try {
    localStorage.setItem(PERF_KEY, JSON.stringify([m, ...readMeasurements()].slice(0, KEEP)));
  } catch {
    // Storage can be unavailable; the result is still shown on the page.
  }
}

export function clearMeasurements(): void {
  try {
    localStorage.removeItem(PERF_KEY);
  } catch {
    // Nothing stored.
  }
}

const ms = (v: number) => `${v.toFixed(1)} ms`;

export function describeStats(s: FrameStats): string {
  return (
    `${String(s.frames)} frames in ${(s.durationMs / 1000).toFixed(1)} s: ${s.fps.toFixed(0)} frames/s, ` +
    `median ${ms(s.p50)}, 95th percentile ${ms(s.p95)}, slowest ${ms(s.max)}, ` +
    `${String(s.slowFrames)} over ${String(SLOW_FRAME_MS)} ms`
  );
}

/** Plain-text report for pasting into an issue or a chat. */
export function measurementReport(list: readonly RenderMeasurement[], extra: readonly string[] = []): string {
  const lines = ['ATLAS rendering measurements (taken in this browser)', ...extra, ''];
  for (const m of list) {
    lines.push(
      `${m.at} ${m.view} quality=${m.quality} canvas=${String(m.width)}x${String(m.height)} ` +
        `pixelRatio=${String(m.pixelRatio)} objects=${String(m.objects)} gpu=${m.gpu ?? 'not exposed'}`,
      `  ${describeStats(m.stats)}`,
    );
  }
  if (list.length === 0) lines.push('No 3D measurements yet.');
  return lines.join('\n');
}
