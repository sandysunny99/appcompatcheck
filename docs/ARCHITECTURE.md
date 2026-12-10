# Architecture

## Goal
One person's Windows computer, observed read-only, with every number traceable
to where and when it was collected. Claude reasons over that evidence; it
does not generate it.

## Components

| Component | Path | Role |
| --- | --- | --- |
| Collector | `src/appcompat/collector` | Samples metrics and inventories on schedules; Windows sources via registry, CIM, AppX, Event Log; psutil everywhere |
| Store | `src/appcompat/storage` | SQLite (WAL). Metrics, de-duplicated snapshots, events, task health, audit log |
| Engine | `src/appcompat/engine` | Version ranges, user rules → findings with evidence, snapshot diffs |
| Gateway | `src/appcompat/gateway` | FastAPI on 127.0.0.1: REST snapshots, SSE metrics, serves the dashboard |
| MCP server | `src/appcompat/mcp_server` | stdio MCP server with read-only tools for Claude Desktop |
| Dashboard | `apps/web` | React + TypeScript, talks to the gateway through a `DataSource` adapter |
| CLI | `src/appcompat/cli.py` | `init`, `collect`, `serve`, `mcp`, `token`, `status` |

```
             ┌──────────── one process: appcompat serve ────────────┐
Windows ──▶  │ Collector thread ──▶ SQLite ◀── FastAPI gateway ──▶  │ ──▶ browser dashboard (same origin)
             └──────────────────────────────────────────────────────┘
                                   ▲
Claude Desktop ──stdio──▶ appcompat mcp (separate process, read-only)
```

The collector and gateway share one process for simplicity; the MCP server is
a separate process started by Claude Desktop and reads the same database
(SQLite WAL allows concurrent readers).

## Data model
- `metric_samples`: one row per sample; rates are `NULL` until two
  observations exist.
- `snapshots`: inventories by kind (`system_profile`, `installed_apps`,
  `drivers`, `services`, `processes`). An identical snapshot only refreshes
  `last_seen_at`, so history contains changes, not repeats. Every snapshot
  records `platform`, `source`, `collected_at` and `missing` fields.
- `system_events`: de-duplicated by `(log, record_id)`, redacted.
- `collector_state`: last success / error per source.
- `audit_log`: MCP tool calls and API actions.

## Why not Next.js any more
The gateway serves a static build from the same origin, so server rendering,
API routes and middleware in Node add nothing but dependencies and attack
surface. Vite builds a static bundle with two runtime dependencies.

## Claude integration paths
See [ARTIFACT_CAPABILITY_MATRIX.md](ARTIFACT_CAPABILITY_MATRIX.md). The
supported, documented path is an MCP server on the user's machine; the
artifact runtime's `mcp` capability can name a local server (`host:NAME`),
which is the intended bridge for an installed ATLAS app. Direct
artifact-to-localhost HTTP is not assumed.
