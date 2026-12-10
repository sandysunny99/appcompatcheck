"""Pure parsers for Windows data, exercised with hand-written inputs shaped
like real registry values and PowerShell JSON output."""

from __future__ import annotations

import pytest

from appcompat.collector.windows import cim, events, registry
from appcompat.collector.windows.powershell import PowerShellError, parse_json_rows
from appcompat.collector.windows.services import _executable_name


def test_windows_11_is_named_from_build() -> None:
    parsed = registry.parse_windows_version(
        {
            "ProductName": "Windows 10 Pro",
            "CurrentBuildNumber": "26100",
            "UBR": 2605,
            "DisplayVersion": "24H2",
        }
    )
    assert parsed["product_name"] == "Windows 11 Pro"
    assert parsed["registry_product_name"] == "Windows 10 Pro"
    assert parsed["full_build"] == "26100.2605"


def test_windows_10_name_kept() -> None:
    parsed = registry.parse_windows_version({"ProductName": "Windows 10 Pro", "CurrentBuildNumber": "19045"})
    assert parsed["product_name"] == "Windows 10 Pro"
    assert parsed["ubr"] is None


@pytest.mark.parametrize(
    "values",
    [
        {"DisplayName": "Hidden", "SystemComponent": 1},
        {"DisplayName": "KB5000001", "ParentKeyName": "Office"},
        {"DisplayName": "Update", "ReleaseType": "Security Update"},
        {"DisplayName": "   "},
        {},
    ],
)
def test_uninstall_entries_windows_does_not_list_are_skipped(values: dict[str, object]) -> None:
    assert registry.normalize_uninstall_entry("k", values, "machine", "64-bit") is None


def test_uninstall_entry_and_dedupe() -> None:
    a = registry.normalize_uninstall_entry(
        "{A}",
        {"DisplayName": " 7-Zip 24.08 ", "DisplayVersion": "24.08", "Publisher": "Igor Pavlov"},
        "machine",
        "64-bit",
    )
    b = registry.normalize_uninstall_entry(
        "7-Zip",
        {"DisplayName": "7-Zip 24.08", "DisplayVersion": "24.08", "Publisher": "Igor Pavlov"},
        "machine",
        "32-bit",
    )
    assert a is not None
    assert b is not None
    assert a["name"] == "7-Zip 24.08"
    assert a["id"] == "machine:64-bit:{A}"
    assert len(registry.dedupe_apps([a, b])) == 1


@pytest.mark.parametrize(
    ("output", "expected"), [("", []), ('{"a":1}', [{"a": 1}]), ('[{"a":1},{"a":2}]', [{"a": 1}, {"a": 2}])]
)
def test_powershell_json_shapes(output: str, expected: list[dict[str, int]]) -> None:
    assert parse_json_rows(output) == expected


def test_powershell_json_rejects_scalars() -> None:
    with pytest.raises(PowerShellError):
        parse_json_rows("42")


def test_drivers_and_gpu_parsing() -> None:
    drivers = cim.parse_drivers(
        [
            {
                "DeviceName": "Intel(R) Wi-Fi 6E AX211",
                "DeviceClass": "NET",
                "DriverVersion": "23.60.0.10",
                "DriverProviderName": "Intel",
                "IsSigned": True,
                "DriverDate": "2024-06-12",
                "InfName": "oem42.inf",
            },
            {"DeviceName": None, "DriverVersion": "1.0"},
        ]
    )
    assert len(drivers) == 1
    assert drivers[0]["version"] == "23.60.0.10"
    assert drivers[0]["signed"] is True
    gpus = cim.parse_gpus([{"Name": "GPU", "AdapterRAM": 4293918720}, {"Name": "iGPU", "AdapterRAM": 0}])
    assert gpus[0]["adapter_ram_capped"] is True
    assert gpus[1]["adapter_ram_bytes"] is None


def test_appx_parsing() -> None:
    apps = cim.parse_appx(
        [
            {
                "Name": "Microsoft.WindowsTerminal",
                "Version": "1.21.3231.0",
                "PackageFamilyName": "Microsoft.WindowsTerminal_8wekyb3d8bbwe",
                "Architecture": "X64",
            }
        ]
    )
    assert apps[0]["source"] == "appx"
    assert apps[0]["id"] == "appx:Microsoft.WindowsTerminal_8wekyb3d8bbwe"
    assert apps[0]["publisher_name"] is None


@pytest.mark.parametrize(
    ("subject", "name"),
    [
        ("CN=Contoso Ltd, O=Contoso Ltd, L=Redmond, S=Washington, C=US", "Contoso Ltd"),
        ('CN="Fabrikam, Inc.", O="Fabrikam, Inc.", C=US', "Fabrikam, Inc."),
        ('CN=Adatum, OU="Lightroom, Camera RAW", O=Adatum Inc., C=US', "Adatum Inc."),
        ("CN=Northwind", "Northwind"),
        ("CN=016713EF-7DA8-4030-B08D-554438EA778B", None),
        (None, None),
    ],
)
def test_appx_publisher_name(subject: str | None, name: str | None) -> None:
    assert cim.publisher_name(subject) == name


@pytest.mark.parametrize(
    ("log", "event_id", "provider", "level", "category"),
    [
        ("Application", 1000, "Application Error", 2, "app_crash"),
        ("Application", 1002, "Application Hang", 2, "app_hang"),
        ("System", 41, "Microsoft-Windows-Kernel-Power", 1, "unexpected_shutdown"),
        ("System", 7031, "Service Control Manager", 2, "service_failure"),
        ("System", 1, "Something", 1, "system_critical"),
        ("System", 1, "Something", 2, "system_error"),
    ],
)
def test_event_categories(log: str, event_id: int, provider: str, level: int, category: str) -> None:
    assert events.categorize(log, event_id, provider, level) == category


def test_event_parsing_redacts_and_skips_malformed() -> None:
    rows = [
        {
            "RecordId": 5,
            "Id": 1000,
            "ProviderName": "Application Error",
            "Level": 2,
            "LogName": "Application",
            "TimeCreated": "2026-12-01T10:00:00.0000000Z",
            "Subject": "app.exe",
            "Message": r"Faulting module path: C:\Users\exampleuser\AppData\Local\app\app.exe (mail me: a.b@example.com)",
        },
        {"RecordId": "bad", "Id": 1, "TimeCreated": "x"},
    ]
    [event] = events.parse_events(rows)
    assert event["category"] == "app_crash"
    assert "exampleuser" not in event["message"]
    assert r"C:\Users\<user>\AppData" in event["message"]
    assert "<email>" in event["message"]


def test_events_script_is_bounded() -> None:
    script = events.events_script(10_000)
    assert "AddDays(-90)" in script
    assert f"-MaxEvents {events.MAX_EVENTS_PER_QUERY}" in script


@pytest.mark.parametrize(
    ("binpath", "name"),
    [
        (r'"C:\Program Files\App\svc.exe" -k run', "svc.exe"),
        (r"C:\Windows\system32\svchost.exe -k netsvcs -p", "svchost.exe"),
        ("", None),
    ],
)
def test_service_executable_name(binpath: str, name: str | None) -> None:
    assert _executable_name(binpath) == name


def test_drivers_keep_devices_without_driver_and_hide_instance_ids() -> None:
    raw_id = "BTHLEDEVICE\\{0000FE2C-0000-1000-8000-00805F9B34FB}_DEV_VID&02AABB_PID&0001_REV&0001_A1B2C3D4E5F6\\8&1&0040"
    drivers = cim.parse_drivers(
        [
            {"DeviceID": raw_id, "DeviceName": "Bluetooth Peripheral Device"},
            {"DeviceID": raw_id + "1", "DeviceName": "Bluetooth Peripheral Device"},
            {
                "DeviceID": "PCI\\VEN_8086&DEV_51F0\\3&11583659&0&A3",
                "DeviceName": "Intel(R) Wi-Fi 6E AX211",
                "DeviceClass": "NET",
                "DriverVersion": "23.60.0.10",
                "InfName": "oem42.inf",
                "IsSigned": True,
            },
        ]
    )
    assert len(drivers) == 3
    peripherals = [d for d in drivers if d["device"] == "Bluetooth Peripheral Device"]
    assert [d["has_driver"] for d in peripherals] == [False, False]
    assert peripherals[0]["device_key"] != peripherals[1]["device_key"]
    assert all(len(d["device_key"]) == 16 for d in drivers)
    assert next(d for d in drivers if d["device_class"] == "NET")["has_driver"] is True
    # The raw instance ID (which can include a Bluetooth address) is never stored.
    assert "A1B2C3D4E5F6" not in repr(drivers)
    assert cim.device_key(raw_id) == cim.device_key(raw_id.lower())
    assert cim.device_key(None) is None


def test_service_config_from_registry_values() -> None:
    from appcompat.collector.windows.services import service_config

    assert service_config({"DelayedAutostart": 1, "DependOnService": ["RpcSs", "Tcpip", "RpcSs"]}, True) == {
        "delayed_start": True,
        "trigger_start": True,
        "depends_on": ["RpcSs", "Tcpip"],
    }
    assert service_config({}, False) == {"delayed_start": False, "trigger_start": False, "depends_on": []}
    assert service_config({"DependOnService": "RpcSs"}, False)["depends_on"] == ["RpcSs"]


def test_kernel_driver_paths_and_normalisation() -> None:
    from appcompat.collector.windows import kernel_drivers as kd

    root = "C:\\Windows"
    assert kd.resolve_image_path("\\SystemRoot\\System32\\drivers\\acpi.sys", "ACPI", root) == (
        "C:\\Windows\\System32\\drivers\\acpi.sys"
    )
    assert (
        kd.resolve_image_path("system32\\DRIVERS\\x.sys", "x", root)
        == "C:\\Windows\\system32\\DRIVERS\\x.sys"
    )
    assert kd.resolve_image_path("\\??\\C:\\Users\\exampleuser\\tool\\drv.sys", "drv", root) == (
        "C:\\Users\\exampleuser\\tool\\drv.sys"
    )
    assert kd.resolve_image_path(None, "Beep", root) == "C:\\Windows\\System32\\drivers\\Beep.sys"
    row = kd.normalize_driver(
        "drv",
        {
            "Type": 1,
            "Start": 3,
            "ImagePath": "\\??\\C:\\Users\\exampleuser\\tool\\drv.sys",
            "DisplayName": "@drv.sys,-1",
        },
        root,
        {"present": True, "file_version": "3.1.16.0", "company": "Contoso"},
    )
    assert row is not None
    assert row["image"] == "drv.sys"
    assert row["location"] == "other"
    assert row["start_type"] == "manual"
    assert row["display_name"] is None
    assert "exampleuser" not in repr(row)  # full paths are never stored
    system = kd.normalize_driver("ACPI", {"Type": 1, "Start": 0}, root, {"present": True})
    assert system is not None and system["location"] == "system_drivers" and system["start_type"] == "boot"
    assert kd.normalize_driver("svc", {"Type": 16}, root, None) is None  # Win32 services are not drivers


def test_powershell_start_failure_is_retried_once_and_described(monkeypatch: pytest.MonkeyPatch) -> None:
    import subprocess

    from appcompat.collector.windows import powershell

    calls: list[int] = []
    codes = [3221225794, 0]  # 0xC0000142 as Windows reports it, then success

    def fake_run(script: str, timeout: float) -> subprocess.CompletedProcess[str]:
        calls.append(1)
        return subprocess.CompletedProcess([], codes[len(calls) - 1], stdout='[{"a": 1}]', stderr="")

    monkeypatch.setattr(powershell.sys, "platform", "win32")
    monkeypatch.setattr(powershell, "_run", fake_run)
    monkeypatch.setattr(powershell.time, "sleep", lambda _s: None)
    assert powershell.run_json("Get-Example") == [{"a": 1}]
    assert len(calls) == 2

    calls.clear()
    codes[:] = [3221225794, 3221225794]
    with pytest.raises(PowerShellError, match=r"0xC0000142, STATUS_DLL_INIT_FAILED"):
        powershell.run_json("Get-Example")
    assert len(calls) == 2  # one retry only

    assert (
        powershell.describe_exit_code(-1073741502)
        == "PowerShell could not start (0xC0000142, STATUS_DLL_INIT_FAILED)"
    )
    assert powershell.describe_exit_code(3221225477) == "PowerShell ended with status 0xC0000005"
    assert powershell.describe_exit_code(1) == "PowerShell exit code 1"
