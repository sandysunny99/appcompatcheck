"""Run only on a real Windows host (the windows CI runner or a laptop)."""

from __future__ import annotations

import sys

import pytest

pytestmark = [pytest.mark.windows, pytest.mark.skipif(sys.platform != "win32", reason="needs Windows")]


def test_windows_version_from_registry() -> None:
    from appcompat.collector.windows.registry import read_windows_version

    version = read_windows_version()
    assert version is not None
    assert version["build"] is not None
    assert version["build"] >= 10240


def test_installed_apps_from_registry() -> None:
    from appcompat.collector.windows.registry import read_installed_apps

    apps = read_installed_apps()
    assert apps
    assert all(a["name"] for a in apps)


def test_services() -> None:
    from appcompat.collector.windows.services import read_services

    services = read_services()
    assert any(s["name"].lower() == "eventlog" for s in services)
    # Registry flags are read for (nearly) every service; dependencies are declared by some.
    assert sum(s["depends_on"] is not None for s in services) > len(services) // 2
    assert any(s["depends_on"] for s in services)


def test_drivers_via_cim() -> None:
    from appcompat.collector.windows.cim import read_drivers

    drivers = read_drivers()
    assert drivers
    assert all(d["device_key"] for d in drivers)
    assert any(d["has_driver"] for d in drivers)


def test_event_log_query_runs() -> None:
    from appcompat.collector.windows.events import read_events

    events = read_events(7)
    assert isinstance(events, list)


def test_kernel_drivers() -> None:
    from appcompat.collector.windows.kernel_drivers import read_kernel_drivers

    drivers = read_kernel_drivers()
    assert len(drivers) > 50
    assert any(d["file_version"] for d in drivers)
    assert any(d["location"] == "system_drivers" for d in drivers)
