import type { TaskState } from '../types';

/** The collector's message for a Windows-only source on another platform (runner.WINDOWS_ONLY). */
const WINDOWS_ONLY_PREFIX = 'Windows only';

export function isUnavailable(t: TaskState): boolean {
  return t.last_success_at === null && (t.last_error ?? '').startsWith(WINDOWS_ONLY_PREFIX);
}

/** A source is failing when its latest attempt was an error (no success since). */
export function isFailing(t: TaskState): boolean {
  if (isUnavailable(t)) return false;
  return t.last_error_at !== null && (t.last_success_at === null || t.last_error_at > t.last_success_at);
}

export function sourceHealth(tasks: readonly TaskState[]): {
  ok: number;
  total: number;
  failing: TaskState[];
  unavailable: TaskState[];
} {
  const unavailable = tasks.filter(isUnavailable);
  const failing = tasks.filter(isFailing);
  const ok = tasks.filter((t) => t.last_success_at !== null && !isFailing(t)).length;
  return { ok, total: tasks.length - unavailable.length, failing, unavailable };
}
