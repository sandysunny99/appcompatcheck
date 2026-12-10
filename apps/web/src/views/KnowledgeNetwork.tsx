import { lazy, Suspense, useDeferredValue, useMemo, useRef, useState } from 'react';
import type { GraphHandle } from '../components/Graph3D';
import { MeasureRow } from '../components/MeasureRow';
import { ErrorBox, Loading, PageHeader } from '../components/common';
import { NodePicker } from '../components/NodePicker';
import { useSource } from '../lib/context';
import { useInspector } from '../lib/inspector';
import {
  buildGraph,
  KIND_STYLE,
  RELATION_LABEL,
  relationsOf,
  shortestPath,
  webglAvailable,
  type GraphLayers,
  type GraphNode,
  type KnowledgeGraph,
  type NodeKind,
  type Relation,
} from '../lib/knowledgeGraph';
import { prefersReducedMotion, read3dPref, readQualityPref, write3dPref } from '../lib/prefs';
import { useAsync } from '../lib/useAsync';
import type { Snapshot } from '../types';

const Graph3D = lazy(() => import('../components/Graph3D'));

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
  const [quality] = useState(readQualityPref);
  const graphView = useRef<GraphHandle>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const [query, setQuery] = useState('');
  const [relation, setRelation] = useState<Relation | 'all'>('all');
  const [groupByKind, setGroupByKind] = useState(false);
  const [pathFrom, setPathFrom] = useState<GraphNode | null>(null);
  const [pathTo, setPathTo] = useState<GraphNode | null>(null);
  const q = useDeferredValue(query.trim().toLowerCase());

  const svc = windowsData(services.data);
  const drv = windowsData(drivers.data);
  const app = windowsData(apps.data);
  const graph: KnowledgeGraph = useMemo(
    () => buildGraph({ services: svc, kernelDrivers: drv, apps: app, compatibility: compat.data ?? null }, layers),
    [svc, drv, app, compat.data, layers],
  );
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);

  // A path only between nodes that are still in the graph (layers can remove them).
  const from = pathFrom && byId.has(pathFrom.id) ? pathFrom : null;
  const to = pathTo && byId.has(pathTo.id) ? pathTo : null;
  const path = useMemo(() => (from && to ? shortestPath(graph, from.id, to.id) : null), [graph, from, to]);
  const pathHighlight = useMemo(() => {
    if (!from || !to || !path || path.length === 0) return null;
    const nodes = new Set<string>([from.id]);
    const links = new Set<string>();
    for (const { link } of path) {
      nodes.add(link.source);
      nodes.add(link.target);
      links.add(`${link.source}|${link.target}|${link.relation}`);
    }
    return { nodes, links };
  }, [from, to, path]);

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
    write3dPref(on);
  };

  const rows = graph.links.filter((l) => {
    if (relation !== 'all' && l.relation !== relation) return false;
    if (!q) return true;
    const s = byId.get(l.source)?.label ?? l.source;
    const t = byId.get(l.target)?.label ?? l.target;
    return `${s} ${t} ${l.evidence}`.toLowerCase().includes(q);
  });
  const kindsShown = new Set<NodeKind>(graph.nodes.map((n) => n.kind));
  const relationsShown = new Set<Relation>(graph.links.map((l) => l.relation));
  const nodeLabel = (id: string) => byId.get(id)?.label ?? id;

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
        <label>
          <input
            type="checkbox"
            checked={groupByKind}
            onChange={(e) => {
              setGroupByKind(e.target.checked);
            }}
          />{' '}
          Group by type
        </label>
        <span className="muted">
          {graph.nodes.length} nodes, {graph.links.length} relations
        </span>
      </fieldset>
      {graph.links.length > 0 ? (
        <section className="panel network-tools">
          <div>
            <h3>Find a node</h3>
            <NodePicker
              graph={graph}
              label="Find a node by name"
              value={selectedId ? (byId.get(selectedId) ?? null) : null}
              onChange={(n) => {
                if (n) select(n.id);
              }}
            />
          </div>
          <div>
            <h3>Path between two nodes</h3>
            <div className="path-pickers">
              <NodePicker graph={graph} label="From" value={from} onChange={setPathFrom} />
              <NodePicker graph={graph} label="To" value={to} onChange={setPathTo} />
            </div>
            {from && to ? (
              path === null ? (
                <p className="muted">
                  No chain of recorded relations connects {from.label} and {to.label} in the selected layers.
                </p>
              ) : path.length === 0 ? (
                <p className="muted">Both ends are the same node.</p>
              ) : (
                <ol className="path-steps" aria-label="Path">
                  {path.map(({ link, forward }, i) => (
                    <li key={`${link.source}|${link.target}|${String(i)}`}>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => {
                          select(link.source);
                        }}
                      >
                        {nodeLabel(link.source)}
                      </button>{' '}
                      <span className="muted">{RELATION_LABEL[link.relation]}</span>{' '}
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => {
                          select(link.target);
                        }}
                      >
                        {nodeLabel(link.target)}
                      </button>
                      {forward ? null : <span className="muted"> (followed backwards)</span>}
                      <div className="muted path-evidence">{link.evidence}</div>
                    </li>
                  ))}
                </ol>
              )
            ) : (
              <p className="muted">
                Pick two nodes to see the shortest chain of recorded relations between them, in either direction. A path
                shows that recorded relations connect them, not that one affects the other.
              </p>
            )}
          </div>
        </section>
      ) : null}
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
              ref={graphView}
              quality={quality}
              graph={graph}
              selectedId={selectedId}
              onSelect={select}
              onHover={setHovered}
              reducedMotion={reducedMotion}
              groupByKind={groupByKind}
              path={pathHighlight}
            />
          </Suspense>
          <div className="graph-caption" aria-live="polite">
            {hovered
              ? `${KIND_STYLE[hovered.kind].label}: ${hovered.label} (${String(hovered.degree)} relation${hovered.degree === 1 ? '' : 's'})`
              : pathHighlight
                ? `Path of ${String(path?.length ?? 0)} relation${path?.length === 1 ? '' : 's'} highlighted. Clear From or To to see everything.`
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
      {show3d ? <MeasureRow run={() => graphView.current?.measure() ?? Promise.resolve(null)} /> : null}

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
            <select
              aria-label="Relation type"
              value={relation}
              onChange={(e) => {
                setRelation(e.target.value as Relation | 'all');
              }}
            >
              <option value="all">All relations</option>
              {(Object.keys(RELATION_LABEL) as Relation[])
                .filter((r) => relationsShown.has(r))
                .map((r) => (
                  <option key={r} value={r}>
                    {RELATION_LABEL[r]}
                  </option>
                ))}
            </select>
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
