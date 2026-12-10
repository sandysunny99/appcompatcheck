# Knowledge graph

The Knowledge network page (`apps/web/src/views/KnowledgeNetwork.tsx`) shows
relations the collector recorded on this computer. The model is in
`apps/web/src/lib/knowledgeGraph.ts`; the 3D view is described in
[3D_VISUALIZATION_ARCHITECTURE.md](3D_VISUALIZATION_ARCHITECTURE.md).

## Model

| Node kind | Comes from |
| --- | --- |
| Service | `services` snapshot (Windows only) |
| Kernel driver | `kernel_drivers` snapshot |
| Declared dependency | A `DependOnService` name that is not in the inventory |
| Driver company | `CompanyName` of a driver file |
| Application | `installed_apps` snapshot |
| Publisher | Publisher of an application |
| Known-issue rule | A compatibility finding's rule |

| Relation | Direction | Evidence on every link |
| --- | --- | --- |
| depends on | service → service, kernel driver or declared name | `DependOnService of <service> (registry)` |
| made by | kernel driver → company | `CompanyName in <file> version resource` |
| published by | application → publisher | `Publisher of <app> (<source>)` |
| matches known issue | item → rule | `Rule <id>, <reference URL>` |

A node exists only when at least one relation touches it. Nothing is joined by
similar names: a dependency resolves to a service or driver only by exact name,
ignoring case, as Windows does.

## Grouping without invented edges

The brief asks for domain roots and sub-roots. Adding a "Services" root node
with an edge to every service would put relations in the graph that the
collector never recorded, and every path search would run through it. Instead,
**Group by type** is a layout option: each kind is pulled towards its own
fixed point (`kindAnchor`), so services, drivers, companies and rules form
separate groups. It adds no node and no relation, and the relations table is
unchanged.

## Find a node

`searchNodes(graph, query)` matches the name or id, case-insensitively. Names
that start with the query come first, then the most connected nodes. Picking
a result selects the node: the inspector opens with its relations and
evidence, and the 3D camera moves to it. Only nodes in the selected layers can
be found; an item with no recorded relation is not a node.

## Path between two nodes

`shortestPath(graph, from, to)` is a breadth-first search over recorded
relations, following them in either direction. The page lists each step with
its relation and evidence, and marks steps that were followed backwards.

What a path means: recorded relations connect the two items. It does **not**
show that one affects the other. For example, two services that both name
the same missing dependency are connected through that declared node. "No
chain of recorded relations connects them" means only that the selected layers
hold no such chain.

## Relation filter

The relations table can be narrowed to one relation type (only types present
in the current graph are offered) and by text in names or evidence. The layer
checkboxes decide what is in the graph; the table filter only narrows the
table.

## Tests

- `knowledgeGraph.test.ts`: recorded edges only, declared nodes, layers,
  findings, search ranking, paths in both directions with evidence on every
  step, no path between unconnected nodes, fixed group anchors.
- `App.test.tsx`: picking *From* and *To* lists a two-step path with its
  evidence; an item with no relation cannot be picked; the relation filter
  narrows the table.
