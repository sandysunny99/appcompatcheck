import { useEffect, useMemo, useRef, useState } from 'react';
import { forceX, forceY, forceZ } from 'd3-force-3d';
import ForceGraph3D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-3d';
import { KIND_STYLE, SELECTED_COLOR, type GraphLink, type GraphNode, type KnowledgeGraph } from '../lib/knowledgeGraph';

const CENTRE_PULL = 0.06;
const EMPTY = { nodes: [], links: [] };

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
  height = 560,
}: {
  graph: KnowledgeGraph;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (node: GraphNode | null) => void;
  reducedMotion: boolean;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fg = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined);
  const [width, setWidth] = useState(0);
  const fitted = useRef(false);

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

  // The engine writes positions into the objects it is given, so it gets copies.
  const data = useMemo(() => {
    return {
      nodes: graph.nodes.map((n) => ({ ...n })),
      links: graph.links.map((l) => ({ ...l })),
    };
  }, [graph]);

  useEffect(() => {
    fitted.current = false;
  }, [data]);

  // A weak pull towards the centre keeps small unconnected groups near the main
  // one. Without it they drift far out and the first view frames mostly empty
  // space. The forces must be in place before the data arrives, because under
  // reduced motion the whole layout runs at once when the data is set.
  const mounted = width > 0;
  const [forcesReady, setForcesReady] = useState(false);
  useEffect(() => {
    const graphApi = fg.current;
    if (!mounted || !graphApi) return;
    graphApi.d3Force('x', forceX(0).strength(CENTRE_PULL));
    graphApi.d3Force('y', forceY(0).strength(CENTRE_PULL));
    graphApi.d3Force('z', forceZ(0).strength(CENTRE_PULL));
    // The engine is an external system configured through its ref; this hands it the data afterwards.
    setForcesReady(true);
  }, [mounted]);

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

  return (
    <div ref={box} className="graph-canvas" style={{ height }}>
      {width > 0 ? (
        <ForceGraph3D<GraphNode, GraphLink>
          ref={fg}
          graphData={forcesReady ? data : EMPTY}
          width={width}
          height={height}
          backgroundColor="#0d0f11"
          showNavInfo={false}
          nodeId="id"
          nodeLabel={() => ''}
          nodeVal={(n) => 1 + Math.min(n.degree, 20) / 2}
          nodeRelSize={4}
          nodeOpacity={0.95}
          nodeResolution={12}
          nodeColor={(n) => {
            if (n.id === selectedId) return SELECTED_COLOR;
            if (selectedId && !neighbours.has(n.id)) return '#2d3339';
            return KIND_STYLE[n.kind].color;
          }}
          linkColor={(l) => (touchesSelected(l) ? SELECTED_COLOR : '#3a4148')}
          linkWidth={(l) => (touchesSelected(l) ? 1.2 : 0)}
          linkOpacity={0.6}
          linkDirectionalArrowLength={3}
          linkDirectionalArrowRelPos={1}
          // Reduced motion: lay the graph out before the first frame and keep it still.
          warmupTicks={reducedMotion ? 300 : 0}
          cooldownTicks={reducedMotion ? 0 : 200}
          onEngineStop={() => {
            // The first stop can come from the empty placeholder data; fit only real data.
            if (fitted.current || !forcesReady || data.nodes.length === 0) return;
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
