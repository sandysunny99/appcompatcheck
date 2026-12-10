# AI investigation

Claude investigates through the MCP tools; AppCompatCheck does not call an
LLM itself and works fully without one.

## How an answer should be built
1. Read collector health first (`get_collector_status`): stale or missing
   sources limit what can be said.
2. Pull only the evidence the question needs (metrics history, processes,
   events, snapshot diffs, rule findings).
3. Separate **observations** (stored data), **correlations** (things that
   happened close together) and **hypotheses** (possible causes).
4. Cite provenance: source, platform, collection time.
5. Say what is missing instead of filling gaps.

## Example questions the current tools can answer
- Which processes use the most memory right now? (`list_running_processes`)
- How has CPU and memory looked over the last hour? (`get_performance_history`)
- Which applications crashed or hung this week? (`get_recent_crashes`)
- What changed in installed apps or drivers recently? (`compare_endpoint_snapshots`)
- Do any of my rules flag an installed application? (`get_compatibility_findings`)
- What changed on this computer before these crashes started? (`get_incident_timeline`; it lists changes recorded before an incident, which is not evidence that they caused it)
- Would the loaded rules flag anything if I moved to build 26300.10248? (`check_windows_update`; it installs nothing, and no finding does not mean the update is safe)

## Not yet supported
Questions about file storage and duplicates, repositories and dependency
vulnerabilities, Windows Update history, and external advisories need tools
that do not exist yet ([DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md)).
No private file contents, memory dumps or credentials are ever exposed to
the model by these tools.
