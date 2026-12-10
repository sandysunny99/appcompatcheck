"""Collection loop. Runs each task on its own interval in one background
thread, records task health, and slows down on low battery."""

from __future__ import annotations

import logging
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field

from appcompat.collector.metrics import MetricSampler
from appcompat.collector.processes import ProcessSampler
from appcompat.collector.system import collect_system_profile
from appcompat.collector.windows import WindowsOnlyError, cim, events, kernel_drivers, registry, services
from appcompat.config import Settings
from appcompat.privacy import redact_text
from appcompat.storage.store import Store

log = logging.getLogger(__name__)

DAY = 86400.0
WINDOWS_ONLY = "Windows only: not collected on this platform"


@dataclass
class Task:
    name: str
    interval: float
    run: Callable[[], None]
    battery_sensitive: bool = False
    windows_only: bool = False
    next_due: float = field(default=0.0)


RETENTION_INTERVAL = 3600.0


def expected_intervals(settings: Settings) -> dict[str, float]:
    """How often each task is scheduled, in seconds, before any battery slow-down."""
    iv = settings.intervals
    return {
        "metrics": iv.metrics,
        "processes": iv.processes,
        "system_profile": iv.inventory,
        "services": iv.services,
        "installed_apps": iv.inventory,
        "drivers": iv.inventory,
        "kernel_drivers": iv.inventory,
        "events": iv.events,
        "retention": RETENTION_INTERVAL,
    }


class Collector:
    def __init__(self, store: Store, settings: Settings) -> None:
        self.store = store
        self.settings = settings
        self.metrics = MetricSampler()
        self.processes = ProcessSampler()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        iv = settings.intervals
        self.tasks = [
            Task("metrics", iv.metrics, self.collect_metrics, battery_sensitive=True),
            Task("processes", iv.processes, self.collect_processes, battery_sensitive=True),
            Task("system_profile", iv.inventory, self.collect_profile),
            Task("services", iv.services, self.collect_services, windows_only=True),
            Task("installed_apps", iv.inventory, self.collect_apps, windows_only=True),
            Task("drivers", iv.inventory, self.collect_drivers, windows_only=True),
            Task("kernel_drivers", iv.inventory, self.collect_kernel_drivers, windows_only=True),
            Task("events", iv.events, self.collect_events, windows_only=True),
            Task("retention", RETENTION_INTERVAL, self.apply_retention),
        ]

    # ---- tasks ---------------------------------------------------------
    def collect_metrics(self) -> None:
        self.store.add_metric(self.metrics.sample())

    def collect_processes(self) -> None:
        rows = self.processes.sample()
        self.store.save_snapshot(
            "processes", rows, platform=sys.platform, source="psutil", collected_at=time.time()
        )

    def collect_profile(self) -> None:
        profile, missing = collect_system_profile()
        if sys.platform == "win32":
            try:
                profile["gpus"] = cim.read_gpus()
            except Exception as exc:
                missing.append(f"gpus: {redact_text(str(exc))}")
        source = "psutil+registry" if sys.platform == "win32" else "psutil"
        collected_at = profile.pop("collected_at")
        self.store.save_snapshot(
            "system_profile",
            profile,
            platform=sys.platform,
            source=source,
            collected_at=collected_at,
            missing=missing,
        )

    def collect_services(self) -> None:
        rows = services.read_services()
        self.store.save_snapshot(
            "services", rows, platform=sys.platform, source="psutil", collected_at=time.time()
        )

    def collect_apps(self) -> None:
        apps = registry.read_installed_apps()
        missing: list[str] = []
        try:
            apps += cim.read_appx_packages()
        except Exception as exc:
            missing.append(f"appx: {redact_text(str(exc))}")
        self.store.save_snapshot(
            "installed_apps",
            apps,
            platform=sys.platform,
            source="registry+appx",
            collected_at=time.time(),
            missing=missing,
        )

    def collect_drivers(self) -> None:
        rows = cim.read_drivers()
        self.store.save_snapshot(
            "drivers", rows, platform=sys.platform, source="cim", collected_at=time.time()
        )

    def collect_kernel_drivers(self) -> None:
        rows = kernel_drivers.read_kernel_drivers()
        self.store.save_snapshot(
            "kernel_drivers", rows, platform=sys.platform, source="registry+version", collected_at=time.time()
        )

    def collect_events(self) -> None:
        self.store.add_events(events.read_events(self.settings.events_lookback_days))

    def apply_retention(self) -> None:
        now = time.time()
        self.store.prune_metrics(now - self.settings.metrics_retention_days * DAY)
        self.store.prune_snapshots("processes", now - DAY)

    # ---- scheduling ----------------------------------------------------
    def _battery_factor(self) -> float:
        latest = self.store.latest_metric()
        if not latest or not latest.get("on_battery"):
            return 1.0
        percent = latest.get("battery_percent")
        return 3.0 if percent is not None and percent < self.settings.battery_saver_below else 1.0

    def run_task(self, task: Task) -> None:
        if task.windows_only and sys.platform != "win32":
            self.store.record_task(task.name, ok=False, duration_ms=0, error=WINDOWS_ONLY)
            task.next_due = float("inf")
            return
        started = time.perf_counter()
        try:
            task.run()
        except WindowsOnlyError:
            self.store.record_task(task.name, ok=False, duration_ms=0, error=WINDOWS_ONLY)
            task.next_due = float("inf")
            return
        except Exception as exc:
            log.warning("collector task %s failed: %s", task.name, exc)
            self.store.record_task(
                task.name,
                ok=False,
                duration_ms=(time.perf_counter() - started) * 1000,
                error=redact_text(str(exc)),
            )
        else:
            self.store.record_task(task.name, ok=True, duration_ms=(time.perf_counter() - started) * 1000)
        factor = self._battery_factor() if task.battery_sensitive else 1.0
        task.next_due = time.monotonic() + task.interval * factor

    def run_once(self) -> None:
        for task in self.tasks:
            self.run_task(task)

    def loop(self) -> None:
        while not self._stop.is_set():
            now = time.monotonic()
            for task in self.tasks:
                if task.next_due <= now:
                    self.run_task(task)
            due = min(t.next_due for t in self.tasks)
            self._stop.wait(timeout=max(0.2, min(due - time.monotonic(), 5.0)))

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self.loop, name="appcompat-collector", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=10)
