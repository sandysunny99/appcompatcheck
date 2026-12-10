"""Scoped, read-only MCP server over the local AppCompatCheck store.

Every tool reads data the collector already stored. There is no shell,
SQL, file-system or network tool, results are size-capped, and each call
is written to the audit log.
"""

from __future__ import annotations

import time
from typing import Annotated, Any

from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations
from pydantic import Field

from appcompat import __version__
from appcompat.config import Paths, load_settings
from appcompat.engine.compatibility.service import compatibility_report, preupdate_report
from appcompat.engine.diff import diff_snapshots, partial_sources
from appcompat.engine.incidents import incident_timeline
from appcompat.storage.store import Store

READ_ONLY = ToolAnnotations(
    read_only_hint=True, destructive_hint=False, idempotent_hint=True, open_world_hint=False
)
MAX_ITEMS = 200

INSTRUCTIONS = (
    "Read-only access to data collected on this computer by AppCompatCheck. Every result carries provenance "
    "(platform, source, collection time). If a result is empty or stale, say so instead of guessing. "
    "Compatibility findings come only from rules the user installed; never present inferred issues as findings."
)


def _provenance(snap: dict[str, Any] | None) -> dict[str, Any] | None:
    if not snap:
        return None
    return {
        "snapshot_id": snap["id"],
        "platform": snap["platform"],
        "source": snap["source"],
        "collected_at": snap["collected_at"],
        "last_seen_at": snap["last_seen_at"],
        "missing": snap.get("missing", []),
    }


def _downsample(rows: list[dict[str, Any]], max_points: int) -> list[dict[str, Any]]:
    if len(rows) <= max_points:
        return rows
    step = len(rows) / max_points
    return [rows[int(i * step)] for i in range(max_points)]


def build_server(store: Store, paths: Paths) -> MCPServer:
    server: MCPServer = MCPServer(name="appcompatcheck", version=__version__, instructions=INSTRUCTIONS)

    def audit(tool: str, **args: Any) -> None:
        store.audit("mcp", f"tool.{tool}", args)

    def snapshot(kind: str) -> dict[str, Any] | None:
        return store.latest_snapshot(kind)

    @server.tool(annotations=READ_ONLY)
    def get_collector_status() -> dict[str, Any]:
        """Health of each collection task and when data was last collected."""
        audit("get_collector_status")
        latest = store.latest_metric()
        return {
            "tasks": store.collector_state(),
            "latest_metric_at": latest["ts"] if latest else None,
            "now": time.time(),
        }

    @server.tool(annotations=READ_ONLY)
    def get_system_profile() -> dict[str, Any]:
        """Operating system, CPU, memory, disks and GPUs of this computer."""
        audit("get_system_profile")
        snap = snapshot("system_profile")
        return {"profile": snap["payload"] if snap else None, "provenance": _provenance(snap)}

    @server.tool(annotations=READ_ONLY)
    def get_live_metrics() -> dict[str, Any]:
        """The most recent CPU, memory, disk and network sample."""
        audit("get_live_metrics")
        latest = store.latest_metric()
        return {"sample": latest, "age_seconds": round(time.time() - latest["ts"], 1) if latest else None}

    @server.tool(annotations=READ_ONLY)
    def get_performance_history(
        minutes: Annotated[int, Field(ge=1, le=1440)] = 60,
        max_points: Annotated[int, Field(ge=10, le=300)] = 120,
    ) -> dict[str, Any]:
        """CPU, memory, disk and network samples over the last N minutes (evenly thinned to max_points)."""
        audit("get_performance_history", minutes=minutes, max_points=max_points)
        rows = store.metrics_since(time.time() - minutes * 60, limit=20000)
        return {"samples_available": len(rows), "samples": _downsample(rows, max_points)}

    @server.tool(annotations=READ_ONLY)
    def list_running_processes(limit: Annotated[int, Field(ge=1, le=50)] = 20) -> dict[str, Any]:
        """Processes using the most memory at the last collection (no command lines are collected)."""
        audit("list_running_processes", limit=limit)
        snap = snapshot("processes")
        return {"processes": (snap["payload"] if snap else [])[:limit], "provenance": _provenance(snap)}

    @server.tool(annotations=READ_ONLY)
    def list_installed_apps(
        query: Annotated[str | None, Field(max_length=100)] = None,
        limit: Annotated[int, Field(ge=1, le=MAX_ITEMS)] = 50,
    ) -> dict[str, Any]:
        """Installed applications (registry and Store), optionally filtered by name or publisher."""
        audit("list_installed_apps", query=query, limit=limit)
        snap = snapshot("installed_apps")
        items = snap["payload"] if snap else []
        if query:
            q = query.lower()
            items = [
                a
                for a in items
                if q in str(a.get("name", "")).lower() or q in str(a.get("publisher", "")).lower()
            ]
        return {"total": len(items), "apps": items[:limit], "provenance": _provenance(snap)}

    @server.tool(annotations=READ_ONLY)
    def get_driver_inventory(
        device_class: Annotated[str | None, Field(max_length=60)] = None,
        limit: Annotated[int, Field(ge=1, le=MAX_ITEMS)] = 100,
    ) -> dict[str, Any]:
        """Signed PnP drivers with versions, providers and dates."""
        audit("get_driver_inventory", device_class=device_class, limit=limit)
        snap = snapshot("drivers")
        items = snap["payload"] if snap else []
        if device_class:
            items = [d for d in items if str(d.get("device_class") or "").lower() == device_class.lower()]
        return {"total": len(items), "drivers": items[:limit], "provenance": _provenance(snap)}

    @server.tool(annotations=READ_ONLY)
    def get_kernel_drivers(
        name: Annotated[str | None, Field(max_length=80)] = None,
        limit: Annotated[int, Field(ge=1, le=MAX_ITEMS)] = 100,
    ) -> dict[str, Any]:
        """Non-PnP kernel and file-system drivers: image file name, file version, company, start type."""
        audit("get_kernel_drivers", name=name, limit=limit)
        snap = snapshot("kernel_drivers")
        items = snap["payload"] if snap else []
        if name:
            q = name.lower()
            items = [
                d
                for d in items
                if q in str(d.get("name", "")).lower() or q in str(d.get("image", "")).lower()
            ]
        return {"total": len(items), "drivers": items[:limit], "provenance": _provenance(snap)}

    @server.tool(annotations=READ_ONLY)
    def get_recent_crashes(
        days: Annotated[int, Field(ge=1, le=30)] = 7,
        limit: Annotated[int, Field(ge=1, le=100)] = 50,
    ) -> dict[str, Any]:
        """Application crash and hang events from the Windows Application log."""
        audit("get_recent_crashes", days=days, limit=limit)
        since = time.time() - days * 86400
        rows = store.events(since, "app_crash", limit) + store.events(since, "app_hang", limit)
        rows.sort(key=lambda e: e["time_created"], reverse=True)
        return {"events": rows[:limit]}

    @server.tool(annotations=READ_ONLY)
    def get_system_events(
        days: Annotated[int, Field(ge=1, le=30)] = 7,
        category: Annotated[str | None, Field(pattern=r"^[a-z_]{1,40}$")] = None,
        limit: Annotated[int, Field(ge=1, le=MAX_ITEMS)] = 100,
    ) -> dict[str, Any]:
        """Stored Windows events (crashes, hangs, service failures, unexpected shutdowns, system errors)."""
        audit("get_system_events", days=days, category=category, limit=limit)
        return {"events": store.events(time.time() - days * 86400, category, limit)}

    @server.tool(annotations=READ_ONLY)
    def get_incident_timeline(days: Annotated[int, Field(ge=1, le=30)] = 7) -> dict[str, Any]:
        """Stored Windows events grouped into incidents (same event repeating), the inventory
        changes recorded between snapshots, and for each incident the changes recorded in the
        24 hours before it started. Closeness in time is not evidence of cause."""
        audit("get_incident_timeline", days=days)
        report = incident_timeline(store, time.time(), days)
        report["incidents"] = report["incidents"][:MAX_ITEMS]
        report["changes"] = report["changes"][:MAX_ITEMS]
        return report

    @server.tool(annotations=READ_ONLY)
    def compare_endpoint_snapshots(
        kind: Annotated[str, Field(pattern=r"^(installed_apps|drivers|kernel_drivers|services)$")],
        before_id: int | None = None,
        after_id: int | None = None,
    ) -> dict[str, Any]:
        """What was added, removed or changed between two inventory snapshots (default: the latest two)."""
        audit("compare_endpoint_snapshots", kind=kind, before_id=before_id, after_id=after_id)
        history = store.snapshot_history(kind, 2)
        if before_id is None or after_id is None:
            if len(history) < 2:
                return {"error": "Fewer than two different snapshots of this kind have been collected"}
            after_id, before_id = history[0]["id"], history[1]["id"]
        before, after = store.snapshot_by_id(before_id), store.snapshot_by_id(after_id)
        if not before or not after or before["kind"] != kind or after["kind"] != kind:
            return {"error": "Snapshot not found"}
        diff = diff_snapshots(
            kind,
            before["payload"],
            after["payload"],
            skip_sources=partial_sources(before.get("missing"), after.get("missing")),
        )
        return {
            "before": _provenance(before),
            "after": _provenance(after),
            "added": diff["added"][:MAX_ITEMS],
            "removed": diff["removed"][:MAX_ITEMS],
            "changed": diff["changed"][:MAX_ITEMS],
            "skipped_sources": diff["skipped_sources"],
        }

    @server.tool(annotations=READ_ONLY)
    def get_compatibility_findings() -> dict[str, Any]:
        """Known-issue findings from the loaded rules (bundled release-health pack and the
        user's own), each with evidence, source and status, plus coverage. "no_match" means
        no rule matched; it is not evidence of compatibility."""
        audit("get_compatibility_findings")
        try:
            bundled = load_settings(paths).bundled_rules
        except (OSError, ValueError):
            bundled = True
        report = compatibility_report(store, paths.data_dir / "rules", bundled=bundled)
        report["findings"] = report["findings"][:MAX_ITEMS]
        report["needs_review"] = report["needs_review"][:MAX_ITEMS]
        return report

    @server.tool(annotations=READ_ONLY)
    def check_windows_update(
        build: Annotated[str, Field(pattern=r"^\d{5}(\.\d{1,6})?$")],
    ) -> dict[str, Any]:
        """Read-only pre-update check: what the loaded known-issue rules say about this
        computer's last collected inventory at a proposed Windows build (e.g. "26300.10248"),
        compared with the current build. Installs and changes nothing. No finding is not
        evidence that the update is safe; read "limits"."""
        audit("check_windows_update", build=build)
        try:
            bundled = load_settings(paths).bundled_rules
        except (OSError, ValueError):
            bundled = True
        report = preupdate_report(store, paths.data_dir / "rules", build, bundled=bundled)
        for key in ("new_findings", "cleared_findings", "findings", "needs_review"):
            report[key] = report[key][:MAX_ITEMS]
        return report

    return server


def main_with_paths(paths: Paths) -> None:
    paths.ensure()
    build_server(Store(paths.database), paths).run("stdio")


def main() -> None:
    main_with_paths(Paths())
