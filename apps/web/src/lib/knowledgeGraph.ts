import type { CompatibilityReport, InstalledApp, KernelDriver, Service } from '../types';

export type NodeKind = 'service' | 'declared' | 'kernel_driver' | 'company' | 'app' | 'publisher' | 'rule';
export type Relation = 'depends_on' | 'made_by' | 'published_by' | 'matches_rule';

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** Number of links, filled in by buildGraph. */
  degree: number;
}

export interface GraphLink {
  source: string;
  target: string;
  relation: Relation;
  /** Where the relation comes from, shown with it. Every link has one. */
  evidence: string;
}

export interface KnowledgeGraph {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface GraphInputs {
  services?: readonly Service[] | null;
  kernelDrivers?: readonly KernelDriver[] | null;
  apps?: readonly InstalledApp[] | null;
  compatibility?: CompatibilityReport | null;
}

export interface GraphLayers {
  services: boolean;
  drivers: boolean;
  apps: boolean;
  findings: boolean;
}

export const RELATION_LABEL: Record<Relation, string> = {
  depends_on: 'depends on',
  made_by: 'made by',
  published_by: 'published by',
  matches_rule: 'matches known issue',
};

/** Node colours follow the design tokens in styles.css. WebGL needs literal colours. */
export const KIND_STYLE: Record<NodeKind, { label: string; color: string }> = {
  service: { label: 'Service', color: '#82a5c9' },
  kernel_driver: { label: 'Kernel driver', color: '#d2ae73' },
  declared: { label: 'Declared dependency (not in inventory)', color: '#7e8791' },
  company: { label: 'Driver company', color: '#a0a7af' },
  app: { label: 'Application', color: '#78ad9c' },
  publisher: { label: 'Publisher', color: '#a0a7af' },
  rule: { label: 'Known-issue rule', color: '#cf8585' },
};

export const SELECTED_COLOR = '#e69b65';

/** Relations of one node, in both directions, for the inspector. */
export function relationsOf(
  graph: KnowledgeGraph,
  id: string,
): { direction: 'out' | 'in'; link: GraphLink; other: GraphNode | undefined }[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.links
    .filter((l) => l.source === id || l.target === id)
    .map((l) =>
      l.source === id
        ? { direction: 'out' as const, link: l, other: byId.get(l.target) }
        : { direction: 'in' as const, link: l, other: byId.get(l.source) },
    );
}

/** Build a graph only from relations the collector recorded. No edge is
 * inferred from name similarity; a service dependency that is not in the
 * inventory becomes a "declared" node rather than being guessed at. */
export function buildGraph(input: GraphInputs, layers: GraphLayers): KnowledgeGraph {
  const nodes = new Map<string, GraphNode>();
  const links: GraphLink[] = [];
  const add = (id: string, kind: NodeKind, label: string) => {
    if (!nodes.has(id)) nodes.set(id, { id, kind, label, degree: 0 });
    return id;
  };
  const link = (source: string, target: string, relation: Relation, evidence: string) => {
    links.push({ source, target, relation, evidence });
  };
  // Windows service and driver names are case-insensitive.
  const svcId = (name: string) => `svc:${name.toLowerCase()}`;
  const drvId = (name: string) => `drv:${name.toLowerCase()}`;

  const services = input.services ?? [];
  const drivers = input.kernelDrivers ?? [];
  const serviceNames = new Set(services.map((s) => s.name.toLowerCase()));
  const driverNames = new Set(drivers.map((d) => d.name.toLowerCase()));

  if (layers.services) {
    for (const s of services) {
      if (!s.depends_on?.length) continue;
      const from = add(svcId(s.name), 'service', s.display_name ?? s.name);
      for (const dep of s.depends_on) {
        const key = dep.toLowerCase();
        let to: string;
        if (serviceNames.has(key)) {
          const target = services.find((x) => x.name.toLowerCase() === key);
          to = add(svcId(dep), 'service', target?.display_name ?? dep);
        } else if (layers.drivers && driverNames.has(key)) {
          const target = drivers.find((x) => x.name.toLowerCase() === key);
          to = add(drvId(dep), 'kernel_driver', target?.display_name ?? dep);
        } else {
          to = add(`dep:${key}`, 'declared', dep);
        }
        link(from, to, 'depends_on', `DependOnService of ${s.name} (registry)`);
      }
    }
  }

  if (layers.drivers) {
    for (const d of drivers) {
      if (!d.company) continue;
      const from = add(drvId(d.name), 'kernel_driver', d.display_name ?? d.name);
      const to = add(`co:${d.company.toLowerCase()}`, 'company', d.company);
      link(from, to, 'made_by', `CompanyName in ${d.image ?? d.name} version resource`);
    }
  }

  if (layers.apps) {
    for (const a of input.apps ?? []) {
      const publisher = a.publisher_name ?? a.publisher;
      if (!publisher) continue;
      const from = add(`app:${a.id}`, 'app', a.name);
      const to = add(`pub:${publisher.toLowerCase()}`, 'publisher', publisher);
      link(from, to, 'published_by', `Publisher of ${a.name} (${a.source})`);
    }
  }

  if (layers.findings) {
    for (const f of input.compatibility?.findings ?? []) {
      const name = typeof f.item['name'] === 'string' ? f.item['name'] : null;
      if (!name) continue;
      const itemId =
        f.target === 'services'
          ? add(svcId(name), 'service', name)
          : f.target === 'kernel_drivers'
            ? add(drvId(name), 'kernel_driver', name)
            : add(`${f.target}:${name.toLowerCase()}`, f.target === 'installed_apps' ? 'app' : 'kernel_driver', name);
      const rule = add(`rule:${f.rule_id}`, 'rule', f.title);
      link(itemId, rule, 'matches_rule', `Rule ${f.rule_id}, ${f.reference}`);
    }
  }

  for (const l of links) {
    const s = nodes.get(l.source);
    const t = nodes.get(l.target);
    if (s) s.degree += 1;
    if (t) t.degree += 1;
  }
  return { nodes: [...nodes.values()], links };
}

/** WebGL is needed for the 3D view; without it the table is shown. */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Nodes whose name or id contains the query: names that start with it first,
 * then the most connected. */
export function searchNodes(graph: KnowledgeGraph, query: string, limit = 8): GraphNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return graph.nodes
    .filter((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(b.label.toLowerCase().startsWith(q)) - Number(a.label.toLowerCase().startsWith(q)) ||
        b.degree - a.degree ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

export interface PathStep {
  link: GraphLink;
  /** True when the step follows the relation from its source to its target. */
  forward: boolean;
}

/** Shortest chain of recorded relations between two nodes, following
 * relations in either direction. Null when they are not connected. Every
 * step is a relation in the graph, so every step has its evidence. */
export function shortestPath(graph: KnowledgeGraph, from: string, to: string): PathStep[] | null {
  if (from === to) return [];
  const adjacent = new Map<string, PathStep[]>();
  const push = (id: string, step: PathStep) => {
    const list = adjacent.get(id);
    if (list) list.push(step);
    else adjacent.set(id, [step]);
  };
  for (const link of graph.links) {
    push(link.source, { link, forward: true });
    push(link.target, { link, forward: false });
  }
  const previous = new Map<string, { node: string; step: PathStep }>();
  const seen = new Set([from]);
  let frontier = [from];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const node of frontier) {
      for (const step of adjacent.get(node) ?? []) {
        const other = step.forward ? step.link.target : step.link.source;
        if (seen.has(other)) continue;
        seen.add(other);
        previous.set(other, { node, step });
        if (other === to) {
          const path: PathStep[] = [];
          for (let at = to; at !== from; ) {
            const p = previous.get(at);
            if (!p) break;
            path.unshift(p.step);
            at = p.node;
          }
          return path;
        }
        next.push(other);
      }
    }
    frontier = next;
  }
  return null;
}

/** Where each kind of node gathers when the view is grouped by type: points on
 * a circle, in a fixed order, so the same data always lands in the same place.
 * This only moves nodes; it adds no node or relation. */
export function kindAnchor(kind: NodeKind, radius = 140): { x: number; y: number; z: number } {
  const order = Object.keys(KIND_STYLE) as NodeKind[];
  const angle = (order.indexOf(kind) / order.length) * Math.PI * 2;
  return { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius };
}
