"""Assemble the MCP desktop extension directory and, if requested, pack it.

    uv run python integrations/desktop_extension/build.py [--pack]

Output: build/mcpb/ (bundle contents) and, with --pack, release/appcompatcheck-<version>.mcpb
(requires Node.js; runs `npx @anthropic-ai/mcpb@2.1.2 pack`). The bundle holds only the
MCP server and the modules it imports; it contains no data, tokens or configuration.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = ROOT / "build" / "mcpb"
MODULES = ["__init__.py", "config.py", "storage", "engine", "mcp_server", "rules"]
BUNDLE_DEPENDENCIES = ("mcp", "pydantic")
MCPB_CLI = "@anthropic-ai/mcpb@2.1.2"

SERVER = '''"""Entry point for the AppCompatCheck MCP desktop extension."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from appcompat.mcp_server.server import main  # noqa: E402

if __name__ == "__main__":
    main()
'''


def semver(pep440: str) -> str:
    """2.0.0a1 -> 2.0.0-alpha.1 (manifest versions are semver)."""
    match = re.fullmatch(r"(\d+\.\d+\.\d+)(?:(a|b|rc)(\d+))?", pep440)
    if not match:
        raise SystemExit(f"Unsupported version {pep440!r}")
    base, kind, number = match.groups()
    labels = {"a": "alpha", "b": "beta", "rc": "rc"}
    return base if kind is None else f"{base}-{labels[kind]}.{number}"


def build() -> str:
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    version = semver(project["version"])
    deps = [
        d
        for d in project["dependencies"]
        if d.split(">")[0].split("<")[0].split("=")[0] in BUNDLE_DEPENDENCIES
    ]

    shutil.rmtree(OUT, ignore_errors=True)
    package = OUT / "src" / "appcompat"
    package.mkdir(parents=True)
    for name in MODULES:
        source = ROOT / "src" / "appcompat" / name
        if source.is_dir():
            shutil.copytree(source, package / name, ignore=shutil.ignore_patterns("__pycache__"))
        else:
            shutil.copy2(source, package / name)
    (OUT / "src" / "server.py").write_text(SERVER, encoding="utf-8")

    manifest = (HERE / "manifest.template.json").read_text(encoding="utf-8").replace("@VERSION@", version)
    json.loads(manifest)  # fail early on invalid JSON
    (OUT / "manifest.json").write_text(manifest, encoding="utf-8")
    (OUT / "pyproject.toml").write_text(
        "[project]\n"
        'name = "appcompatcheck-mcp"\n'
        f'version = "{project["version"]}"\n'
        'requires-python = ">=3.12"\n'
        f"dependencies = {json.dumps(deps)}\n",
        encoding="utf-8",
    )
    (OUT / ".mcpbignore").write_text(
        ".venv/\n__pycache__/\n*.db\n*.db-*\napi-token\nconfig.json\n", encoding="utf-8"
    )
    shutil.copy2(ROOT / "LICENSE", OUT / "LICENSE")
    return version


def pack(version: str) -> Path:
    target = ROOT / "release" / f"appcompatcheck-{version}.mcpb"
    target.parent.mkdir(exist_ok=True)
    npx = shutil.which("npx")
    if npx is None:
        raise SystemExit("npx (Node.js) is required to pack the bundle")
    subprocess.run([npx, "--yes", MCPB_CLI, "validate", str(OUT / "manifest.json")], check=True)  # noqa: S603
    subprocess.run([npx, "--yes", MCPB_CLI, "pack", str(OUT), str(target)], check=True)  # noqa: S603
    return target


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--pack", action="store_true", help="also produce the .mcpb file")
    args = parser.parse_args()
    version = build()
    print(f"Bundle directory: {OUT}")
    if args.pack:
        print(f"Packed: {pack(version)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
