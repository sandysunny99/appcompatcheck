/** Routes, grouped as in the sidebar. The command palette searches the same list. */
export const NAV = [
  {
    group: 'Overview',
    items: [
      ['command-center', 'Command Center'],
      ['overview', 'Live system'],
      ['twin', 'Endpoint twin'],
    ],
  },
  {
    group: 'Endpoint',
    items: [
      ['apps', 'Applications'],
      ['processes', 'Processes'],
      ['services', 'Services'],
      ['drivers', 'Drivers'],
      ['kernel-drivers', 'Kernel drivers'],
    ],
  },
  {
    group: 'Investigate',
    items: [
      ['incidents', 'Incidents'],
      ['changes', 'Recent changes'],
      ['compatibility', 'Compatibility'],
      ['preupdate', 'Pre-update check'],
      ['network', 'Knowledge network'],
    ],
  },
  {
    group: 'System',
    items: [
      ['diagnostics', 'Collector diagnostics'],
      ['performance', 'Performance'],
      ['settings', 'Privacy & settings'],
    ],
  },
] as const;

export type Route = (typeof NAV)[number]['items'][number][0];

export const DEFAULT_ROUTE: Route = 'command-center';

export const ROUTES: readonly { id: Route; label: string; group: string }[] = NAV.flatMap((g) =>
  g.items.map(([id, label]) => ({ id, label, group: g.group })),
);

const ROUTE_IDS = new Set<string>(ROUTES.map((r) => r.id));

export function routeFromHash(hash: string): Route {
  const id = hash.replace(/^#\/?/, '');
  return (ROUTE_IDS.has(id) ? id : DEFAULT_ROUTE) as Route;
}

/** Case-insensitive match on the label or group; every typed word must appear. */
export function filterRoutes(query: string): typeof ROUTES {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ROUTES;
  return ROUTES.filter((r) => {
    const hay = `${r.label} ${r.group}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
