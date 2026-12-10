from __future__ import annotations

from typing import Any

from appcompat.engine.incidents import group_incidents, incident_timeline, recorded_changes
from appcompat.storage.store import Store

HOUR = 3600.0


def _event(
    record: int, t: float, *, event_id: int = 1000, subject: str = "app.exe", level: str = "error"
) -> dict[str, Any]:
    return {
        "log": "Application",
        "record_id": record,
        "event_id": event_id,
        "provider": "Application Error",
        "level": level,
        "category": "app_crash",
        "time_created": t,
        "subject": subject,
        "message": "",
    }


def test_repeats_close_together_form_one_incident() -> None:
    events = [
        {**_event(1, 0.0), "id": 1},
        {**_event(2, 600.0), "id": 2},
        {**_event(3, 900.0, level="critical"), "id": 3},
        {**_event(4, 10 * HOUR), "id": 4},  # long gap: a new incident
        {**_event(5, 700.0, subject="other.exe"), "id": 5},  # other subject: its own incident
    ]
    incidents = group_incidents(events, gap_seconds=1800)
    assert [(i["subject"], i["count"], i["first"], i["last"]) for i in incidents] == [
        ("app.exe", 1, 10 * HOUR, 10 * HOUR),
        ("app.exe", 3, 0.0, 900.0),
        ("other.exe", 1, 700.0, 700.0),
    ]
    assert incidents[1]["level"] == "critical"
    assert incidents[1]["event_ids"] == [1, 2, 3]


def _apps(store: Store, items: list[dict[str, Any]], at: float, platform: str = "win32") -> None:
    store.save_snapshot("installed_apps", items, platform=platform, source="t", collected_at=at)


def test_changes_carry_a_time_window_not_a_moment(store: Store) -> None:
    _apps(store, [{"id": "a", "name": "Alpha", "version": "1"}], 1000.0)
    _apps(store, [{"id": "a", "name": "Alpha", "version": "1"}], 2000.0)  # same content: last_seen moves
    _apps(store, [{"id": "a", "name": "Alpha", "version": "2"}, {"id": "b", "name": "Beta"}], 5000.0)
    changes = recorded_changes(store, 0.0)
    assert len(changes) == 1
    c = changes[0]
    assert (c["kind"], c["added"], c["removed"], c["changed"]) == ("installed_apps", 1, 0, 1)
    assert (c["not_before"], c["not_after"]) == (2000.0, 5000.0)
    assert c["added_names"] == ["Beta"]
    assert c["changed_names"] == ["Alpha"]


def test_non_windows_snapshots_are_not_changes(store: Store) -> None:
    _apps(store, [{"id": "a", "name": "Alpha"}], 1000.0, platform="linux")
    _apps(store, [{"id": "b", "name": "Beta"}], 2000.0, platform="linux")
    assert recorded_changes(store, 0.0) == []


def test_timeline_lists_changes_recorded_before_an_incident_by_time_only(store: Store) -> None:
    now = 100 * HOUR
    _apps(store, [{"id": "a", "name": "Alpha"}], now - 30 * HOUR)
    _apps(store, [{"id": "a", "name": "Alpha"}, {"id": "b", "name": "Beta"}], now - 5 * HOUR)
    store.add_events([_event(1, now - 4 * HOUR), _event(2, now - 40 * HOUR, subject="early.exe")])
    report = incident_timeline(store, now, days=3)
    assert "does not show that a change caused" in report["note"]
    by_subject = {i["subject"]: i for i in report["incidents"]}
    change_id = report["changes"][0]["id"]
    assert by_subject["app.exe"]["changes_before"] == [change_id]
    # The change could have happened any time after now-30h, so it is not "before" an incident at now-40h.
    assert by_subject["early.exe"]["changes_before"] == []
    assert report["events_truncated"] is False
