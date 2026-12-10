# Claude Artifact setup (installed app)

Target: open ATLAS / AppCompatCheck as an app from Claude Desktop
(Install as app, beta) with data from the local collector.

## What has to be true
1. The collector runs on the Windows machine (`start-collector.ps1`).
2. Claude Desktop knows the AppCompatCheck MCP server
   ([MCP_EXTENSION_SETUP.md](MCP_EXTENSION_SETUP.md)).
3. The artifact declares the `mcp` capability for `host:appcompatcheck`
   and only the tools it uses.
4. You install the artifact as an app and approve the permissions it asks
   for. Full computer access is not needed and should be declined.

## Important limits (from Anthropic's help centre)
- The installed app needs Claude Desktop online and signed in to open.
- Pushing to GitHub does not change the artifact; the artifact is edited
  through Claude.
- After every update, the app asks for its permissions again.

## Status
Steps 1 and 2 work. Steps 3 and 4 are not done and have not been tested;
see [ARTIFACT_CAPABILITY_MATRIX.md](ARTIFACT_CAPABILITY_MATRIX.md) for the
tests to run on the laptop. Until then, use the local dashboard at
`http://127.0.0.1:8765`.
