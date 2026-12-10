# Design system

The dashboard (`apps/web`) uses one dark theme built from the tokens in
`apps/web/src/styles.css`. New styles use the semantic names below. The old
names (`--panel`, `--muted`, `--teal` and others) remain as aliases until
every view has moved over.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | #0D0F11 | Page background, top bar |
| `--surface` | #14171A | Cards, tables, status bar |
| `--raised` | #1C2024 | Table headers, inputs, command palette |
| `--line` | #2D3339 | Borders and dividers |
| `--text` | #E8EAED | Primary text |
| `--text-2` | #A0A7AF | Secondary text, labels |
| `--text-3` | #7E8791 | Tertiary text: breadcrumbs, group names |
| `--accent` | #E69B65 | Links, selection, focus ring, the one highlight per view |
| `--healthy` | #78AD9C | Healthy state, CPU line |
| `--info` | #82A5C9 | Information, memory line |
| `--review` | #D2AE73 | Needs attention, notices |
| `--error` | #CF8585 | Failure, critical |

Contrast, measured with the WCAG 2 formula (lowest of `--bg`, `--surface`
and `--raised`): `--text` 13.6:1, `--text-2` 6.7:1, `--text-3` 4.5:1,
`--accent` 7.2:1, `--healthy` 6.4:1, `--info` 6.4:1, `--review` 7.8:1,
`--error` 5.7:1. Every text colour meets AA for normal text.

State is never shown by colour alone. A state dot always comes with a word
("All sources collecting", "2 critical").

No space themes, planets, globes or particle effects.

## Type

IBM Plex Sans and IBM Plex Mono when they are installed, otherwise Segoe UI
Variable / Segoe UI and Cascadia Mono. The dashboard makes no font requests.
Base size 13.5 px, line height 1.5. Numbers in stats and tables use tabular
figures.

## Motion

| Token | Value | Use |
| --- | --- | --- |
| `--dur-hover` | 120 ms | Hover colour and border |
| `--dur-select` | 180 ms | Selection |
| `--dur-panel` | 240 ms | Panels and the command palette |

With `prefers-reduced-motion: reduce` every duration is 0 ms. The 3D views
use 600 to 650 ms for camera moves and 600 ms for the twin's exploded view,
and jump straight to the end under reduced motion. Each motion and its range
is listed in [MOTION_STORYBOARD.md](MOTION_STORYBOARD.md).

## Shell

- **Sidebar:** pages grouped as Overview, Endpoint, Investigate and System, from `src/lib/nav.ts`.
- **Top bar:** a breadcrumb (group / page) and the command palette button.
- **Command palette:** Ctrl+K or Cmd+K. Type to filter pages (every word must match), move with the arrow keys, open a page with Enter, close with Escape. It is an ARIA combobox with a listbox.
- **Status bar:** shows collector running or stopped, how many sources are healthy (sources that Windows only collects are counted apart on other platforms), the age of the last sample, the platform and the version. It refreshes every 30 s.
- **Focus:** every interactive element has a visible 2 px accent ring.

## Charts

The Live system page has history charts for CPU, memory, disk and network, drawn with uPlot (MIT, about 23 kB gzipped). They are loaded only when the page opens.

- **Data:** the gateway averages every stored sample into up to 300 time buckets (`/api/metrics/history`), and keeps the bucket maximum for CPU and memory, shown dashed. A sample-sized page is never treated as the whole period.
- **Gaps:** buckets with no samples break the line. They are not drawn as zero.
- **Colour:** CPU uses `--healthy`, memory and disk read use `--info`, and writes or sent traffic use `--accent`.
- **Accessibility:** each chart has a text alternative with the lowest, mean and highest value for the period.

## Inspector

The inspector shows every field the collector stored for one row. Rows on Applications, Processes, Services, Drivers and Kernel drivers open it.

- **Open:** click a row, or focus it with Tab and press Enter or Space. The selected row gets the accent bar.
- **Resize:** drag the panel's left edge, or focus the edge and use the Left and Right arrow keys (16 px a step, from 280 to 720 px). The edge is an ARIA separator, and the width is kept in local storage.
- **Close:** press Escape or the close button. The panel also closes when you change page.
- **Values:** values that were not reported show as —. `*_at` fields are shown in local time, and `*_bytes` fields in readable units with the exact byte count.
- **Narrow windows:** the panel overlays the page instead of squeezing it.

## Endpoint twin

The computer as five stacked layers (software stack) or as a conceptual hardware board, coloured with the status tokens: healthy, info (inventory), review, error, and `--line` for inactive. An empty outline means the layer was not collected. The focused block is accent orange and the rest fade to 20% opacity. A bar above the canvas holds the caption on the left and the controls on the right (view switch as a segmented control, Explode, Fit, Reset, Full screen); a pressed control has an accent border. The hardware view always shows "Conceptual layout, not the physical board" in the review colour. It renders only when the view changes. See [3D_VISUALIZATION_ARCHITECTURE.md](3D_VISUALIZATION_ARCHITECTURE.md).

## Knowledge network

A 3D view of recorded relations, with a relations table that holds the same data. Node colours use the status tokens, and the selected node is accent. It can be turned off, and it respects reduced motion. See [3D_VISUALIZATION_ARCHITECTURE.md](3D_VISUALIZATION_ARCHITECTURE.md).

## Command Center

The default page. It has five cards, and each one links to the page holding its evidence:

- Endpoint: OS, build, boot time.
- Collector: healthy sources and failing sources.
- Compatibility: the outcome, rules loaded and inventories assessed.
- Incidents: the last 7 days and the most frequent ones.
- Recent changes: added, removed and changed counts per inventory.

Every value comes from the gateway. When the collector runs on Linux or macOS, the page says so and shows no Windows values.
