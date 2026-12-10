"""Tolerant version parsing and range matching for installed software.

Windows software uses many version styles (1.2.3, 10.0.22631.4317,
2024.1 build 7, 23H2). Only the leading dot-separated numeric part is
compared; anything else is kept as text and never guessed at.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

_NUMERIC_PREFIX = re.compile(r"^\s*v?(\d+(?:\.\d+)*)(?![0-9A-Za-z])")
_COMPARATOR = re.compile(r"^\s*(>=|<=|==|!=|>|<|=)?\s*(.+?)\s*$")


class VersionRangeError(ValueError):
    pass


@dataclass(frozen=True, order=False)
class Version:
    parts: tuple[int, ...]
    raw: str

    @classmethod
    def parse(cls, text: str) -> Version | None:
        match = _NUMERIC_PREFIX.match(text or "")
        if not match:
            return None
        return cls(tuple(int(p) for p in match.group(1).split(".")), text)

    def _key(self, length: int) -> tuple[int, ...]:
        return self.parts + (0,) * (length - len(self.parts))

    def compare(self, other: Version) -> int:
        n = max(len(self.parts), len(other.parts))
        a, b = self._key(n), other._key(n)
        return (a > b) - (a < b)


def satisfies(version_text: str | None, spec: str) -> bool | None:
    """True/False when the version can be compared with every clause of
    ``spec`` (comma-separated, e.g. ">=1.2, <2"), None when it cannot."""
    if not version_text:
        return None
    version = Version.parse(version_text)
    if version is None:
        return None
    for clause in (c for c in spec.split(",") if c.strip()):
        match = _COMPARATOR.match(clause)
        if not match:
            raise VersionRangeError(f"Invalid version clause: {clause!r}")
        op = match.group(1) or "=="
        bound = Version.parse(match.group(2))
        if bound is None:
            raise VersionRangeError(f"Invalid version in clause: {clause!r}")
        c = version.compare(bound)
        ok = {
            ">": c > 0,
            ">=": c >= 0,
            "<": c < 0,
            "<=": c <= 0,
            "==": c == 0,
            "=": c == 0,
            "!=": c != 0,
        }[op]
        if not ok:
            return False
    return True


def validate_spec(spec: str) -> None:
    if not spec.strip():
        raise VersionRangeError("Version range is empty")
    for clause in (c for c in spec.split(",") if c.strip()):
        match = _COMPARATOR.match(clause)
        if not match or Version.parse(match.group(2)) is None:
            raise VersionRangeError(f"Invalid version clause: {clause!r}")
