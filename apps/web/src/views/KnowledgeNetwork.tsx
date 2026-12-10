import { lazy, Suspense, useDeferredValue, useMemo, useState } from 'react';
import { ErrorBox, Loading, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { useInspector } from '../lib/inspector';
import {
  buildGraph,
  KIND_STYLE,
  RELATION_LABEL,
  relationsOf,
  webglAvailable,
  type GraphLayers,
  type GraphNode,
  type KnowledgeGraph,
  type NodeKind,
} from '../lib/knowledgeGraph';
import { useAsync } from '../lib/useAsync';
import type { Snapshot } from '../types';

const Graph3D = lazy(() => import('../components/Graph3D'));

export const PREF_3D_KEY = 'atlas.3d';

function read3dPref(): boolean {
  try {
    return localStorage.getItem(PREF_3D_KEY) !== 'off';
  } catch {
    return true;
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Only Windows snapshots feed the graph: a dev machine's data is never shown as the endpoint's. */
function windowsData<T>(snap: Snapshot<T> | undefined): T | null {
  return snap?.provenance?.platform === 'win32' ? snap.data : null;
}

const LAYERS: [keyof GraphLayers, string][] = [
  ['services', 'Service dependencies'],
  ['drivers', 'Kernel driver companies'],
  ['apps', 'Application publishers'],
  ['findings', 'Known-issue matches'],
];

const MAX_RELATIONS_IN_INSPECTOR = 40;

export function KnowledgeNetwork() {
  const source = useSource();
  const inspector = useInspector();
  const services = useAsync(() => source.services(), [source]);
  const drivers = useAsync(() => source.kernelDrivers(), [source]);
  const apps = useAsync(() => source.apps(), [source]);
  const compat = useAsync(() => source.compatibility(), [source]);

  const [layers, setLayers] = useState<GraphLayers>({ services: true, drivers: true, apps: false, findings: true });
  const [want3d, setWant3d] = useState(read3dPref);
  const [webgl] = useState(webglAvailable);
  const [reducedMotion] = useState(prefersReducedMotion);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());

  const svc = windowsData(services.data);
  const drv = windowsData(drivers.data);
  const app = windowsData(apps.data);
  const graph: KnowledgeGraph = useMemo(
    () => buildGraph({ services: svc, kernelDrivers: drv, apps: app, compatibility: compat.data ?? null }, layers),
    [svc, drv, app, compat.data, layers],
  );
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);

  const loading = services.loading || drivers.loading || apps.loading || compat.loading;
  const notWindows = [
    [services.data, 'services'],
    [drivers.data, 'kernel drivers'],
    [apps.data, 'applications'],
  ]
    .filter(([s]) => s && (s as Snapshot<unknown>).provenance?.platform !== 'win32')
    .map(([, name]) => name as string);
  const show3d = want3d && webgl && graph.links.length > 0;

  const select = (id: string | null) => {
    setSelectedId(id);
    const node = id ? byId.get(id) : undefined;
    if (!node) {
      inspector.close();
      return;
    }
    const rels = relationsOf(graph, node.id);
    const lines = rels
      .slice(0, MAX_RELATIONS_IN_INSPECTOR)
      .map(({ direction, link, other }) =>
        direction === 'out'
          ? `${RELATION_LABEL[link.relation]} ${other?.label ?? link.target} [${link.evidence}]`
          : `${other?.label ?? link.source} ${RELATION_LABEL[link.relation]} this [${link.evidence}]`,
      );
    if (rels.length > lines.length) lines.push(`and ${String(rels.length - lines.length)} more`);
    inspector.show({
      id: node.id,
      kind: 'Graph node',
      title: node.label,
      fields: {
        type: KIND_STYLE[node.kind].label,
        links: node.degree,
        ...Object.fromEntries(lines.map((line, i) => [`relation_${String(i + 1)}`, line])),
      },
    });
  };

  const setPref = (on: boolean) => {
    setWant3d(on);
    try {
      localStorage.setItem(PREF_3D_KEY, on ? 'on' : 'off');
    } catch {
      // Storage can be unavailable; the choice then lasts for this page only.
    }
  };

  const rows = graph.links.filter((l) => {
    if (!q) return true;
    const s = byId.get(l.source)?.label ?? l.source;
    const t = byId.get(l.target)?.label ?? l.target;
    return `${s} ${t} ${l.evidence}`.toLowerCase().includes(q);
  });
  const kindsShown = new Set<NodeKind>(graph.nodes.map((n) => n.kind));

  return (
    <>
      <PageHeader
        title="Knowledge network"
        subtitle="Relations the collector recorded on this computer: service dependencies, driver companies, application publishers and known-issue matches. Nothing is inferred from names."
        actions={
          <label className="toggle">
            <input
              type="checkbox"
              checked={want3d}
              onChange={(e) => {
                setPref(e.target.checked);
              }}
            />{' '}
            3D view
          </label>
        }
      />
      <ErrorBox error={services.error ?? drivers.error ?? apps.error ?? compat.error} />
      <Loading show={loading && graph.links.length === 0} />
      <fieldset className="filters layers">
        <legend className="muted">Layers</legend>
        {LAYERS.map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={layers[key]}
              onChange={(e) => {
                setLayers((old) => ({ ...old, [key]: e.target.checked }));
              }}
            />{' '}
            {label}
          </label>
        ))}
        <span className="muted">
          {graph.nodes.length} nodes, {graph.links.length} relations
        </span>
      </fieldset>
      {notWindows.length > 0 ? (
        <p className="muted">
          No Windows inventory for {notWindows.join(', ')}: this collector is not running on Windows, so those sources
          are left out.
        </p>
      ) : null}
      {!loading && graph.links.length === 0 ? (
        <section className="panel">
          <h3>No relations to show</h3>
          <p className="muted">
            Nothing in the selected layers has a recorded relation yet. Service dependencies and driver companies come
            from the Windows collector; on other systems they are not collected.
          </p>
        </section>
      ) : null}
      {want3d && !webgl ? (
        <p className="muted">WebGL is not available in this browser, so the relations are shown as a table.</p>
      ) : null}

      {show3d ? (
        <section className="graph-panel" aria-label="3D knowledge network">
          <Suspense fallback={<div className="graph-canvas loading">Loading 3D view…</div>}>
            <Graph3D
              graph={graph}
              selectedId={selectedId}
              onSelect={select}
              onHover={setHovered}
              reducedMotion={reducedMotion}
            />
          </Suspense>
          <div className="graph-caption" aria-live="polite">
            {hovered
              ? `${KIND_STYLE[hovered.kind].label}: ${hovered.label} (${String(hovered.degree)} relation${hovered.degree === 1 ? '' : 's'})`
              : 'Drag to rotate, scroll to zoom, select a node to see its evidence.'}
          </div>
          <ul className="graph-legend">
            {Object.entries(KIND_STYLE)
              .filter(([kind]) => kindsShown.has(kind as NodeKind))
              .map(([kind, style]) => (
                <li key={kind}>
                  <span className="swatch" style={{ background: style.color }} />
                  {style.label}
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      {graph.links.length > 0 ? (
        <section className="panel">
          <h3>{show3d ? 'Relations (same data as the 3D view)' : 'Relations'}</h3>
          <div className="filters">
            <input
              type="search"
              placeholder="Filter by name or evidence"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              aria-label="Filter relations"
            />
            <span className="muted">
              {rows.length} of {graph.links.length}
            </span>
          </div>
          <table>
            <thead>
              <tr>
                <th>From</th>
                <th>Relation</th>
                <th>To</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 500).map((l, i) => (
                <tr key={`${l.source}|${l.target}|${String(i)}`}>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        select(l.source);
                      }}
                    >
                      {byId.get(l.source)?.label ?? l.source}
                    </button>
                  </td>
                  <td className="muted">{RELATION_LABEL[l.relation]}</td>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        select(l.target);
                      }}
                    >
                      {byId.get(l.target)?.label ?? l.target}
                    </button>
                  </td>
                  <td className="muted">{l.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 500 ? (
            <p className="muted">Showing the first 500. Use the filter to narrow the list.</p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
