# 3D visualization architecture

The dashboard has one 3D view so far: the **Knowledge network** page
(Investigate group). It shows relations the collector recorded, in 3D when the
browser has WebGL and as a table otherwise. The 3D Endpoint Twin from the 3.0
spec is not built yet.

## What the graph contains

`apps/web/src/lib/knowledgeGraph.ts` (`buildGraph`) builds nodes and links only
from stored inventory. Every link carries an evidence string that names its
source. Nothing is inferred from similar names.

| Layer | Link | Evidence |
| --- | --- | --- |
| Service dependencies | service depends on service or kernel driver | `DependOnService` value in the service's registry key |
| Kernel driver companies | driver made by company | `CompanyName` in the driver file's version resource |
| Application publishers (off by default) | app published by publisher | `Publisher` of the uninstall entry or AppX package |
| Known-issue matches | item matches rule | A compatibility finding, with the rule id and its reference URL |

Rules for the graph:

- A dependency resolves to a service or a kernel driver only by exact name,
  ignoring case, as Windows does. Otherwise it becomes a grey **declared**
  node (named in the registry but not in the inventory). The graph never
  guesses a target.
- Only snapshots whose provenance platform is `win32` are used. On a Linux or
  macOS dev machine, the page says which sources it left out, and it shows no
  graph.
- Applications use the gateway's default page of up to 1,000 apps.

## Rendering

- **Library:** `react-force-graph-3d` 1.29.3 (MIT), which uses
  `3d-force-graph`, `three` 0.187 and `d3-force-3d`. See
  [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
- **Lazy loading:** `components/Graph3D.tsx` is loaded with `React.lazy` only
  when the page opens with 3D on. It builds to a separate chunk of 1.53 MB
  (412 kB gzipped), measured with `npm run build` on 2026-12-10. The main
  bundle does not grow.
- **Copies:** the force engine writes positions into the objects it gets, so
  it receives copies. The graph model stays immutable.
- **Labels:** the canvas shows no HTML tooltips. The hovered node's name is
  shown as React text in a caption, so inventory strings are never
  interpreted as HTML.
- **Colour:** nodes use the status tokens from
  [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). The selected node is accent orange.
  Its neighbours keep their colour and other nodes dim. The legend lists only
  the kinds on screen.

## Turning it off and fallbacks

| Situation | What shows |
| --- | --- |
| "3D view" switched off (kept in local storage as `atlas.3d`) | Relations table only; three.js is not downloaded |
| No WebGL | A note and the relations table |
| No relations in the selected layers | "No relations to show", with the reason |
| `prefers-reduced-motion: reduce` | Layout runs for 300 ticks before the first frame, then the graph stays still. The camera jumps to fit instead of moving |

Without reduced motion, the camera moves in 600 ms to fit the graph, which is
inside the 500–800 ms camera range in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
Nothing animates on its own after the layout settles.

## Accessibility

The relations table is always on the page, under the 3D view. It is the
accessible version of the same data. Each end of a relation is a button that
opens the inspector for that node. The inspector lists the node's relations
with their evidence (up to 40, then a count). The 3D view is pointer-only
(drag, scroll, click), so keyboard users work from the table.

## Verification

- Vitest: `knowledgeGraph.test.ts` checks that edges come only from recorded
  data, that unknown dependencies become declared nodes, that layers apply,
  and that findings become edges. `App.test.tsx` checks the table fallback
  and that non-Windows inventory is left out.
- On 2026-12-10 the view was rendered in headless Chromium (SwiftShader WebGL)
  with a synthetic fixture of 40 services and 25 drivers. Default, selected
  and reduced-motion states all rendered with no console errors. The fixture
  lived only in a scratch script and is not in the repository.
- **Not measured:** frame rate and GPU or CPU load on real hardware. No FPS
  figure is claimed.
