export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit] ?? 'B'}`;
}

export function formatRate(bps: number | null | undefined): string {
  return bps === null || bps === undefined ? '—' : `${formatBytes(bps)}/s`;
}

export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)}%`;
}

export function formatTime(epochSeconds: number | null | undefined): string {
  if (epochSeconds === null || epochSeconds === undefined) return '—';
  return new Date(epochSeconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatAge(epochSeconds: number | null | undefined, now = Date.now() / 1000): string {
  if (epochSeconds === null || epochSeconds === undefined) return 'never';
  const seconds = Math.max(0, Math.round(now - epochSeconds));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

export function platformLabel(platform: string): string {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform;
}

/**
 * Event Log "subject" values are often a 32-bit status code written in
 * decimal (for example 3221225659). Show the hexadecimal form next to it,
 * which is how such codes are documented. Other values are returned as-is.
 */
export function formatEventSubject(subject: string): string {
  if (!/^\d{10}$/.test(subject)) return subject;
  const value = Number(subject);
  if (value < 0x80000000 || value > 0xffffffff) return subject;
  return `${subject} (0x${value.toString(16).toUpperCase().padStart(8, '0')})`;
}

export interface EventGroup {
  key: string;
  provider: string;
  event_id: number;
  category: string;
  count: number;
  last: number;
}

/** Count events by provider and event ID, most frequent first. */
export function groupEvents(
  events: readonly { provider: string; event_id: number; category: string; time_created: number }[],
): EventGroup[] {
  const groups = new Map<string, EventGroup>();
  for (const e of events) {
    const key = `${e.provider}|${String(e.event_id)}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      group.last = Math.max(group.last, e.time_created);
    } else {
      groups.set(key, { key, provider: e.provider, event_id: e.event_id, category: e.category, count: 1, last: e.time_created });
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.last - a.last);
}

/** "automatic (delayed, trigger)" style label from a service's start settings. */
export function serviceStartLabel(s: {
  start_type: string | null;
  delayed_start?: boolean | null;
  trigger_start?: boolean | null;
}): string {
  if (!s.start_type) return '—';
  const flags = [s.delayed_start ? 'delayed' : null, s.trigger_start ? 'trigger' : null].filter(Boolean);
  return flags.length ? `${s.start_type} (${flags.join(', ')})` : s.start_type;
}
