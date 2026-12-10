# Open-source adoption

Only libraries that back an implemented feature are installed. Versions are
pinned in the lockfiles; licenses are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Adopted

| Project | Version | License | Used for | Integration | Alternatives considered |
| --- | --- | --- | --- | --- | --- |
| psutil | 7.2.2 | BSD-3 | CPU, memory, disk/network counters, processes, Windows services | Library | pywin32 PDH counters (more code, Windows-only) |
| FastAPI + Uvicorn | 0.166 / 0.56 | MIT / BSD-3 | Local REST + SSE gateway | Library | Starlette alone (less validation), Flask (sync) |
| Pydantic | 2.14 | MIT | Config and rule validation, query bounds | Library | dataclasses (no validation) |
| MCP Python SDK | 2.3.0 | MIT | Read-only MCP server (`MCPServer`) | Library | TypeScript SDK (second runtime) |
| React | 19.3 | MIT | Dashboard | Library | Preact (smaller, less ecosystem) |
| Vite, Vitest | 8.4 / 5.1 | MIT | Build and tests | Dev tool | Next.js (removed: server features unused) |

Windows data uses standard interfaces, not third-party agents: registry via
Python's `winreg`, CIM and AppX via fixed PowerShell queries, Event Log via
`Get-WinEvent`. pywin32 is not needed yet.

## Evaluated, not adopted (yet)

| Project | Decision | Why |
| --- | --- | --- |
| osquery | Not now | Heavy agent for data the registry/CIM already give; could be an optional adapter |
| winget-cli | Later | Useful for package identity and upgrade availability; needs a read-only `winget list` parser |
| LibreHardwareMonitor | Later | Sensors need a kernel driver and admin rights |
| windows_exporter, PerfView, krabsetw | No | Server metrics export / deep tracing beyond scope |
| watchdog, notify | Later | For approved-folder change monitoring |
| czkawka, dua-cli, dust, fd, ripgrep | Reference only | Algorithms (size+hash duplicate detection, size trees) will be implemented in Python |
| ActivityWatch | No | Activity tracking is out of scope by privacy rule |
| Syft, Grype, OSV-Scanner | Later / CI | OSV-Scanner already runs in CI; Syft for repository SBOMs in the repository slice |
| Trivy | No | Not needed alongside OSV-Scanner; previous action usage was unpinned |
| Semgrep, Gitleaks, actionlint, zizmor, CodeQL | CI | Security checks |
| tree-sitter, emerge, repomix | Later | Repository intelligence slice |
| React Three Fiber, drei, graphology, elkjs, xyflow, sigma.js, 3d-force-graph, ECharts, Motion | Later | Knowledge graph / 3D slice; pick the smallest set then |
| LangGraph, PydanticAI, Ollama | No | Claude reasons through MCP; no in-app LLM orchestration needed |
| River, scikit-learn, ruptures | Later | Anomaly and change-point detection once enough metric history exists |
| ECC (affaan-m/ECC) skills | Not installed | Third-party hooks need review before enabling; none installed in this repository |

No code from any of these projects is copied into the repository.
