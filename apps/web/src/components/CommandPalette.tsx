import { useId, useState } from 'react';
import { filterRoutes, type Route } from '../lib/nav';

/** Keyboard-first navigation (Ctrl+K or Cmd+K, arrows, Enter, Escape). Mounted only while open, so each opening starts empty. */
export function CommandPalette({ onClose, onGo }: { onClose: () => void; onGo: (route: Route) => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const results = filterRoutes(query);

  const choose = (index: number) => {
    const hit = results[index];
    if (hit) {
      onGo(hit.id);
      onClose();
    }
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label="Go to page">
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          aria-autocomplete="list"
          placeholder="Go to page…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(active);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
        />
        {results.length === 0 ? (
          <p className="none">No page matches “{query}”.</p>
        ) : (
          <ul id={listId} role="listbox" aria-label="Pages">
            {results.map((r, i) => (
              <li
                key={r.id}
                id={`${listId}-${r.id}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => {
                  setActive(i);
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(i);
                }}
              >
                <span>{r.label}</span>
                <span className="group">{r.group}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
