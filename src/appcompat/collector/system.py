"""System profile: operating system, CPU, memory, disks.

Every value comes from the running host. On a non-Windows host the profile
says so (``platform``); it is never presented as Windows data.
"""

from __future__ import annotations

import platform
import socket
import sys
import time
from typing import Any

import psutil

from appcompat.collector.windows import registry


def collect_system_profile() -> tuple[dict[str, Any], list[str]]:
    missing: list[str] = []
    uname = platform.uname()
    try:
        swap_total: int | None = psutil.swap_memory().total
    except (OSError, RuntimeError, psutil.Error):
        # Windows can deny the PDH counter even when physical memory is available.
        swap_total = None
        missing.append("memory.swap_total_bytes")
    profile: dict[str, Any] = {
        "platform": sys.platform,
        "hostname": socket.gethostname(),
        "os": {
            "system": uname.system,
            "release": uname.release,
            "version": uname.version,
            "architecture": uname.machine,
        },
        "cpu": {
            "model": platform.processor() or None,
            "physical_cores": psutil.cpu_count(logical=False),
            "logical_cores": psutil.cpu_count(logical=True),
        },
        "memory": {
            "total_bytes": psutil.virtual_memory().total,
            "swap_total_bytes": swap_total,
        },
        "boot_time": psutil.boot_time(),
        "disks": _disks(missing),
    }
    try:
        freq = psutil.cpu_freq()
        profile["cpu"]["max_mhz"] = round(freq.max, 1) if freq and freq.max else None
    except (OSError, NotImplementedError):
        profile["cpu"]["max_mhz"] = None
        missing.append("cpu.max_mhz")

    if sys.platform == "win32":
        windows = registry.read_windows_version()
        if windows is None:
            missing.append("os.windows")
        else:
            profile["os"]["windows"] = windows
    profile["collected_at"] = time.time()
    return profile, missing


def _disks(missing: list[str]) -> list[dict[str, Any]]:
    disks: list[dict[str, Any]] = []
    for part in psutil.disk_partitions(all=False):
        try:
            usage = psutil.disk_usage(part.mountpoint)
        except (PermissionError, OSError):
            missing.append(f"disk:{part.mountpoint}")
            continue
        disks.append(
            {
                "mountpoint": part.mountpoint,
                "filesystem": part.fstype,
                "total_bytes": usage.total,
                "used_bytes": usage.used,
                "free_bytes": usage.free,
                "percent": usage.percent,
            }
        )
    return disks
