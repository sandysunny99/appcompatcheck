import { createContext, useContext } from 'react';
import { formatBytes, formatTime } from './format';

export interface InspectorItem {
  /** Stable id of the row, used to mark it as selected. */
  id: string;
  title: string;
  kind: string;
  fields: Record<string, unknown>;
}

export interface InspectorApi {
  item: InspectorItem | null;
  show: (item: InspectorItem) => void;
  close: () => void;
}

export const InspectorContext = createContext<InspectorApi>({
  item: null,
  show: () => undefined,
  close: () => undefined,
});

export function useInspector(): InspectorApi {
  return useContext(InspectorContext);
}

/** Props that make a table row open the inspector by click, Enter or Space. */
export function inspectable(api: InspectorApi, item: InspectorItem) {
  const selected = api.item?.id === item.id && api.item.kind === item.kind;
  return {
    tabIndex: 0,
    className: selected ? 'selectable selected' : 'selectable',
    'aria-selected': selected,
    onClick: () => {
      api.show(item);
    },
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        api.show(item);
      }
    },
  };
}

/** Field name to a readable label: "file_version" -> "File version". */
const ACRONYMS = new Set(['cpu', 'rss', 'pid', 'id', 'inf', 'gpu', 'os', 'ubr']);

export function fieldLabel(key: string): string {
  const words = key.split('_').map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Text for a field value; unmeasured values show as an em dash, never as 0 or "unknown".
 * Epoch seconds in *_at fields are shown as local time. */
export function fieldValue(value: unknown, key = ''): string {
  if (typeof value === 'number' && key.endsWith('_at')) return formatTime(value);
  if (typeof value === 'number' && key.endsWith('_bytes'))
    return `${formatBytes(value)} (${value.toLocaleString()} bytes)`;
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.map((v) => fieldValue(v)).join(', ') : '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return typeof value === 'number' || typeof value === 'string' ? String(value) : '—';
}
