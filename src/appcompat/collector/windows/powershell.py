"""Run fixed, read-only PowerShell queries and parse their JSON output.

Only the constant scripts defined in this package are ever executed; no
user, file or network input reaches the command line. -Command is used
without -ExecutionPolicy: execution policy governs script files, so it is
neither needed nor bypassed.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import time
from typing import Any

from appcompat.collector.windows import WindowsOnlyError


class PowerShellError(RuntimeError):
    pass


# Windows NTSTATUS codes that mean the PowerShell process never started its
# work. STATUS_DLL_INIT_FAILED is seen intermittently when Windows cannot
# initialise a new console process (for example under desktop-heap pressure);
# one later attempt usually succeeds.
STATUS_DLL_INIT_FAILED = 0xC0000142
TRANSIENT_START_FAILURES = {STATUS_DLL_INIT_FAILED}
RETRY_DELAY_SECONDS = 2.0
_KNOWN_STATUS = {STATUS_DLL_INIT_FAILED: "PowerShell could not start (0xC0000142, STATUS_DLL_INIT_FAILED)"}


def describe_exit_code(code: int) -> str:
    """Readable text for a process exit code; NTSTATUS values as hex."""
    unsigned = code & 0xFFFFFFFF
    if unsigned in _KNOWN_STATUS:
        return _KNOWN_STATUS[unsigned]
    if unsigned >= 0xC0000000:
        return f"PowerShell ended with status 0x{unsigned:08X}"
    return f"PowerShell exit code {code}"


def _executable() -> str:
    for name in ("powershell.exe", "pwsh.exe"):
        found = shutil.which(name)
        if found:
            return found
    raise PowerShellError("PowerShell was not found on PATH")


def run_json(script: str, timeout: float = 60.0) -> list[dict[str, Any]]:
    if sys.platform != "win32":
        raise WindowsOnlyError("PowerShell/CIM queries run on Windows only")
    completed = _run(script, timeout)
    if (completed.returncode & 0xFFFFFFFF) in TRANSIENT_START_FAILURES:
        time.sleep(RETRY_DELAY_SECONDS)
        completed = _run(script, timeout)
    if completed.returncode != 0:
        raise PowerShellError(completed.stderr.strip()[:500] or describe_exit_code(completed.returncode))
    return parse_json_rows(completed.stdout)


def _run(script: str, timeout: float) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603 - fixed executable and constant script, no shell
        [_executable(), "-NoProfile", "-NonInteractive", "-Command", script],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )


def parse_json_rows(output: str) -> list[dict[str, Any]]:
    """ConvertTo-Json emits nothing for no rows, an object for one row and an
    array for several; normalise all three to a list."""
    text = output.strip()
    if not text:
        return []
    data = json.loads(text)
    if isinstance(data, dict):
        return [data]
    if isinstance(data, list):
        return [row for row in data if isinstance(row, dict)]
    raise PowerShellError("Unexpected PowerShell JSON output")
