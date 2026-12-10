import { describe, expect, it } from 'vitest';
import { parseSseChunk } from './sse';
import { formatAge, formatBytes, formatPercent, formatRate, platformLabel } from './format';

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
