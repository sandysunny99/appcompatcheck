from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from appcompat.engine.compatibility.rules import (
    Rule,
    RuleError,
    evaluate,
    evaluate_condition,
    validate_conditions,
)
from appcompat.engine.compatibility.service import compatibility_report, load_rules
from appcompat.engine.compatibility.versions import VersionRangeError, satisfies, validate_spec
from appcompat.engine.diff import diff_snapshots
from appcompat.storage.store import Store

RULE = {
    "id": "test-rule",
    "title": "Test rule",
    "category": "compatibility",
    "severity": "high",
    "target": "installed_apps",
    "match": {"name": "contoso vpn", "version": {"$version": "<5.2"}},
    "windows_build": ">=26100",
    "reference": "https://example.org/advisory",
}


@pytest.mark.parametrize(
    ("version", "spec", "expected"),
    [
        ("5.1.9", "<5.2", True),
        ("5.2", "<5.2", False),
        ("5.2.0.0", "==5.2", True),
        ("10.0.26100.2605", ">=10.0.26100", True),
        ("v2.3", ">=2,<3", True),
        ("23H2", ">=1", None),
        (None, ">=1", None),
    ],
)
def test_version_ranges(version: str | None, spec: str, expected: bool | None) -> None:
    assert satisfies(version, spec) is expected


def test_invalid_spec() -> None:
    with pytest.raises(VersionRangeError):
        validate_spec(">=abc")


def test_conditions() -> None:
    assert evaluate_condition("Contoso VPN Client", "contoso vpn")
    assert evaluate_condition(5, {"$in": [1, 5]})
    assert evaluate_condition(None, {"$exists": False})
    assert not evaluate_condition("x", {"$regex": "^y"})
    assert not evaluate_condition("unknown", {"$version": "<2"})  # unparseable never matches


@pytest.mark.parametrize(
    "bad", [{}, {"bad path": "x"}, {"a": {"$where": "1"}}, {"a": {"$regex": "("}}, {"a": {"$in": "x"}}]
)
def test_invalid_conditions(bad: dict[str, object]) -> None:
    with pytest.raises(RuleError):
        validate_conditions(bad)


def test_rule_requires_reference() -> None:
    with pytest.raises(ValidationError):
        Rule.model_validate({**RULE, "reference": "not a url"})


def test_evaluate_records_evidence_and_build_gate() -> None:
    rule = Rule.model_validate(RULE)
    apps = [
        {"id": "1", "name": "Contoso VPN Client", "version": "5.1.0"},
        {"id": "2", "name": "Contoso VPN Client", "version": "5.3.0"},
        {"id": "3", "name": "Other", "version": "1.0"},
    ]
    findings = evaluate([rule], {"installed_apps": apps}, 26100)
    assert [f["item"]["id"] for f in findings] == ["1"]
    assert findings[0]["evidence"] == {"name": "Contoso VPN Client", "version": "5.1.0"}
    assert findings[0]["reference"] == "https://example.org/advisory"
    assert evaluate([rule], {"installed_apps": apps}, 22631) == []
    assert evaluate([rule], {"installed_apps": apps}, None) == []


def test_report_from_rule_files(tmp_path: Path, store: Store) -> None:
    rules_dir = tmp_path / "rules"
    rules_dir.mkdir()
    (rules_dir / "good.json").write_text(json.dumps([{**RULE, "windows_build": None}]))
    (rules_dir / "bad.json").write_text("{not json")
    (rules_dir / "invalid.json").write_text(json.dumps({"id": "x"}))
    rules, problems = load_rules(rules_dir)
    assert len(rules) == 1
    assert problems == [
        "bad.json: not valid JSON (details in the server log)",
        "invalid.json[0]: rejected by rule validation (details in the server log)",
    ]
    # Problems are shown in the API, so they must not leak paths or exception text.
    assert not any(str(tmp_path) in p for p in problems)
    store.save_snapshot(
        "installed_apps",
        [{"id": "1", "name": "Contoso VPN", "version": "4.0"}],
        platform="win32",
        source="test",
        collected_at=1.0,
    )
    report = compatibility_report(store, rules_dir)
    assert report["rules_loaded"] == 1
    assert len(report["findings"]) == 1
    assert report["sources"]["installed_apps"]["platform"] == "win32"


def test_no_rules_no_findings(tmp_path: Path, store: Store) -> None:
    store.save_snapshot(
        "installed_apps", [{"id": "1", "name": "A"}], platform="win32", source="t", collected_at=1.0
    )
    assert compatibility_report(store, tmp_path / "missing")["findings"] == []


def test_snapshot_diff() -> None:
    before = [{"id": "a", "name": "A", "version": "1"}, {"id": "b", "name": "B", "version": "1"}]
    after = [{"id": "a", "name": "A", "version": "2"}, {"id": "c", "name": "C", "version": "1"}]
    diff = diff_snapshots("installed_apps", before, after)
    assert [i["id"] for i in diff["added"]] == ["c"]
    assert [i["id"] for i in diff["removed"]] == ["b"]
    assert diff["changed"][0]["changes"] == {"version": {"before": "1", "after": "2"}}
    with pytest.raises(ValueError, match="cannot be compared"):
        diff_snapshots("processes", [], [])


def test_driver_diff_uses_device_key_and_falls_back_for_old_snapshots() -> None:
    from appcompat.engine.diff import diff_snapshots

    a = {"device_key": "a", "device": "Bluetooth Peripheral Device", "inf": None, "version": None}
    b = {"device_key": "b", "device": "Bluetooth Peripheral Device", "inf": None, "version": None}
    c = {"device_key": "c", "device": "Bluetooth Peripheral Device", "inf": None, "version": None}
    result = diff_snapshots("drivers", [a, b], [a, b, c])
    assert len(result["added"]) == 1  # same name, still a distinct device
    assert result["removed"] == []
    legacy = [{"device": "Wi-Fi", "inf": "oem1.inf", "version": "1"}]
    current = [{"device_key": "k", "device": "Wi-Fi", "inf": "oem1.inf", "version": "2"}]
    mixed = diff_snapshots("drivers", legacy, current)
    assert mixed["added"] == [] and mixed["removed"] == []
    assert mixed["changed"][0]["changes"]["version"] == {"before": "1", "after": "2"}


def test_diff_does_not_report_items_from_a_failed_source_as_removed() -> None:
    from appcompat.engine.diff import diff_snapshots, partial_sources

    before = [
        {"id": "reg:a", "name": "A", "version": "1", "source": "registry"},
        {"id": "appx:b", "name": "B", "version": "1", "source": "appx"},
    ]
    after = [{"id": "reg:a", "name": "A", "version": "2", "source": "registry"}]
    skip = partial_sources([], ["appx: Get-AppxPackage failed"])
    assert skip == {"appx"}
    result = diff_snapshots("installed_apps", before, after, skip_sources=skip)
    assert result["removed"] == []
    assert result["skipped_sources"] == ["appx"]
    assert result["changed"][0]["changes"]["version"]["after"] == "2"
    assert len(diff_snapshots("installed_apps", before, after)["removed"]) == 1
