/** Viewer preferences kept in this browser only. */
export const PREF_3D_KEY = 'atlas.3d';

/** 3D views are on unless the user switched them off. */
export function read3dPref(): boolean {
  try {
    return localStorage.getItem(PREF_3D_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function write3dPref(on: boolean): void {
  try {
    localStorage.setItem(PREF_3D_KEY, on ? 'on' : 'off');
  } catch {
    // Storage can be unavailable; the choice then lasts for this page only.
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 3D quality modes. Each one trades sharpness for less GPU work; none is
 * claimed to reach a given frame rate until measured on the machine. */
export type Quality = 'low' | 'balanced' | 'high';
export const QUALITIES: readonly Quality[] = ['low', 'balanced', 'high'];
export const PREF_QUALITY_KEY = 'atlas.quality';

export interface QualitySettings {
  label: string;
  /** Upper limit for device pixels per CSS pixel. */
  maxPixelRatio: number;
  antialias: boolean;
  /** Sphere segments for network nodes. */
  nodeResolution: number;
  /** Direction arrows on network links. */
  arrows: boolean;
  summary: string;
}

export const QUALITY: Record<Quality, QualitySettings> = {
  low: {
    label: 'Low',
    maxPixelRatio: 1,
    antialias: false,
    nodeResolution: 6,
    arrows: false,
    summary: '1 device pixel per screen pixel, no antialiasing, coarse node spheres, no link arrows.',
  },
  balanced: {
    label: 'Balanced',
    maxPixelRatio: 1.5,
    antialias: true,
    nodeResolution: 10,
    arrows: true,
    summary: 'Up to 1.5 device pixels per screen pixel, antialiasing, link arrows.',
  },
  high: {
    label: 'High',
    maxPixelRatio: 2,
    antialias: true,
    nodeResolution: 16,
    arrows: true,
    summary: 'Up to 2 device pixels per screen pixel (sharpest on high-DPI screens), smooth node spheres.',
  },
};

export function readQualityPref(): Quality {
  try {
    const v = localStorage.getItem(PREF_QUALITY_KEY);
    return v === 'low' || v === 'high' ? v : 'balanced';
  } catch {
    return 'balanced';
  }
}

export function writeQualityPref(q: Quality): void {
  try {
    localStorage.setItem(PREF_QUALITY_KEY, q);
  } catch {
    // Storage can be unavailable; the choice then lasts for this page only.
  }
}

/** Device pixel ratio the renderer should use under a quality mode. */
export function pixelRatioFor(q: Quality, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio || 1, QUALITY[q].maxPixelRatio);
}
