# Test verification

Results recorded on 2026-12-10 for branch
`claude/appcompatcheck-v2-endpoint-intelligence`. Local runs were on a Linux
container (not Windows); Windows results come from CI and are linked from
the pull request checks.

## Local (Linux container)

| Check | Command | Result |
| --- | --- | --- |
| Python lint | `uv run ruff check src tests`, `ruff format --check` | clean |
| Python types | `uv run mypy` (strict) | no issues, 28 files |
| Python tests | `uv run pytest` | 86 passed, 5 skipped (Windows-only) |
| Web lint | `npm run lint` (typescript-eslint strictTypeChecked) | clean |
| Web types | `npm run type-check` | clean |
| Web tests | `npm test` (Vitest) | 9 passed |
| Web build | `npm run build` | 243 kB JS (75 kB gzip) |
| Workflows | actionlint 1.7.12, zizmor 1.33.1 | no findings |
| Secrets | Gitleaks (working tree) | no leaks |
| Python advisories | pip-audit on `uv export` | no known vulnerabilities |
| npm advisories | `npm audit` (apps/web) | 0 vulnerabilities |

## Windows (GitHub Actions `windows-2025`, commit 17a229a)

| Check | Result |
| --- | --- |
| `uv run pytest -m "windows or not windows"` | 91 passed (includes the 5 Windows-only tests) |
| `verify-collector.ps1` (collect every source once) | All 8 sources OK: drivers 690 ms, events 417 ms, installed_apps 483 ms, metrics 8 ms, processes 168 ms, services 175 ms, system_profile 687 ms |

This is a hosted Windows Server image, not the owner's Windows 11 laptop.

## Owner's laptop (2026-12-10, main at 9c13776)

Run by the owner with `setup.ps1` and `verify-collector.ps1` from a
non-administrator PowerShell, Python 3.14.7 via uv 0.12.5.

| Source | Result |
| --- | --- |
| drivers | OK, 8,280 ms |
| events | OK, 1,122 ms |
| installed_apps | OK, 807 ms |
| metrics | OK, 18 ms |
| processes | OK, 11,174 ms; 7,164 ms after the single-pass change (#3); 1,754 ms after status and thread count were dropped on Windows (#5) |
| retention | OK, 4 ms |
| services | OK, 724 ms |
| system_profile | OK, 1,523 ms |

The dashboard then opened on the laptop and showed live Windows data on
every page (Overview, Applications, Processes, Services, Drivers,
Incidents, Compatibility with no rules installed). Two presentation
problems seen there were fixed afterwards: Store app publishers showed the
full certificate subject, and repeated system events (hundreds of entries
from two event IDs) buried the rest of the incident list. A side-by-side
comparison with `winver`, Settings > Apps and Task Manager has not been
reported yet.

### 3D views on the laptop (2026-12-10, main at d047e14)

The owner opened both 3D views with live data from the laptop's collector:

- **Endpoint twin:** all five layers were filled. Selecting "Store packages"
  showed 109 applications.
- **Knowledge network:** 664 nodes and 726 relations, with layers for service
  dependencies, kernel driver companies and known-issue matches. Each relation
  shown has registry evidence.
- **Rotation:** the owner reported it as smooth. This is the owner's
  observation, not a measured frame rate.
- **Problem found:** the first view was framed too far out. That is ISS-16.

## MCP bundle
`build.py --pack` produced `appcompatcheck-2.0.0-alpha.1.mcpb` (17 kB);
`mcpb validate` passed; the unpacked bundle started with
`uv run --directory <bundle> src/server.py` and listed 11 tools to the
official MCP client.

## Manual end-to-end (Linux container)
- `appcompat serve` with the collector: `/api/status` without token → 401;
  `Host: evil.example` → 403; with token → real profile of the container,
  labelled `linux`.
- Dashboard in headless Chromium: live CPU/memory/disk/network over SSE,
  Linux notice shown, Windows-only sources listed as "not collected", no
  console errors.
- MCP over stdio with the official client: 11 tools listed,
  `get_live_metrics` returned the stored sample, an out-of-range `limit`
  was rejected.

## What the tests cover
- Token creation, permissions and rotation; loopback-only configuration.
- Store: schema version, snapshot de-duplication, retention, event
  de-duplication, audit log.
- Collectors on the real host: platform labelling, no invented rates on the
  first sample, no command lines in process data.
- Windows parsers with registry- and PowerShell-shaped inputs: Windows 11
  naming from build, skipped system components/updates, JSON shapes,
  driver/GPU/AppX parsing, event categories, redaction, query bounds.
- Rules: version ranges, unparseable versions never match, invalid rules
  rejected, mandatory reference, OS build gate.
- Gateway: token, Host, Origin, security headers, empty store returns null
  (not placeholders), snapshot diff, query bounds, SSE.
- MCP: tool list, read-only annotations, no shell/SQL/file tools, limits,
  audit entries.
- Dashboard: SSE parsing, formatting of unmeasured values, token hand-over,
  empty states for non-Windows hosts and missing rules.

## Not yet verified
- Dashboard values on the owner's laptop compared with Windows' own tools:
  see [WINDOWS_COLLECTOR.md](WINDOWS_COLLECTOR.md).
- Claude Desktop installed app and `host:` MCP access: see
  [ARTIFACT_CAPABILITY_MATRIX.md](ARTIFACT_CAPABILITY_MATRIX.md).
- Collector resource overhead over hours, battery mode, sleep/resume.
