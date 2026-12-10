"""Redaction applied to text that leaves the collector (events, paths)."""

from __future__ import annotations

import re

_PROFILE_PATH = re.compile(r"(?i)([a-z]:\\users\\)([^\\/:*?\"<>|\r\n]+)")
_HOME_PATH = re.compile(r"(/(?:home|Users)/)([^/\s]+)")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")


def redact_text(text: str, max_length: int = 2000) -> str:
    """Hide user profile names and e-mail addresses, and cap the length."""
    text = _PROFILE_PATH.sub(r"\1<user>", text)
    text = _HOME_PATH.sub(r"\1<user>", text)
    text = _EMAIL.sub("<email>", text)
    if len(text) > max_length:
        text = text[: max_length - 1] + "…"
    return text
