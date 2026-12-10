from __future__ import annotations

import asyncio
from typing import Any

import pytest
from mcp.server.mcpserver.exceptions import ToolError

from appcompat.config import Paths
from appcompat.mcp_server.server import build_server
from appcompat.storage.store import Store

EXPECTED_TOOLS = {
    "get_collector_status",
    "get_system_profile",
    "get_live_metrics",
    "get_performance_history",
    "list_running_processes",
    "list_installed_apps",
    "get_driver_inventory",
    "get_kernel_drivers",
    "get_recent_crashes",
    "get_system_events",
    "compare_endpoint_snapshots",
    "get_compatibility_findings",
    "check_windows_update",
    "get_incident_timeline",
}


def call(server: Any, name: str, args: dict[str, Any]) -> Any:
    return asyncio.run(server.call_tool(name, args))


def test_tools_are_read_only_and_scoped(store: Store, paths: Paths) -> None:
    server = build_server(store, paths)
    tools = asyncio.run(server.list_tools())
    assert {t.name for t in tools} == EXPECTED_TOOLS
    for tool in tools:
        assert tool.annotations is not None
        assert tool.annotations.read_only_hint is True
        assert tool.annotations.destructive_hint is False
    forbidden = ("shell", "exec", "sql", "powershell", "write", "delete", "command")
    assert not any(word in t.name for t in tools for word in forbidden)


def test_list_apps_with_provenance_and_audit(store: Store, paths: Paths) -> None:
    store.save_snapshot(
        "installed_apps",
        [{"id": str(i), "name": f"App {i}"} for i in range(300)],
        platform="win32",
        source="registry",
        collected_at=5.0,
    )
    server = build_server(store, paths)
    result = call(server, "list_installed_apps", {"query": "app 1", "limit": 5})
    payload = result.structured_content
    assert payload["total"] == 111  # "App 1", "App 10".."App 19", "App 100".."App 199"
    assert len(payload["apps"]) == 5
    assert payload["provenance"]["platform"] == "win32"
    assert store.audit_entries(1)[0]["action"] == "tool.list_installed_apps"


def test_limits_are_enforced(store: Store, paths: Paths) -> None:
    server = build_server(store, paths)
    with pytest.raises(ToolError, match="validation error"):
        call(server, "list_installed_apps", {"limit": 10_000})


def test_compare_needs_two_snapshots(store: Store, paths: Paths) -> None:
    server = build_server(store, paths)
    result = call(server, "compare_endpoint_snapshots", {"kind": "drivers"})
    assert "Fewer than two" in result.structured_content["error"]


@pytest.mark.parametrize("kind", ["processes", "../etc", "system_profile"])
def test_compare_rejects_other_kinds(store: Store, paths: Paths, kind: str) -> None:
    server = build_server(store, paths)
    with pytest.raises(ToolError, match="validation error"):
        call(server, "compare_endpoint_snapshots", {"kind": kind})


def test_check_windows_update_is_audited_and_validated(store: Store, paths: Paths) -> None:
    server = build_server(store, paths)
    result = call(server, "check_windows_update", {"build": "26300.10248"})
    assert result.structured_content["proposed"]["windows_full_build"] == "26300.10248"
    assert "not evidence that the update is safe" in result.structured_content["limits"]
    assert store.audit_entries(1)[0]["action"] == "tool.check_windows_update"
    with pytest.raises(ToolError, match="validation error"):
        call(server, "check_windows_update", {"build": "26300; del"})
