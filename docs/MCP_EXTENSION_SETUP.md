# MCP setup for Claude Desktop

The MCP server exposes stored data to Claude through read-only tools. It
runs over stdio, so Claude Desktop starts it as a local process.

## Option 1: Claude Desktop configuration (works today)
Add to Claude Desktop's `claude_desktop_config.json`
(Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "appcompatcheck": {
      "command": "uv",
      "args": ["run", "--locked", "--no-dev", "--directory", "C:\\path\\to\\appcompatcheck", "appcompat", "mcp"]
    }
  }
}
```

Restart Claude Desktop. The collector must have run at least once
(`verify-collector.ps1`) for the tools to return data.

## Option 2: `.mcpb` desktop extension (built, install untested)
Build it with `uv run python integrations/desktop_extension/build.py --pack`
or download the `appcompatcheck-mcpb` artifact from the "Package MCP
extension" workflow run. Then in Claude Desktop: Settings → Extensions →
Advanced settings → Install Extension…, and choose the `.mcpb` file. See
[integrations/desktop_extension/README.md](../integrations/desktop_extension/README.md).
The package validates and its server runs, but installing it in Claude
Desktop has not been tested yet.

## Tools

| Tool | Returns | Limits |
| --- | --- | --- |
| `get_collector_status` | Health of each source | — |
| `get_system_profile` | OS, CPU, memory, disks, GPUs + provenance | — |
| `get_live_metrics` | Latest sample and its age | — |
| `get_performance_history` | Samples over N minutes, evenly thinned | ≤1,440 min, ≤300 points |
| `list_running_processes` | Top processes by memory | ≤50 |
| `list_installed_apps` | Apps, optional name/publisher filter | ≤200 |
| `get_driver_inventory` | Drivers, optional class filter | ≤200 |
| `get_recent_crashes` | App crash and hang events | ≤30 days, ≤100 |
| `get_system_events` | Stored events by category | ≤30 days, ≤200 |
| `compare_endpoint_snapshots` | Added/removed/changed apps, drivers or services | ≤200 per list |
| `get_compatibility_findings` | Rule findings with evidence and reference | ≤200 |
| `get_incident_timeline` | Events grouped into incidents, recorded inventory changes with their time windows, and the changes recorded in the 24 h before each incident (time only, not cause) | ≤200 per list |
| `check_windows_update` | Pre-update check: the rules at a proposed build (`26300` or `26300.10248`) against the last collected inventory, compared with the current build. Changes nothing | ≤200 per list |

All tools are annotated read-only and non-destructive, and every call is
written to the audit log.
