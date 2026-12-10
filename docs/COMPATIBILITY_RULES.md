# Compatibility rules

AppCompatCheck ships no built-in list of "known issues". Findings come only
from rules you place in `<data folder>\rules\*.json`. Each rule must cite
the advisory, release note or vendor document it is based on.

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
  "recommendation": "Update to 5.2 or later."
}
```

(The example above is illustrative only and refers to no real product.)

- `category`: `compatibility`, `vulnerability`, `stability` or `performance`
- `target`: `installed_apps`, `drivers` or `services`
- `match`: every condition must hold. Conditions: plain text (case-insensitive
  substring), `$eq`, `$ne`, `$in`, `$regex` (≤200 chars, case-insensitive),
  `$version` (comma-separated `>=`, `>`, `<=`, `<`, `==`, `!=`), `$exists`
- `windows_build`: optional version range on the OS build number
- A version that cannot be parsed (for example `23H2`) never matches.

Invalid files or rules are listed on the Compatibility page and in the MCP
`get_compatibility_findings` result; valid rules in the same folder still run.
