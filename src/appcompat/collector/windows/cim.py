"""Driver, GPU and Store-app inventory via CIM / AppX (read-only queries)."""

from __future__ import annotations

import hashlib
import re
from typing import Any

from appcompat.collector.windows.powershell import run_json

DRIVERS_SCRIPT = (
    "Get-CimInstance -ClassName Win32_PnPSignedDriver | Where-Object { $_.DeviceName } | "
    "Select-Object DeviceID, DeviceName, DeviceClass, DriverVersion, DriverProviderName, Manufacturer, InfName, IsSigned, "
    "@{n='DriverDate';e={ if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null } }} | "
    "ConvertTo-Json -Depth 2 -Compress"
)

GPU_SCRIPT = (
    "Get-CimInstance -ClassName Win32_VideoController | "
    "Select-Object Name, DriverVersion, AdapterRAM, VideoProcessor, "
    "@{n='DriverDate';e={ if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null } }} | "
    "ConvertTo-Json -Depth 2 -Compress"
)

APPX_SCRIPT = (
    "Get-AppxPackage | Where-Object { -not $_.IsFramework -and $_.SignatureKind -ne 'System' } | "
    "Select-Object Name, Version, Publisher, PackageFamilyName, "
    "@{n='Architecture';e={ $_.Architecture.ToString() }} | ConvertTo-Json -Depth 2 -Compress"
)


def _text(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def device_key(device_id: Any) -> str | None:
    """Stable, non-reversible key for a device instance. The instance ID
    itself is not stored: for Bluetooth and USB devices it can contain a
    hardware address or serial number."""
    text = _text(device_id)
    if text is None:
        return None
    return hashlib.sha256(text.upper().encode("utf-8")).hexdigest()[:16]


def parse_drivers(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One row per device instance reported by Win32_PnPSignedDriver.

    Windows also lists device instances that have no driver package bound
    (no INF, version or provider). Those keep has_driver False instead of
    being dropped or merged, so the inventory stays complete and the UI can
    show them separately. Devices with the same display name stay separate
    rows; they are told apart by device_key, not by name."""
    drivers = [
        {
            "device_key": device_key(r.get("DeviceID")),
            "device": _text(r.get("DeviceName")),
            "device_class": _text(r.get("DeviceClass")),
            "version": _text(r.get("DriverVersion")),
            "provider": _text(r.get("DriverProviderName")),
            "manufacturer": _text(r.get("Manufacturer")),
            "inf": _text(r.get("InfName")),
            "signed": r.get("IsSigned") if isinstance(r.get("IsSigned"), bool) else None,
            "date": _text(r.get("DriverDate")),
            "has_driver": bool(
                _text(r.get("InfName")) or _text(r.get("DriverVersion")) or _text(r.get("DriverProviderName"))
            ),
        }
        for r in rows
        if _text(r.get("DeviceName"))
    ]
    drivers.sort(key=lambda d: (str(d["device_class"] or ""), str(d["device"])))
    return drivers


def parse_gpus(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    gpus = []
    for r in rows:
        ram = r.get("AdapterRAM")
        gpus.append(
            {
                "name": _text(r.get("Name")),
                "processor": _text(r.get("VideoProcessor")),
                "driver_version": _text(r.get("DriverVersion")),
                "driver_date": _text(r.get("DriverDate")),
                # Win32_VideoController.AdapterRAM is a uint32 and caps at 4 GiB.
                "adapter_ram_bytes": ram if isinstance(ram, int) and ram > 0 else None,
                "adapter_ram_capped": isinstance(ram, int) and ram >= 0xFFF00000,
            }
        )
    return gpus


_GUID_RE = re.compile(r"^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$")
_DN_PART_RE = re.compile(r'(?:^|,\s*)(CN|O)=("(?:[^"]|"")*"|[^,]*)')


def publisher_name(distinguished_name: str | None) -> str | None:
    """Readable publisher from a package's certificate subject: the
    organisation (O=), else the common name (CN=) unless it is only a GUID.
    Returns None when neither gives a name; the raw subject is kept as-is."""
    if not distinguished_name:
        return None
    parts: dict[str, str] = {}
    for key, raw in _DN_PART_RE.findall(distinguished_name):
        if key not in parts:
            value = raw.strip()
            if value.startswith('"') and value.endswith('"'):
                value = value[1:-1].replace('""', '"')
            parts[key] = value
    if parts.get("O"):
        return parts["O"]
    cn = parts.get("CN")
    return cn if cn and not _GUID_RE.match(cn) else None


def parse_appx(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    apps = [
        {
            "id": f"appx:{_text(r.get('PackageFamilyName')) or _text(r.get('Name'))}",
            "source": "appx",
            "scope": "user",
            "name": _text(r.get("Name")),
            "version": _text(r.get("Version")),
            "publisher": _text(r.get("Publisher")),
            "publisher_name": publisher_name(_text(r.get("Publisher"))),
            "architecture": _text(r.get("Architecture")),
        }
        for r in rows
        if _text(r.get("Name"))
    ]
    apps.sort(key=lambda a: str(a["name"]).lower())
    return apps


def read_drivers() -> list[dict[str, Any]]:
    return parse_drivers(run_json(DRIVERS_SCRIPT, timeout=120))


def read_gpus() -> list[dict[str, Any]]:
    return parse_gpus(run_json(GPU_SCRIPT))


def read_appx_packages() -> list[dict[str, Any]]:
    return parse_appx(run_json(APPX_SCRIPT, timeout=120))
