"""Collectors run against the real test host. On a non-Windows host they
must say so rather than produce Windows-looking data."""

from __future__ import annotations

import sys
import time

import pytest

from appcompat.collector.metrics import MetricSampler
from appcompat.collector.processes import ProcessSampler
from appcompat.collector.runner import WINDOWS_ONLY, Collector
from appcompat.collector.system import collect_system_profile
from appcompat.config import Settings
from appcompat.storage.store import Store


def test_system_profile_reports_real_platform() -> None:
    profile, _missing = collect_system_profile()
    assert profile["platform"] == sys.platform
    assert profile["memory"]["total_bytes"] > 0
    assert profile["cpu"]["logical_cores"] >= 1
    assert ("windows" in profile["os"]) == (sys.platform == "win32")


def test_unavailable_swap_counter_preserves_profile(monkeypatch: pytest.MonkeyPatch) -> None:
    def unavailable() -> None:
        raise RuntimeError("Performance counters disabled")

    monkeypatch.setattr("appcompat.collector.system.psutil.swap_memory", unavailable)
    profile, missing = collect_system_profile()
    assert profile["memory"]["total_bytes"] > 0
    assert profile["memory"]["swap_total_bytes"] is None
    assert "memory.swap_total_bytes" in missing


def test_first_metric_sample_has_no_invented_rates() -> None:
    sampler = MetricSampler()
    first = sampler.sample()
    assert first["cpu_percent"] is None
    assert first["disk_read_bps"] is None
    assert first["net_sent_bps"] is None
    time.sleep(0.2)
    second = sampler.sample()
    assert second["cpu_percent"] is not None
    assert 0 <= second["memory_percent"] <= 100


def test_process_sample_excludes_command_lines() -> None:
    sampler = ProcessSampler()
    rows = sampler.sample(limit=10)
    assert rows
    assert all(r["cpu_percent"] is None for r in rows)  # first observation
    assert all(
        set(r)
        == {"pid", "name", "executable", "status", "threads", "started_at", "cpu_percent", "memory_rss_bytes"}
        for r in rows
    )
    again = sampler.sample(limit=10)
    assert any(r["cpu_percent"] is not None for r in again)


def test_run_once_records_health(store: Store) -> None:
    Collector(store, Settings()).run_once()
    state = {s["task"]: s for s in store.collector_state()}
    assert state["metrics"]["last_success_at"] is not None
    assert state["system_profile"]["last_success_at"] is not None
    if sys.platform != "win32":
        for task in ("installed_apps", "drivers", "services", "events"):
            assert state[task]["last_error"] == WINDOWS_ONLY
            assert store.latest_snapshot(task) is None


def test_process_cpu_from_cpu_time_delta(monkeypatch: pytest.MonkeyPatch) -> None:
    from types import SimpleNamespace

    from appcompat.collector import processes

    state = {"cpu": 1.0, "created": 100.0, "clock": 0.0}

    def fake_iter(attrs: list[str], ad_value: object = None) -> list[SimpleNamespace]:
        return [
            SimpleNamespace(
                info={
                    "pid": 7,
                    "name": "app.exe",
                    "exe": "C:\\Program Files\\App\\app.exe",
                    "create_time": state["created"],
                    "status": "running",
                    "num_threads": 3,
                    "cpu_times": SimpleNamespace(user=state["cpu"], system=0.0),
                    "memory_info": SimpleNamespace(rss=1000),
                }
            ),
            SimpleNamespace(info={"pid": 4, "name": "System", "memory_info": None}),
        ]

    monkeypatch.setattr(processes.psutil, "process_iter", fake_iter)
    monkeypatch.setattr(processes.time, "perf_counter", lambda: state["clock"])
    sampler = processes.ProcessSampler()
    first = sampler.sample()
    assert [r["pid"] for r in first] == [7]  # unreadable memory is skipped
    assert first[0]["cpu_percent"] is None
    assert first[0]["executable"].endswith("app.exe")
    state.update(cpu=2.5, clock=10.0)
    assert sampler.sample()[0]["cpu_percent"] == 15.0  # 1.5 s CPU over 10 s
    state.update(cpu=0.1, created=200.0, clock=20.0)  # PID reused by a new process
    assert sampler.sample()[0]["cpu_percent"] is None


def test_windows_skips_snapshot_heavy_attributes() -> None:
    from appcompat.collector.processes import attrs_for_platform

    windows = attrs_for_platform("win32")
    assert "num_threads" not in windows
    assert "status" not in windows
    assert {"cpu_times", "memory_info", "exe"} <= set(windows)
    assert "num_threads" in attrs_for_platform("linux")
