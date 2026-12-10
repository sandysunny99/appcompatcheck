# 3D visualization architecture

The dashboard has two 3D views. Both show only stored Windows data, and both
have a table with the same data under the canvas:

- **Endpoint twin** (Overview group): this computer as stacked layers, or as a
  conceptual hardware board.
- **Knowledge network** (Investigate group): relations the collector recorded.

## Endpoint twin

`apps/web/src/lib/twin.ts` (`buildTwin`) turns the latest snapshots into five
layers, from the bottom up:

| Layer | Blocks | Source |
| --- | --- | --- |
| Hardware | Processor (logical cores), memory (GiB), each disk (GiB, review at 90% used or more), each graphics adapter | `system_profile` |
| Windows | Edition and build; incidents in the last 7 days (shown only once the event log has been collected) | `system_profile`, `events` |
| Drivers | Devices with a driver, devices without one (review), kernel drivers, known-issue matches | `drivers`, `kernel_drivers`, compatibility |
| Services | Running, stopped, starting, stopping or paused; known-issue matches | `services`, compatibility |
| Applications | Installed for all users, for this user, Store packages; known-issue matches | `installed_apps`, compatibility |

- **Sizes:** a block's width follows the square root of its amount, so a
  group of 300 does not hide a group of 3. The table shows the exact amount
  and its unit.
- **States:** a layer with no Windows snapshot is drawn as an empty outline
  ("Not collected"). A layer whose latest collection failed has a red outline,
  and the table gives the reason. Nothing is estimated to fill a gap.
- **Platform:** when the collector runs on Linux or macOS, the page says so and
  draws nothing.
- **Geometry:** `planTwinScene(layers, perspective)` in `lib/twin.ts` turns
  the layers into boxes, outlines and label anchors without touching three.js,
  so it is unit-tested. `components/Twin3D.tsx` only draws what it returns.
- **Two views:**
  - *Software stack:* the five layers above.
  - *Hardware:* the hardware layer's parts on a board: processor in the
    middle, memory beside it (length follows the square root of the measured
    GiB), graphics adapters at the back, disks at the front. The board wraps
    the parts. **This is a conceptual layout.** The page says so on the canvas
    ("Conceptual layout, not the physical board"). Positions and shapes do not
    describe the real board, and no temperature, fan speed or health value is
    shown, because the collector does not read any. If hardware was not
    collected, the board shows an empty outline, never invented parts.
- **Controls** (a toolbar above the canvas, all keyboard reachable):
  | Control | What it does |
  | --- | --- |
  | Software stack / Hardware | Switches the view; the scene is rebuilt and the camera returns to that view's starting angle |
  | Explode / Collapse | Pulls the layers apart (stack) or lifts the parts off the board (hardware), and refits the camera to the end state |
  | Fit | Frames the whole model from the current angle |
  | Reset | Collapses, clears the selection and returns to the starting angle |
  | Full screen | Puts the 3D panel in full screen (browser Fullscreen API); Esc leaves it |
  | Drag, right-drag, scroll | Rotate, pan, zoom (`OrbitControls`) |
  | Click a block, or its name in the table | Focus: the camera moves towards the block, other blocks fade to 20% opacity, and the inspector opens with the layer, amount, detail, collector sources and evidence page |
- **Rendering:** three.js directly with `OrbitControls`. It renders only when
  something changes (drag, zoom, hover, selection, resize, or a short
  animation). There is no permanent animation loop, so the page uses no GPU
  time while idle. Camera moves and the exploded view run frame by frame for
  a fixed time and stop; a drag interrupts a camera move. Under reduced motion,
  or while the tab is hidden, they jump straight to the end. Timings are in
  [MOTION_STORYBOARD.md](MOTION_STORYBOARD.md). Names are React text placed
  over the canvas.

## Knowledge network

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

## Exploring the network

Search, paths, grouping and the relation filter are described in
[KNOWLEDGE_GRAPH.md](KNOWLEDGE_GRAPH.md). In the 3D view:

- **Focus:** selecting a node (on the canvas, in the table, in the inspector or
  with *Find a node*) moves the camera to about 200 units from it in 650 ms,
  or at once under reduced motion. Its neighbours keep their colour and the
  rest dim.
- **Path:** when a path is picked, only its nodes keep their colour and its
  relations are drawn in accent orange. Clearing *From* or *To* shows
  everything again.
- **Group by type:** each kind of node is pulled towards its own fixed point
  on a circle (strength 0.12) instead of the centre. The layout starts again
  from fresh copies, so the same data always ends in the same place; under
  reduced motion it is computed before the first frame, as on first load.

## Rendering

- **Library:** `react-force-graph-3d` 1.29.3 (MIT), which uses
  `3d-force-graph`, `three` 0.187 and `d3-force-3d`. See
  [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
- **Lazy loading:** `Graph3D.tsx` and `Twin3D.tsx` are loaded with
  `React.lazy` only when their page opens with 3D on. Sizes from
  `npm run build` on 2026-12-10:

  | Chunk | Size | Gzipped | Loaded by |
  | --- | --- | --- | --- |
  | `three` (three.js core and orbit controls) | 608 kB | 149 kB | both 3D views |
  | `Graph3D` (force-graph stack, including the WebGPU build it imports) | 927 kB | 265 kB | Knowledge network |
  | `Twin3D` | 6 kB | 3 kB | Endpoint twin |
  | `index` (the shell and every other page) | 290 kB | 88 kB | always |

  `vite.config.ts` puts three.js core in its own chunk and sets the size
  warning to 1,000 kB for these two chunks. Splitting the force-graph stack
  into smaller chunks broke its class order at run time, so it is one
  chunk.
- **Layout:** a weak pull towards the centre (`forceX/Y/Z`, strength 0.06,
  from `d3-force-3d`) keeps small unconnected groups near the main one, so the
  first view is not mostly empty space. The forces are set before the data is
  handed over, because under reduced motion the whole layout runs at once.
- **First view:** the camera fits all nodes once the layout stops, two frames
  later, after the node objects have taken their positions.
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

- Vitest: `twin.test.ts` checks the layers, units, that data from another
  platform is never used, failing layers, incidents only after the event log
  was collected, and block widths. `planTwinScene` tests check one block per
  measured segment and outlines for empty layers; that the hardware board
  holds only hardware parts, inside the board and without overlaps (with six
  disks and two adapters); and an outline, not parts, when hardware was not
  collected. `App.test.tsx` checks the twin's
  non-Windows message and its table fallback.
- Vitest: `knowledgeGraph.test.ts` checks that edges come only from recorded
  data, that unknown dependencies become declared nodes, that layers apply,
  and that findings become edges. `App.test.tsx` checks the table fallback
  and that non-Windows inventory is left out.
- On 2026-12-10 both views were rendered in headless Chromium (SwiftShader
  WebGL) with synthetic fixtures that lived only in a scratch script, never in
  the repository. The Knowledge network had 40 services and 25 drivers, and
  its default, selected and reduced-motion states all rendered. The Endpoint
  twin had five layers, and its default and selected states rendered. Neither
  logged a console error.
- On 2026-12-10 the upgraded twin was rendered the same way (synthetic
  fixture in a scratch script): stack, block focus, exploded, hardware,
  hardware exploded and full screen, with and without reduced motion. No
  console errors. Under reduced motion the focus view was in place 50 ms
  after the click.
- **Measured on the owner's laptop** (2026-12-10, Balanced quality, Intel
  integrated graphics): the twin runs at 61 frames/s and the network at
  24 frames/s with 664 nodes (docs/PERFORMANCE.md). GPU and CPU load are not
  measured, because the browser does not report them.
