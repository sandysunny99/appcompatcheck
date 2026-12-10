# File and module inventory

First-party source at `main` `daa9a68` (2026-12-10). Line counts come from
`wc -l`. Generated files, lockfiles and build output are left out.

## How the parts connect

```mermaid
flowchart LR
  subgraph Windows endpoint
    REG[Registry] --- CIM[CIM / PowerShell] --- EVT[Event Log] --- PS[psutil]
  end
  REG & CIM & EVT & PS --> COL[collector/runner.py<br/>tasks per source]
  COL -->|snapshots, samples, events, task state| DB[(storage/store.py<br/>SQLite)]
  DB --> ENG[engine/compatibility<br/>engine/diff.py]
  RULES[rules/*.json + user rules] --> ENG
  DB & ENG --> GW[gateway/app.py<br/>FastAPI + SSE]
  SEC[gateway/security.py<br/>token, Host, Origin, CSP] --> GW
  DB & ENG --> MCP[mcp_server/server.py<br/>14 read-only tools]
  GW -->|/api, /api/metrics/stream| WEB[apps/web<br/>React dashboard]
  MCP -->|stdio| CLAUDE[Claude Desktop]
```

- The gateway process starts the collector thread (`cli.py serve`). The MCP
  server is a separate stdio process that reads the same SQLite file.
- Nothing writes to Windows. The collector only reads, and the store is the
  only writer of the database.

## Python package `src/appcompat`

| File | Lines | Responsibility | Used by | Tests |
| --- | --- | --- | --- | --- |
| `cli.py` | 142 | `init`, `serve`, `collect`, `mcp`, `token`, `status` commands. Finds the dashboard build | entry point `appcompat` | `test_config.py` |
| `config.py` | 126 | Data paths, settings model, token creation and rotation (file mode 600) | cli, gateway, mcp | `test_config.py` |
| `privacy.py` | 19 | Redacts user profile names and email addresses, and caps text length | runner, events | `test_privacy.py` |
| `collector/runner.py` | 179 | Task schedule, Windows-only gating, battery-sensitive pacing, task state | gateway (thread) | `test_collectors_host.py` |
| `collector/metrics.py` | 74 | CPU, memory, disk, network rates (first sample has no rate) | runner | host tests |
| `collector/processes.py` | 81 | CPU-time deltas with `perf_counter`, PID reuse by create time, no command lines | runner | host tests |
| `collector/system.py` | 79 | OS, CPU, memory, disks, Windows edition and build | runner | host tests |
| `collector/windows/registry.py` | 152 | Uninstall keys (64-bit, 32-bit, user) | runner | parser tests |
| `collector/windows/cim.py` | 148 | AppX packages, PnP drivers (hashed device key), GPUs | runner | parser tests |
| `collector/windows/services.py` | 94 | psutil services and registry flags (`DependOnService`, delayed or trigger start) | runner | parser tests |
| `collector/windows/kernel_drivers.py` | 156 | Services key Type 1 or 2, file version resources | runner | parser tests, Windows CI |
| `collector/windows/events.py` | 90 | Event categories, redacted messages | runner | parser tests |
| `collector/windows/powershell.py` | 88 | Fixed read-only scripts; one retry on 0xC0000142 | cim, events | parser tests |
| `storage/schema.sql`, `store.py` | 68, 281 | Snapshots (de-duplicated), metrics, events, task state, audit, retention, aggregates | everything | `test_store.py` |
| `engine/compatibility/rules.py` | 243 | Rule model, tri-state matching, build and UBR ranges | service | `test_rules.py` |
| `engine/compatibility/versions.py` | 79 | Version parsing and ranges (unparseable never matches) | rules | `test_rules.py` |
| `engine/compatibility/service.py` | 199 | Loads bundled and user packs, coverage, outcome states | gateway, mcp | `test_rules.py` |
| `engine/diff.py` | 83 | Snapshot diff by stable keys; skips failed sources | gateway, mcp | `test_gateway.py` |
| `gateway/app.py` | 225 | REST, SSE and static dashboard | cli | `test_gateway.py` |
| `gateway/security.py` | 111 | Loopback trust middleware, security and cache headers | app | `test_gateway.py` |
| `mcp_server/server.py` | 232 | 14 read-only, size-limited, audit-logged tools | cli `mcp` | `test_mcp.py` |
| `rules/microsoft-release-health.json` | — | 4 cited rules, verified 2026-12-10 | service | `test_rules.py` |

## Dashboard `apps/web/src`

| File | Lines | Responsibility |
| --- | --- | --- |
| `App.tsx` | 196 | Token hand-over, routing, shell, palette, inspector context |
| `adapters/source.ts`, `localApi.ts` | 52, 85 | `DataSource` interface and the gateway client (bearer token, SSE) |
| `lib/nav.ts` | 56 | Routes and the palette search |
| `lib/format.ts`, `health.ts`, `chartData.ts`, `sse.ts`, `useAsync.ts`, `context.ts` | 90, 26, 40, 39, 38, 10 | Formatting (unmeasured shows —), source health, chart columns, SSE parser, async hook |
| `lib/inspector.ts`, `components/Inspector.tsx` | 67, 104 | Row inspector state and panel |
| `lib/knowledgeGraph.ts`, `components/Graph3D.tsx`, `views/KnowledgeNetwork.tsx` | 170, 146, 263 | Recorded-relation graph, 3D renderer, page and table |
| `lib/twin.ts`, `components/Twin3D.tsx`, `views/EndpointTwin.tsx` | 351, 225, 218 | Layer model, three.js renderer, page and table |
| `lib/prefs.ts` | 90 | 3D on/off, reduced-motion and quality-mode preferences |
| `lib/perf.ts` | 141 | Frame-time measurement, stored results, plain-text report |
| `components/HistoryCharts.tsx`, `TimeChart.tsx`, `Sparkline.tsx` | 144, 77, 44 | uPlot history (lazy-loaded) and live sparklines |
| `components/CommandPalette.tsx`, `StatusBar.tsx`, `GatewayCheck.tsx`, `common.tsx` | 83, 66, 21, 67 | Shell parts and shared UI |
| `views/CommandCenter.tsx`, `Overview.tsx`, `Inventory.tsx`, `Investigate.tsx`, `Settings.tsx` | 233, 163, 381, 423, 64 | Pages |
| `test/fakeSource.ts` | 50 | Test-only `DataSource`. Never imported by the app |

## Scripts and CI

| Path | Purpose |
| --- | --- |
| `scripts/windows/setup.ps1` | uv sync, `appcompat init`, dashboard build |
| `scripts/windows/start-collector.ps1`, `stop-collector.ps1` | Start in a window and record the PID. Refuse if 8765 is busy. Stop the owned process tree only |
| `scripts/windows/verify-collector.ps1` | Collect each source once and print its time |
| `scripts/windows/uninstall.ps1` | Stops the collector. Deletes the data directory only with `-RemoveData` and a confirmation prompt |
| `.github/workflows/*.yml` | Python, frontend, Windows, CodeQL, security scanners, `.mcpb` packaging |

## Code-quality pass (2026-12-10)

- `ruff check`, `mypy --strict`, ESLint (strict type-checked), `tsc` strict:
  clean. These tools already flag unused imports and variables.
- **Dead code:** none found by search. `Sparkline.tsx` is used by
  `Overview.tsx`, and `fakeSource.ts` only by tests.
- **Not run:** Vulture, Knip and a coverage report. Each would need a new
  package downloaded into this environment. They can be added to CI in a
  later slice.
- **Hard-coded values:** port 8765 and `127.0.0.1` are defaults in
  `config.py` and the scripts, by design (loopback only).
