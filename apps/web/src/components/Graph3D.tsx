import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { forceX, forceY, forceZ } from 'd3-force-3d';
import ForceGraph3D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-3d';
import {
  KIND_STYLE,
  kindAnchor,
  SELECTED_COLOR,
  type GraphLink,
  type GraphNode,
  type KnowledgeGraph,
} from '../lib/knowledgeGraph';
import { measureFrames, summarizeFrames, webglRenderer, type RenderMeasurement } from '../lib/perf';
import { pixelRatioFor, QUALITY, type Quality } from '../lib/prefs';

const CENTRE_PULL = 0.06;
/** Pull towards a kind's anchor when grouped by type: strong enough to form groups, weak enough to keep links readable. */
const GROUP_PULL = 0.12;
/** Camera moves (500–800 ms, docs/MOTION_STORYBOARD.md). */
const CAMERA_MS = 650;
const FOCUS_DISTANCE = 200;
const DIM = '#2d3339';

export const linkKey = (source: string, target: string, relation: string) => `${source}|${target}|${relation}`;

export interface GraphHandle {
  /** Turn the camera once around the network and time every frame. */
  measure: () => Promise<RenderMeasurement | null>;
}

type Node = NodeObject<GraphNode>;
type Link = LinkObject<GraphNode, GraphLink>;

// The engine replaces link ends with node objects at run time, whatever the types say.
const endId = (end: unknown): string => {
  const id: unknown = typeof end === 'object' && end !== null ? (end as { id?: unknown }).id : end;
  return typeof id === 'string' ? id : '';
};

/** WebGL view of the knowledge network. Loaded on demand (three.js is large).
 * Labels are drawn by React next to the canvas, never as HTML inside it. */
export default function Graph3D({
  graph,
  selectedId,
  onSelect,
  onHover,
  reducedMotion,
  groupByKind,
  path,
  quality,
  height = 560,
  ref,
}: {
  graph: KnowledgeGraph;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (node: GraphNode | null) => void;
  reducedMotion: boolean;
  /** Gather each kind of node around its own anchor (layout only; no nodes or relations are added). */
  groupByKind: boolean;
  /** A path to highlight: its node ids and link keys (see linkKey). */
  path: { nodes: ReadonlySet<string>; links: ReadonlySet<string> } | null;
  /** Fixed for the life of the view: antialiasing can only be chosen when the renderer is created. */
  quality: Quality;
  height?: number;
  ref?: Ref<GraphHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fg = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined);
  const [width, setWidth] = useState(0);
  const fitted = useRef(false);
  const settings = QUALITY[quality];
  const [rendererConfig] = useState(() => ({ antialias: settings.antialias }));

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (width > 0) fg.current?.renderer().setPixelRatio(pixelRatioFor(quality, window.devicePixelRatio));
  }, [width, quality]);

  useImperativeHandle(ref, () => ({
    measure: async () => {
      const api = fg.current;
      if (!api) return null;
      const camera = api.camera();
      const start = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
      const t = (api.controls() as { target?: { x: number; y: number; z: number } }).target ?? { x: 0, y: 0, z: 0 };
      const target = { x: t.x, y: t.y, z: t.z };
      const ox = start.x - target.x;
      const oz = start.z - target.z;
      const intervals = await measureFrames((k) => {
        const a = k * Math.PI * 2;
        const pos = {
          x: target.x + ox * Math.cos(a) + oz * Math.sin(a),
          y: start.y,
          z: target.z - ox * Math.sin(a) + oz * Math.cos(a),
        };
        fg.current?.cameraPosition(pos, target, 0);
      });
      fg.current?.cameraPosition(start, target, 0);
      const stats = intervals ? summarizeFrames(intervals) : null;
      const renderer = fg.current?.renderer();
      if (!stats || !renderer) return null;
      return {
        view: 'network' as const,
        at: new Date().toISOString(),
        quality,
        pixelRatio: renderer.getPixelRatio(),
        width,
        height,
        objects: graph.nodes.length,
        gpu: webglRenderer(renderer.getContext()),
        stats,
      };
    },
  }));

  // A weak pull towards the centre keeps small unconnected groups near the main
  // one. Without it they drift far out and the first view frames mostly empty
  // space. Grouped by type, each kind is pulled towards its own anchor instead.
  // The forces must be in place before the data arrives, because under
  // reduced motion the whole layout runs at once when the data is set, so the
  // data is handed over only once the forces for this layout are set.
  const mounted = width > 0;
  const [layoutFor, setLayoutFor] = useState<boolean | null>(null);
  useEffect(() => {
    const graphApi = fg.current;
    if (!mounted || !graphApi) return;
    const pull = groupByKind ? GROUP_PULL : CENTRE_PULL;
    graphApi.d3Force('x', forceX<Node>((n) => (groupByKind ? kindAnchor(n.kind).x : 0)).strength(pull));
    graphApi.d3Force('y', forceY<Node>(0).strength(pull));
    graphApi.d3Force('z', forceZ<Node>((n) => (groupByKind ? kindAnchor(n.kind).z : 0)).strength(pull));
    // The engine is an external system configured through its ref; this hands it the data afterwards.
    setLayoutFor(groupByKind);
  }, [mounted, groupByKind]);

  // The engine writes positions into the objects it is given, so it gets
  // copies. A new layout (grouping on or off) starts from fresh copies; the
  // same data and layout always give the same positions.
  const data = useMemo(() => {
    if (layoutFor === null) return { nodes: [], links: [] };
    return {
      nodes: graph.nodes.map((n) => ({ ...n })),
      links: graph.links.map((l) => ({ ...l })),
    };
  }, [graph, layoutFor]);

  useEffect(() => {
    fitted.current = false;
  }, [data]);

  // Focus: move the camera towards the selected node once it has a position.
  useEffect(() => {
    if (!selectedId) return;
    const node = data.nodes.find((n) => n.id === selectedId) as
      | (Node & { x?: number; y?: number; z?: number })
      | undefined;
    if (node?.x === undefined || node.y === undefined || node.z === undefined) return;
    const { x, y, z } = node;
    const ratio = 1 + FOCUS_DISTANCE / Math.max(Math.hypot(x, y, z), 1);
    fg.current?.cameraPosition(
      { x: x * ratio, y: y * ratio, z: z * ratio },
      { x, y, z },
      reducedMotion ? 0 : CAMERA_MS,
    );
  }, [selectedId, data, reducedMotion]);

  const neighbours = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    for (const l of graph.links) {
      if (l.source === selectedId) set.add(l.target);
      if (l.target === selectedId) set.add(l.source);
    }
    return set;
  }, [graph, selectedId]);

  const touchesSelected = (l: Link) =>
    selectedId !== null && (endId(l.source) === selectedId || endId(l.target) === selectedId);
  const onPath = (l: Link) => path?.links.has(linkKey(endId(l.source), endId(l.target), l.relation)) ?? false;
  const highlighted = (l: Link) => (path ? onPath(l) : touchesSelected(l));

  return (
    <div ref={box} className="graph-canvas" style={{ height }}>
      {width > 0 ? (
        <ForceGraph3D<GraphNode, GraphLink>
          ref={fg}
          graphData={data}
          width={width}
          height={height}
          backgroundColor="#0d0f11"
          showNavInfo={false}
          nodeId="id"
          nodeLabel={() => ''}
          nodeVal={(n) => 1 + Math.min(n.degree, 20) / 2}
          nodeRelSize={4}
          nodeOpacity={0.95}
          nodeResolution={settings.nodeResolution}
          rendererConfig={rendererConfig}
          nodeColor={(n) => {
            if (path)
              return path.nodes.has(n.id) ? (n.id === selectedId ? SELECTED_COLOR : KIND_STYLE[n.kind].color) : DIM;
            if (n.id === selectedId) return SELECTED_COLOR;
            if (selectedId && !neighbours.has(n.id)) return DIM;
            return KIND_STYLE[n.kind].color;
          }}
          linkColor={(l) => (highlighted(l) ? SELECTED_COLOR : '#3a4148')}
          linkWidth={(l) => (highlighted(l) ? 1.4 : 0)}
          linkOpacity={0.6}
          linkDirectionalArrowLength={settings.arrows ? 3 : 0}
          linkDirectionalArrowRelPos={1}
          // Reduced motion: lay the graph out before the first frame and keep it still.
          warmupTicks={reducedMotion ? 300 : 0}
          cooldownTicks={reducedMotion ? 0 : 200}
          onEngineStop={() => {
            // The first stop can come from the empty placeholder data; fit only real data.
            if (fitted.current || layoutFor === null || data.nodes.length === 0) return;
            fitted.current = true;
            // Node objects take their positions on the next frame; fitting earlier sees them all at the origin.
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                fg.current?.zoomToFit(reducedMotion ? 0 : 600, 40);
              });
            });
          }}
          onNodeClick={(n) => {
            onSelect(n.id);
          }}
          onNodeHover={(n) => {
            onHover(n ? { id: n.id, kind: n.kind, label: n.label, degree: n.degree } : null);
          }}
          onBackgroundClick={() => {
            onSelect(null);
          }}
        />
      ) : null}
    </div>
  );
}
