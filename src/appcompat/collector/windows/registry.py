"""Registry readers (stdlib winreg, read-only keys).

Installed applications come from the Uninstall keys, as Windows' own
"Installed apps" list does. Win32_Product is deliberately not used: querying
it triggers MSI consistency checks that can reconfigure installed products.
"""

from __future__ import annotations

import sys
from typing import Any

from appcompat.collector.windows import WindowsOnlyError

UNINSTALL_SUBKEY = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"
VERSION_SUBKEY = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"

_APP_FIELDS = {
    "DisplayName": "name",
    "DisplayVersion": "version",
    "Publisher": "publisher",
    "InstallDate": "install_date",
    "EstimatedSize": "estimated_size_kb",
}


def windows_display_name(product_name: str | None, build: int | None) -> str | None:
    """Windows 11 still reports ProductName "Windows 10 ..." in the registry;
    Microsoft identifies Windows 11 by build 22000 or later."""
    if product_name is None:
        return None
    if build is not None and build >= 22000 and product_name.startswith("Windows 10"):
        return "Windows 11" + product_name[len("Windows 10") :]
    return product_name


def parse_windows_version(values: dict[str, Any]) -> dict[str, Any]:
    build_text = values.get("CurrentBuildNumber") or values.get("CurrentBuild")
    build = int(build_text) if isinstance(build_text, str) and build_text.isdigit() else None
    ubr = values.get("UBR")
    return {
        "product_name": windows_display_name(values.get("ProductName"), build),
        "registry_product_name": values.get("ProductName"),
        "edition_id": values.get("EditionID"),
        "display_version": values.get("DisplayVersion") or values.get("ReleaseId"),
        "build": build,
        "ubr": ubr if isinstance(ubr, int) else None,
        "full_build": f"{build}.{ubr}" if build is not None and isinstance(ubr, int) else None,
        "installation_type": values.get("InstallationType"),
    }


def normalize_uninstall_entry(
    key_name: str, values: dict[str, Any], scope: str, view: str
) -> dict[str, Any] | None:
    """Turn one Uninstall registry key into an application record, or None
    when Windows itself would not list it (system components, updates)."""
    name = values.get("DisplayName")
    if not isinstance(name, str) or not name.strip():
        return None
    if values.get("SystemComponent") == 1:
        return None
    if values.get("ParentKeyName") or values.get("ReleaseType") in {"Update", "Hotfix", "Security Update"}:
        return None
    app: dict[str, Any] = {
        "id": f"{scope}:{view}:{key_name}",
        "source": "registry",
        "scope": scope,
        "view": view,
    }
    for reg_name, field in _APP_FIELDS.items():
        value = values.get(reg_name)
        app[field] = value.strip() if isinstance(value, str) else value
    app["name"] = name.strip()
    return app


def dedupe_apps(apps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The same product can appear in several hives and views; keep one per
    (name, version, publisher)."""
    seen: set[tuple[str, str, str]] = set()
    unique: list[dict[str, Any]] = []
    for app in sorted(apps, key=lambda a: (a["name"].lower(), str(a.get("version") or ""))):
        key = (app["name"].lower(), str(app.get("version") or ""), str(app.get("publisher") or "").lower())
        if key in seen:
            continue
        seen.add(key)
        unique.append(app)
    return unique


def _read_values(key: Any) -> dict[str, Any]:
    if sys.platform != "win32":
        raise WindowsOnlyError("The registry exists on Windows only")
    import winreg

    values: dict[str, Any] = {}
    index = 0
    while True:
        try:
            name, data, _kind = winreg.EnumValue(key, index)
        except OSError:
            break
        values[name] = data
        index += 1
    return values


def read_windows_version() -> dict[str, Any] | None:
    if sys.platform != "win32":
        return None
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, VERSION_SUBKEY, 0, winreg.KEY_READ) as key:
            return parse_windows_version(_read_values(key))
    except OSError:
        return None


def read_installed_apps() -> list[dict[str, Any]]:
    if sys.platform != "win32":
        raise WindowsOnlyError("Installed applications are read from the Windows registry")
    import winreg

    sources = [
        (winreg.HKEY_LOCAL_MACHINE, "machine", "64-bit", winreg.KEY_WOW64_64KEY),
        (winreg.HKEY_LOCAL_MACHINE, "machine", "32-bit", winreg.KEY_WOW64_32KEY),
        (winreg.HKEY_CURRENT_USER, "user", "default", 0),
    ]
    apps: list[dict[str, Any]] = []
    for hive, scope, view, flag in sources:
        try:
            root = winreg.OpenKey(hive, UNINSTALL_SUBKEY, 0, winreg.KEY_READ | flag)
        except OSError:
            continue
        with root:
            index = 0
            while True:
                try:
                    sub_name = winreg.EnumKey(root, index)
                except OSError:
                    break
                index += 1
                try:
                    with winreg.OpenKey(root, sub_name, 0, winreg.KEY_READ | flag) as sub:
                        app = normalize_uninstall_entry(sub_name, _read_values(sub), scope, view)
                except OSError:
                    continue
                if app:
                    apps.append(app)
    return dedupe_apps(apps)
