"""Live performance samples (CPU, memory, disk and network rates)."""

from __future__ import annotations

import sys
import time
from typing import Any

import psutil


class MetricSampler:
    """Keeps the previous I/O counters so each sample reports per-second rates.

    The first call primes the counters and returns rates of None: a rate needs
    two observations, and reporting 0 would be a made-up value.
    """

    def __init__(self) -> None:
        self._last_time: float | None = None
        self._last_disk: tuple[int, int] | None = None
        self._last_net: tuple[int, int] | None = None
        psutil.cpu_percent(interval=None)  # prime the CPU counter

    def sample(self) -> dict[str, Any]:
        now = time.time()
        vm = psutil.virtual_memory()
        disk = psutil.disk_io_counters()
        net = psutil.net_io_counters()
        disk_pair = (disk.read_bytes, disk.write_bytes) if disk else None
        net_pair = (net.bytes_sent, net.bytes_recv) if net else None

        elapsed = now - self._last_time if self._last_time is not None else None
        sample: dict[str, Any] = {
            "ts": now,
            "platform": sys.platform,
            "cpu_percent": psutil.cpu_percent(interval=None) if self._last_time is not None else None,
            "memory_percent": vm.percent,
            "memory_used_bytes": vm.total - vm.available,
            "memory_total_bytes": vm.total,
            "disk_read_bps": _rate(disk_pair, self._last_disk, 0, elapsed),
            "disk_write_bps": _rate(disk_pair, self._last_disk, 1, elapsed),
            "net_sent_bps": _rate(net_pair, self._last_net, 0, elapsed),
            "net_recv_bps": _rate(net_pair, self._last_net, 1, elapsed),
            "on_battery": None,
            "battery_percent": None,
        }
        battery = _battery()
        if battery is not None:
            sample["on_battery"] = (
                int(not battery.power_plugged) if battery.power_plugged is not None else None
            )
            sample["battery_percent"] = battery.percent

        self._last_time, self._last_disk, self._last_net = now, disk_pair, net_pair
        return sample


def _rate(
    current: tuple[int, int] | None, previous: tuple[int, int] | None, index: int, elapsed: float | None
) -> float | None:
    if current is None or previous is None or not elapsed or elapsed <= 0:
        return None
    delta = current[index] - previous[index]
    if delta < 0:  # counter reset (for example after resume)
        return None
    return round(delta / elapsed, 1)


def _battery() -> Any:
    try:
        return psutil.sensors_battery()
    except (AttributeError, NotImplementedError, OSError):
        return None
