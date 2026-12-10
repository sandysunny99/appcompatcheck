import { useEffect, useRef, useState } from 'react';
import { fieldLabel, fieldValue, useInspector } from '../lib/inspector';

const WIDTH_KEY = 'atlas.inspector.width';
const MIN = 280;
const MAX = 720;
const STEP = 16;

function clamp(width: number): number {
  return Math.min(MAX, Math.max(MIN, Math.round(width)));
}

function storedWidth(): number {
  const raw = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(raw) && raw > 0 ? clamp(raw) : 360;
}

/** Right-hand panel with every field of the selected row. Drag or use the arrow
 * keys on its edge to resize; Escape or the close button hides it. */
export function Inspector() {
  const { item, close } = useInspector();
  const [width, setWidth] = useState(storedWidth);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    localStorage.setItem(WIDTH_KEY, String(width));
  }, [width]);

  useEffect(() => {
    if (!item) return;
    heading.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [item, close]);

  if (!item) return null;

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const move = (ev: PointerEvent) => {
      setWidth(clamp(startWidth + (startX - ev.clientX)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <aside className="inspector" style={{ width }} aria-label={`Details: ${item.title}`}>
      <div
        className="inspector-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize details panel"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setWidth((w) => clamp(w + STEP));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            setWidth((w) => clamp(w - STEP));
          }
        }}
      />
      <header className="inspector-head">
        <div>
          <div className="crumbs">{item.kind}</div>
          <h2 ref={heading} tabIndex={-1}>
            {item.title}
          </h2>
        </div>
        <button type="button" onClick={close} aria-label="Close details">
          ✕
        </button>
      </header>
      <dl className="facts inspector-facts">
        {Object.entries(item.fields).map(([key, value]) => (
          <div key={key} className="inspector-row">
            <dt>{fieldLabel(key)}</dt>
            <dd className={typeof value === 'number' || /version|_key|^id$/.test(key) ? 'mono' : undefined}>
              {fieldValue(value, key)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="provenance">Every field the collector stored for this row. — means not reported.</p>
    </aside>
  );
}
