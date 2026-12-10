import { describe, expect, it } from 'vitest';
import { parseSseChunk } from './sse';
import { formatAge, formatBytes, formatEventSubject, formatPercent, formatRate, groupEvents, platformLabel, serviceStartLabel } from './format';

describe('parseSseChunk', () => {
  it('parses complete events and keeps the partial remainder', () => {
    const { messages, rest } = parseSseChunk('event: metric\ndata: {"a":1}\n\n: heartbeat\n\nevent: metric\ndata: {"a"');
    expect(messages).toEqual([{ event: 'metric', data: '{"a":1}' }]);
    expect(rest).toBe('event: metric\ndata: {"a"');
  });

  it('joins multi-line data and handles CRLF', () => {
    expect(parseSseChunk('data: a\r\ndata: b\r\n\r\n').messages).toEqual([{ event: 'message', data: 'a\nb' }]);
  });
});

describe('format', () => {
  it('shows unmeasured values as a dash, never zero', () => {
    expect(formatPercent(null)).toBe('—');
    expect(formatRate(undefined)).toBe('—');
    expect(formatBytes(null)).toBe('—');
  });

  it('formats sizes, ages and platforms', () => {
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatAge(100, 130)).toBe('30s ago');
    expect(formatAge(null)).toBe('never');
    expect(platformLabel('win32')).toBe('Windows');
  });
});

describe('events', () => {
  it('adds the hexadecimal form of 32-bit status codes only', () => {
    expect(formatEventSubject('3221225659')).toBe('3221225659 (0xC00000BB)');
    expect(formatEventSubject('1234567890')).toBe('1234567890');
    expect(formatEventSubject('svchost.exe')).toBe('svchost.exe');
  });

  it('groups events by provider and ID, most frequent first', () => {
    const groups = groupEvents([
      { provider: 'HAL', event_id: 20, category: 'system_error', time_created: 1 },
      { provider: 'HAL', event_id: 20, category: 'system_error', time_created: 5 },
      { provider: 'NDIS', event_id: 10317, category: 'system_error', time_created: 3 },
    ]);
    expect(groups.map((g) => [g.provider, g.count, g.last])).toEqual([
      ['HAL', 2, 5],
      ['NDIS', 1, 3],
    ]);
  });
});

describe('services', () => {
  it('labels start settings', () => {
    expect(serviceStartLabel({ start_type: 'automatic', delayed_start: true, trigger_start: false })).toBe('automatic (delayed)');
    expect(serviceStartLabel({ start_type: 'manual', delayed_start: false, trigger_start: true })).toBe('manual (trigger)');
    expect(serviceStartLabel({ start_type: 'manual' })).toBe('manual');
    expect(serviceStartLabel({ start_type: null })).toBe('—');
  });
});
