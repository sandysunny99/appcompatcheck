"""Compare two inventory snapshots item by item."""

from __future__ import annotations

from typing import Any

_KEYS = {
    "installed_apps": ("id",),
    "drivers": ("device", "inf"),
    "kernel_drivers": ("name",),
    "services": ("name",),
}
_TRACKED = {
    "installed_apps": ("version", "publisher"),
    "drivers": ("version", "provider", "date", "signed"),
    "kernel_drivers": ("file_version", "start_type", "image", "company"),
    "services": ("status", "start_type", "executable"),
}
COMPARABLE_KINDS = tuple(_KEYS)


# Driver snapshots taken since device_key was added identify each device
# instance; older ones only had name + INF, which merges devices that share a
# display name. Use device_key only when every item on both sides has one, so
# comparing an old snapshot with a new one does not report everything as
# removed and re-added.
_PREFERRED_KEYS = {"drivers": ("device_key",)}


def _key_fields(kind: str, before: list[dict[str, Any]], after: list[dict[str, Any]]) -> tuple[str, ...]:
    preferred = _PREFERRED_KEYS.get(kind)
    if preferred and all(all(i.get(k) for k in preferred) for i in (*before, *after)):
        return preferred
    return _KEYS[kind]


def _key(fields: tuple[str, ...], item: dict[str, Any]) -> str:
    return "|".join(str(item.get(k)) for k in fields)


def partial_sources(*missing_lists: list[str] | None) -> set[str]:
    """Sources that failed in either snapshot, from 'source: reason' entries."""
    return {m.split(":", 1)[0].strip() for missing in missing_lists for m in (missing or []) if ":" in m}


def diff_snapshots(
    kind: str,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    *,
    skip_sources: set[str] | frozenset[str] = frozenset(),
) -> dict[str, Any]:
    """Added, removed and changed items between two snapshots.

    Items whose ``source`` failed to collect in either snapshot (skip_sources)
    are left out of added/removed: an item that could not be read is not a
    confirmed removal."""
    if kind not in _KEYS:
        raise ValueError(f"Snapshots of kind {kind!r} cannot be compared")
    fields_used = _key_fields(kind, before, after)
    old = {_key(fields_used, i): i for i in before}
    new = {_key(fields_used, i): i for i in after}
    changed = []
    for key in sorted(old.keys() & new.keys()):
        fields = {
            f: {"before": old[key].get(f), "after": new[key].get(f)}
            for f in _TRACKED[kind]
            if old[key].get(f) != new[key].get(f)
        }
        if fields:
            changed.append(
                {"key": key, "name": new[key].get("name") or new[key].get("device"), "changes": fields}
            )

    def counted(item: dict[str, Any]) -> bool:
        return item.get("source") not in skip_sources

    return {
        "added": [new[k] for k in sorted(new.keys() - old.keys()) if counted(new[k])],
        "removed": [old[k] for k in sorted(old.keys() - new.keys()) if counted(old[k])],
        "changed": changed,
        "skipped_sources": sorted(skip_sources),
    }
