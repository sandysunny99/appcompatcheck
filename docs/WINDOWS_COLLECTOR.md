# Windows collector

## Install and run
See the quick start in the [README](../README.md). Scripts in
`scripts/windows/`:

| Script | Effect |
| --- | --- |
| `setup.ps1` | `uv sync --locked --no-dev`, `appcompat init`, builds the dashboard if Node.js is present |
| `verify-collector.ps1` | Collects every source once and prints OK/FAILED per source; exit code 1 on failure |
| `start-collector.ps1` | Starts `appcompat serve` in a minimized PowerShell window as the current user, records its PID |
| `stop-collector.ps1` | Stops only that window and its child process |
| `uninstall.ps1` | Stops it; deletes the data folder only with `-RemoveData` (asks for confirmation) |

The scripts do not change execution policy. If your policy blocks local
scripts, run the equivalent commands by hand (`uv run appcompat ...`).
No service, scheduled task or autostart entry is created; persistent
background running needs a separate decision.

## Verifying on your laptop
1. Run `.\scripts\windows\verify-collector.ps1`. Every source should be OK.
2. Start the collector and open the dashboard. Check that:
   - Overview shows your Windows edition and build (compare with `winver`),
   - Applications lists what Settings → Apps → Installed apps lists,
   - Drivers matches Device Manager versions for a device you know,
   - CPU/memory track Task Manager within a few percent.
3. Note any difference in an issue; include the source name, not your data.

## What CI validates
The `CI (Windows)` workflow runs the Windows-only tests and
`verify-collector.ps1` on GitHub's `windows-2025` image. That proves the
registry, CIM, service and Event Log code paths work on real Windows Server;
it does not prove behaviour on Windows 11 client editions, on battery, or
after sleep/resume. Those need the laptop check above.
