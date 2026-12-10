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
