# Contributing

1. Work on a branch; open a pull request against `main`.
2. Keep CI green without disabling checks: `uv run ruff check src tests`,
   `uv run ruff format --check src tests`, `uv run mypy`, `uv run pytest`,
   and in `apps/web`: `npm run lint`, `npm run type-check`, `npm test`, `npm run build`.
3. Collectors must stay read-only. No command may change Windows, files,
   services or drivers.
4. Never add sample or placeholder data to production paths. Test data lives
   under `tests/` or `apps/web/src/test/` only.
5. Every new dependency needs a reason in `docs/OPEN_SOURCE_ADOPTION.md` and
   an entry in `THIRD_PARTY_NOTICES.md`.
6. Do not commit databases, tokens, `config.json`, logs or exports.
