"""Driver, GPU and Store-app inventory via CIM / AppX (read-only queries)."""

from __future__ import annotations

from typing import Any

from appcompat.collector.windows.powershell import run_json

DRIVERS_SCRIPT = (
    "Get-CimInstance -ClassName Win32_PnPSignedDriver | Where-Object { $_.DeviceName } | "
    "Select-Object DeviceName, DeviceClass, DriverVersion, DriverProviderName, Manufacturer, InfName, IsSigned, "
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


def parse_drivers(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    drivers = [
        {
            "device": _text(r.get("DeviceName")),
            "device_class": _text(r.get("DeviceClass")),
            "version": _text(r.get("DriverVersion")),
            "provider": _text(r.get("DriverProviderName")),
            "manufacturer": _text(r.get("Manufacturer")),
            "inf": _text(r.get("InfName")),
            "signed": r.get("IsSigned") if isinstance(r.get("IsSigned"), bool) else None,
            "date": _text(r.get("DriverDate")),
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


def parse_appx(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    apps = [
        {
            "id": f"appx:{_text(r.get('PackageFamilyName')) or _text(r.get('Name'))}",
            "source": "appx",
            "scope": "user",
            "name": _text(r.get("Name")),
            "version": _text(r.get("Version")),
            "publisher": _text(r.get("Publisher")),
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
