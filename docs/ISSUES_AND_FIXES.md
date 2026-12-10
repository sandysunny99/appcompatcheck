# Issues and fixes

Confirmed issues found since the 2.0 rebuild, mostly from the first runs on
the owner's Windows 11 laptop. Evidence is described in aggregate. No endpoint
inventory is copied into this repository.

| ID | Severity | Area | Status |
| --- | --- | --- | --- |
| ISS-01 | High | Process sampling speed on Windows | Fixed (#3, #5) |
| ISS-02 | Medium | Repeated events bury the incident list | Fixed (#4) |
| ISS-03 | Low | Store app publisher shown as a certificate subject | Fixed (#4) |
| ISS-04 | Medium | Driver rows with no details look like missing data | Fixed (this branch) |
| ISS-05 | Medium | Devices with the same name merged in snapshot comparisons | Fixed (this branch) |
| ISS-06 | Medium | A failed source would show its items as removed | Fixed (this branch) |
| ISS-07 | Low | Stopped manual and trigger-start services look like faults | Fixed (this branch) |
| ISS-08 | Medium | Exception text could reach API responses (CodeQL) | Fixed (#2) |

## ISS-01: process sampling took 11 s on the laptop
- **Evidence:** `verify-collector.ps1` reported `processes 11,174 ms` on the laptop. The hosted runner reported 168 ms.
- **Root cause:** psutil on Windows reads `num_threads()` from a system-wide process snapshot (`cext.proc_info`) and `status()` from another one (`cext.proc_is_suspended`). Both run once per process. `cpu_percent()` and `memory_info()` were also called outside `oneshot()`. See `psutil/_pswindows.py`.
- **Fix:**
  - All attributes are now read in one `process_iter` pass.
  - CPU % is computed from `cpu_times` deltas, keyed by `(pid, create_time)`.
  - Status and thread count are not collected on Windows. They show as "—".
  - Files: `src/appcompat/collector/processes.py`.
- **Tests:** `test_process_cpu_from_cpu_time_delta`, `test_windows_skips_snapshot_heavy_attributes`.
- **Verification on the laptop:** 11,174 ms, then 7,164 ms after #3, then 1,754 ms after #5.

## ISS-02: repeated events bury the incident list
- **Evidence:** about 190 of the 200 stored events came from two event IDs of one provider.
- **Fix:** the Incidents page now has a "Most frequent" table, grouped by provider and event ID. Events that have no message text say so instead of showing an empty box. A 32-bit status code in the subject also shows its hex form; for example, 3221225659 is shown as 0xC00000BB. The code is not given a meaning without the provider's documentation.
- **Files:** `apps/web/src/views/Investigate.tsx`, `apps/web/src/lib/format.ts`.
- **Tests:** `lib.test.ts` (events).

## ISS-03: Store app publisher shown as a certificate subject
- **Fix:** a readable `publisher_name` is taken from the subject. It uses O=, or else a CN= that is not just a GUID. The raw `publisher` is kept, so snapshot comparisons do not change.
- **Tests:** `test_appx_publisher_name`.

## ISS-04: driver rows with no details
- **Evidence:** about one row in nine had no class, version, provider, date or signature. Many were named "Bluetooth Peripheral Device" or after Bluetooth LE services.
- **Root cause:** `Win32_PnPSignedDriver` also lists device instances that have no driver package details (no INF, version or provider). Nothing failed during collection or parsing.
- **Fix:**
  - Each row now carries `has_driver`.
  - The page shows devices with driver details in the table, and the others in a separate collapsed list with an explanation.
  - The signature column reads "Signed", "Not signed" or "Not reported". Missing signature data is never treated as unsigned.
  - Files: `src/appcompat/collector/windows/cim.py`, `apps/web/src/views/Inventory.tsx`.
- **Still to confirm on the laptop:** whether the same devices also show no driver in Device Manager.

## ISS-05: devices with the same name were merged in comparisons
- **Root cause:** driver snapshots were keyed by device name plus INF. Nine devices with the same name and no INF became one.
- **Fix:**
  - Each row now has `device_key`: the first 16 hex characters of a SHA-256 of the device instance ID.
  - The instance ID itself is not stored, because it can contain a Bluetooth address or serial number.
  - Comparisons use `device_key` only when every item on both sides has one. Older snapshots fall back to the old key, so an upgrade does not show every device as removed and re-added.
- **Tests:** `test_drivers_keep_devices_without_driver_and_hide_instance_ids`, `test_driver_diff_uses_device_key_and_falls_back_for_old_snapshots`.

## ISS-06: a failed source would show its items as removed
- **Root cause:** if `Get-AppxPackage` failed once, that inventory had no Store apps, so the comparison listed all of them as removed.
- **Fix:** sources named in either snapshot's `missing` list are left out of added and removed. They are reported as `skipped_sources` in the API, the MCP tool and the UI.
- **Tests:** `test_diff_does_not_report_items_from_a_failed_source_as_removed`.

## ISS-07: service start settings
- **Fix:** three read-only registry values are now read from each service's key: `DelayedAutostart`, whether a `TriggerInfo` subkey exists, and `DependOnService`. The Services page shows the start setting (for example "manual (trigger)") and the declared dependencies. It also gains search and status filters, and says that a stopped manual or trigger-start service is normal.
- **Tests:** `test_service_config_from_registry_values`, plus the live Windows test.

## ISS-08: exception text in API responses
- **Fix:** rule-file problems now use fixed messages, and the details go to the server log. Collector errors pass through `redact_text`. This was a CodeQL `py/stack-trace-exposure` finding.

## ISS-09: Windows CI failed on main after faster process sampling
- **Root cause:** `time.monotonic()` advances about every 15.6 ms on Windows. Once a process sample took less than that, two back-to-back samples saw zero elapsed time, so every CPU % stayed empty (correctly: no rate without elapsed time).
- **Fix:** elapsed time uses `time.perf_counter()` (#7).
- **Tests:** `test_process_sample_excludes_command_lines` on the Windows runner; `test_process_cpu_from_cpu_time_delta` fakes the new clock.

## ISS-10: "no finding" could read as "compatible"
- **Root cause:** the Compatibility page showed "No rule matched the current inventory" with no word on what was checked, and there were no rules unless the user wrote them.
- **Fix:** a small bundled rule pack built by hand from Microsoft release-health entries; coverage per inventory; applicability per rule (applies, not for this build, build unknown, not collected); the outcome "No matching known issue in the currently loaded knowledge base", with the note that this is not evidence of compatibility; "needs review" when a version cannot be read; inventory from Linux or macOS is never assessed. Details in `COMPATIBILITY_RULES.md`.
- **Tests:** `test_bundled_pack_loads_and_every_rule_cites_microsoft`, `test_full_build_ranges_and_unknown_build`, `test_unreadable_version_is_needs_review_not_a_match`, `test_report_coverage_and_outcomes`, `test_user_rule_cannot_shadow_bundled_id`, `test_non_windows_inventory_is_not_assessed`, `test_bundled_rules_on_a_synthetic_windows_endpoint`.

## ISS-11: drivers that are not Plug and Play devices were invisible
- **Root cause:** `Win32_PnPSignedDriver` lists device driver packages only. Drivers such as `PxHlpa64.sys` or `inpoutx64.sys`, installed by applications as kernel services, never appeared, so no rule could check them.
- **Fix:** a new read-only `kernel_drivers` source reads `HKLM\SYSTEM\CurrentControlSet\Services` (Type 1 or 2) and the version resource of each driver file. Only the file name and a folder category are stored, not the full path. New page "Kernel drivers", API `/api/kernel-drivers`, MCP tool `get_kernel_drivers`, and snapshot comparison.
- **Tests:** `test_kernel_driver_paths_and_normalisation`, `test_kernel_drivers` (Windows runner).


## ISS-12: incident totals were the size of a page
- **Root cause:** the Command Center and the Incidents "Most frequent" table counted the events returned by `/api/events`. That endpoint returns at most 200, so on the owner's laptop the card showed "200" and the frequency table only covered the latest 200 events.
- **Fix:** new `GET /api/events/summary` (`Store.event_summary`) counts every stored event in the period in SQL, with the critical count and the top provider/event-id pairs. The Command Center and Incidents use it. The Incidents page says when its timeline shows only the latest events. When the event log has never been collected, the card says so instead of "No incidents recorded".
- **Tests:** `test_event_summary_counts_every_stored_event_not_a_page`, gateway bounds and auth in `test_query_bounds`, and the web test "command center shows the true incident total".

## ISS-13: event collection failed with exit code 3221225794
- **Seen on:** the owner's laptop, where the `events` source showed "exit code 3221225794" five minutes after a successful run.
- **Root cause:** 3221225794 is 0xC0000142, STATUS_DLL_INIT_FAILED. Windows could not initialise the new `powershell.exe` process, so it never ran the query. This is a known intermittent Windows condition for new console processes, for example under desktop-heap pressure after a long uptime. It is not a problem with the query.
- **Fix:** `run_json` retries once after 2 seconds when PowerShell fails to start with this status, and reports exit codes as readable text with NTSTATUS values in hex. This applies to every PowerShell-based source (events, CIM, AppX).
- **Tests:** `test_powershell_start_failure_is_retried_once_and_described`.
- **Open:** if the failure persists after a retry, the next step is to read the event log through the Windows API instead of starting PowerShell.

## ISS-14: stop-collector left the collector running
- **Seen on:** the owner's laptop. After an update, the dashboard showed "Not Found" because an older collector, started at 14:20, still held port 8765. Each new start failed to listen, and the browser kept reaching the old process.
- **Root cause:** the process tree is `powershell -> uv -> appcompat`. `stop-collector.ps1` stopped only the window and its direct children, so the `appcompat` process was orphaned.
- **Fix:**
  - `stop-collector.ps1` stops the whole tree (`taskkill /T`).
  - `start-collector.ps1` refuses to start when port 8765 is already in use and names the process holding it.
  - The gateway reports `api_level` in `/api/status`. The dashboard warns when the running collector is older than the dashboard files.
- **Tests:** a new CI step on the Windows runner starts the collector, waits for `/api/health`, stops it, and fails if any `appcompat` process or listener on 8765 remains. Plus the web test "warns when the running collector is older than the dashboard".


## ISS-15: dashboard pages were sent without a caching rule
- **Found while:** diagnosing a dashboard on the owner's laptop that still showed the previous build after PR 13. The same page appeared in a private window, so the browser cache was not the cause there. That case is tracked separately.
- **Root cause of this issue:** the gateway sent `index.html` without a `Cache-Control` header. Browsers may then reuse a stored copy without asking the server, which can show an old build after an update.
- **Fix:** `index.html` and other non-API pages are sent with `Cache-Control: no-cache`, so the browser checks for a new version on every load. Files under `/assets/` are named by content hash, so they get `max-age=31536000, immutable`. API responses stay `no-store`.
- **Tests:** `test_dashboard_shell_is_revalidated_and_assets_are_immutable`.

## ISS-16: Knowledge network opened too far out, or far too close under reduced motion
- **Seen on:** the owner's laptop (664 nodes, 726 relations). The main group was a small cluster in the middle of empty space. Re-checking the reduced-motion screenshot from PR 13 showed the camera inside the graph, with a few nodes filling the view. The earlier check had only confirmed that something was drawn.
- **Root causes:**
  - Unconnected groups had nothing pulling them in, so they drifted far out and the fit included them.
  - Under reduced motion, the fit ran in the same frame as the layout, before the node objects had their positions, so every node looked as if it were at the origin.
- **Fix:** a weak centring force, set before the data arrives. The fit now waits two frames and is skipped for the empty placeholder data.
- **Tests:** screenshots of the default and reduced-motion states with a synthetic 74-node fixture in headless Chromium.

