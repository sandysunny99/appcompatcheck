"""Windows Event Log: application crashes and hangs, and system errors.

Queries are bounded by time and count. Messages are redacted (user profile
names, e-mail addresses) and truncated before storage.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from appcompat.collector.windows.powershell import run_json
from appcompat.privacy import redact_text

MAX_EVENTS_PER_QUERY = 500

_SELECT = (
    "Select-Object RecordId, Id, ProviderName, Level, LogName, "
    "@{n='TimeCreated';e={ $_.TimeCreated.ToUniversalTime().ToString('o') }}, "
    "@{n='Subject';e={ if ($_.Properties.Count -gt 0) { [string]$_.Properties[0].Value } else { $null } }}, "
    "@{n='Message';e={ if ($_.Message) { $_.Message.Substring(0, [Math]::Min(1500, $_.Message.Length)) } else { '' } }}"
)


def events_script(days: int) -> str:
    days = max(1, min(int(days), 90))
    return (
        f"$since = (Get-Date).AddDays(-{days}); "
        "$app = Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1001,1002; StartTime=$since} "
        f"-MaxEvents {MAX_EVENTS_PER_QUERY} -ErrorAction SilentlyContinue; "
        "$sys = Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2; StartTime=$since} "
        f"-MaxEvents {MAX_EVENTS_PER_QUERY} -ErrorAction SilentlyContinue; "
        f"@($app) + @($sys) | Where-Object {{ $_ }} | {_SELECT} | ConvertTo-Json -Depth 2 -Compress"
    )


def categorize(log: str, event_id: int, provider: str, level: int | None) -> str:
    if log == "Application":
        if event_id == 1000 and provider == "Application Error":
            return "app_crash"
        if event_id == 1002 and provider == "Application Hang":
            return "app_hang"
        if event_id == 1001 and provider == "Windows Error Reporting":
            return "error_report"
        return "application"
    if provider == "Microsoft-Windows-Kernel-Power" and event_id == 41:
        return "unexpected_shutdown"
    if provider in {"BugCheck", "Microsoft-Windows-WER-SystemErrorReporting"}:
        return "bugcheck"
    if event_id in {7000, 7001, 7009, 7011, 7023, 7024, 7031, 7034}:
        return "service_failure"
    if provider == "Microsoft-Windows-WindowsUpdateClient":
        return "windows_update"
    return "system_critical" if level == 1 else "system_error"


_LEVELS = {1: "critical", 2: "error", 3: "warning", 4: "information"}


def parse_events(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for r in rows:
        try:
            record_id = int(r["RecordId"])
            event_id = int(r["Id"])
            time_created = datetime.fromisoformat(str(r["TimeCreated"])).timestamp()
        except (KeyError, TypeError, ValueError):
            continue
        log = str(r.get("LogName") or "")
        provider = str(r.get("ProviderName") or "")
        level = r.get("Level") if isinstance(r.get("Level"), int) else None
        subject = r.get("Subject")
        events.append(
            {
                "log": log,
                "record_id": record_id,
                "event_id": event_id,
                "provider": provider,
                "level": _LEVELS.get(level or 0, "unknown"),
                "category": categorize(log, event_id, provider, level),
                "time_created": time_created,
                "subject": redact_text(str(subject), 260) if subject else None,
                "message": redact_text(str(r.get("Message") or "")),
            }
        )
    return events


def read_events(days: int) -> list[dict[str, Any]]:
    return parse_events(run_json(events_script(days), timeout=120))
