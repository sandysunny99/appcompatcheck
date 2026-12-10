# AppCompatCheck MCP desktop extension

Packs the read-only MCP server as an MCP Bundle (`.mcpb`, manifest 0.4,
`uv` server type) for Claude Desktop.

```bash
uv run python integrations/desktop_extension/build.py --pack
# -> release/appcompatcheck-<version>.mcpb
```

The bundle contains only `src/appcompat/{config,storage,engine,mcp_server}`,
a `server.py` entry point, `pyproject.toml` (mcp, pydantic) and the
manifest. No data, tokens or configuration are included. CI builds and
validates it on every pull request (`Package MCP extension` workflow).

Install: Claude Desktop → Settings → Extensions → Advanced settings →
Install Extension…, choose the `.mcpb`. Optionally set the data folder;
leave it empty for the default. The collector must be installed and have
run (see `docs/WINDOWS_COLLECTOR.md`).

Status: the bundle validates with `mcpb` 2.1.2 and its server answers over
stdio when started the way the manifest describes. Installation in Claude
Desktop has not been tested yet.
