# Code salvage matrix

How each part of AppCompatCheck 1.x was treated in the 2.0 rebuild. "Removed"
code remains in git history and on branch `legacy/appcompatcheck-v1`
(commit `095b273`). Decisions are based on the audit
([audit/REPOSITORY_AUDIT.md](audit/REPOSITORY_AUDIT.md)) and on reading the
code, not on automated deletion.

| 1.x module | Decision | Reason | 2.0 result |
| --- | --- | --- | --- |
| Login, registration, password reset, JWT sessions (`app/(login)`, `lib/auth`, `app/api/auth`, `app/api/user`) | REMOVE | Single-user local tool; owner decision | Local trust model: loopback, token, Host/Origin checks (`gateway/security.py`) |
| RBAC, admin portal, user management, audit UI | REMOVE | No users | Audit log of MCP/API actions kept (`storage`, Settings page) |
| Organizations, invitations, multi-tenancy | REMOVE | Not in scope | — |
| Integrations, webhooks, notifications, email (`lib/integrations`, `lib/notifications`, `lib/email.ts`) | REMOVE | SaaS features; email leaked credentials in docs | — |
| Data-management, performance, monitoring modules | REMOVE | Dashboards over server metrics, not the endpoint | Endpoint metrics from the collector |
| `lib/compatibility/analysis-engine.ts` | REMOVE | Returned hardcoded components ("Component A/B/C") and heuristic scores labelled as ML | — |
| `lib/utils/system-info.ts`, `client-system-info.ts`, `/scan/system` | REBUILD | Showed server or user-agent data as "your system" (F-14) | `collector/system.py`, `collector/windows/*` read the real host and label its platform |
| Rule matching idea (rules as field conditions over records) | ADAPT | Useful, deterministic | `engine/compatibility/rules.py`: AND conditions, `$version` ranges, OS build gate, mandatory `reference` |
| Upload parsing (CSV/JSON security logs) | DEFER | Not part of the endpoint product; can return as an import tool | — |
| Input sanitisers (`lib/security/input-validation.ts`) and their XSS/SQLi tests | REMOVE | Parameterised SQL and React escaping make string sanitising unnecessary; tests covered the sanitiser, not the app | Gateway tests cover Host, Origin, token and query bounds |
| Report generator (PDF/Excel) | REMOVE | jspdf/xlsx carried critical advisories; unused | JSON via API/MCP; reports to be rebuilt later |
| Postgres + Drizzle schema and migrations, Redis | REBUILD | Local-first needs no server database | SQLite, versioned `schema.sql`, stdlib `sqlite3` |
| Next.js app, pages, components, Tailwind/shadcn UI | REBUILD | Server features unused once the gateway serves a static UI; most advisories lived here | `apps/web` (React + Vite), ATLAS design tokens |
| Marketing pages (pricing, solutions, testimonials, "SOC 2") | REMOVE | Unverifiable claims | — |
| GitHub Actions (CI, Vercel, Pages, deploy) | REBUILD | Broken install, deprecated actions, deployment not wanted | `ci-python`, `ci-frontend`, `ci-windows`, `security`, `codeql` |
| Docker, Kubernetes, nginx, Prometheus/Grafana | REMOVE | Ordinary use needs no containers | Windows PowerShell scripts |
| ~70 status reports, email/auth docs | REMOVE | Superseded, some contained secrets | Concise docs in `docs/` |
| Academic paper, project report chapters | RETAIN (archived) | Owner's academic record | `docs/archive/v1/` |
| Repository scanner | DEFER | 1.x had no working implementation to salvage | Planned (Syft/OSV-based) |

Tools used as evidence: `tsc` error counts per module (789 total, see audit),
`npm audit`, Gitleaks, and manual reading. knip and dependency-cruiser were
not needed once the whole Next.js tree was retired.
