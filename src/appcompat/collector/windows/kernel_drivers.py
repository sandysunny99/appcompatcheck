"""Kernel and file-system drivers registered as services (read-only).

Win32_PnPSignedDriver only covers Plug and Play devices. Many drivers that
matter for compatibility (disc-burning filters, anti-cheat, RGB lighting,
security software) are non-PnP drivers registered under
HKLM\\SYSTEM\\CurrentControlSet\\Services with Type 1 (kernel) or 2 (file
system). For each one this reads the registry values and the version
resource of its image file.

Only the image *file name* is kept, never the full path, and the location is
reduced to a category, because third-party driver paths can contain a user
profile folder.
"""

from __future__ import annotations

import ntpath
import os
import sys
from typing import Any

from appcompat.collector.windows import WindowsOnlyError

SERVICES_KEY = r"SYSTEM\CurrentControlSet\Services"
DRIVER_TYPES = {1: "kernel", 2: "file_system"}
START_TYPES = {0: "boot", 1: "system", 2: "automatic", 3: "manual", 4: "disabled"}


def resolve_image_path(image_path: str | None, name: str, system_root: str) -> str:
    """Absolute path of a driver image from its ImagePath registry value."""
    text = (image_path or "").strip().strip('"')
    if not text:
        return ntpath.join(system_root, "System32", "drivers", f"{name}.sys")
    lower = text.lower()
    if lower.startswith("\\??\\"):
        return text[4:]
    if lower.startswith("\\systemroot\\"):
        return ntpath.join(system_root, text[len("\\systemroot\\") :])
    if lower.startswith("%systemroot%\\"):
        return ntpath.join(system_root, text[len("%systemroot%\\") :])
    if lower.startswith("system32\\") or lower.startswith("syswow64\\"):
        return ntpath.join(system_root, text)
    return text


def location_category(path: str, system_root: str) -> str:
    """'system_drivers', 'windows' or 'other'. The full path is not stored."""
    p = ntpath.normcase(ntpath.normpath(path))
    root = ntpath.normcase(ntpath.normpath(system_root))
    if p.startswith(ntpath.join(root, "system32", "drivers")):
        return "system_drivers"
    if p.startswith(root):
        return "windows"
    return "other"


def _display_name(value: Any) -> str | None:
    # "@file.sys,-100" is an indirect resource string, not a readable name.
    if not isinstance(value, str) or not value.strip() or value.startswith("@"):
        return None
    return value.strip()


def normalize_driver(
    name: str,
    values: dict[str, Any],
    system_root: str,
    file_info: dict[str, Any] | None,
) -> dict[str, Any] | None:
    driver_type = DRIVER_TYPES.get(values.get("Type"))  # type: ignore[arg-type]
    if driver_type is None:
        return None
    path = resolve_image_path(values.get("ImagePath"), name, system_root)
    start = values.get("Start")
    info = file_info or {}
    return {
        "name": name,
        "display_name": _display_name(values.get("DisplayName")),
        "type": driver_type,
        "start_type": START_TYPES.get(start) if isinstance(start, int) else None,
        "image": ntpath.basename(path) or None,
        "location": location_category(path, system_root),
        "file_present": info.get("present"),
        "file_version": info.get("file_version"),
        "company": info.get("company"),
        "product": info.get("product"),
    }


def _version_info(path: str) -> dict[str, Any]:
    """File version and company from the image's version resource."""
    if not os.path.isfile(path):
        return {"present": False}
    try:
        import win32api  # type: ignore[import-untyped,import-not-found,unused-ignore]

        fixed = win32api.GetFileVersionInfo(path, "\\")
        ms, ls = fixed["FileVersionMS"], fixed["FileVersionLS"]
        version = f"{ms >> 16}.{ms & 0xFFFF}.{ls >> 16}.{ls & 0xFFFF}"
        strings: dict[str, Any] = {}
        translations = win32api.GetFileVersionInfo(path, "\\VarFileInfo\\Translation") or []
        if translations:
            lang, codepage = translations[0]
            for key in ("CompanyName", "ProductName"):
                try:
                    value = win32api.GetFileVersionInfo(
                        path, f"\\StringFileInfo\\{lang:04x}{codepage:04x}\\{key}"
                    )
                except Exception:  # noqa: S112 - a missing string is normal
                    continue
                if isinstance(value, str) and value.strip():
                    strings[key] = value.strip()
        return {
            "present": True,
            "file_version": version,
            "company": strings.get("CompanyName"),
            "product": strings.get("ProductName"),
        }
    except Exception:
        # No version resource, or the file cannot be opened by this user.
        return {"present": True}


def read_kernel_drivers() -> list[dict[str, Any]]:
    if sys.platform != "win32":
        raise WindowsOnlyError("Kernel drivers are read from the Windows registry")
    import winreg

    system_root = os.environ.get("SYSTEMROOT") or r"C:\Windows"
    drivers: list[dict[str, Any]] = []
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, SERVICES_KEY, 0, winreg.KEY_READ) as root:
        index = 0
        while True:
            try:
                name = winreg.EnumKey(root, index)
            except OSError:
                break
            index += 1
            try:
                with winreg.OpenKey(root, name, 0, winreg.KEY_READ) as key:
                    values: dict[str, Any] = {}
                    for value_name in ("Type", "Start", "ImagePath", "DisplayName"):
                        try:
                            values[value_name] = winreg.QueryValueEx(key, value_name)[0]
                        except OSError:
                            continue
            except OSError:
                continue
            if values.get("Type") not in DRIVER_TYPES:
                continue
            path = resolve_image_path(values.get("ImagePath"), name, system_root)
            row = normalize_driver(name, values, system_root, _version_info(path))
            if row:
                drivers.append(row)
    drivers.sort(key=lambda d: str(d["name"]).lower())
    return drivers
