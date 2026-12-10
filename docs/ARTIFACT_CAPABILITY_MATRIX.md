# Claude Artifact capability matrix

Status as of 2026-12-10. "Documented" means stated in Anthropic's help
centre or the artifact runtime reference available to Claude; nothing here
has been tested in an installed app yet, because that needs Claude Desktop
on the owner's Windows machine.

| Capability | Status | Evidence / note |
| --- | --- | --- |
| Install artifact as app on Windows, macOS, Linux | Supported, untested | Help centre "Install an artifact as an app" (beta; Desktop 6.28899.0+) |
| Opening the app offline | Unsupported | Help centre: must be online and signed in to Claude Desktop |
| App updates when the artifact changes | Supported, untested | Help centre; permissions are asked again after each update |
| GitHub push updating the artifact | Unsupported | The artifact is updated through Claude, not from the repository |
| Notifications, global shortcuts, tray/menu-bar icon | Supported, untested | Help centre permission list; runtime `desktop` capability |
| Full computer access (run programs, read/change/delete files) | Supported, not wanted | Would bypass the scoped design; not requested |
| Calling claude.ai connectors from the page | Supported, untested | Runtime `mcp` capability |
| Calling a local MCP server on the user's device | Supported, untested | Runtime `mcp` capability: `server: "host:NAME"`, Claude app only |
| Periodic refresh through MCP | Supported, untested | `watchTool(..., { refetchInterval })`; polling, not streaming |
| Direct `fetch` to `http://127.0.0.1:8765` | Unknown | Not documented; artifact CSP may block it |
| SSE / WebSocket to localhost | Unknown | Not documented |
| WebGL / React Three Fiber in an artifact | Unknown | To test with the ATLAS artifact |
| Persistent storage | Supported, untested | Runtime `db` / `artifact` capabilities (Anthropic-hosted, not local) |
| Behaviour after sleep/resume | Unknown | To test on the laptop |

## Consequence for the design
Primary bridge: ATLAS artifact → `mcp` capability with `host:appcompatcheck`
→ local MCP server → local SQLite. The dashboard shows "refreshed N s ago",
not "live", on that path. The full live dashboard stays available at
`http://127.0.0.1:8765` (option C in the plan) until a test shows the
installed app can stream from localhost.

## Tests still to run (needs the owner's machine)
1. Publish a minimal artifact declaring `mcp: { servers: [{ server: "host:appcompatcheck", tools: ["get_live_metrics"] }] }`, install it as an app, and confirm the call succeeds.
2. From the same app, try `fetch('http://127.0.0.1:8765/api/health')` and record the result.
3. Render a small React Three Fiber scene in the installed app.
4. Sleep/resume the laptop and check reconnection.
