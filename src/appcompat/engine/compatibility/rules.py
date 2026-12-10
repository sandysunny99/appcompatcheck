"""Deterministic compatibility rules evaluated against collected inventory.

Rules are JSON documents: a small bundled pack built by hand from Microsoft
release-health pages (appcompat/rules/*.json) plus any the user writes or
imports (data_dir/rules/*.json). Every finding must trace back to a rule whose
``reference`` names the advisory, release note or vendor document it came
from. A rule is never generated to fill an empty screen, and no match is not
evidence of compatibility.

A rule matches an item when every condition in ``match`` holds (AND).
Conditions, keyed by a dot-separated field path of the item:

    "text"                        case-insensitive substring
    {"$eq": v} / {"$ne": v}        equality
    {"$in": [..]}                  one of the values
    {"$regex": "p"}                regular expression (<= 200 characters, case-insensitive)
    {"$version": ">=1.2,<2"}       version range (see versions.py)
    {"$exists": true|false}        field present / absent

Optional ``windows_build`` restricts a rule to OS builds, e.g. ">=26100".
Optional ``windows_full_build`` is a list of ranges on build.revision (any one
must hold), e.g. [">=26300.9711,<26300.10248"]. A rule with a build condition
is not assessed when the build is unknown.

A ``$version`` condition whose value cannot be read or parsed gives the
outcome "needs review" instead of a match or a non-match.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator

from appcompat.engine.compatibility.versions import VersionRangeError, satisfies, validate_spec

TARGETS = ("installed_apps", "drivers", "kernel_drivers", "services")
OPERATORS = {"$eq", "$ne", "$in", "$regex", "$version", "$exists"}
MAX_REGEX = 200
_PATH = re.compile(r"^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$")


class RuleError(ValueError):
    pass


class Rule(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_.:-]{1,80}$")
    title: str = Field(min_length=1, max_length=200)
    category: Literal["compatibility", "vulnerability", "stability", "performance"]
    severity: Literal["low", "medium", "high", "critical"]
    target: Literal["installed_apps", "drivers", "kernel_drivers", "services"]
    match: dict[str, Any]
    windows_build: str | None = None
    windows_full_build: list[str] | None = Field(default=None, min_length=1, max_length=20)
    reference: HttpUrl
    recommendation: str | None = Field(default=None, max_length=2000)
    # Provenance, shown next to every finding.
    source_title: str | None = Field(default=None, max_length=300)
    status: Literal["open", "mitigated", "resolved"] | None = None
    published: date | None = None
    last_verified: date | None = None
    rule_version: int = Field(default=1, ge=1)
    notes: str | None = Field(default=None, max_length=2000)
    # Conditions in the source that the collector cannot check, stated so a
    # match is read as "may be affected", never as a diagnosis.
    conditions_not_checked: list[str] = Field(default_factory=list, max_length=20)
    # Set by the loader, not by the rule file.
    pack: str = Field(default="user", max_length=120)

    @field_validator("match")
    @classmethod
    def _check_match(cls, value: dict[str, Any]) -> dict[str, Any]:
        validate_conditions(value)
        return value

    @field_validator("windows_build")
    @classmethod
    def _check_build(cls, value: str | None) -> str | None:
        if value is not None:
            try:
                validate_spec(value)
            except VersionRangeError as exc:
                raise ValueError(str(exc)) from exc
        return value

    @field_validator("windows_full_build")
    @classmethod
    def _check_full_build(cls, value: list[str] | None) -> list[str] | None:
        for spec in value or []:
            try:
                validate_spec(spec)
            except VersionRangeError as exc:
                raise ValueError(str(exc)) from exc
        return value

    def build_state(self, windows_build: int | None, full_build: str | None) -> str:
        """ "applies", "not_applicable" (this build is outside the rule) or
        "build_unknown" (the rule has a build condition and the build was not read)."""
        if self.windows_build is not None:
            if windows_build is None:
                return "build_unknown"
            if satisfies(str(windows_build), self.windows_build) is not True:
                return "not_applicable"
        if self.windows_full_build is not None:
            if not full_build:
                return "build_unknown"
            if not any(satisfies(full_build, spec) is True for spec in self.windows_full_build):
                return "not_applicable"
        return "applies"


def _regex(pattern: Any) -> re.Pattern[str]:
    if not isinstance(pattern, str) or not pattern or len(pattern) > MAX_REGEX:
        raise RuleError(f"$regex must be a non-empty string of at most {MAX_REGEX} characters")
    try:
        return re.compile(pattern, re.IGNORECASE)
    except re.error as exc:
        raise RuleError(f"Invalid regular expression {pattern!r}: {exc}") from exc


def validate_conditions(conditions: Any) -> None:
    if not isinstance(conditions, dict) or not conditions:
        raise RuleError("match must be a non-empty object of field path -> condition")
    for path, condition in conditions.items():
        if not isinstance(path, str) or not _PATH.match(path):
            raise RuleError(f"Invalid field path: {path!r}")
        if isinstance(condition, dict):
            if not condition:
                raise RuleError(f"Empty condition for {path}")
            unknown = set(condition) - OPERATORS
            if unknown:
                raise RuleError(f"Unsupported operator(s) {sorted(unknown)} for {path}")
            if "$regex" in condition:
                _regex(condition["$regex"])
            if "$in" in condition and not isinstance(condition["$in"], list):
                raise RuleError(f"$in for {path} must be a list")
            if "$version" in condition:
                if not isinstance(condition["$version"], str):
                    raise RuleError(f"$version for {path} must be a string")
                try:
                    validate_spec(condition["$version"])
                except VersionRangeError as exc:
                    raise RuleError(str(exc)) from exc


def value_at(item: Any, path: str) -> Any:
    current = item
    for key in path.split("."):
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current


def evaluate_condition(value: Any, condition: Any) -> bool:
    return condition_state(value, condition) is True


def condition_state(value: Any, condition: Any) -> bool | None:
    """True or False, or None when a ``$version`` condition cannot be compared
    because the value is missing or not a version (every other part held)."""
    if condition is None:
        return value is None
    if isinstance(condition, str):
        return value is not None and condition.lower() in str(value).lower()
    if not isinstance(condition, dict):
        return bool(value == condition)
    if "$exists" in condition and (value is not None) != bool(condition["$exists"]):
        return False
    if "$eq" in condition and value != condition["$eq"]:
        return False
    if "$ne" in condition and value == condition["$ne"]:
        return False
    if "$in" in condition and value not in condition["$in"]:
        return False
    if "$regex" in condition and (value is None or not _regex(condition["$regex"]).search(str(value))):
        return False
    if "$version" not in condition:
        return True
    # An unreadable version is never a match: no finding without evidence.
    version_text = None if value is None else str(value)
    return satisfies(version_text, condition["$version"])


ITEM_FIELDS = ("id", "name", "display_name", "version", "file_version", "publisher", "device", "provider")


def match_state(rule: Rule, item: dict[str, Any]) -> tuple[bool | None, dict[str, Any]]:
    evidence = {path: value_at(item, path) for path in rule.match}
    states = [condition_state(evidence[path], cond) for path, cond in rule.match.items()]
    if any(state is False for state in states):
        return False, evidence
    return (True if all(states) else None), evidence


def _finding(
    rule: Rule, item: dict[str, Any], evidence: dict[str, Any], outcome: str, build: Any
) -> dict[str, Any]:
    return {
        "rule_id": rule.id,
        "title": rule.title,
        "category": rule.category,
        "severity": rule.severity,
        "target": rule.target,
        "outcome": outcome,
        "item": {k: item.get(k) for k in ITEM_FIELDS if k in item},
        "evidence": evidence,
        "windows_build": build,
        "reference": str(rule.reference),
        "recommendation": rule.recommendation,
        "source_title": rule.source_title,
        "status": rule.status,
        "last_verified": rule.last_verified.isoformat() if rule.last_verified else None,
        "conditions_not_checked": rule.conditions_not_checked,
        "pack": rule.pack,
    }


def evaluate(
    rules: list[Rule],
    inventories: dict[str, list[dict[str, Any]]],
    windows_build: int | None,
    full_build: str | None = None,
    *,
    include_needs_review: bool = False,
) -> list[dict[str, Any]]:
    """Findings (outcome "match"), and with ``include_needs_review`` the items
    whose identity matched but whose version could not be read."""
    findings: list[dict[str, Any]] = []
    for rule in rules:
        if rule.build_state(windows_build, full_build) != "applies":
            continue
        for item in inventories.get(rule.target, []):
            state, evidence = match_state(rule, item)
            build = full_build or windows_build
            if state is True:
                findings.append(_finding(rule, item, evidence, "match", build))
            elif state is None and include_needs_review:
                findings.append(_finding(rule, item, evidence, "needs_review", build))
    return findings
