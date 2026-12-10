# Development progress

| # | Slice | Status |
| --- | --- | --- |
| 0 | Preserve legacy (branch `legacy/appcompatcheck-v1`), audit, salvage matrix | Done |
| 1 | Remove SaaS: auth, RBAC, tenancy, billing pages, email, Vercel, Pages, k8s, Docker, Redis, Postgres | Done |
| 2 | Local-first foundation: config/token, SQLite store, CLI, CI (Python, web, Windows, security) | Done |
| 3 | Windows collector: system, metrics, processes, apps (registry + AppX), drivers, GPUs, services, Event Log | Done; all sources pass on the Windows Server 2025 CI runner; laptop validation pending |
| 4 | Local gateway: REST, SSE, token/Host/Origin protection, dashboard | Done |
| 5 | MCP server: 11 read-only tools, audit log | Done (config-file setup) |
| 6 | `.mcpb` desktop extension package | Built and validated in CI; install in Claude Desktop untested |
| 7 | Compatibility intelligence: user rules with references, version ranges, snapshot diffs | Engine done; no external advisory feeds yet |
| 8 | Approved-folder file intelligence (sizes, types, duplicates by hash) | Not started |
| 9 | ATLAS integration and Claude installed-app tests | Design tokens shared; integration not started |
| 10 | Performance intelligence (baselines, EWMA, change points) | Not started |
| 11 | Incident correlation timeline | Events collected; correlation not started |
| 12 | Repository intelligence (SBOM, OSV) | Not started |
| 13 | Knowledge graph and 3D views | Not started |
| 14 | Packaging and release (checksums, SBOM) | Not started |

Commit history on the branch records each milestone.
