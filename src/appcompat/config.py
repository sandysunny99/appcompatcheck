"""Per-installation configuration and the local API token.

Everything lives in one data directory owned by the current user:

    Windows  %LOCALAPPDATA%\\AppCompatCheck
    macOS    ~/Library/Application Support/AppCompatCheck
    Linux    $XDG_DATA_HOME/appcompatcheck (default ~/.local/share/appcompatcheck)

APPCOMPAT_DATA_DIR overrides the location (used by tests and portable setups).
"""

from __future__ import annotations

import json
import os
import secrets
import sys
from pathlib import Path

from pydantic import BaseModel, Field, field_validator

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})


class Intervals(BaseModel):
    """Sampling intervals in seconds. Defaults follow docs/DATA_COLLECTION.md."""

    metrics: float = Field(default=5.0, ge=1.0, le=3600.0)
    processes: float = Field(default=30.0, ge=5.0, le=3600.0)
    services: float = Field(default=60.0, ge=10.0, le=86400.0)
    inventory: float = Field(default=6 * 3600.0, ge=300.0, le=7 * 86400.0)
    events: float = Field(default=300.0, ge=30.0, le=86400.0)


class Settings(BaseModel):
    host: str = "127.0.0.1"
    port: int = Field(default=8765, ge=1024, le=65535)
    intervals: Intervals = Field(default_factory=Intervals)
    # Slow down sampling on battery power below this charge (percent).
    battery_saver_below: int = Field(default=40, ge=0, le=100)
    metrics_retention_days: int = Field(default=7, ge=1, le=365)
    events_lookback_days: int = Field(default=14, ge=1, le=90)
    # Folders the user approved for file metadata collection. Empty by default:
    # nothing on disk is read until the user adds a folder.
    approved_directories: list[str] = Field(default_factory=list)
    # Load the rule pack shipped with AppCompatCheck (built by hand from
    # Microsoft release-health pages) in addition to the user's own rules.
    bundled_rules: bool = True
    # Extra Host header values to accept (for example a custom loopback alias).
    allowed_hosts: list[str] = Field(default_factory=list)
    # Extra browser origins allowed to call the API (exact match).
    allowed_origins: list[str] = Field(default_factory=list)

    @field_validator("host")
    @classmethod
    def _loopback_only(cls, value: str) -> str:
        if value not in LOOPBACK_HOSTS:
            raise ValueError("host must be a loopback address; the gateway is never exposed to the network")
        return value


def default_data_dir() -> Path:
    override = os.environ.get("APPCOMPAT_DATA_DIR")
    if override:
        return Path(override).expanduser().resolve()
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "AppCompatCheck"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "AppCompatCheck"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "appcompatcheck"


class Paths:
    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir = data_dir or default_data_dir()
        self.config_file = self.data_dir / "config.json"
        self.token_file = self.data_dir / "api-token"
        self.database = self.data_dir / "appcompatcheck.db"

    def ensure(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        if sys.platform != "win32":
            # Windows: %LOCALAPPDATA% already inherits a user-only ACL.
            self.data_dir.chmod(0o700)


def _write_private(path: Path, text: str) -> None:
    """Create or replace a file readable only by the current user."""
    tmp = path.with_suffix(path.suffix + ".tmp")
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
    fd = os.open(tmp, flags, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(text)
    os.replace(tmp, path)


def load_settings(paths: Paths) -> Settings:
    if not paths.config_file.exists():
        return Settings()
    return Settings.model_validate(json.loads(paths.config_file.read_text(encoding="utf-8")))


def save_settings(paths: Paths, settings: Settings) -> None:
    paths.ensure()
    _write_private(paths.config_file, settings.model_dump_json(indent=2))


def load_or_create_token(paths: Paths) -> str:
    """Return the per-installation API token, creating it on first use."""
    paths.ensure()
    if paths.token_file.exists():
        token = paths.token_file.read_text(encoding="utf-8").strip()
        if len(token) >= 32:
            return token
    token = secrets.token_urlsafe(32)
    _write_private(paths.token_file, token)
    return token


def rotate_token(paths: Paths) -> str:
    paths.ensure()
    token = secrets.token_urlsafe(32)
    _write_private(paths.token_file, token)
    return token
