"""Per-source collector diagnostics from stored runs: how often each source
succeeded or failed, how long it took, and whether its data is fresh.

Durations are the collector's own measurements (``perf_counter``) of each run.
Nothing is estimated: a source with no runs in the window has no statistics.
"""

from __future__ import annotations

from typing import Any

from appcompat.collector.runner import WINDOWS_ONLY
from appcompat.storage.store import Store

RECENT_RUNS = 20
# A source is "late" when its last success is older than this many intervals,
# plus a minute of slack. Battery saving can stretch intervals, so this is
# generous on purpose.
LATE_FACTOR = 2.5
SLACK_SECONDS = 60.0


def _percentile(sorted_values: list[float], p: float) -> float:
    """Nearest-rank percentile of an already sorted, non-empty list."""
    rank = max(1, min(len(sorted_values), round(p / 100 * len(sorted_values) + 0.5)))
    return sorted_values[rank - 1]


def _freshness(state: dict[str, Any], interval: float | None, now: float) -> str:
    last_ok = state.get("last_success_at")
    if last_ok is None:
        return "not_applicable" if (state.get("last_error") or "").startswith(WINDOWS_ONLY) else "never"
    if interval is None:
        return "unknown"
    return "fresh" if now - last_ok <= interval * LATE_FACTOR + SLACK_SECONDS else "late"


def collector_diagnostics(
    store: Store, now: float, hours: int, intervals: dict[str, float]
) -> dict[str, Any]:
    since = now - hours * 3600
    runs = store.collector_runs(since)
    by_task: dict[str, list[dict[str, Any]]] = {}
    for r in runs:
        by_task.setdefault(r["task"], []).append(r)
    tasks = []
    for state in store.collector_state():
        name = state["task"]
        # A Windows-only source skipped on another platform is not a failure.
        task_runs = [r for r in by_task.get(name, []) if r["error"] != WINDOWS_ONLY]
        ok_durations = sorted(r["duration_ms"] for r in task_runs if r["ok"])
        interval = intervals.get(name)
        tasks.append(
            {
                **state,
                "expected_interval_s": interval,
                "freshness": _freshness(state, interval, now),
                "runs_ok": sum(1 for r in task_runs if r["ok"]),
                "runs_failed": sum(1 for r in task_runs if not r["ok"]),
                "duration_ms": (
                    {
                        "p50": _percentile(ok_durations, 50),
                        "p95": _percentile(ok_durations, 95),
                        "max": ok_durations[-1],
                    }
                    if ok_durations
                    else None
                ),
                "recent": task_runs[:RECENT_RUNS],
            }
        )
    return {
        "since": since,
        "until": now,
        "hours": hours,
        "late_rule": f"Late when the last success is older than {LATE_FACTOR} x the interval plus {SLACK_SECONDS:.0f} s",
        "tasks": tasks,
    }
