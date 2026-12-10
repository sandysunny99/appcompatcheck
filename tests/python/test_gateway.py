from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from appcompat.config import Paths, Settings
from appcompat.gateway.app import create_app
from appcompat.gateway.security import check_request
from appcompat.storage.store import Store

TOKEN = "t" * 43
BASE = "http://127.0.0.1:8765"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture
def client(paths: Paths, store: Store, settings: Settings) -> TestClient:
    app = create_app(paths=paths, settings=settings, token=TOKEN, store=store)
    return TestClient(app, base_url=BASE)


def test_health_needs_no_token(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]


def test_api_requires_token(client: TestClient) -> None:
    assert client.get("/api/status").status_code == 401
    assert client.get("/api/status", headers={"Authorization": "Bearer wrong"}).status_code == 401
    ok = client.get("/api/status", headers=AUTH)
    assert ok.status_code == 200
    assert ok.headers["cache-control"] == "no-store"
    assert ok.json()["api_level"] >= 6


def test_dashboard_shell_is_revalidated_and_assets_are_immutable(
    paths: Paths, store: Store, settings: Settings, tmp_path: Path
) -> None:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>t</title>")
    (dist / "assets" / "index-abc123.js").write_text("export {};")
    app = create_app(paths=paths, settings=settings, token=TOKEN, store=store, web_dist=dist)
    web = TestClient(app, base_url=BASE)
    assert web.get("/").headers["cache-control"] == "no-cache"
    assert web.get("/assets/index-abc123.js").headers["cache-control"] == (
        "public, max-age=31536000, immutable"
    )


def test_dns_rebinding_host_refused(client: TestClient) -> None:
    response = client.get("/api/health", headers={"Host": "attacker.example:8765"})
    assert response.status_code == 403


def test_foreign_origin_refused(client: TestClient) -> None:
    response = client.get("/api/status", headers={**AUTH, "Origin": "https://evil.example"})
    assert response.status_code == 403
    same = client.get("/api/status", headers={**AUTH, "Origin": "http://127.0.0.1:8765"})
    assert same.status_code == 200


@pytest.mark.parametrize(
    ("host", "origin", "auth", "expected"),
    [
        ("localhost:8765", None, f"Bearer {TOKEN}", None),
        ("[::1]:8765", None, f"Bearer {TOKEN}", None),
        ("127.0.0.1:9999", None, f"Bearer {TOKEN}", 403),
        (None, None, f"Bearer {TOKEN}", 403),
        ("127.0.0.1:8765", "null", f"Bearer {TOKEN}", 403),
        ("127.0.0.1:8765", None, f"Basic {TOKEN}", 401),
    ],
)
def test_check_request(host: str | None, origin: str | None, auth: str, expected: int | None) -> None:
    from appcompat.gateway.security import allowed_hosts, allowed_origins

    refusal = check_request(
        host=host,
        origin=origin,
        path="/api/system",
        authorization=auth,
        token=TOKEN,
        hosts=allowed_hosts(8765, []),
        origins=allowed_origins(8765, []),
    )
    assert (refusal[0] if refusal else None) == expected


def test_empty_store_returns_null_not_placeholder(client: TestClient) -> None:
    body = client.get("/api/system", headers=AUTH).json()
    assert body == {"data": None, "provenance": None}
    apps = client.get("/api/apps", headers=AUTH).json()
    assert apps["data"] == []
    assert apps["total"] == 0


def test_snapshot_provenance_and_search(client: TestClient, store: Store) -> None:
    store.save_snapshot(
        "installed_apps",
        [{"id": "1", "name": "Alpha", "publisher": "X"}, {"id": "2", "name": "Beta", "publisher": "Y"}],
        platform="win32",
        source="registry",
        collected_at=123.0,
    )
    body = client.get("/api/apps", params={"q": "alp"}, headers=AUTH).json()
    assert [a["id"] for a in body["data"]] == ["1"]
    assert body["provenance"]["platform"] == "win32"
    assert body["provenance"]["collected_at"] == 123.0


def test_compare_snapshots(client: TestClient, store: Store) -> None:
    store.save_snapshot(
        "installed_apps",
        [{"id": "1", "name": "A", "version": "1"}],
        platform="win32",
        source="t",
        collected_at=1.0,
    )
    store.save_snapshot(
        "installed_apps",
        [{"id": "1", "name": "A", "version": "2"}],
        platform="win32",
        source="t",
        collected_at=2.0,
    )
    after, before = (h["id"] for h in store.snapshot_history("installed_apps"))
    body = client.get(
        "/api/compare/installed_apps", params={"before": before, "after": after}, headers=AUTH
    ).json()
    assert body["data"]["changed"][0]["changes"]["version"] == {"before": "1", "after": "2"}
    assert (
        client.get("/api/compare/processes", params={"before": 1, "after": 2}, headers=AUTH).status_code
        == 404
    )


def test_query_bounds(client: TestClient) -> None:
    assert client.get("/api/metrics", params={"minutes": 0}, headers=AUTH).status_code == 422
    assert client.get("/api/events", params={"category": "x;drop"}, headers=AUTH).status_code == 422
    assert client.get("/api/events/summary", params={"days": 0}, headers=AUTH).status_code == 422
    assert client.get("/api/metrics/history", params={"buckets": 5000}, headers=AUTH).status_code == 422
    assert client.get("/api/metrics/history", headers=AUTH).json()["data"]["points"] == []
    assert client.get("/api/events/summary", headers={}).status_code == 401
    assert client.get("/api/events/summary", headers=AUTH).json()["data"] == {
        "total": 0,
        "critical": 0,
        "top": [],
    }


def test_run_collection_without_collector(client: TestClient) -> None:
    assert client.post("/api/collector/run", headers=AUTH).status_code == 409


def test_sse_stream_sends_stored_sample(client: TestClient, store: Store) -> None:
    store.add_metric({"ts": time.time(), "platform": "linux", "cpu_percent": 12.5})
    with client.stream("GET", "/api/metrics/stream", headers=AUTH) as response:
        assert response.headers["content-type"].startswith("text/event-stream")
        lines = []
        for line in response.iter_lines():
            lines.append(line)
            if line.startswith("data:"):
                break
    sample = json.loads(lines[-1][len("data: ") :])
    assert sample["cpu_percent"] == 12.5


def test_preupdate_check_is_read_only_and_validates_the_build(client: TestClient, store: Store) -> None:
    store.save_snapshot(
        "system_profile",
        {"os": {"windows": {"build": 26300, "full_build": "26300.9000"}}},
        platform="win32",
        source="test",
        collected_at=1.0,
    )
    response = client.get("/api/compatibility/preupdate", params={"build": "26300.9800"}, headers=AUTH)
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["current"]["windows_full_build"] == "26300.9000"
    assert data["proposed"]["windows_full_build"] == "26300.9800"
    assert "limits" in data
    for bad in ["26H2", "../x", "26300.1.2", ""]:
        assert (
            client.get("/api/compatibility/preupdate", params={"build": bad}, headers=AUTH).status_code == 422
        )
    assert client.get("/api/compatibility/preupdate", params={"build": "26300"}).status_code == 401


def test_collector_diagnostics(client: TestClient, store: Store) -> None:
    store.record_task("metrics", ok=True, duration_ms=12.0)
    data = client.get("/api/collector/diagnostics", params={"hours": 6}, headers=AUTH).json()["data"]
    task = next(t for t in data["tasks"] if t["task"] == "metrics")
    assert task["expected_interval_s"] == 5.0
    assert task["runs_ok"] == 1
    assert client.get("/api/collector/diagnostics", params={"hours": 999}, headers=AUTH).status_code == 422
