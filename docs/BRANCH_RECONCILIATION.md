# Branch, commit and pull request reconciliation

- Date: 2026-12-10.
- Baseline: `main` at `daa9a68` (merge of PR #15).
- Commands: `git fetch origin '+refs/heads/*:refs/remotes/origin/*'`,
  `git rev-list --left-right --count origin/main...<branch>`,
  `git cherry origin/main <branch>`, and `gh api` for pull requests and workflow runs.
- This document also covers the recent commit and PR audit.

## Result

Every remote branch is fully contained in `main`. No branch holds unmerged
work, so nothing needs to be recovered or cherry-picked. The repository has
no tags, releases or stashes, and this clone has one worktree.

| Branch | Behind main | Ahead | Unmerged patches (`git cherry`) | Last commit | PR | Classification |
| --- | --- | --- | --- | --- | --- | --- |
| `legacy/appcompatcheck-v1` | 42 | 0 | 0 | `095b273` 2026-12-10 | n/a | Archived: the pre-2.0 Next.js/PostgreSQL code. Ancestor of main, kept as history |
| `claude/remove-committed-admin-credentials` | 43 | 0 | 0 | `1ebaf37` 2026-12-09 | #1 | Fully integrated |
| `claude/appcompatcheck-v2-endpoint-intelligence` | 29 | 0 | 0 | `3db1a7a` | #2 | Fully integrated |
| `claude/faster-process-sampling` | 27 | 1 | 0 | `81fbd13` | #3 | Fully integrated. Its one extra commit (`81fbd13`, clearer incidents) is the same patch that merged through #4 |
| `claude/clearer-incidents` | 25 | 0 | 0 | `eaf1d35` | #4 | Fully integrated |
| `claude/faster-process-sampling-2` | 23 | 0 | 0 | `f9f3c88` | #5 | Fully integrated |
| `claude/atlas-v3-data-quality` | 21 | 0 | 0 | `23f4672` | #6 | Fully integrated |
| `claude/fix-windows-cpu-clock` | 19 | 0 | 0 | `1ba6606` | #7 | Fully integrated |
| `claude/atlas-v3-compatibility` | 17 | 0 | 0 | `f25bd9b` | #8 | Fully integrated |
| `claude/atlas-v3-shell` | 15 | 0 | 0 | `44ee80b` | #9 | Fully integrated |
| `claude/true-incident-counts` | 12 | 0 | 0 | `4ec46ce` | #10 | Fully integrated |
| `claude/atlas-v3-charts` | 10 | 0 | 0 | `66497e0` | #11 | Fully integrated |
| `claude/atlas-v3-inspector` | 7 | 0 | 0 | `4bef8c5` | #12 | Fully integrated |
| `claude/atlas-v3-knowledge-network` | 5 | 0 | 0 | `4771267` | #13 | Fully integrated |
| `claude/atlas-v3-endpoint-twin` | 3 | 0 | 0 | `c2cfaa4` | #14 | Fully integrated |
| `claude/atlas-v3-network-zoom` | 1 | 0 | 0 | `2adfb55` | #15 | Fully integrated |

The merged branches can be deleted on GitHub. That is the owner's choice;
no branch was deleted here.

## Pull requests

All 15 pull requests are merged. None is open.

| PR | Merged (UTC) | Scope |
| --- | --- | --- |
| #1 | 2026-12-09 18:42 | Remove committed admin credentials from the tree (history unchanged) |
| #2 | 2026-12-10 05:01 | 2.0 rebuild: collector, SQLite, gateway, MCP, dashboard, CI |
| #3 | 05:18 | Faster process sampling (laptop: 11.2 s to 7.2 s) |
| #4 | 05:23 | Clearer incidents, readable Store publishers |
| #5 | 05:27 | Skip Windows status and thread count (laptop: 1.75 s) |
| #6 | 05:46 | Driver identity, service flags and dependencies, safer diffs |
| #7 | 05:57 | `perf_counter` for CPU sampling (Windows CI flake) |
| #8 | 08:46 | Kernel-driver inventory, 4 cited Microsoft rules, coverage |
| #9 | 08:53 | Shell, tokens, command palette, status bar, Command Center |
| #10 | 09:02 | True event totals, PowerShell 0xC0000142 retry |
| #11 | 09:10 | uPlot history charts, stop-collector tree kill |
| #12 | 09:17 | Resizable inspector, port-in-use message |
| #13 | 09:27 | 3D Knowledge network |
| #14 | 09:39 | 3D Endpoint twin, cache headers |
| #15 | 09:54 | Knowledge network framing, reduced-motion fit |

## CI history

- **Failed runs:** in the latest 100 workflow runs, one failed: CI (Windows)
  on `claude/atlas-v3-inspector` at `c23a109`. `taskkill` returned non-zero
  for a child process that had already exited. It was fixed in `4bef8c5`
  before PR #12 merged (ISS-14).
- **Earlier failure on main:** CI (Windows) failed after #5 (all `cpu_percent`
  values were `None`, caused by the clock resolution). It was fixed in #7.
- **Workflows:** `ci-python`, `ci-frontend`, `ci-windows`, `codeql`,
  `security` (Gitleaks, OSV-Scanner, Semgrep, actionlint, zizmor) and
  `package-mcp-extension`. No deployment workflow exists.

## What runs on the owner's laptop

Merging does not update the laptop's running components, so they can lag
behind `main`:

| Component | Updated by | How to tell |
| --- | --- | --- |
| Python collector and gateway | `git pull`, then `setup.ps1` (uv sync), then restart | `/api/status` `version` and `api_level` |
| Dashboard files | `setup.ps1` (npm build) | The sidebar and the gateway's API-level check |
| Browser copy | Reload. Since #14 the browser re-checks `index.html` on every load | — |
| MCP extension (`.mcpb`) | Reinstall the package in Claude Desktop | Not yet installed on the laptop |

On 2026-12-10 the laptop ran `be786f7`, and later `d047e14`, with dashboards
built from the same commits (see TEST_VERIFICATION.md).
