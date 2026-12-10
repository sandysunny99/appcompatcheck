"""Windows services (psutil's read-only service enumeration), plus three
read-only registry values per service: delayed start, trigger start and the
declared dependencies (DependOnService)."""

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
        config = _read_service_config(str(info.get("name") or ""))
        services.append(
            {
                "name": info.get("name"),
                "display_name": info.get("display_name"),
                "status": info.get("status"),
                "start_type": info.get("start_type"),
                "pid": info.get("pid"),
                "executable": _executable_name(binpath),
                **config,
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


_SERVICES_KEY = r"SYSTEM\CurrentControlSet\Services"


def service_config(values: dict[str, Any], has_trigger_info: bool) -> dict[str, Any]:
    """Normalise the registry values of one service key that was read."""
    delayed = values.get("DelayedAutostart", 0)
    depends = values.get("DependOnService") or []
    if isinstance(depends, str):
        depends = [depends]
    return {
        "delayed_start": bool(delayed) if isinstance(delayed, int) else None,
        "trigger_start": has_trigger_info,
        "depends_on": sorted({d for d in depends if isinstance(d, str) and d}),
    }


def _read_service_config(name: str) -> dict[str, Any]:
    unknown = {"delayed_start": None, "trigger_start": None, "depends_on": None}
    if sys.platform != "win32" or not name:
        return unknown
    import winreg

    try:
        key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, f"{_SERVICES_KEY}\\{name}", 0, winreg.KEY_READ)
    except OSError:
        return unknown
    with key:
        values: dict[str, Any] = {}
        for value_name in ("DelayedAutostart", "DependOnService"):
            try:
                values[value_name] = winreg.QueryValueEx(key, value_name)[0]
            except OSError:
                continue
        try:
            winreg.OpenKey(key, "TriggerInfo", 0, winreg.KEY_READ).Close()
            has_trigger = True
        except OSError:
            has_trigger = False
    return service_config(values, has_trigger)
