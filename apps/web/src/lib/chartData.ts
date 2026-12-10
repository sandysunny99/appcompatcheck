import type { MetricHistory, MetricHistoryPoint } from '../types';

export type SeriesKey = Exclude<keyof MetricHistoryPoint, 'ts' | 'samples' | 'platform'>;

/** Columns for a time chart: x in seconds, then one array per series. Missing
 * buckets become null so the line breaks instead of being drawn as zero. */
export function toColumns(history: MetricHistory, keys: readonly SeriesKey[]): [number[], ...(number | null)[][]] {
  const xs: number[] = [];
  const ys: (number | null)[][] = keys.map(() => []);
  const width = history.bucket_seconds;
  let previous: number | null = null;
  for (const point of history.points) {
    if (previous !== null && point.ts - previous > width * 1.5) {
      // Insert one empty bucket to mark the gap (collector stopped, laptop asleep).
      xs.push(previous + width);
      ys.forEach((col) => col.push(null));
    }
    xs.push(point.ts);
    keys.forEach((key, i) => ys[i]?.push(point[key]));
    previous = point.ts;
  }
  return [xs, ...ys];
}

/** Lowest, mean (sample-weighted) and highest of a series; null when nothing was measured. */
export function summarize(history: MetricHistory, key: SeriesKey): { min: number; mean: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let weight = 0;
  for (const p of history.points) {
    const v = p[key];
    if (v === null) continue;
    min = Math.min(min, v);
    max = Math.max(max, v);
    sum += v * p.samples;
    weight += p.samples;
  }
  return weight ? { min, mean: sum / weight, max } : null;
}
