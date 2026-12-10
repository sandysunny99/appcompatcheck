from __future__ import annotations

import stat
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from appcompat.config import Paths, Settings, default_data_dir, load_or_create_token, rotate_token


def test_token_is_created_once_and_private(paths: Paths) -> None:
    token = load_or_create_token(paths)
    assert len(token) >= 32
    assert load_or_create_token(paths) == token
    if sys.platform != "win32":
        assert stat.S_IMODE(paths.token_file.stat().st_mode) == 0o600
        assert stat.S_IMODE(paths.data_dir.stat().st_mode) == 0o700


def test_rotate_replaces_token(paths: Paths) -> None:
    first = load_or_create_token(paths)
    second = rotate_token(paths)
    assert second != first
    assert load_or_create_token(paths) == second


@pytest.mark.parametrize("host", ["0.0.0.0", "192.168.1.10", "example.com"])  # noqa: S104 - asserting these are refused
def test_gateway_host_must_be_loopback(host: str) -> None:
    with pytest.raises(ValidationError):
        Settings(host=host)


def test_data_dir_override(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("APPCOMPAT_DATA_DIR", str(tmp_path / "x"))
    assert default_data_dir() == (tmp_path / "x").resolve()


def test_nothing_on_disk_is_approved_by_default() -> None:
    assert Settings().approved_directories == []
