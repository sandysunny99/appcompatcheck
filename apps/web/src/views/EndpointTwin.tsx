import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { MeasureRow } from '../components/MeasureRow';
import type { TwinHandle } from '../components/Twin3D';
import { ErrorBox, Loading, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { platformLabel } from '../lib/format';
import { useInspector } from '../lib/inspector';
import { webglAvailable } from '../lib/knowledgeGraph';
import { ROUTES } from '../lib/nav';
import { prefersReducedMotion, read3dPref, readQualityPref, write3dPref } from '../lib/prefs';
import {
  buildTwin,
  TONE_COLOR,
  type LayerState,
  type Tone,
  type TwinLayer,
  type TwinPerspective,
  type TwinSegment,
} from '../lib/twin';
import { useAsync } from '../lib/useAsync';

const Twin3D = lazy(() => import('../components/Twin3D'));

const EVENT_DAYS = 7;

const STATE_TEXT: Record<LayerState, string> = {
  collected: 'Collected',
  failing: 'Latest collection failed',
  not_collected: 'Not collected',
};

const TONE_TEXT: Record<Tone, string> = {
  healthy: 'Healthy',
  info: 'Inventory',
  review: 'Review',
  error: 'Problem',
  none: 'Inactive',
};

export function EndpointTwin() {
  const source = useSource();
  const inspector = useInspector();
  const status = useAsync(() => source.status(), [source]);
  const system = useAsync(() => source.system(), [source]);
  const drivers = useAsync(() => source.drivers(), [source]);
  const kernelDrivers = useAsync(() => source.kernelDrivers(), [source]);
  const services = useAsync(() => source.services(), [source]);
  const apps = useAsync(() => source.apps(), [source]);
  const compat = useAsync(() => source.compatibility(), [source]);
  const events = useAsync(() => source.eventSummary(EVENT_DAYS), [source]);

  const [want3d, setWant3d] = useState(read3dPref);
  const [webgl] = useState(webglAvailable);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<TwinSegment | null>(null);
  const [perspective, setPerspective] = useState<TwinPerspective>('stack');
  const [exploded, setExploded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [reducedMotion] = useState(prefersReducedMotion);
  const [quality] = useState(readQualityPref);
  const panel = useRef<HTMLElement>(null);
  const twin = useRef<TwinHandle>(null);

  useEffect(() => {
    const onChange = () => {
      setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === panel.current);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);
  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled;
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void panel.current?.requestFullscreen();
  };

  const layers: TwinLayer[] = useMemo(
    () =>
      buildTwin({
        status: status.data ?? null,
        system: system.data ?? null,
        drivers: drivers.data ?? null,
        kernelDrivers: kernelDrivers.data ?? null,
        services: services.data ?? null,
        apps: apps.data ?? null,
        compatibility: compat.data ?? null,
        events: events.data ?? null,
        eventDays: EVENT_DAYS,
      }),
    [status.data, system.data, drivers.data, kernelDrivers.data, services.data, apps.data, compat.data, events.data],
  );

  const platform = system.data?.provenance?.platform;
  const notWindows = platform !== undefined && platform !== 'win32';
  const anyData = layers.some((l) => l.segments.length > 0);
  const loading = status.loading || system.loading;
  const show3d = want3d && webgl && anyData && !notWindows;
  const error =
    status.error ??
    system.error ??
    drivers.error ??
    kernelDrivers.error ??
    services.error ??
    apps.error ??
    compat.error ??
    events.error;

  const select = (segment: TwinSegment | null) => {
    setSelectedId(segment?.id ?? null);
    if (!segment) {
      inspector.close();
      return;
    }
    const layer = layers.find((l) => l.segments.some((s) => s.id === segment.id));
    inspector.show({
      id: segment.id,
      kind: 'Endpoint twin',
      title: segment.label,
      fields: {
        layer: layer?.label,
        amount: `${segment.count.toLocaleString()}${segment.unit ? ` ${segment.unit}` : ''}`,
        detail: segment.detail,
        status: TONE_TEXT[segment.tone],
        collector_sources: layer?.sources,
        evidence_page: ROUTES.find((r) => r.id === segment.route)?.label,
      },
    });
  };

  const reset = () => {
    setExploded(false);
    select(null);
    twin.current?.reset();
  };

  return (
    <>
      <PageHeader
        title="Endpoint twin"
        subtitle="This computer as stacked layers, from hardware up to applications, or as a conceptual hardware board. Block sizes follow measured counts; an empty outline means that layer has not been collected."
        actions={
          <label className="toggle">
            <input
              type="checkbox"
              checked={want3d}
              onChange={(e) => {
                setWant3d(e.target.checked);
                write3dPref(e.target.checked);
              }}
            />{' '}
            3D view
          </label>
        }
      />
      <ErrorBox error={error} />
      <Loading show={loading} />
      {notWindows ? (
        <section className="panel">
          <h3>No Windows endpoint to show</h3>
          <p className="muted">
            The collector is running on {platformLabel(platform)}, not Windows. The twin is built only from Windows
            snapshots, so nothing is drawn.
          </p>
        </section>
      ) : null}
      {want3d && !webgl && !notWindows ? (
        <p className="muted">WebGL is not available in this browser, so the layers are shown as a table.</p>
      ) : null}

      {show3d ? (
        <section
          ref={panel}
          className={`graph-panel twin-panel${fullscreen ? ' is-fullscreen' : ''}`}
          aria-label="3D endpoint twin"
        >
          <div className="twin-bar">
            <div className="twin-caption" aria-live="polite">
              {hovered
                ? `${hovered.label}: ${hovered.detail}`
                : `Drag to rotate, right-drag to pan, scroll to zoom. Select a ${perspective === 'hardware' ? 'part' : 'block'} to focus it.`}
            </div>
            <div className="twin-toolbar" role="toolbar" aria-label="3D view controls">
              <div className="segmented" role="group" aria-label="View">
                {(
                  [
                    ['stack', 'Software stack'],
                    ['hardware', 'Hardware'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={perspective === id}
                    onClick={() => {
                      setPerspective(id);
                      setExploded(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-pressed={exploded}
                onClick={() => {
                  setExploded((e) => !e);
                }}
              >
                {exploded ? 'Collapse' : 'Explode'}
              </button>
              <button type="button" onClick={() => twin.current?.fit()}>
                Fit
              </button>
              <button type="button" onClick={reset}>
                Reset
              </button>
              {canFullscreen ? (
                <button type="button" aria-pressed={fullscreen} onClick={toggleFullscreen}>
                  {fullscreen ? 'Exit full screen' : 'Full screen'}
                </button>
              ) : null}
            </div>
          </div>
          <Suspense fallback={<div className="graph-canvas loading">Loading 3D view…</div>}>
            <Twin3D
              ref={twin}
              layers={layers}
              perspective={perspective}
              exploded={exploded}
              selectedId={selectedId}
              onSelect={select}
              onHover={setHovered}
              reducedMotion={reducedMotion}
              quality={quality}
            />
          </Suspense>
          {perspective === 'hardware' ? <p className="twin-note">Conceptual layout, not the physical board</p> : null}
          <ul className="graph-legend">
            {(['healthy', 'info', 'review', 'error', 'none'] as const).map((tone) => (
              <li key={tone}>
                <span className="swatch" style={{ background: TONE_COLOR[tone] }} />
                {TONE_TEXT[tone]}
              </li>
            ))}
            <li>
              <span className="swatch outline" />
              Not collected
            </li>
          </ul>
        </section>
      ) : null}
      {show3d ? <MeasureRow run={() => twin.current?.measure() ?? Promise.resolve(null)} /> : null}

      {!notWindows && (anyData || !loading) ? (
        <section className="panel">
          <h3>{show3d ? 'Layers (same data as the 3D view)' : 'Layers'}</h3>
          <table>
            <thead>
              <tr>
                <th>Layer</th>
                <th>Block</th>
                <th>Amount</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {[...layers].reverse().map((layer) =>
                layer.segments.length === 0 ? (
                  <tr key={layer.id}>
                    <td>{layer.label}</td>
                    <td colSpan={3} className="muted">
                      {STATE_TEXT[layer.state]}
                      {layer.note ? ` (${layer.note})` : ''}
                    </td>
                  </tr>
                ) : (
                  layer.segments.map((s, i) => (
                    <tr key={s.id}>
                      <td>
                        {i === 0 ? layer.label : ''}
                        {i === 0 && layer.state === 'failing' ? <div className="muted">{layer.note}</div> : null}
                      </td>
                      <td>
                        <span className="swatch" style={{ background: TONE_COLOR[s.tone] }} />
                        <button
                          type="button"
                          className="link-button"
                          aria-pressed={selectedId === s.id}
                          onClick={() => {
                            select(s);
                          }}
                        >
                          {s.label}
                        </button>
                      </td>
                      <td className="mono">
                        {s.count.toLocaleString()}
                        {s.unit ? ` ${s.unit}` : ''}
                      </td>
                      <td className="muted">
                        {s.detail} <a href={`#/${s.route}`}>Open {ROUTES.find((r) => r.id === s.route)?.label}</a>
                      </td>
                    </tr>
                  ))
                ),
              )}
            </tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}
