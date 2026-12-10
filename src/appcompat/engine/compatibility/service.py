"""Load user rules and evaluate them against the latest stored inventory."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from appcompat.engine.compatibility.rules import TARGETS, Rule, RuleError, evaluate
from appcompat.storage.store import Store

MAX_RULE_FILE_BYTES = 1_000_000

log = logging.getLogger(__name__)


def load_rules(rules_dir: Path) -> tuple[list[Rule], list[str]]:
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
                rules.append(Rule.model_validate(raw))
            except (ValidationError, RuleError):
                log.warning("Rule %d in %s was rejected", index, path, exc_info=True)
                problems.append(
                    f"{path.name}[{index}]: rejected by rule validation (details in the server log)"
                )
    return rules, problems


def compatibility_report(store: Store, rules_dir: Path) -> dict[str, Any]:
    rules, problems = load_rules(rules_dir)
    inventories: dict[str, list[dict[str, Any]]] = {}
    sources: dict[str, Any] = {}
    for target in TARGETS:
        snap = store.latest_snapshot(target)
        inventories[target] = snap["payload"] if snap else []
        sources[target] = (
            {"snapshot_id": snap["id"], "collected_at": snap["collected_at"], "platform": snap["platform"]}
            if snap
            else None
        )
    profile = store.latest_snapshot("system_profile")
    build = None
    if profile:
        build = (profile["payload"].get("os", {}).get("windows") or {}).get("build")
    return {
        "rules_loaded": len(rules),
        "rule_problems": problems,
        "windows_build": build,
        "sources": sources,
        "findings": evaluate(rules, inventories, build),
    }
