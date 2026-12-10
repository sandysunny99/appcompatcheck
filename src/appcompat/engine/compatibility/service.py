"""Load the bundled and user rules and evaluate them against the latest
stored Windows inventory, with coverage so "no finding" is never read as
"compatible"."""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from appcompat.engine.compatibility.rules import TARGETS, Rule, RuleError, evaluate
from appcompat.storage.store import Store

MAX_RULE_FILE_BYTES = 1_000_000
BUNDLED_RULES_DIR = Path(__file__).resolve().parent.parent.parent / "rules"
WINDOWS_PLATFORM = "win32"

OUTCOMES = {
    "no_rules": "No rules are loaded, so nothing was assessed.",
    "not_assessed": (
        "Nothing was assessed: no inventory that the loaded rules target has been collected on Windows yet."
    ),
    "match": "One or more known issues in the loaded rules match this computer.",
    "needs_review": "A rule's identity matched, but a version needed to decide could not be read.",
    "no_match": (
        "No matching known issue in the currently loaded knowledge base. "
        "This is not evidence of compatibility: the rules cover only a few published issues."
    ),
}

log = logging.getLogger(__name__)


def load_rules(rules_dir: Path, pack: str = "user") -> tuple[list[Rule], list[str]]:
    """Return valid rules and one message per rejected file or rule.

    The messages are returned through the API, so they never contain exception
    text (which can carry file system paths). The details go to the log.
    """
    rules: list[Rule] = []
    problems: list[str] = []
    if not rules_dir.is_dir():
        return rules, problems
    for path in sorted(rules_dir.glob("*.json")):
        if path.stat().st_size > MAX_RULE_FILE_BYTES:
            problems.append(f"{path.name}: larger than {MAX_RULE_FILE_BYTES} bytes")
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except OSError:
            log.warning("Rule file %s could not be read", path, exc_info=True)
            problems.append(f"{path.name}: could not be read (details in the server log)")
            continue
        except json.JSONDecodeError:
            log.warning("Rule file %s is not valid JSON", path, exc_info=True)
            problems.append(f"{path.name}: not valid JSON (details in the server log)")
            continue
        for index, raw in enumerate(data if isinstance(data, list) else [data]):
            try:
                label = pack if pack != "user" else f"user:{path.name}"
                doc = {**raw, "pack": label} if isinstance(raw, dict) else raw
                rules.append(Rule.model_validate(doc))
            except (ValidationError, RuleError):
                log.warning("Rule %d in %s was rejected", index, path, exc_info=True)
                problems.append(
                    f"{path.name}[{index}]: rejected by rule validation (details in the server log)"
                )
    return rules, problems


def load_all_rules(user_rules_dir: Path, *, bundled: bool = True) -> tuple[list[Rule], list[str]]:
    """Bundled rules first, then the user's. A later rule with an id already
    loaded is skipped and reported, so a user file cannot silently shadow
    a bundled rule (or the other way round)."""
    rules: list[Rule] = []
    problems: list[str] = []
    if bundled:
        loaded, issues = load_rules(BUNDLED_RULES_DIR, pack="bundled")
        rules += loaded
        problems += [f"bundled {issue}" for issue in issues]
    loaded, issues = load_rules(user_rules_dir)
    problems += issues
    seen = {rule.id for rule in rules}
    for rule in loaded:
        if rule.id in seen:
            problems.append(f"{rule.pack}: rule id {rule.id!r} is already loaded; skipped")
            continue
        seen.add(rule.id)
        rules.append(rule)
    return rules, problems


def _windows_build(store: Store) -> tuple[int | None, str | None]:
    profile = store.latest_snapshot("system_profile")
    if not profile or profile["platform"] != WINDOWS_PLATFORM:
        return None, None
    windows = profile["payload"].get("os", {}).get("windows") or {}
    build = windows.get("build")
    full = windows.get("full_build")
    return (build if isinstance(build, int) else None), (full if isinstance(full, str) else None)


PROPOSED_BUILD = re.compile(r"^(\d{5})(?:\.(\d{1,6}))?$")


def parse_proposed_build(text: str) -> tuple[int, str | None]:
    """A proposed Windows build such as "26300" or "26300.10248". Raises
    ValueError for anything else. Without a revision only the build number is
    known, so rules that need the revision report "build_unknown"."""
    m = PROPOSED_BUILD.match(text.strip())
    if not m:
        raise ValueError("Use a Windows build such as 26300 or 26300.10248")
    build = int(m.group(1))
    return build, (f"{build}.{int(m.group(2))}" if m.group(2) is not None else None)


def compatibility_report(
    store: Store,
    rules_dir: Path,
    *,
    bundled: bool = True,
    build_override: tuple[int, str | None] | None = None,
) -> dict[str, Any]:
    """The report for the stored inventory, at the stored Windows build or, with
    ``build_override``, at a proposed build (the inventory stays as collected)."""
    rules, problems = load_all_rules(rules_dir, bundled=bundled)
    build, full_build = build_override if build_override is not None else _windows_build(store)
    inventories: dict[str, list[dict[str, Any]]] = {}
    sources: dict[str, Any] = {}
    for target in TARGETS:
        snap = store.latest_snapshot(target)
        # Inventory from a Linux or macOS development machine is never
        # assessed as if it were this Windows endpoint.
        windows = bool(snap) and snap["platform"] == WINDOWS_PLATFORM  # type: ignore[index]
        inventories[target] = snap["payload"] if snap and windows else []
        sources[target] = (
            {
                "snapshot_id": snap["id"],
                "collected_at": snap["collected_at"],
                "platform": snap["platform"],
                "items": len(snap["payload"]),
                "assessed": windows,
            }
            if snap
            else None
        )

    results = evaluate(rules, inventories, build, full_build, include_needs_review=True)
    findings = [f for f in results if f["outcome"] == "match"]
    needs_review = [f for f in results if f["outcome"] == "needs_review"]

    rule_rows = []
    for rule in rules:
        state = rule.build_state(build, full_build)
        if state == "applies" and not (sources[rule.target] or {}).get("assessed"):
            state = "not_collected"
        rule_rows.append(
            {
                "id": rule.id,
                "title": rule.title,
                "target": rule.target,
                "severity": rule.severity,
                "pack": rule.pack,
                "status": rule.status,
                "source_title": rule.source_title,
                "reference": str(rule.reference),
                "last_verified": rule.last_verified.isoformat() if rule.last_verified else None,
                "applicability": state,
                "findings": sum(1 for f in findings if f["rule_id"] == rule.id),
                "needs_review": sum(1 for f in needs_review if f["rule_id"] == rule.id),
            }
        )

    coverage = []
    for target in TARGETS:
        source = sources[target]
        target_rules = [r for r in rule_rows if r["target"] == target]
        if not source or not source["assessed"]:
            state = "not_collected"
        elif not target_rules:
            state = "no_rules"
        else:
            state = "assessed"
        coverage.append(
            {
                "target": target,
                "state": state,
                "items": source["items"] if source and source["assessed"] else None,
                "rules": len(target_rules),
                "rules_applicable": sum(1 for r in target_rules if r["applicability"] == "applies"),
                "findings": sum(1 for f in findings if f["target"] == target),
                "needs_review": sum(1 for f in needs_review if f["target"] == target),
            }
        )

    if not rules:
        outcome = "no_rules"
    elif not any(row["state"] == "assessed" for row in coverage):
        outcome = "not_assessed"
    elif findings:
        outcome = "match"
    elif needs_review:
        outcome = "needs_review"
    else:
        outcome = "no_match"
    return {
        "rules_loaded": len(rules),
        "rule_problems": problems,
        "windows_build": build,
        "windows_full_build": full_build,
        "outcome": outcome,
        "outcome_text": OUTCOMES[outcome],
        "sources": sources,
        "coverage": coverage,
        "rules": rule_rows,
        "findings": findings,
        "needs_review": needs_review,
    }


PREUPDATE_LIMITS = (
    "This compares the loaded rules at the current and the proposed build against the inventory "
    "as it was last collected. It does not install, download or change anything. It cannot know "
    "what the update itself changes (new drivers, removed features, new known issues not yet in "
    "the rules), so no finding at the proposed build is not evidence that the update is safe."
)


def _finding_key(f: dict[str, Any]) -> tuple[str, str, str]:
    item = f.get("item") or {}
    identity = item.get("id") or item.get("name") or item.get("device") or json.dumps(item, sort_keys=True)
    return f["rule_id"], f["target"], str(identity)


def preupdate_report(store: Store, rules_dir: Path, proposed: str, *, bundled: bool = True) -> dict[str, Any]:
    """Read-only "what would the loaded rules say at this build" check."""
    proposed_build = parse_proposed_build(proposed)
    current = compatibility_report(store, rules_dir, bundled=bundled)
    after = compatibility_report(store, rules_dir, bundled=bundled, build_override=proposed_build)
    before_rules = {r["id"]: r for r in current["rules"]}
    rules = [
        {
            "id": r["id"],
            "title": r["title"],
            "target": r["target"],
            "severity": r["severity"],
            "reference": r["reference"],
            "current_applicability": before_rules.get(r["id"], {}).get("applicability"),
            "proposed_applicability": r["applicability"],
            "current_findings": before_rules.get(r["id"], {}).get("findings", 0),
            "proposed_findings": r["findings"],
            "proposed_needs_review": r["needs_review"],
        }
        for r in after["rules"]
    ]
    before_keys = {_finding_key(f) for f in current["findings"]}
    after_keys = {_finding_key(f) for f in after["findings"]}
    return {
        "current": {
            "windows_build": current["windows_build"],
            "windows_full_build": current["windows_full_build"],
            "outcome": current["outcome"],
        },
        "proposed": {
            "windows_build": proposed_build[0],
            "windows_full_build": proposed_build[1],
            "outcome": after["outcome"],
            "outcome_text": after["outcome_text"],
        },
        "rules_loaded": after["rules_loaded"],
        "rule_problems": after["rule_problems"],
        "coverage": after["coverage"],
        "rules": rules,
        "new_findings": [f for f in after["findings"] if _finding_key(f) not in before_keys],
        "cleared_findings": [f for f in current["findings"] if _finding_key(f) not in after_keys],
        "findings": after["findings"],
        "needs_review": after["needs_review"],
        "limits": PREUPDATE_LIMITS,
    }
