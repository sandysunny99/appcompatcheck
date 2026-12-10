from __future__ import annotations

import sqlite3
import time
from pathlib import Path

from appcompat.collector.runner import WINDOWS_ONLY
from appcompat.engine.diagnostics import collector_diagnostics
from appcompat.storage.store import MAX_RUNS_PER_TASK, Store


def test_runs_give_counts_percentiles_and_freshness(store: Store) -> None:
    for ms in [10.0, 20.0, 30.0, 40.0, 1000.0]:
        store.record_task("metrics", ok=True, duration_ms=ms)
    store.record_task("metrics", ok=False, duration_ms=5.0, error="boom")
    store.record_task("services", ok=False, duration_ms=0, error=WINDOWS_ONLY)
    now = time.time()
    report = collector_diagnostics(store, now, 24, {"metrics": 5.0, "services": 60.0})
    tasks = {t["task"]: t for t in report["tasks"]}
    m = tasks["metrics"]
    assert (m["runs_ok"], m["runs_failed"]) == (5, 1)
    assert m["duration_ms"] == {"p50": 30.0, "p95": 1000.0, "max": 1000.0}
    assert m["freshness"] == "fresh"
    assert m["recent"][0]["ok"] is False and m["recent"][0]["error"] == "boom"
    assert tasks["services"]["freshness"] == "not_applicable"
    assert tasks["services"]["duration_ms"] is None
    assert tasks["services"]["runs_failed"] == 0

    later = collector_diagnostics(store, now + 3600, 24, {"metrics": 5.0})
    assert {t["task"]: t["freshness"] for t in later["tasks"]}["metrics"] == "late"


def test_runs_are_capped_per_task(store: Store) -> None:
    for _ in range(MAX_RUNS_PER_TASK + 25):
        store.record_task("metrics", ok=True, duration_ms=1.0)
    store.record_task("processes", ok=True, duration_ms=1.0)
    assert len(store.collector_runs(0.0, "metrics")) == MAX_RUNS_PER_TASK
    assert len(store.collector_runs(0.0, "processes")) == 1


def test_an_older_database_gains_the_runs_table(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    conn = sqlite3.connect(db)
    conn.execute(
        "CREATE TABLE collector_state (task TEXT PRIMARY KEY, last_success_at REAL, last_duration_ms REAL, last_error TEXT, last_error_at REAL)"
    )
    conn.execute("INSERT INTO collector_state (task, last_success_at) VALUES ('metrics', 1.0)")
    conn.execute("PRAGMA user_version = 1")
    conn.commit()
    conn.close()
    store = Store(db)
    store.record_task("metrics", ok=True, duration_ms=2.0)
    assert len(store.collector_runs(0.0)) == 1
    assert store.collector_state()[0]["task"] == "metrics"
