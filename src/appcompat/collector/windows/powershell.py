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
from typing import Any

from appcompat.collector.windows import WindowsOnlyError


class PowerShellError(RuntimeError):
    pass


def _executable() -> str:
    for name in ("powershell.exe", "pwsh.exe"):
        found = shutil.which(name)
        if found:
            return found
    raise PowerShellError("PowerShell was not found on PATH")


def run_json(script: str, timeout: float = 60.0) -> list[dict[str, Any]]:
    if sys.platform != "win32":
        raise WindowsOnlyError("PowerShell/CIM queries run on Windows only")
    completed = subprocess.run(  # noqa: S603 - fixed executable and constant script, no shell
        [_executable(), "-NoProfile", "-NonInteractive", "-Command", script],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )
    if completed.returncode != 0:
        raise PowerShellError(completed.stderr.strip()[:500] or f"exit code {completed.returncode}")
    return parse_json_rows(completed.stdout)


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
