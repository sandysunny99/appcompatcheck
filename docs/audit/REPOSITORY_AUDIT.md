# AppCompatCheck repository audit (Phase 0–1 baseline)

- Date: 2026-12-09
- Commit audited: `095b273` (main, merge of PR #1)
- Branch for follow-up work: `claude/appcompatcheck-v2-endpoint-intelligence`
- Environment: Linux container (Ubuntu 24.04), Node 22.23.5, npm 10.9.9. No Windows runtime is available here, so nothing Windows-specific has been tested.

Every result below comes from a command run in this session or from the GitHub Actions job logs for the listed runs. Nothing is marked resolved yet.

> Update 2026-12-10: the 2.0 rebuild resolved or removed every finding except F-09
> (owner action). The Status column below reflects that. See CODE_SALVAGE_MATRIX.md.

## 1. CI baseline on GitHub (commit 095b273)

| Workflow | Run | Result | Failing step |
| --- | --- | --- | --- |
| CI/CD Pipeline | 48377028137 | failure | `npm ci` in Test and Lint, and in Security Scan |
| Deploy to Production | 48377028200 | failure | `npm install --legacy-peer-deps` in Lint & Type Check |
| Deploy Next.js site to Pages | 48377028232 | failure | `npm ci` in build |
| Test Vercel Build (`test-vercel-build.yml`) | 48377024958 | failure, 0 jobs | Workflow file is rejected before any job starts |

## 2. Findings

| ID | Severity | Area | Evidence | Proposed fix | Status |
| --- | --- | --- | --- | --- | --- |
| F-01 | P0 | CI install | All jobs fail in `npm ci` with `Playwright does not support chromium on ubuntu26.04-x64`. `ubuntu-latest` now resolves to Ubuntu 26.04. The browser comes from `artillery` → `artillery-engine-playwright` → `@playwright/browser-chromium@1.55.0`, whose install script downloads Chromium. Locally (Ubuntu 24.04) `npm ci` passes. | Set `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` for install steps, and pin `runs-on: ubuntu-24.04` until Playwright supports 26.04. Install browsers only in the e2e job. | Resolved: artillery removed, runners pinned to ubuntu-24.04; no Playwright in the new stack |
| F-02 | P0 | Workflow syntax | `test-vercel-build.yml` uses `if: secrets.VERCEL_TOKEN != ''` on steps (lines 98, 103, 108). The `secrets` context is not allowed in step `if`, so GitHub rejects the file and starts 0 jobs. | Map the secret to a job `env` value and test `env.VERCEL_TOKEN`, or drop this workflow in favour of `deploy.yml`. | Resolved: workflow deleted (Vercel removed) |
| F-03 | P0 | Type check | `npm run type-check` fails: `lib/auth/useAuth.ts` and `lib/hooks/useHydrationFix.ts` contain JSX in `.ts` files (syntax errors TS1005/TS1161). | Rename both to `.tsx`. | Resolved: files removed with the Next.js app |
| F-04 | P0 | Type check | With F-03 fixed, `tsc --noEmit` reports **789 errors**. 223 are unused-symbol errors (TS6133); the rest are real type errors (TS2339 missing property 97, TS18048 possibly undefined 70, TS2345 59, TS2322 56, TS18046 51). Largest areas: `app/api` 192, `lib/multi-tenancy` 51, `lib/performance` 47, `lib/integrations` 42, `lib/data-management` 42, `lib/notifications` 41. | Fix in batches by module, starting with code the build reaches. Do not set `ignoreBuildErrors`. | Resolved by rebuild: Next.js code removed; new code passes mypy --strict and tsc strict |
| F-05 | P0 | Build | `npm run build` fails. First type error: `app/api/admin/notifications/route.ts:231` (`string \| undefined` passed to `parseInt`). Also 21 import errors: `fileUploads`, `notificationPreferences` and `OrganizationPlan` are imported from `@/lib/db/schema` but not exported. | Add the missing schema exports (or remove the dead routes), then work through F-04. | Resolved by rebuild |
| F-06 | P0 | Lint | `npm run lint` has no ESLint config, so `next lint` opens an interactive setup prompt and exits 1 in CI. `next lint` is also deprecated in Next 15.5. | Add `eslint.config.mjs` with `next/core-web-vitals` and switch the script to the ESLint CLI. | Resolved: ESLint flat config in apps/web, Ruff for Python |
| F-07 | P0 | Unit tests | `jest`: 20 of 20 suites fail before any test runs. `jest.setup.js:144` mocks `chart.js`, which is not installed. `testMatch` also includes every file under `tests/`, so Playwright specs, fixtures, e2e setup files and the Artillery processor are run as Jest suites. | Make the `chart.js` mock virtual (or remove it), restrict `testMatch` to `*.test.*`, and ignore `tests/e2e`, `tests/fixtures`, `tests/performance`. Then fix the real test failures that appear. | Resolved by rebuild: pytest and Vitest suites run in CI |
| F-08 | P0 | Dependencies | `npm audit`: 137 advisories (5 critical, 62 high, 68 moderate, 2 low). Critical: `next@15.5.6` (RCE in React flight protocol, GHSA-9qr9-h5gf-34mp, and Server Actions source exposure), `jspdf` ≤4.2.0, `fast-xml-parser`, `protobufjs`, `cross-spawn`. `xlsx@0.18.5` from npm also has known unpatched advisories. | Upgrade `next` to the patched release in its line first; then handle `jspdf` and the transitive ones. Each bump needs the owner's OK and a passing build. | Resolved: Next.js, jspdf, xlsx and their trees removed; npm audit and pip-audit report 0 |
| F-09 | P0 | Secrets | PR #1 removed the committed admin credential files, but they remain in git history. | Owner rotates the password. History rewrite only with owner approval. | Owner action (unchanged): rotate; history rewrite not approved |
| F-10 | P1 | Secrets | `lib/db/seed.ts:7` seeds a fixed, weak admin-style password. | Read the seed password from an env variable, refuse to seed in production without one. | Resolved: seed script removed; no accounts exist |
| F-11 | P1 | Runtime | Workflows use Node 18 (end of life); `@azure/core-auth` already warns it needs Node ≥20. Pages workflow uses Node 20. | Standardise on Node 22 LTS across workflows, `engines` and Docker. | Resolved: Node 22 in CI, Python 3.12+ |
| F-12 | P1 | Actions | `github/codeql-action@v2` (deprecated), `codecov/codecov-action@v3`, `snyk/actions/node@master` and `aquasecurity/trivy-action@master` (unpinned), Snyk needs a token that may not exist. | Move to `codeql-action@v3`/current majors, pin third-party actions, make Snyk optional or replace it with `npm audit` + OSV-Scanner. | Resolved: CodeQL v4, actions pinned to SHAs, Snyk/Trivy/Codecov removed |
| F-13 | P1 | GitHub Pages | `nextjs.yml` deploys a static export, but the app has 42 API routes, auth, Postgres and Redis. Static export cannot serve them. | Disable this workflow, or limit it to a docs site. | Resolved: Pages workflow deleted |
| F-14 | P1 | Endpoint data | `lib/utils/system-info.ts` reads `os.totalmem()`, `os.hostname()`, `os.cpus()` on the server. On a hosted deployment that is the server, not the user's PC (also described in `SYSTEM_INFO_ARCHITECTURE.md`). | Label it clearly as server info, and get endpoint data only from the planned local Windows collector. | Resolved: endpoint data only from the local collector, labelled with its platform |
| F-15 | P2 | Docs sprawl | About 70 top-level Markdown status files (`*_SUMMARY.md`, `*_COMPLETE.md`, `*_FIX*.md`) plus `appcompatcheck/`, `.1024`, helper shell scripts at the root. | Move to `docs/archive/` and keep README, SECURITY, CONTRIBUTING, docs index. Needs owner OK. | Resolved: status reports deleted (kept in git history), v1 papers moved to docs/archive/v1 |

## 3. Local reproduction commands and results

| Command | Result |
| --- | --- |
| `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci` | pass (Ubuntu 24.04) |
| `npm run lint` | fail: interactive ESLint setup prompt (F-06) |
| `npm run type-check` | fail: 7 syntax errors (F-03); 789 errors after renaming (F-04) |
| `npx jest --ci` | fail: 20/20 suites, 0 tests run (F-07) |
| `npm run build` | fail (F-05) |
| `npm audit` | 137 advisories (F-08) |

Not yet run: Playwright e2e (needs a running app and database), gitleaks/OSV-Scanner/Semgrep (not installed here; adding them needs the owner's OK).
