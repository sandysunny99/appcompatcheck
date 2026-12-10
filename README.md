# AppCompatCheck 2.0 · ATLAS Intelligence

AppCompatCheck is a personal, local-first tool that collects real
information about a Windows computer (system, applications, drivers,
kernel drivers, services, processes, performance and Event Log incidents),
stores it in a local SQLite database, and lets you inspect it in a local
dashboard or ask Claude about it through a read-only MCP server. It never
changes anything on the computer.

There are no accounts, no cloud services and no telemetry leaving the
machine. The 1.x web application (Next.js, Postgres, logins) was retired;
its code is on branch `legacy/appcompatcheck-v1` and in git history.

> Status: alpha. The collector, gateway, dashboard and MCP server work.
> They are tested in CI on Linux and on a Windows Server 2025 runner, and the
> collector and dashboard have been checked on a Windows 11 laptop. The
> `.mcpb` desktop extension builds and validates in CI, but installing it
> in Claude Desktop is untested. The ATLAS artifact is not connected to this
> data. See [docs/FEATURE_IMPLEMENTATION_MATRIX.md](docs/FEATURE_IMPLEMENTATION_MATRIX.md),
> [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) and
> [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## What it does

The dashboard runs on `127.0.0.1` only. Its pages:

| Area | Pages |
| --- | --- |
| Overview | **Command Center** (endpoint, collector, compatibility, incidents and recent changes at a glance), **Live system** (CPU, memory, disk and network charts), **Endpoint twin** (3D software stack and conceptual hardware view) |
| Endpoint | Applications, Processes, Services, Drivers, Kernel drivers |
| Investigate | **Incidents** (Event Log errors grouped, with the changes recorded before them), **Recent changes** (snapshot diffs), **Compatibility** (known issues from rules with Microsoft references), **Pre-update check** (the same rules at a Windows build you enter), **Knowledge network** (3D view of recorded relations, search, paths between nodes) |
| System | **Collector diagnostics** (runs, failures and run time per source), **Performance** (3D quality modes, frame-time and gateway measurements), Privacy & settings with the audit log |

What it does not claim:

- Changes recorded before an incident are shown by time only, not as its
  cause.
- No matching rule does not mean the computer is compatible.
- Values that were not measured show as `—`, never as an estimate.

The MCP server gives Claude 14 read-only, size-limited and audit-logged
tools: collector status, system profile, live metrics, performance history,
processes, installed apps, drivers, kernel drivers, recent crashes, system
events, incident timeline, snapshot comparison, compatibility findings and
the pre-update check. It has no shell, SQL, file or network tools.

## How it fits together

```
Windows (registry, CIM, Event Log, psutil)
   → read-only collector  → redaction → SQLite (your data folder)
   → local gateway on 127.0.0.1 (token, Host/Origin checks, REST + SSE) → dashboard
   → MCP server (stdio, read-only tools)                                → Claude
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start (Windows)

Requirements: [uv](https://docs.astral.sh/uv/) and, for the dashboard,
Node.js 22. No administrator rights are needed.

```powershell
git clone https://github.com/sandysunny99/appcompatcheck
cd appcompatcheck
.\scripts\windows\setup.ps1            # Python env, data folder, dashboard build
.\scripts\windows\verify-collector.ps1 # collect once, report each source
.\scripts\windows\start-collector.ps1  # collector + gateway in a visible window
uv run appcompat token                 # token for the dashboard
```

Open `http://127.0.0.1:8765/#token=<token>`. The token moves from the URL
fragment into the tab's session storage and is never sent in a URL. Treat
it like a password and don't share it.

### Updating

Run these in the repository folder, one at a time:

```powershell
.\scripts\windows\stop-collector.ps1
git pull
.\scripts\windows\setup.ps1
.\scripts\windows\start-collector.ps1
```

Then reload the dashboard with Ctrl+Shift+R. If `start-collector.ps1`
says port 8765 is busy, it prints the process that holds the port; it never
stops another program by itself.

To use the data from Claude Desktop, see
[docs/MCP_EXTENSION_SETUP.md](docs/MCP_EXTENSION_SETUP.md).

## Commands

| Command | What it does |
| --- | --- |
| `appcompat init` | Create the data folder, `config.json` and API token |
| `appcompat collect [--once]` | Run the collector (or every source once) |
| `appcompat serve [--no-collector]` | Gateway + dashboard on 127.0.0.1:8765, with the collector |
| `appcompat mcp` | Read-only MCP server on stdio |
| `appcompat token [--rotate]` | Print or replace the API token |
| `appcompat status` | Health of each collection source |

## Development

```bash
uv sync                       # Python 3.12+
uv run pytest                 # Windows-only tests skip on other platforms
uv run ruff check src tests && uv run mypy
cd apps/web && npm ci && npm run lint && npm test && npm run build
```

On Linux or macOS the collector reports that platform honestly and marks
Windows-only sources as not collected. It never presents development-machine
data as Windows data.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) · [Data collection](docs/DATA_COLLECTION.md) ·
  [Privacy and security](docs/PRIVACY_AND_SECURITY.md)
- [Windows collector](docs/WINDOWS_COLLECTOR.md) · [Compatibility rules](docs/COMPATIBILITY_RULES.md)
- [MCP setup](docs/MCP_EXTENSION_SETUP.md) · [Claude Artifact setup](docs/CLAUDE_ARTIFACT_SETUP.md) ·
  [Artifact capability matrix](docs/ARTIFACT_CAPABILITY_MATRIX.md) · [ATLAS integration](docs/ATLAS_INTEGRATION.md)
- [Incident timeline](docs/INCIDENT_TIMELINE.md) · [Knowledge graph](docs/KNOWLEDGE_GRAPH.md) ·
  [3D visualization](docs/3D_VISUALIZATION_ARCHITECTURE.md) · [Motion storyboard](docs/MOTION_STORYBOARD.md) ·
  [Design system](docs/DESIGN_SYSTEM.md) · [Performance](docs/PERFORMANCE.md)
- [AI investigation](docs/AI_INVESTIGATION.md) · [Code salvage matrix](docs/CODE_SALVAGE_MATRIX.md) ·
  [Open-source adoption](docs/OPEN_SOURCE_ADOPTION.md)
- [Test verification](docs/TEST_VERIFICATION.md) · [Development progress](docs/DEVELOPMENT_PROGRESS.md) ·
  [Feature matrix](docs/FEATURE_IMPLEMENTATION_MATRIX.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md)

## License

MIT. Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
