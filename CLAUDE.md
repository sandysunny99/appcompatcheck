# CLAUDE.md

Guidance for Claude (and other coding agents) working in this repository.

## What this is
Local-first, single-user Windows endpoint intelligence: Python collector +
SQLite + FastAPI gateway + read-only MCP server (`src/appcompat`), React
dashboard (`apps/web`). No accounts, no cloud, no deployment workflow.

## Rules
- Collectors are read-only. Never add code that changes Windows settings,
  services, drivers, files, or that uninstalls or kills anything.
- Never fabricate data: unmeasured values are `None`/`—`; Windows-only
  sources on other platforms report "not collected". Test data stays in tests.
- Never present data from a Linux/macOS dev machine as Windows data.
- No keystrokes, screenshots, clipboard, browser history, document contents
  or command lines are collected. File metadata only from approved folders.
- MCP tools: read-only, typed, size-limited, audit-logged. No shell, SQL,
  arbitrary file or network tools.
- Compatibility findings only come from rules with a `reference` URL.
- Do not commit databases, tokens, config.json or exports.
- Do not rewrite git history, force-push, or merge to `main` without the
  owner's explicit approval.

## Commands
- Python: `uv sync`, `uv run pytest`, `uv run ruff check src tests`,
  `uv run ruff format src tests`, `uv run mypy`
- Web: `cd apps/web && npm ci && npm run lint && npm run type-check && npm test && npm run build`
- Run: `uv run appcompat serve` then open `http://127.0.0.1:8765/#token=$(uv run appcompat token)`

## Where things are
- `src/appcompat/collector/` sources (Windows-only under `windows/`, parsers are pure)
- `src/appcompat/storage/` SQLite schema and store
- `src/appcompat/engine/` rules, versions, snapshot diff
- `src/appcompat/gateway/` HTTP API and local trust middleware
- `src/appcompat/mcp_server/` MCP tools
- `docs/` architecture, privacy, progress and limitations
