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
