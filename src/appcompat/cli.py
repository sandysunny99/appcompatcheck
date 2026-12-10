"""Command line entry point: `appcompat <command>`."""

from __future__ import annotations

import argparse
import contextlib
import json
import logging
import os
import sys
import time
from pathlib import Path

from appcompat import __version__
from appcompat.config import Paths, load_or_create_token, load_settings, rotate_token, save_settings


def _web_dist() -> Path | None:
    override = os.environ.get("APPCOMPAT_WEB_DIST")
    if override:
        return Path(override)
    candidate = Path(__file__).resolve().parents[2] / "apps" / "web" / "dist"
    return candidate if candidate.is_dir() else None


def cmd_init(paths: Paths) -> int:
    paths.ensure()
    if not paths.config_file.exists():
        save_settings(paths, load_settings(paths))
    load_or_create_token(paths)
    (paths.data_dir / "rules").mkdir(exist_ok=True)
    print(f"Data directory: {paths.data_dir}")
    print(f"Configuration:  {paths.config_file}")
    print(f"Rules folder:   {paths.data_dir / 'rules'}")
    return 0


def cmd_collect(paths: Paths, once: bool) -> int:
    from appcompat.collector.runner import Collector
    from appcompat.storage.store import Store

    cmd_init(paths)
    collector = Collector(Store(paths.database), load_settings(paths))
    if once:
        collector.run_once()
        time.sleep(1.0)
        collector.collect_metrics()  # second sample so rates are available
        for task in Store(paths.database).collector_state():
            print(json.dumps(task))
        return 0
    print("Collecting. Press Ctrl+C to stop.")
    with contextlib.suppress(KeyboardInterrupt):
        collector.loop()
    return 0


def cmd_serve(paths: Paths, with_collector: bool) -> int:
    import uvicorn

    from appcompat.collector.runner import Collector
    from appcompat.gateway.app import create_app
    from appcompat.storage.store import Store

    cmd_init(paths)
    settings = load_settings(paths)
    token = load_or_create_token(paths)
    store = Store(paths.database)
    collector = Collector(store, settings) if with_collector else None
    app = create_app(
        paths=paths, settings=settings, token=token, store=store, collector=collector, web_dist=_web_dist()
    )
    if collector:
        collector.start()
    url = f"http://{settings.host}:{settings.port}/"
    print(f"Gateway on {url} (loopback only).")
    print(f"Open {url}#token=<your token>; `appcompat token` prints it.")
    try:
        uvicorn.run(app, host=settings.host, port=settings.port, log_level="warning", server_header=False)
    finally:
        if collector:
            collector.stop()
    return 0


def cmd_token(paths: Paths, rotate: bool) -> int:
    print(rotate_token(paths) if rotate else load_or_create_token(paths))
    return 0


def cmd_status(paths: Paths) -> int:
    from appcompat.storage.store import Store

    if not paths.database.exists():
        print("No data collected yet. Run `appcompat collect --once`.")
        return 1
    store = Store(paths.database)
    for task in store.collector_state():
        print(json.dumps(task))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="appcompat", description="AppCompatCheck local endpoint intelligence"
    )
    parser.add_argument("--version", action="version", version=__version__)
    parser.add_argument("--data-dir", type=Path, help="override the data directory")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("init", help="create the data directory, configuration and API token")
    collect = sub.add_parser("collect", help="run the collector")
    collect.add_argument("--once", action="store_true", help="collect every source once and exit")
    serve = sub.add_parser("serve", help="run the local gateway (and the collector)")
    serve.add_argument("--no-collector", action="store_true", help="serve stored data without collecting")
    sub.add_parser("mcp", help="run the read-only MCP server on stdio")
    token = sub.add_parser("token", help="print the local API token")
    token.add_argument("--rotate", action="store_true", help="replace the token")
    sub.add_parser("status", help="show collector task health")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s", stream=sys.stderr)
    paths = Paths(args.data_dir.resolve() if args.data_dir else None)

    if args.command == "init":
        return cmd_init(paths)
    if args.command == "collect":
        return cmd_collect(paths, args.once)
    if args.command == "serve":
        return cmd_serve(paths, not args.no_collector)
    if args.command == "token":
        return cmd_token(paths, args.rotate)
    if args.command == "status":
        return cmd_status(paths)
    if args.command == "mcp":
        from appcompat.mcp_server import server

        server.main_with_paths(paths)
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
