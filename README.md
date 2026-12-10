# AppCompatCheck 2.0 · ATLAS Intelligence

AppCompatCheck is a personal, local-first tool that collects real
information about a Windows computer (system, applications, drivers,
services, processes, performance and Event Log incidents), stores it in a
local SQLite database, and lets you inspect it in a local dashboard or ask
Claude about it through a read-only MCP server.

There are no accounts, no cloud services and no telemetry leaving the
machine. The 1.x web application (Next.js, Postgres, logins) was retired;
its code is on branch `legacy/appcompatcheck-v1` and in git history.

> Status: alpha. The collector, gateway, dashboard and MCP server work and
> are tested; ATLAS integration, the Claude Desktop installed app and the
> `.mcpb` package are not done yet. See
> [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) and
> [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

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
fragment into the tab's session storage and is never sent in a URL.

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
- [AI investigation](docs/AI_INVESTIGATION.md) · [Code salvage matrix](docs/CODE_SALVAGE_MATRIX.md) ·
  [Open-source adoption](docs/OPEN_SOURCE_ADOPTION.md)
- [Test verification](docs/TEST_VERIFICATION.md) · [Development progress](docs/DEVELOPMENT_PROGRESS.md) ·
  [Known limitations](docs/KNOWN_LIMITATIONS.md)

## License

MIT. Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
