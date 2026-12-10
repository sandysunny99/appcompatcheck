# Data collection

All collection is read-only and runs as the signed-in user without
administrator rights.

| Source | What | How | Default interval |
| --- | --- | --- | --- |
| Metrics | CPU %, memory, disk read/write B/s, network sent/received B/s, battery | psutil | 5 s (×3 on battery below 40 %) |
| Processes | Top 50 by memory: name, PID, executable file name, CPU %, RSS; status and threads on macOS/Linux only (on Windows they cost a system-wide snapshot per process, so they show as —) | psutil | 30 s (×3 on low battery); kept 24 h |
| System profile | Windows edition, version, build/UBR, architecture, CPU, memory, disks, GPUs, boot time | registry, psutil, CIM `Win32_VideoController` | 6 h and at start |
| Installed applications | Name, version, publisher, install date, scope | registry Uninstall keys (HKLM 64/32-bit, HKCU) + `Get-AppxPackage` | 6 h and at start |
| Drivers | Device, class, version, provider, date, signature, whether driver details exist, and a hashed device key (the instance ID itself is not stored) | CIM `Win32_PnPSignedDriver` | 6 h and at start |
| Kernel drivers | Kernel and file system drivers registered with Windows, including non-Plug and Play ones: service name, display name, start type, driver file name and folder category (System32\drivers, Windows, other), whether the file exists, file version, company and product from the file's version resource | registry `HKLM\SYSTEM\CurrentControlSet\Services` (Type 1 or 2), `GetFileVersionInfo` (pywin32) | 6 h and at start |
| Services | Name, display name, status, start type, binary file name; delayed-start and trigger-start flags and declared dependencies (registry, read-only) | psutil (Service Control Manager), `HKLM\SYSTEM\CurrentControlSet\Services` | 60 s |
| Events | Application Error 1000, WER 1001, Application Hang 1002; System log critical/error | `Get-WinEvent`, last 14 days, max 500 per log per query | 5 min |

Not collected: command lines, user names of processes, window titles,
keystrokes, screenshots, clipboard, browser history, document contents,
network destinations. `Win32_Product` is never queried (it can trigger MSI
repairs).

Retention: metrics 7 days, process snapshots 24 hours, other snapshots kept
until the user deletes the database. Collector runs (source name, finish
time, measured duration, success, redacted error text) are kept for the last
500 runs of each source and feed the Collector diagnostics page. Intervals and retention are in
`config.json`.

Not yet implemented: file metadata for approved folders, GPU utilisation,
Windows Update history, reliability monitor data. The settings key
`approved_directories` exists and is empty by default.
