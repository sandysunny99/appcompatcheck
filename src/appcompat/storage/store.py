"""SQLite store (stdlib sqlite3). One short-lived connection per operation,
WAL mode, so the collector, gateway and MCP server can share the file."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import time
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from importlib import resources
from pathlib import Path
from typing import Any

# 2 added collector_runs. Every statement in schema.sql is CREATE ... IF NOT
# EXISTS, so running it again on an older database only adds what is missing.
SCHEMA_VERSION = 2
MAX_RUNS_PER_TASK = 500


def _canonical(payload: Any) -> str:
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)


class Store:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            if version > SCHEMA_VERSION:
                raise RuntimeError(
                    f"Database schema {version} is newer than this version of AppCompatCheck ({SCHEMA_VERSION})"
                )
            if version < SCHEMA_VERSION:
                schema = resources.files("appcompat.storage").joinpath("schema.sql").read_text("utf-8")
                conn.executescript(schema)
                conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("PRAGMA foreign_keys = ON")
            with conn:
                yield conn
        finally:
            conn.close()

    # ---- metrics -------------------------------------------------------
    def add_metric(self, sample: dict[str, Any]) -> None:
        columns = (
            "ts",
            "platform",
            "cpu_percent",
            "memory_percent",
            "memory_used_bytes",
            "memory_total_bytes",
            "disk_read_bps",
            "disk_write_bps",
            "net_sent_bps",
            "net_recv_bps",
            "on_battery",
            "battery_percent",
        )
        values = [sample.get(c) for c in columns]
        placeholders = ",".join("?" for _ in columns)
        with self._connect() as conn:
            conn.execute(f"INSERT INTO metric_samples ({','.join(columns)}) VALUES ({placeholders})", values)  # noqa: S608 - fixed column list

    def metrics_since(self, since: float, limit: int = 2000) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM (SELECT * FROM metric_samples WHERE ts > ? ORDER BY ts DESC LIMIT ?) ORDER BY ts",
                (since, limit),
            ).fetchall()
        return [dict(r) for r in rows]

    def metric_history(self, since: float, until: float, buckets: int) -> dict[str, Any]:
        """Samples between ``since`` and ``until`` averaged into ``buckets`` equal
        time buckets (CPU and memory also keep the bucket maximum). Buckets with
        no samples are left out, so gaps stay gaps; every stored sample counts."""
        buckets = max(buckets, 1)
        width = max((until - since) / buckets, 1.0)
        with self._connect() as conn:
            rows = conn.execute(
                # The endpoint is inclusive. Fold it into the last bucket.
                "SELECT MIN(CAST((ts - ?) / ? AS INTEGER), ?) AS bucket, COUNT(*) AS samples,"
                " AVG(cpu_percent) AS cpu_avg, MAX(cpu_percent) AS cpu_max,"
                " AVG(memory_percent) AS memory_avg, MAX(memory_percent) AS memory_max,"
                " AVG(disk_read_bps) AS disk_read_bps, AVG(disk_write_bps) AS disk_write_bps,"
                " AVG(net_recv_bps) AS net_recv_bps, AVG(net_sent_bps) AS net_sent_bps,"
                " MAX(platform) AS platform"
                " FROM metric_samples WHERE ts > ? AND ts <= ? GROUP BY bucket ORDER BY bucket",
                (since, width, buckets - 1, since, until),
            ).fetchall()
        points = []
        for row in rows:
            point = dict(row)
            point["ts"] = since + point.pop("bucket") * width
            points.append(point)
        return {"since": since, "until": until, "bucket_seconds": width, "points": points}

    def latest_metric(self) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM metric_samples ORDER BY ts DESC LIMIT 1").fetchone()
        return dict(row) if row else None

    def prune_metrics(self, older_than: float) -> int:
        with self._connect() as conn:
            return conn.execute("DELETE FROM metric_samples WHERE ts < ?", (older_than,)).rowcount

    # ---- snapshots -----------------------------------------------------
    def save_snapshot(
        self,
        kind: str,
        items: Any,
        *,
        platform: str,
        source: str,
        collected_at: float,
        missing: Sequence[str] = (),
    ) -> bool:
        """Deduplicate only when payload, provenance and collection gaps all match."""
        body = _canonical(items)
        digest = hashlib.sha256(body.encode("utf-8")).hexdigest()
        count = len(items) if isinstance(items, list) else 1
        gaps = json.dumps(list(missing))
        with self._connect() as conn:
            # Serialize the read and write across concurrent collector instances.
            conn.execute("BEGIN IMMEDIATE")
            latest = conn.execute(
                "SELECT id, sha256, platform, source, missing FROM snapshots WHERE kind = ?"
                " ORDER BY collected_at DESC, id DESC LIMIT 1",
                (kind,),
            ).fetchone()
            if latest and latest[1:] == (digest, platform, source, gaps):
                conn.execute(
                    "UPDATE snapshots SET last_seen_at = MAX(last_seen_at, ?) WHERE id = ?",
                    (collected_at, latest["id"]),
                )
                return False
            conn.execute(
                "INSERT INTO snapshots (kind, collected_at, last_seen_at, platform, source, sha256, item_count, payload,"
                " missing) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    kind,
                    collected_at,
                    collected_at,
                    platform,
                    source,
                    digest,
                    count,
                    body,
                    gaps,
                ),
            )
            return True

    def prune_snapshots(self, kind: str, older_than: float, keep_latest: bool = True) -> int:
        with self._connect() as conn:
            sql = "DELETE FROM snapshots WHERE kind = ? AND last_seen_at < ?"
            params: list[Any] = [kind, older_than]
            if keep_latest:
                sql += " AND id <> (SELECT id FROM snapshots WHERE kind = ? ORDER BY collected_at DESC, id DESC LIMIT 1)"
                params.append(kind)
            return conn.execute(sql, params).rowcount

    def latest_snapshot(self, kind: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM snapshots WHERE kind = ? ORDER BY collected_at DESC, id DESC LIMIT 1", (kind,)
            ).fetchone()
        return _snapshot_row(row) if row else None

    def snapshot_history(self, kind: str, limit: int = 20) -> list[dict[str, Any]]:
        """Snapshot metadata (no payload), newest first."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, kind, collected_at, last_seen_at, platform, source, sha256, item_count FROM snapshots"
                " WHERE kind = ? ORDER BY collected_at DESC, id DESC LIMIT ?",
                (kind, limit),
            ).fetchall()
        return [dict(r) for r in rows]

    def snapshot_by_id(self, snapshot_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM snapshots WHERE id = ?", (snapshot_id,)).fetchone()
        return _snapshot_row(row) if row else None

    # ---- events --------------------------------------------------------
    def add_events(self, events: Sequence[dict[str, Any]]) -> int:
        """Insert events, skipping ones already stored (same log and record id)."""
        inserted = 0
        with self._connect() as conn:
            for e in events:
                cur = conn.execute(
                    "INSERT OR IGNORE INTO system_events (log, record_id, event_id, provider, level, category,"
                    " time_created, subject, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        e["log"],
                        e["record_id"],
                        e["event_id"],
                        e["provider"],
                        e["level"],
                        e["category"],
                        e["time_created"],
                        e.get("subject"),
                        e["message"],
                    ),
                )
                inserted += cur.rowcount
        return inserted

    def events(self, since: float, category: str | None = None, limit: int = 200) -> list[dict[str, Any]]:
        sql = "SELECT * FROM system_events WHERE time_created >= ?"
        params: list[Any] = [since]
        if category:
            sql += " AND category = ?"
            params.append(category)
        sql += " ORDER BY time_created DESC LIMIT ?"
        params.append(limit)
        with self._connect() as conn:
            return [dict(r) for r in conn.execute(sql, params).fetchall()]

    def event_summary(self, since: float, category: str | None = None, top: int = 10) -> dict[str, Any]:
        """Exact totals over every stored event in the period (not a page of them),
        plus the most frequent provider/event-id pairs."""
        where = "WHERE time_created >= ?"
        params: list[Any] = [since]
        if category:
            where += " AND category = ?"
            params.append(category)
        with self._connect() as conn:
            total, critical = conn.execute(
                f"SELECT COUNT(*), COALESCE(SUM(level = 'critical'), 0) FROM system_events {where}",  # noqa: S608
                params,
            ).fetchone()
            # `where` is built from fixed text and ? placeholders only.
            group_sql = (
                "SELECT provider, event_id, category, COUNT(*) AS count, MAX(time_created) AS last"  # noqa: S608
                f" FROM system_events {where}"
                " GROUP BY provider, event_id, category ORDER BY count DESC, last DESC LIMIT ?"
            )
            groups = conn.execute(group_sql, [*params, top]).fetchall()
        return {"total": total, "critical": critical, "top": [dict(g) for g in groups]}

    # ---- collector health ----------------------------------------------
    def record_task(self, task: str, *, ok: bool, duration_ms: float, error: str | None = None) -> None:
        now = time.time()
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO collector_runs (task, finished_at, duration_ms, ok, error) VALUES (?, ?, ?, ?, ?)",
                (task, now, duration_ms, int(ok), None if ok else (error or "error")[:500]),
            )
            conn.execute(
                "DELETE FROM collector_runs WHERE task = ? AND id <= ("
                "SELECT id FROM collector_runs WHERE task = ? ORDER BY id DESC LIMIT 1 OFFSET ?)",
                (task, task, MAX_RUNS_PER_TASK),
            )
            conn.execute("INSERT OR IGNORE INTO collector_state (task) VALUES (?)", (task,))
            if ok:
                conn.execute(
                    "UPDATE collector_state SET last_success_at = ?, last_duration_ms = ? WHERE task = ?",
                    (now, duration_ms, task),
                )
            else:
                conn.execute(
                    "UPDATE collector_state SET last_error = ?, last_error_at = ? WHERE task = ?",
                    ((error or "error")[:500], now, task),
                )

    def collector_runs(self, since: float, task: str | None = None) -> list[dict[str, Any]]:
        """Stored runs since a time, newest first."""
        sql = "SELECT task, finished_at, duration_ms, ok, error FROM collector_runs WHERE finished_at >= ?"
        params: list[Any] = [since]
        if task:
            sql += " AND task = ?"
            params.append(task)
        sql += " ORDER BY finished_at DESC, id DESC"
        with self._connect() as conn:
            return [dict(r) | {"ok": bool(r["ok"])} for r in conn.execute(sql, params).fetchall()]

    def collector_state(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            return [dict(r) for r in conn.execute("SELECT * FROM collector_state ORDER BY task").fetchall()]

    # ---- audit ---------------------------------------------------------
    def audit(self, actor: str, action: str, detail: dict[str, Any] | None = None) -> None:
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO audit_log (ts, actor, action, detail) VALUES (?, ?, ?, ?)",
                (time.time(), actor, action, _canonical(detail or {})),
            )

    def audit_entries(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM audit_log ORDER BY ts DESC, id DESC LIMIT ?", (limit,)
            ).fetchall()
        return [{**dict(r), "detail": json.loads(r["detail"])} for r in rows]


def _snapshot_row(row: sqlite3.Row) -> dict[str, Any]:
    data = dict(row)
    data["payload"] = json.loads(data["payload"])
    data["missing"] = json.loads(data["missing"])
    return data
