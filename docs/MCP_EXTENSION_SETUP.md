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

## Option 2: `.mcpb` desktop extension (planned)
Claude Desktop installs custom extensions from a `.mcpb` file (Settings →
Extensions → Advanced settings → Install Extension). The package is built
with `mcpb pack` from a directory containing `manifest.json`
(<https://github.com/anthropics/mcpb>). Packaging is not done yet; see
[DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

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

All tools are annotated read-only and non-destructive, and every call is
written to the audit log.
