import { afterEach, describe, expect, it } from 'vitest';
import {
  clearMeasurements,
  measurementReport,
  readMeasurements,
  saveMeasurement,
  summarizeFrames,
  type RenderMeasurement,
} from './perf';
import { pixelRatioFor, readQualityPref, writeQualityPref } from './prefs';

afterEach(() => {
  localStorage.clear();
});

describe('summarizeFrames', () => {
  it('has nothing to say about no frames', () => {
    expect(summarizeFrames([])).toBeNull();
  });

  it('uses nearest-rank percentiles and counts stutters', () => {
    const intervals = [...Array<number>(18).fill(16), 20, 80];
    const s = summarizeFrames(intervals);
    expect(s).not.toBeNull();
    if (!s) return;
    expect(s.frames).toBe(20);
    expect(s.durationMs).toBe(18 * 16 + 20 + 80);
    expect(s.p50).toBe(16);
    expect(s.p95).toBe(20);
    expect(s.max).toBe(80);
    expect(s.slowFrames).toBe(1);
    expect(s.fps).toBeCloseTo(20_000 / 388, 5);
  });
});

describe('quality preference', () => {
  it('defaults to balanced and caps the pixel ratio per mode', () => {
    expect(readQualityPref()).toBe('balanced');
    writeQualityPref('low');
    expect(readQualityPref()).toBe('low');
    expect(pixelRatioFor('low', 2)).toBe(1);
    expect(pixelRatioFor('balanced', 2)).toBe(1.5);
    expect(pixelRatioFor('high', 3)).toBe(2);
    expect(pixelRatioFor('high', 1)).toBe(1);
  });
});

describe('stored measurements', () => {
  const m: RenderMeasurement = {
    view: 'twin',
    at: '2026-12-10T10:00:00.000Z',
    quality: 'balanced',
    pixelRatio: 1.5,
    width: 800,
    height: 500,
    objects: 12,
    gpu: null,
    stats: { frames: 120, durationMs: 2000, p50: 16.6, p95: 17.2, max: 30, fps: 60, slowFrames: 0 },
  };

  it('keeps the newest first and reports them as text', () => {
    saveMeasurement(m);
    saveMeasurement({ ...m, view: 'network', at: '2026-12-10T10:01:00.000Z' });
    const list = readMeasurements();
    expect(list.map((x) => x.view)).toEqual(['network', 'twin']);
    const text = measurementReport(list);
    expect(text).toContain('quality=balanced canvas=800x500 pixelRatio=1.5 objects=12 gpu=not exposed');
    expect(text).toContain('120 frames in 2.0 s: 60 frames/s, median 16.6 ms');
    clearMeasurements();
    expect(readMeasurements()).toEqual([]);
    expect(measurementReport([])).toContain('No 3D measurements yet.');
  });
});
