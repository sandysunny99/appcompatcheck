# Compatibility rules

Findings come only from rules, and every rule cites the advisory, release
note or vendor document it is based on. Rules come from two places:

1. **The bundled pack** `src/appcompat/rules/microsoft-release-health.json`,
   written by hand from Microsoft's Windows release-health pages. It is small
   on purpose: an entry becomes a rule only when it names something the
   collector can identify exactly (a driver file, a service name) and gives
   the Windows builds it affects. Turn it off with `"bundled_rules": false`
   in `config.json`.
2. **Your own rules** in `<data folder>\rules\*.json`.

A user rule with the same `id` as a bundled rule is skipped and reported,
so neither can silently replace the other.

## Outcomes

| Outcome | Meaning |
| --- | --- |
| Match | Every condition of a rule held for an item on a build the rule covers. |
| Needs review | The item matched the rule's identity, but a version needed to decide could not be read. Not counted as a match. |
| No matching known issue in the currently loaded knowledge base | No rule matched. This is **not** evidence that the computer is compatible: the rules cover a handful of published issues. |
| Nothing assessed | Rules are loaded, but none of the inventories they target has been collected on Windows yet. |
| Not assessed | Per inventory and per rule: the inventory was not collected on Windows, no rules target it, the Windows build is unknown, or the build is outside the rule. |

The Compatibility page and the MCP tool `get_compatibility_findings` show
coverage per inventory (items, rules applicable / loaded, matches) and the
applicability of every loaded rule, so an empty findings list always comes
with what was and was not checked. Inventory recorded on Linux or macOS is
never assessed.

Matching uses identity, never name similarity alone: driver rules match the
exact driver file name, service rules the exact service name. Conditions in
the source that the collector cannot check (for example whether
virtualization-based security is on) are listed in
`conditions_not_checked` and shown next to the finding, so a match reads as
"may be affected", not as a diagnosis. Severity is AppCompatCheck's rating;
Microsoft's status (open, mitigated, resolved) is shown separately.

## Pre-update check

The **Pre-update check** page (Investigate group), `GET /api/compatibility/preupdate?build=…`
and the MCP tool `check_windows_update` answer one question: what would the
loaded rules say about this computer at another Windows build?

- **Input:** a build such as `26300.10248` (build and revision) or `26300`.
  Anything else is rejected. Without the revision, rules with
  `windows_full_build` ranges report "needs the full build" instead of
  guessing.
- **What it does:** evaluates every loaded rule twice against the inventory as
  last collected, once at the stored build and once at the proposed one. It
  lists findings that would be new, findings that would no longer match, and
  each rule's applicability now and at the proposed build, with its reference.
- **What it does not do:** it downloads, installs and changes nothing, and it
  does not model what the update itself changes (new or removed drivers,
  features, or known issues not yet in the rules). Every result carries that
  limit, and a clean result is never presented as "safe to update".
- Inventory from a Linux or macOS machine is never assessed, as for the main
  report.

## Bundled pack (checked 2026-12-10)

| Rule | Target and match | Builds | Microsoft status |
| --- | --- | --- | --- |
| `msrh.pxhlpa64-boot`: Windows might not start with old PxHlpa64.sys | kernel driver file `PxHlpa64.sys`, file version < 3.1.17 | 26100.x, 26200.x, 26300.x | Mitigated (26H2 page) |
| `msrh.sql-linked-server-26h2`: SQL Server linked server connections might remain open | service `MSSQLSERVER` or `MSSQL$<instance>` | 26300.9711 up to (not including) 26300.10248 | Resolved in KB5135566 |
| `msrh.sql-linked-server-25h2`: the same issue on 25H2 | same | 26200.9711 and later | Confirmed (open) |
| `msrh.inpoutx64-games`: Some games become unresponsive when certain drivers are present | kernel driver file `inpoutx64.sys` | 26100.9168 and later, 26200.x | Resolved (driver block) |

Each rule's `notes` give the originating update and any inference (for
example where a 25H2 build bound was not on the page). Not turned into
rules: entries with no version or identity the collector reads (USB audio,
FSLogix, Teams/Outlook on ARM, the Samsung C: drive issue and others).

To update the pack: re-read each linked entry, update `status`,
`windows_full_build` and `last_verified`, bump `rule_version`, and keep the
tests in `tests/python/test_rules.py` passing.

## Rule format

```json
{
  "id": "vendor-advisory-2026-001",
  "title": "Contoso VPN before 5.2 fails on Windows 11 24H2",
  "category": "compatibility",
  "severity": "high",
  "target": "installed_apps",
  "match": { "name": "contoso vpn", "version": { "$version": "<5.2" } },
  "windows_build": ">=26100",
  "reference": "https://vendor.example/advisories/2026-001",
  "recommendation": "Update to 5.2 or later.",
  "source_title": "Contoso advisory 2026-001",
  "status": "open",
  "published": "2026-01-15",
  "last_verified": "2026-02-01",
  "conditions_not_checked": ["The split-tunnel option is enabled"]
}
```

(The example above is illustrative only and refers to no real product.)

- `category`: `compatibility`, `vulnerability`, `stability` or `performance`
- `target`: `installed_apps`, `drivers`, `kernel_drivers` or `services`
- `match`: every condition must hold. Conditions: plain text (case-insensitive
  substring), `$eq`, `$ne`, `$in`, `$regex` (≤200 chars, case-insensitive),
  `$version` (comma-separated `>=`, `>`, `<=`, `<`, `==`, `!=`), `$exists`
- `windows_build`: optional version range on the OS build number
- `windows_full_build`: optional list of ranges on build.revision (any one
  must hold), for example `[">=26300.9711,<26300.10248"]`
- A rule with a build condition is not assessed when the build is unknown.
- A version that cannot be parsed (for example `23H2`) never matches; with
  every other condition true the item is listed under "needs review".
- Optional provenance: `source_title`, `status` (`open`, `mitigated`,
  `resolved`), `published`, `last_verified`, `rule_version`, `notes`,
  `conditions_not_checked`.

Invalid files or rules are listed on the Compatibility page and in the MCP
`get_compatibility_findings` result; valid rules in the same folder still run.
