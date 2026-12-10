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
from appcompat.engine.compatibility.service import (
    compatibility_report,
    load_rules,
    parse_proposed_build,
    preupdate_report,
)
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
    report = compatibility_report(store, rules_dir, bundled=False)
    assert report["rules_loaded"] == 1
    assert len(report["findings"]) == 1
    assert report["sources"]["installed_apps"]["platform"] == "win32"


def test_no_rules_no_findings(tmp_path: Path, store: Store) -> None:
    store.save_snapshot(
        "installed_apps", [{"id": "1", "name": "A"}], platform="win32", source="t", collected_at=1.0
    )
    report = compatibility_report(store, tmp_path / "missing", bundled=False)
    assert report["findings"] == []
    assert report["outcome"] == "no_rules"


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


def _profile(store: Store, full_build: str | None, platform: str = "win32") -> None:
    build = int(full_build.split(".")[0]) if full_build else None
    store.save_snapshot(
        "system_profile",
        {"os": {"windows": {"build": build, "full_build": full_build}}},
        platform=platform,
        source="test",
        collected_at=1.0,
    )


def test_bundled_pack_loads_and_every_rule_cites_microsoft() -> None:
    from appcompat.engine.compatibility.service import BUNDLED_RULES_DIR

    rules, problems = load_rules(BUNDLED_RULES_DIR, pack="bundled")
    assert problems == []
    assert rules
    for rule in rules:
        assert str(rule.reference).startswith("https://learn.microsoft.com/")
        assert rule.source_title and rule.status and rule.last_verified
        assert rule.pack == "bundled"
        assert rule.windows_full_build  # every bundled rule is limited to the builds Microsoft lists


def test_full_build_ranges_and_unknown_build() -> None:
    rule = Rule.model_validate(
        {**RULE, "windows_build": None, "windows_full_build": [">=26300.9711,<26300.10248"]}
    )
    assert rule.build_state(26300, "26300.10075") == "applies"
    assert rule.build_state(26300, "26300.10248") == "not_applicable"
    assert rule.build_state(26200, "26200.10075") == "not_applicable"
    assert rule.build_state(None, None) == "build_unknown"
    with pytest.raises(ValidationError):
        Rule.model_validate({**RULE, "windows_full_build": ["not a version"]})


def test_unreadable_version_is_needs_review_not_a_match() -> None:
    rule = Rule.model_validate(
        {
            **RULE,
            "windows_build": None,
            "target": "kernel_drivers",
            "match": {"image": {"$regex": "^example\\.sys$"}, "file_version": {"$version": "<3.1.17"}},
        }
    )
    drivers = [
        {"name": "a", "image": "example.sys", "file_version": "3.1.16.0"},
        {"name": "b", "image": "example.sys", "file_version": None},
        {"name": "c", "image": "example.sys", "file_version": "3.1.17.0"},
        {"name": "d", "image": "other.sys", "file_version": None},
    ]
    results = evaluate([rule], {"kernel_drivers": drivers}, None, include_needs_review=True)
    assert [(f["item"]["name"], f["outcome"]) for f in results] == [("a", "match"), ("b", "needs_review")]
    assert [f["item"]["name"] for f in evaluate([rule], {"kernel_drivers": drivers}, None)] == ["a"]


def test_report_coverage_and_outcomes(tmp_path: Path, store: Store) -> None:
    rules_dir = tmp_path / "rules"
    rules_dir.mkdir()
    (rules_dir / "mine.json").write_text(json.dumps([{**RULE, "windows_build": None}]))
    _profile(store, "26300.10075")
    store.save_snapshot(
        "installed_apps",
        [{"id": "1", "name": "Other", "version": "1"}],
        platform="win32",
        source="t",
        collected_at=1.0,
    )
    report = compatibility_report(store, rules_dir, bundled=False)
    assert report["outcome"] == "no_match"
    assert "not evidence of compatibility" in report["outcome_text"]
    coverage = {c["target"]: c for c in report["coverage"]}
    assert coverage["installed_apps"] == {
        "target": "installed_apps",
        "state": "assessed",
        "items": 1,
        "rules": 1,
        "rules_applicable": 1,
        "findings": 0,
        "needs_review": 0,
    }
    assert coverage["drivers"]["state"] == "not_collected"
    assert report["rules"][0]["pack"] == "user:mine.json"


def test_user_rule_cannot_shadow_bundled_id(tmp_path: Path, store: Store) -> None:
    rules_dir = tmp_path / "rules"
    rules_dir.mkdir()
    (rules_dir / "mine.json").write_text(json.dumps([{**RULE, "id": "msrh.pxhlpa64-boot"}]))
    report = compatibility_report(store, rules_dir)
    assert [r["id"] for r in report["rules"]].count("msrh.pxhlpa64-boot") == 1
    assert any("already loaded" in p for p in report["rule_problems"])


def test_non_windows_inventory_is_not_assessed(tmp_path: Path, store: Store) -> None:
    _profile(store, "26300.10075", platform="linux")
    store.save_snapshot("services", [{"name": "MSSQLSERVER"}], platform="linux", source="t", collected_at=1.0)
    report = compatibility_report(store, tmp_path / "none")
    assert report["windows_full_build"] is None
    assert report["findings"] == []
    assert report["sources"]["services"]["assessed"] is False
    assert {r["applicability"] for r in report["rules"]} == {"build_unknown"}
    assert report["outcome"] == "not_assessed"


def test_bundled_rules_on_a_synthetic_windows_endpoint(tmp_path: Path, store: Store) -> None:
    _profile(store, "26300.10075")
    store.save_snapshot(
        "services",
        [{"name": "MSSQL$EXAMPLE"}, {"name": "Spooler"}],
        platform="win32",
        source="t",
        collected_at=1.0,
    )
    store.save_snapshot(
        "kernel_drivers",
        [{"name": "PxHlpa64", "image": "PxHlpa64.sys", "file_version": None}],
        platform="win32",
        source="t",
        collected_at=1.0,
    )
    report = compatibility_report(store, tmp_path / "none")
    assert [f["rule_id"] for f in report["findings"]] == ["msrh.sql-linked-server-26h2"]
    assert [f["rule_id"] for f in report["needs_review"]] == ["msrh.pxhlpa64-boot"]
    assert report["outcome"] == "match"
    applicability = {r["id"]: r["applicability"] for r in report["rules"]}
    assert applicability["msrh.sql-linked-server-25h2"] == "not_applicable"
    assert applicability["msrh.inpoutx64-games"] == "not_applicable"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("26300", (26300, None)),
        ("26300.10248", (26300, "26300.10248")),
        (" 26200.0099 ", (26200, "26200.99")),
    ],
)
def test_parse_proposed_build(text: str, expected: tuple[int, str | None]) -> None:
    assert parse_proposed_build(text) == expected


@pytest.mark.parametrize("text", ["", "26H2", "10.0.26300", "263000", "26300.", "26300.1.2", "26300;rm"])
def test_parse_proposed_build_rejects_anything_else(text: str) -> None:
    with pytest.raises(ValueError, match="Windows build"):
        parse_proposed_build(text)


def _sql_endpoint(store: Store, full_build: str) -> None:
    _profile(store, full_build)
    store.save_snapshot(
        "services", [{"name": "MSSQL$EXAMPLE"}], platform="win32", source="t", collected_at=1.0
    )


def test_preupdate_shows_findings_a_proposed_build_would_add_or_clear(tmp_path: Path, store: Store) -> None:
    # The bundled SQL rule covers 26300.9711 up to (not including) 26300.10248.
    _sql_endpoint(store, "26300.9000")
    report = preupdate_report(store, tmp_path / "none", "26300.9800")
    assert report["current"] == {
        "windows_build": 26300,
        "windows_full_build": "26300.9000",
        "outcome": "no_match",
    }
    assert report["proposed"]["windows_full_build"] == "26300.9800"
    assert [f["rule_id"] for f in report["new_findings"]] == ["msrh.sql-linked-server-26h2"]
    assert report["cleared_findings"] == []
    rule = next(r for r in report["rules"] if r["id"] == "msrh.sql-linked-server-26h2")
    assert (rule["current_applicability"], rule["proposed_applicability"]) == ("not_applicable", "applies")
    assert "not evidence that the update is safe" in report["limits"]

    store.save_snapshot(
        "system_profile",
        {"os": {"windows": {"build": 26300, "full_build": "26300.9800"}}},
        platform="win32",
        source="test",
        collected_at=2.0,
    )
    later = preupdate_report(store, tmp_path / "none", "26300.10248")
    assert [f["rule_id"] for f in later["cleared_findings"]] == ["msrh.sql-linked-server-26h2"]
    assert later["new_findings"] == []
    assert later["proposed"]["outcome"] == "no_match"
    assert "not evidence of compatibility" in later["proposed"]["outcome_text"]


def test_preupdate_without_revision_does_not_guess(tmp_path: Path, store: Store) -> None:
    _sql_endpoint(store, "26300.9000")
    report = preupdate_report(store, tmp_path / "none", "26300")
    rule = next(r for r in report["rules"] if r["id"] == "msrh.sql-linked-server-26h2")
    assert rule["proposed_applicability"] == "build_unknown"
    assert report["new_findings"] == []


def test_preupdate_never_assesses_non_windows_inventory(tmp_path: Path, store: Store) -> None:
    _profile(store, "26300.9000", platform="linux")
    store.save_snapshot(
        "services", [{"name": "MSSQL$EXAMPLE"}], platform="linux", source="t", collected_at=1.0
    )
    report = preupdate_report(store, tmp_path / "none", "26300.9800")
    assert report["findings"] == []
    assert report["proposed"]["outcome"] == "not_assessed"
