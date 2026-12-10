# Development progress

| # | Slice | Status |
| --- | --- | --- |
| 0 | Preserve legacy (branch `legacy/appcompatcheck-v1`), audit, salvage matrix | Done |
| 1 | Remove SaaS: auth, RBAC, tenancy, billing pages, email, Vercel, Pages, k8s, Docker, Redis, Postgres | Done |
| 2 | Local-first foundation: config/token, SQLite store, CLI, CI (Python, web, Windows, security) | Done |
| 3 | Windows collector: system, metrics, processes, apps (registry + AppX), drivers, GPUs, services, Event Log | Done; all sources pass on the Windows Server 2025 CI runner; laptop validation pending |
| 4 | Local gateway: REST, SSE, token/Host/Origin protection, dashboard | Done; collector diagnostics page (run history per source) added in the next-generation brief |
| 5 | MCP server: 14 read-only tools (get_kernel_drivers added in 3.0, check_windows_update and get_incident_timeline in the next-generation brief), audit log | Done (config-file setup) |
| 6 | `.mcpb` desktop extension package | Built and validated in CI; install in Claude Desktop untested |
| 7 | Compatibility intelligence: rules with references, version and full-build ranges, provenance, coverage and outcome states, snapshot diffs; bundled pack of 4 rules from Microsoft release health; kernel-driver inventory | Done (3.0 slice 2); no automatic advisory feeds |
| 8 | Approved-folder file intelligence (sizes, types, duplicates by hash) | Not started |
| 9 | ATLAS integration and Claude installed-app tests | Design tokens shared; integration not started |
| 10 | Performance intelligence (baselines, EWMA, change points) | Not started; quality modes and in-app measurement of 3D frame times and gateway response time done and measured on the laptop (docs/PERFORMANCE.md) |
| 11 | Incident correlation timeline | Grouped incidents with changes recorded before them, by time only (docs/INCIDENT_TIMELINE.md); no causal claims |
| 12 | Repository intelligence (SBOM, OSV) | Not started |
| 13 | Knowledge graph and 3D views | Knowledge network and Endpoint twin done; twin has stack and conceptual hardware views, focus, explode, fit, reset and full screen (docs/3D_VISUALIZATION_ARCHITECTURE.md, docs/MOTION_STORYBOARD.md); laptop frame rate: twin 61, network 24 frames/s (docs/PERFORMANCE.md) |
| 15 | ATLAS 3.0 shell: design tokens, command palette, status bar, Command Center (docs/DESIGN_SYSTEM.md) | Done, including history charts (uPlot) and the resizable inspector |
| 14 | Packaging and release (checksums, SBOM) | Not started |
| 16 | Next-generation brief, phase 0: branch, PR and module reconciliation (BRANCH_RECONCILIATION.md, FILE_MODULE_INVENTORY.md, FEATURE_IMPLEMENTATION_MATRIX.md) | Done: every branch is merged; the matrix lists what is next |

Commit history on the branch records each milestone.
