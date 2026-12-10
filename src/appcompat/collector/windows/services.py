"""Windows services (psutil's read-only service enumeration)."""

from __future__ import annotations

import sys
from typing import Any

import psutil

from appcompat.collector.windows import WindowsOnlyError


def read_services() -> list[dict[str, Any]]:
    if sys.platform != "win32":
        raise WindowsOnlyError("Windows services are only available on Windows")
    services: list[dict[str, Any]] = []
    for service in psutil.win_service_iter():  # type: ignore[attr-defined,unused-ignore]
        try:
            info = service.as_dict()
        except (psutil.NoSuchProcess, psutil.AccessDenied, OSError):
            continue
        binpath = info.get("binpath") or ""
        services.append(
            {
                "name": info.get("name"),
                "display_name": info.get("display_name"),
                "status": info.get("status"),
                "start_type": info.get("start_type"),
                "pid": info.get("pid"),
                "executable": _executable_name(binpath),
            }
        )
    services.sort(key=lambda s: str(s["name"]).lower())
    return services


def _executable_name(binpath: str) -> str | None:
    """File name of the service binary, without arguments or directories."""
    text = binpath.strip()
    if not text:
        return None
    if text.startswith('"'):
        end = text.find('"', 1)
        text = text[1:end] if end > 0 else text[1:]
    else:
        lower = text.lower()
        cut = lower.find(".exe")
        text = text[: cut + 4] if cut >= 0 else text.split(" ")[0]
    return text.replace("/", "\\").split("\\")[-1] or None
