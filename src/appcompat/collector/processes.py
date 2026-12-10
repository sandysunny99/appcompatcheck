"""Running processes: name, PID and resource use. No command lines or
usernames are collected; executable paths are reduced to file names."""

from __future__ import annotations

import os
import sys
import time
from typing import Any

import psutil

ATTRS = ["pid", "name", "exe", "create_time", "status", "num_threads", "cpu_times", "memory_info"]
# On Windows psutil reads num_threads from a system-wide process snapshot
# (NtQuerySystemInformation) and status from another one, once per process.
# With a few hundred processes that took seconds on a real laptop, so these
# two fields are not collected there and are reported as None.
WINDOWS_SKIPPED_ATTRS = frozenset({"status", "num_threads"})


def attrs_for_platform(platform: str = sys.platform) -> list[str]:
    if platform == "win32":
        return [a for a in ATTRS if a not in WINDOWS_SKIPPED_ATTRS]
    return list(ATTRS)


class ProcessSampler:
    """Samples every process once, reading all attributes in a single
    ``process_iter`` pass. psutil reads the listed attributes inside one
    ``oneshot()`` per process; on Windows that matters because a process the
    user cannot open is read through a system-wide snapshot, and calling
    ``cpu_percent()``/``memory_info()`` separately repeated that snapshot.

    CPU percent is computed from the change in CPU time between two samples
    (the same definition psutil's ``cpu_percent`` uses: 100 = one full core).
    A process seen for the first time, or whose CPU time could not be read,
    has ``cpu_percent`` None rather than an invented 0. Previous CPU times
    are keyed by (pid, create_time) so a reused PID is not mixed up.
    Elapsed time uses ``perf_counter``: on Windows ``monotonic`` ticks about
    every 15.6 ms, so two quick samples could see zero elapsed time."""

    def __init__(self) -> None:
        self._previous: dict[tuple[int, float | None], float] = {}
        self._previous_at: float | None = None

    def sample(self, limit: int = 50) -> list[dict[str, Any]]:
        now = time.perf_counter()
        elapsed = now - self._previous_at if self._previous_at is not None else None
        current: dict[tuple[int, float | None], float] = {}
        rows: list[dict[str, Any]] = []
        for proc in psutil.process_iter(attrs_for_platform(), ad_value=None):
            info = proc.info
            mem = info.get("memory_info")
            if mem is None:
                continue  # memory could not be read: nothing useful to rank by
            key = (info["pid"], info.get("create_time"))
            times = info.get("cpu_times")
            cpu: float | None = None
            if times is not None:
                total = float(times.user + times.system)
                current[key] = total
                before = self._previous.get(key)
                if before is not None and elapsed and elapsed > 0 and total >= before:
                    cpu = round((total - before) / elapsed * 100, 1)
            exe = info.get("exe")
            rows.append(
                {
                    "pid": info["pid"],
                    "name": info.get("name") or (os.path.basename(exe) if exe else None),
                    "executable": os.path.basename(exe) if exe else None,
                    "status": info.get("status"),
                    "threads": info.get("num_threads"),
                    "started_at": info.get("create_time"),
                    "cpu_percent": cpu,
                    "memory_rss_bytes": mem.rss,
                }
            )
        self._previous = current
        self._previous_at = now
        rows.sort(key=lambda r: r["memory_rss_bytes"], reverse=True)
        return rows[:limit]
