"""Running processes: name, PID and resource use. No command lines or
usernames are collected; executable paths are reduced to file names."""

from __future__ import annotations

import os
from typing import Any

import psutil


class ProcessSampler:
    """psutil reports per-process CPU relative to the previous call, so the
    sampler keeps Process objects between samples. A process seen for the
    first time has cpu_percent None rather than an invented 0."""

    def __init__(self) -> None:
        self._known: dict[int, psutil.Process] = {}

    def sample(self, limit: int = 50) -> list[dict[str, Any]]:
        seen: dict[int, psutil.Process] = {}
        rows: list[dict[str, Any]] = []
        for proc in psutil.process_iter(["pid", "name", "exe", "create_time", "status", "num_threads"]):
            try:
                previous = self._known.get(proc.pid)
                current = previous if previous is not None and previous.is_running() else proc
                cpu = current.cpu_percent(interval=None)
                mem = current.memory_info().rss
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue
            seen[proc.pid] = current
            info = proc.info
            exe = info.get("exe")
            rows.append(
                {
                    "pid": info["pid"],
                    "name": info.get("name") or (os.path.basename(exe) if exe else None),
                    "executable": os.path.basename(exe) if exe else None,
                    "status": info.get("status"),
                    "threads": info.get("num_threads"),
                    "started_at": info.get("create_time"),
                    "cpu_percent": round(cpu, 1) if previous is not None else None,
                    "memory_rss_bytes": mem,
                }
            )
        self._known = seen
        rows.sort(key=lambda r: r["memory_rss_bytes"], reverse=True)
        return rows[:limit]
