# Feature implementation matrix

Status of each capability in the next-generation brief (2026-12-10), checked
against `main` at `daa9a68`, with rows updated as later PRs land. "Laptop" means the owner's Windows 11 laptop.

The status column uses these values:

- **Verified:** implemented and checked on the laptop.
- **CI only:** implemented, checked in CI and on the Windows runner, not on the laptop.
- **Partial:** some of it is implemented.
- **Missing:** not implemented.
- **Blocked:** needs a runtime, credential or approval that is not available.
- **Rejected:** not done, for security or performance reasons.

## Platform and collection

| Feature | Status | Where | Tests | Next step |
| --- | --- | --- | --- | --- |
| Local-first collector, SQLite, gateway, SSE | Verified | `src/appcompat/{collector,storage,gateway}` | pytest, Windows CI | Long-run memory and CPU measurement (docs/PERFORMANCE.md) |
| Process sampling (CPU deltas, PID reuse, `perf_counter`) | Verified (1.75 s on the laptop) | `collector/processes.py` | `test_collectors_host.py` | Keep as is. No per-process status or thread queries |
| Installed apps (registry, AppX, readable publishers) | Verified | `windows/registry.py`, `windows/cim.py` | parser tests | WinGet source and version intelligence (missing) |
| Devices and PnP drivers (hashed identity, missing-driver state) | Verified | `windows/cim.py` | parser tests | — |
| Kernel drivers (registry and file version) | Verified | `windows/kernel_drivers.py` | parser tests, Windows CI | — |
| Services (flags, `DependOnService`) | Verified | `windows/services.py` | parser tests | — |
| Event log (crashes, hangs, WER, System errors), true totals | Verified | `windows/events.py`, `Store.event_summary` | store and gateway tests | Correlation (missing) |
| Per-source diagnostics (duration, freshness, failure) | CI only: Collector diagnostics page with run counts, p50/p95/max run time, freshness against the interval, recent runs | `engine/diagnostics.py`, `collector_runs`, `/api/collector/diagnostics` | `test_diagnostics.py`, gateway and page tests | Check on the laptop |
| Battery, GPU utilisation, temperatures | Missing | — | — | Collect only through supported APIs. Never estimate |

## Intelligence

| Feature | Status | Where | Next step |
| --- | --- | --- | --- |
| Compatibility rules with references, build+UBR ranges, coverage, outcome states | Verified (4 rules, 0 matches on the laptop) | `engine/compatibility`, `rules/microsoft-release-health.json` | More verified rule packs |
| Snapshot comparison | Verified | `engine/diff.py` | Before and after views |
| Pre-update compatibility check | CI only: loaded rules at a proposed build against the last inventory; page, API and MCP tool | `service.preupdate_report`, `PreUpdate.tsx` | Proposed application or driver versions (not built) |
| Application version intelligence (latest, support, EOS) | Missing | — | Needs a verified source per product. No name-only matching |
| Application dependency intelligence | Partial: declared service dependencies only | `lib/knowledgeGraph.ts` | Parent-child process edges (observed) |
| Incident correlation and timeline | CI only: repeated events grouped into incidents; inventory changes with their time windows; changes recorded in the 24 h before each incident | `engine/incidents.py`, Incidents page, `get_incident_timeline` | Check on the laptop; tune the 30-minute grouping gap with real data |
| Performance regression (baselines, EWMA, MAD, change points) | Missing | — | Needs days of laptop history first |
| Vulnerability intelligence (OSV, NVD, KEV, EPSS) | Missing | — | Needs reliable product identities. Kept separate from compatibility |
| Repository and supply-chain scanner | Missing (the legacy scanner is in history; see CODE_SALVAGE_MATRIX.md) | — | Scoped to user-approved folders. Never runs project code |

## Interface

| Feature | Status | Where | Next step |
| --- | --- | --- | --- |
| Shell, tokens, command palette, status bar | Verified | `App.tsx`, `styles.css`, `components/` | Hierarchy pass on the Command Center |
| History charts (uPlot) | Verified | `HistoryCharts.tsx`, `/api/metrics/history` | Event overlays, crosshair readout |
| Resizable inspector | Verified | `Inspector.tsx`, `lib/inspector.ts` | Tabs for application profiles |
| 3D Knowledge network | Verified (664 nodes, 726 relations on the laptop); search-to-node, path view, group by type and relation filter in CI only (#18) | `KnowledgeNetwork.tsx`, `Graph3D.tsx`, `docs/KNOWLEDGE_GRAPH.md` | 24 frames/s at 664 nodes on the laptop: find the cost (Low mode run), then cut draw calls |
| 3D Endpoint twin | Verified (5 layers); conceptual hardware view, focus, explode, fit, reset, full screen in CI only (#17) | `EndpointTwin.tsx`, `Twin3D.tsx`, `lib/twin.ts` | Keep as is: 61 frames/s on the laptop (docs/PERFORMANCE.md) |
| Cinematic motion (camera push-in, explode, traversal) | Partial: twin push-in and explode, network focus (#17, #18) | `docs/MOTION_STORYBOARD.md` | Branch expansion in the network |
| Process tree view | Missing | — | Needs the parent PID, which is cheap through psutil |
| Quality modes (low, balanced, high) | CI only: pixel ratio cap, antialiasing, node detail, link arrows; Performance page | `lib/prefs.ts`, `views/Performance.tsx`, `docs/PERFORMANCE.md` | Pick the default from laptop measurements |
| In-app performance measurement (3D frame times, gateway response time) | Verified on the laptop (2026-12-10) | `lib/perf.ts`, `components/MeasureRow.tsx` | Repeat after changes that affect rendering |

## AI, MCP and ATLAS

| Feature | Status | Where | Next step |
| --- | --- | --- | --- |
| Read-only MCP server, 14 tools, audit log | CI only (`.mcpb` built and validated in CI) | `mcp_server/server.py` | Install in Claude Desktop on the laptop (owner action) |
| Investigation workflow (plan, evidence, hypotheses, verification) | Partial: guidance in AI_INVESTIGATION.md, tools exist | `docs/AI_INVESTIGATION.md` | Report schema and an evidence-bundle tool |
| Calling Claude from the app | Blocked: needs an API key, which is a paid service and an owner decision | — | Use Claude Desktop through MCP instead |
| Personal ATLAS artifact integration | Blocked: the artifact cannot reach a loopback gateway without a tunnel, which is not allowed | `docs/ATLAS_INTEGRATION.md` | Re-check the installed-app capabilities |

## Security

| Item | Status |
| --- | --- |
| Loopback bind, token, Host and Origin checks, CSP, cache headers | CI only (gateway tests) |
| Credentials in git history (admin password, SMTP, AUTH_SECRET) | Open: the owner must rotate them. History rewrite is not approved |
| Gitleaks, OSV-Scanner, Semgrep, CodeQL, actionlint, zizmor | Run in CI on every PR. Gitleaks scans the working tree only; the known exposure in history is tracked above |
