"""Local HTTP gateway: REST snapshots, SSE live metrics, optional web UI."""

from __future__ import annotations

import asyncio
import json
import sys
import time
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Annotated, Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

from appcompat import __version__
from appcompat.collector.runner import Collector, expected_intervals
from appcompat.config import Paths, Settings
from appcompat.engine.compatibility.service import compatibility_report, preupdate_report
from appcompat.engine.diagnostics import collector_diagnostics
from appcompat.engine.diff import COMPARABLE_KINDS, diff_snapshots, partial_sources
from appcompat.engine.incidents import incident_timeline
from appcompat.gateway.security import LocalTrustMiddleware, allowed_hosts, allowed_origins
from appcompat.storage.store import Store

# Raised whenever the dashboard starts using a new endpoint, so a dashboard
# served by an older, still-running gateway can say so instead of failing.
API_LEVEL = 6

SNAPSHOT_KINDS = ("system_profile", "processes", "installed_apps", "drivers", "kernel_drivers", "services")
STREAM_POLL_SECONDS = 1.0
STREAM_HEARTBEAT_SECONDS = 15.0


def _snapshot_response(store: Store, kind: str) -> dict[str, Any]:
    snap = store.latest_snapshot(kind)
    if snap is None:
        return {"data": None, "provenance": None}
    return {
        "data": snap["payload"],
        "provenance": {
            "snapshot_id": snap["id"],
            "source": snap["source"],
            "platform": snap["platform"],
            "collected_at": snap["collected_at"],
            "last_seen_at": snap["last_seen_at"],
            "missing": snap["missing"],
        },
    }


def create_app(
    *,
    paths: Paths,
    settings: Settings,
    token: str,
    store: Store,
    collector: Collector | None = None,
    web_dist: Path | None = None,
) -> FastAPI:
    app = FastAPI(
        title="AppCompatCheck local gateway",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.add_middleware(
        LocalTrustMiddleware,
        token=token,
        hosts=allowed_hosts(settings.port, settings.allowed_hosts),
        origins=allowed_origins(settings.port, settings.allowed_origins),
    )

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "version": __version__}

    @app.get("/api/status")
    def status() -> dict[str, Any]:
        latest = store.latest_metric()
        return {
            "version": __version__,
            "api_level": API_LEVEL,
            "gateway_platform": sys.platform,
            "collector_running": collector is not None,
            "tasks": store.collector_state(),
            "latest_metric_at": latest["ts"] if latest else None,
            "snapshots": {
                kind: (h[0] if (h := store.snapshot_history(kind, 1)) else None) for kind in SNAPSHOT_KINDS
            },
            "settings": settings.model_dump(),
            "data_dir": str(paths.data_dir),
        }

    @app.get("/api/system")
    def system() -> dict[str, Any]:
        return _snapshot_response(store, "system_profile")

    @app.get("/api/processes")
    def processes() -> dict[str, Any]:
        return _snapshot_response(store, "processes")

    @app.get("/api/services")
    def services() -> dict[str, Any]:
        return _snapshot_response(store, "services")

    @app.get("/api/drivers")
    def drivers() -> dict[str, Any]:
        return _snapshot_response(store, "drivers")

    @app.get("/api/kernel-drivers")
    def kernel_driver_list() -> dict[str, Any]:
        return _snapshot_response(store, "kernel_drivers")

    @app.get("/api/apps")
    def apps(
        q: Annotated[str | None, Query(max_length=100)] = None,
        limit: Annotated[int, Query(ge=1, le=5000)] = 1000,
    ) -> dict[str, Any]:
        result = _snapshot_response(store, "installed_apps")
        items = result["data"] or []
        if q:
            needle = q.lower()
            items = [
                a
                for a in items
                if needle in str(a.get("name", "")).lower() or needle in str(a.get("publisher", "")).lower()
            ]
        result["data"] = items[:limit]
        result["total"] = len(items)
        return result

    @app.get("/api/metrics")
    def metrics(minutes: Annotated[int, Query(ge=1, le=7 * 24 * 60)] = 60) -> dict[str, Any]:
        return {"data": store.metrics_since(time.time() - minutes * 60)}

    @app.get("/api/metrics/history")
    def metric_history(
        minutes: Annotated[int, Query(ge=5, le=30 * 24 * 60)] = 60,
        buckets: Annotated[int, Query(ge=10, le=1000)] = 300,
    ) -> dict[str, Any]:
        now = time.time()
        return {"data": store.metric_history(now - minutes * 60, now, buckets)}

    @app.get("/api/metrics/stream")
    async def metrics_stream() -> StreamingResponse:
        async def events() -> AsyncIterator[str]:
            latest = store.latest_metric()
            last_ts = latest["ts"] if latest else 0.0
            if latest:
                yield f"event: metric\ndata: {json.dumps(latest)}\n\n"
            last_beat = time.monotonic()
            while True:
                await asyncio.sleep(STREAM_POLL_SECONDS)
                rows = await asyncio.to_thread(store.metrics_since, last_ts, 100)
                for row in rows:
                    last_ts = row["ts"]
                    yield f"event: metric\ndata: {json.dumps(row)}\n\n"
                if time.monotonic() - last_beat > STREAM_HEARTBEAT_SECONDS:
                    last_beat = time.monotonic()
                    yield ": heartbeat\n\n"

        return StreamingResponse(
            events(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
        )

    @app.get("/api/events")
    def system_events(
        days: Annotated[int, Query(ge=1, le=90)] = 7,
        category: Annotated[str | None, Query(pattern=r"^[a-z_]{1,40}$")] = None,
        limit: Annotated[int, Query(ge=1, le=1000)] = 200,
    ) -> dict[str, Any]:
        return {"data": store.events(time.time() - days * 86400, category, limit)}

    @app.get("/api/collector/diagnostics")
    def diagnostics(hours: Annotated[int, Query(ge=1, le=168)] = 24) -> dict[str, Any]:
        return {"data": collector_diagnostics(store, time.time(), hours, expected_intervals(settings))}

    @app.get("/api/incidents/timeline")
    def incidents_timeline(days: Annotated[int, Query(ge=1, le=30)] = 7) -> dict[str, Any]:
        return {"data": incident_timeline(store, time.time(), days)}

    @app.get("/api/events/summary")
    def system_event_summary(
        days: Annotated[int, Query(ge=1, le=90)] = 7,
        category: Annotated[str | None, Query(pattern=r"^[a-z_]{1,40}$")] = None,
    ) -> dict[str, Any]:
        return {"data": store.event_summary(time.time() - days * 86400, category)}

    @app.get("/api/snapshots/{kind}")
    def snapshot_history(kind: str, limit: Annotated[int, Query(ge=1, le=200)] = 20) -> dict[str, Any]:
        if kind not in SNAPSHOT_KINDS:
            raise HTTPException(404, "Unknown snapshot kind")
        return {"data": store.snapshot_history(kind, limit)}

    @app.get("/api/compare/{kind}")
    def compare(kind: str, before: int, after: int) -> dict[str, Any]:
        if kind not in COMPARABLE_KINDS:
            raise HTTPException(404, "Snapshots of this kind cannot be compared")
        old, new = store.snapshot_by_id(before), store.snapshot_by_id(after)
        if not old or not new or old["kind"] != kind or new["kind"] != kind:
            raise HTTPException(404, "Snapshot not found")
        return {
            "data": diff_snapshots(
                kind,
                old["payload"],
                new["payload"],
                skip_sources=partial_sources(old.get("missing"), new.get("missing")),
            ),
            "before": {"id": old["id"], "collected_at": old["collected_at"]},
            "after": {"id": new["id"], "collected_at": new["collected_at"]},
        }

    @app.get("/api/compatibility")
    def compatibility() -> dict[str, Any]:
        return {"data": compatibility_report(store, paths.data_dir / "rules", bundled=settings.bundled_rules)}

    @app.get("/api/compatibility/preupdate")
    def preupdate(build: Annotated[str, Query(pattern=r"^\d{5}(\.\d{1,6})?$")]) -> dict[str, Any]:
        # Read-only: evaluates the loaded rules at a proposed build. Nothing is installed or changed.
        return {
            "data": preupdate_report(store, paths.data_dir / "rules", build, bundled=settings.bundled_rules)
        }

    @app.get("/api/audit")
    def audit(limit: Annotated[int, Query(ge=1, le=500)] = 100) -> dict[str, Any]:
        return {"data": store.audit_entries(limit)}

    @app.post("/api/collector/run")
    async def run_collection() -> dict[str, Any]:
        if collector is None:
            raise HTTPException(409, "The collector is not running in this process")
        store.audit("api", "collector.run_once")
        await asyncio.to_thread(collector.run_once)
        return {"data": store.collector_state()}

    if web_dist and (web_dist / "index.html").is_file():
        app.mount("/", StaticFiles(directory=web_dist, html=True), name="web")

    return app
