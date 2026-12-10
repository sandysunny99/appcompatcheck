"""Group stored Windows events into incidents and line them up with recorded
inventory changes.

Nothing here claims a cause. An incident is repeated occurrences of the same
event (provider, event id, category and subject) with no gap longer than
``gap_seconds``. A change is a difference between two consecutive stored
snapshots of one inventory kind. Because a snapshot is stored only when its
content changes, the change happened at some point between the last time the
previous snapshot was seen and the time the new one was collected; both ends
are reported, never a single invented moment.
"""

from __future__ import annotations

from itertools import pairwise
from typing import Any

from appcompat.engine.diff import COMPARABLE_KINDS, diff_snapshots, partial_sources
from appcompat.storage.store import Store

WINDOWS_PLATFORM = "win32"
LEVEL_RANK = {"critical": 0, "error": 1, "warning": 2, "information": 3}
MAX_EVENTS = 5000
MAX_SNAPSHOTS_PER_KIND = 50
SAMPLE_NAMES = 5
DEFAULT_GAP_SECONDS = 30 * 60
DEFAULT_LOOKBACK_SECONDS = 24 * 3600

NOT_A_CAUSE = (
    "Changes listed with an incident were recorded in the hours before it started. "
    "Being close in time does not show that a change caused the incident."
)


def _incident_key(e: dict[str, Any]) -> tuple[str, int, str, str]:
    return (e["provider"], int(e["event_id"]), e["category"], e.get("subject") or "")


def group_incidents(
    events: list[dict[str, Any]], gap_seconds: float = DEFAULT_GAP_SECONDS
) -> list[dict[str, Any]]:
    """Occurrences of the same event close together in time become one
    incident. Newest first."""
    by_key: dict[tuple[str, int, str, str], list[dict[str, Any]]] = {}
    for e in sorted(events, key=lambda e: (e["time_created"], e.get("id", 0))):
        by_key.setdefault(_incident_key(e), []).append(e)
    incidents: list[dict[str, Any]] = []
    for (provider, event_id, category, subject), rows in by_key.items():
        run: list[dict[str, Any]] = []
        for e in rows:
            if run and e["time_created"] - run[-1]["time_created"] > gap_seconds:
                incidents.append(_incident(provider, event_id, category, subject, run))
                run = []
            run.append(e)
        if run:
            incidents.append(_incident(provider, event_id, category, subject, run))
    incidents.sort(key=lambda i: (i["last"], i["first"]), reverse=True)
    return incidents


def _incident(
    provider: str, event_id: int, category: str, subject: str, run: list[dict[str, Any]]
) -> dict[str, Any]:
    level = min((e["level"] for e in run), key=lambda lvl: LEVEL_RANK.get(lvl, 9))
    first, last = run[0], run[-1]
    return {
        "id": f"{provider}|{event_id}|{category}|{subject}|{first['time_created']:.0f}",
        "provider": provider,
        "event_id": event_id,
        "category": category,
        "subject": subject or None,
        "level": level,
        "count": len(run),
        "first": first["time_created"],
        "last": last["time_created"],
        "event_ids": [e["id"] for e in run if "id" in e][:20],
    }


def _names(items: list[dict[str, Any]]) -> list[str]:
    out = []
    for i in items[:SAMPLE_NAMES]:
        name = i.get("name") or i.get("display_name") or i.get("device") or i.get("key")
        if name:
            out.append(str(name))
    return out


def recorded_changes(store: Store, since: float) -> list[dict[str, Any]]:
    """Inventory changes between consecutive Windows snapshots, for changes
    that may fall in the period. Newest first."""
    changes: list[dict[str, Any]] = []
    for kind in COMPARABLE_KINDS:
        history = store.snapshot_history(kind, MAX_SNAPSHOTS_PER_KIND)  # newest first
        history = [h for h in history if h["platform"] == WINDOWS_PLATFORM]
        for newer, older in pairwise(history):
            if newer["collected_at"] < since:
                break
            after, before = store.snapshot_by_id(newer["id"]), store.snapshot_by_id(older["id"])
            if not after or not before:
                continue
            diff = diff_snapshots(
                kind,
                before["payload"],
                after["payload"],
                skip_sources=partial_sources(before.get("missing"), after.get("missing")),
            )
            if not (diff["added"] or diff["removed"] or diff["changed"]):
                continue
            changes.append(
                {
                    "id": f"{kind}:{older['id']}-{newer['id']}",
                    "kind": kind,
                    "before_id": older["id"],
                    "after_id": newer["id"],
                    # The change happened after the old snapshot was last seen
                    # and no later than the new one was collected.
                    "not_before": older["last_seen_at"],
                    "not_after": newer["collected_at"],
                    "added": len(diff["added"]),
                    "removed": len(diff["removed"]),
                    "changed": len(diff["changed"]),
                    "added_names": _names(diff["added"]),
                    "removed_names": _names(diff["removed"]),
                    "changed_names": _names(diff["changed"]),
                    "skipped_sources": diff["skipped_sources"],
                }
            )
    changes.sort(key=lambda c: c["not_after"], reverse=True)
    return changes


def incident_timeline(
    store: Store,
    now: float,
    days: int,
    *,
    gap_seconds: float = DEFAULT_GAP_SECONDS,
    lookback_seconds: float = DEFAULT_LOOKBACK_SECONDS,
) -> dict[str, Any]:
    """Incidents in the last ``days`` days, recorded changes, and for each
    incident the changes that were recorded in the ``lookback_seconds`` before
    it started (by time only)."""
    since = now - days * 86400
    events = store.events(since, None, MAX_EVENTS)
    incidents = group_incidents(events, gap_seconds)
    changes = recorded_changes(store, since - lookback_seconds)
    for incident in incidents:
        start = incident["first"]
        # A change counts as "before" only if it certainly finished before the
        # incident started and could have happened inside the look-back window.
        incident["changes_before"] = [
            c["id"] for c in changes if c["not_after"] <= start and c["not_after"] >= start - lookback_seconds
        ]
    return {
        "since": since,
        "until": now,
        "events_read": len(events),
        "events_truncated": len(events) >= MAX_EVENTS,
        "gap_seconds": gap_seconds,
        "lookback_seconds": lookback_seconds,
        "incidents": incidents,
        "changes": [c for c in changes if c["not_after"] >= since - lookback_seconds],
        "note": NOT_A_CAUSE,
    }
