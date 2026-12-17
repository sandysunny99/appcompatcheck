from __future__ import annotations

import time

from appcompat.storage.store import SCHEMA_VERSION, Store


def test_schema_version_set(store: Store) -> None:
    import sqlite3

    conn = sqlite3.connect(store.path)
    assert conn.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
    conn.close()


def test_history_inclusive_end_stays_in_final_bucket(store: Store) -> None:
    for ts in (0, 1, 10, 19, 20, 21):
        store.add_metric({"ts": ts, "platform": "win32", "cpu_percent": ts})
    points = store.metric_history(0, 20, 2)["points"]
    assert [(p["ts"], p["samples"], p["cpu_max"]) for p in points] == [(0, 1, 1), (10, 3, 20)]


def test_identical_payload_tracks_collection_quality_and_source(store: Store) -> None:
    store.save_snapshot("drivers", [], platform="win32", source="cim", collected_at=10, missing=["version"])
    assert store.save_snapshot("drivers", [], platform="win32", source="cim", collected_at=20)
    latest = store.latest_snapshot("drivers")
    assert latest is not None and latest["missing"] == []
    assert store.save_snapshot("drivers", [], platform="win32", source="registry", collected_at=30)
    assert not store.save_snapshot("drivers", [], platform="win32", source="registry", collected_at=28)
    latest = store.latest_snapshot("drivers")
    assert latest is not None and latest["source"] == "registry" and latest["last_seen_at"] == 30


def test_identical_snapshot_only_updates_last_seen(store: Store) -> None:
    items = [{"id": "a", "name": "App", "version": "1.0"}]
    assert store.save_snapshot("installed_apps", items, platform="win32", source="test", collected_at=100.0)
    assert not store.save_snapshot(
        "installed_apps", items, platform="win32", source="test", collected_at=200.0
    )
    history = store.snapshot_history("installed_apps")
    assert len(history) == 1
    assert history[0]["last_seen_at"] == 200.0
    changed = [{"id": "a", "name": "App", "version": "1.1"}]
    assert store.save_snapshot("installed_apps", changed, platform="win32", source="test", collected_at=300.0)
    assert [h["collected_at"] for h in store.snapshot_history("installed_apps")] == [300.0, 100.0]


def test_prune_keeps_latest_snapshot(store: Store) -> None:
    store.save_snapshot("processes", [{"pid": 1}], platform="linux", source="t", collected_at=10.0)
    store.save_snapshot("processes", [{"pid": 2}], platform="linux", source="t", collected_at=20.0)
    assert store.prune_snapshots("processes", older_than=1000.0) == 1
    latest = store.latest_snapshot("processes")
    assert latest is not None
    assert latest["payload"] == [{"pid": 2}]


def test_events_are_deduplicated(store: Store) -> None:
    event = {
        "log": "Application",
        "record_id": 7,
        "event_id": 1000,
        "provider": "Application Error",
        "level": "error",
        "category": "app_crash",
        "time_created": time.time(),
        "subject": "x.exe",
        "message": "m",
    }
    assert store.add_events([event]) == 1
    assert store.add_events([event]) == 0
    assert len(store.events(0)) == 1


def test_metrics_window_and_retention(store: Store) -> None:
    for ts in (10.0, 20.0, 30.0):
        store.add_metric({"ts": ts, "platform": "linux", "cpu_percent": ts})
    assert [m["ts"] for m in store.metrics_since(15.0)] == [20.0, 30.0]
    assert store.prune_metrics(25.0) == 2
    latest = store.latest_metric()
    assert latest is not None
    assert latest["ts"] == 30.0


def test_audit_log(store: Store) -> None:
    store.audit("mcp", "tool.x", {"limit": 5})
    [entry] = store.audit_entries()
    assert entry["actor"] == "mcp"
    assert entry["detail"] == {"limit": 5}


def test_event_summary_counts_every_stored_event_not_a_page(store: Store) -> None:
    def event(n: int, provider: str, event_id: int, level: str = "error") -> dict[str, object]:
        return {
            "log": "System",
            "record_id": n,
            "event_id": event_id,
            "provider": provider,
            "level": level,
            "category": "system_error",
            "time_created": 1000.0 + n,
            "subject": None,
            "message": "",
        }

    store.add_events([event(n, "Example-A", 20) for n in range(250)])
    store.add_events([event(1000 + n, "Example-B", 7, "critical") for n in range(3)])
    assert len(store.events(0)) == 200  # the page is capped
    summary = store.event_summary(0)
    assert summary["total"] == 253
    assert summary["critical"] == 3
    assert [(g["provider"], g["count"]) for g in summary["top"]] == [("Example-A", 250), ("Example-B", 3)]
    assert store.event_summary(0, "app_crash")["total"] == 0
    assert store.event_summary(5000)["total"] == 0


def test_metric_history_averages_every_sample_and_keeps_gaps(store: Store) -> None:
    for i in range(10):
        store.add_metric(
            {"ts": 100.0 + i, "platform": "win32", "cpu_percent": float(i), "memory_percent": 50.0}
        )
    store.add_metric({"ts": 190.0, "platform": "win32", "cpu_percent": None, "memory_percent": 60.0})
    history = store.metric_history(100.0, 200.0, 10)
    assert history["bucket_seconds"] == 10.0
    points = history["points"]
    # Samples at 101..109 fall in the first bucket (ts > since), 190 in the last; the rest are gaps.
    assert [p["ts"] for p in points] == [100.0, 190.0]
    assert points[0]["samples"] == 9
    assert points[0]["cpu_avg"] == 5.0
    assert points[0]["cpu_max"] == 9.0
    assert points[1]["cpu_avg"] is None  # unmeasured stays unmeasured
    assert points[1]["memory_avg"] == 60.0
