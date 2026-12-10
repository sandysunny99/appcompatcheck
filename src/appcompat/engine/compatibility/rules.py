"""Deterministic compatibility rules evaluated against collected inventory.

Rules are JSON documents the user writes or imports (data_dir/rules/*.json).
AppCompatCheck ships no built-in "known issues": every finding must trace
back to a rule whose ``reference`` names the advisory, release note or
vendor document it came from.

A rule matches an item when every condition in ``match`` holds (AND).
Conditions, keyed by a dot-separated field path of the item:

    "text"                        case-insensitive substring
    {"$eq": v} / {"$ne": v}        equality
    {"$in": [..]}                  one of the values
    {"$regex": "p"}                regular expression (<= 200 characters, case-insensitive)
    {"$version": ">=1.2,<2"}       version range (see versions.py)
    {"$exists": true|false}        field present / absent

Optional ``windows_build`` restricts a rule to OS builds, e.g. ">=26100".
"""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator

from appcompat.engine.compatibility.versions import VersionRangeError, satisfies, validate_spec

TARGETS = ("installed_apps", "drivers", "services")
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
    target: Literal["installed_apps", "drivers", "services"]
    match: dict[str, Any]
    windows_build: str | None = None
    reference: HttpUrl
    recommendation: str | None = Field(default=None, max_length=2000)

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
    # An unparseable version never matches: no finding without evidence.
    version_text = None if value is None else str(value)
    return not ("$version" in condition and satisfies(version_text, condition["$version"]) is not True)


def _build_matches(windows_build: int | None, spec: str) -> bool:
    return windows_build is not None and satisfies(str(windows_build), spec) is True


def evaluate(
    rules: list[Rule], inventories: dict[str, list[dict[str, Any]]], windows_build: int | None
) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for rule in rules:
        if rule.windows_build is not None and not _build_matches(windows_build, rule.windows_build):
            continue
        for item in inventories.get(rule.target, []):
            evidence = {path: value_at(item, path) for path in rule.match}
            if all(evaluate_condition(evidence[path], cond) for path, cond in rule.match.items()):
                findings.append(
                    {
                        "rule_id": rule.id,
                        "title": rule.title,
                        "category": rule.category,
                        "severity": rule.severity,
                        "target": rule.target,
                        "item": {
                            k: item.get(k)
                            for k in ("id", "name", "version", "publisher", "device", "provider")
                            if k in item
                        },
                        "evidence": evidence,
                        "windows_build": windows_build,
                        "reference": str(rule.reference),
                        "recommendation": rule.recommendation,
                    }
                )
    return findings
