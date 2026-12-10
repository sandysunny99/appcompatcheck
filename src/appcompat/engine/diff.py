"""Compare two inventory snapshots item by item."""

from __future__ import annotations

from typing import Any

_KEYS = {
    "installed_apps": ("id",),
    "drivers": ("device", "inf"),
    "services": ("name",),
}
_TRACKED = {
    "installed_apps": ("version", "publisher"),
    "drivers": ("version", "provider", "date", "signed"),
    "services": ("status", "start_type", "executable"),
}
COMPARABLE_KINDS = tuple(_KEYS)


def _key(kind: str, item: dict[str, Any]) -> str:
    return "|".join(str(item.get(k)) for k in _KEYS[kind])


def diff_snapshots(kind: str, before: list[dict[str, Any]], after: list[dict[str, Any]]) -> dict[str, Any]:
    if kind not in _KEYS:
        raise ValueError(f"Snapshots of kind {kind!r} cannot be compared")
    old = {_key(kind, i): i for i in before}
    new = {_key(kind, i): i for i in after}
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
    return {
        "added": [new[k] for k in sorted(new.keys() - old.keys())],
        "removed": [old[k] for k in sorted(old.keys() - new.keys())],
        "changed": changed,
    }
