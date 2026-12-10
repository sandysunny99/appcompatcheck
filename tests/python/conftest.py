from __future__ import annotations

from pathlib import Path

import pytest

from appcompat.config import Paths, Settings
from appcompat.storage.store import Store


@pytest.fixture
def paths(tmp_path: Path) -> Paths:
    p = Paths(tmp_path / "data")
    p.ensure()
    return p


@pytest.fixture
def store(paths: Paths) -> Store:
    return Store(paths.database)


@pytest.fixture
def settings() -> Settings:
    return Settings()
