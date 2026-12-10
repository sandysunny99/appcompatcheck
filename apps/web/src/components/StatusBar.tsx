import { useEffect, useState } from 'react';
import { useSource } from '../lib/context';
import { formatAge, platformLabel } from '../lib/format';
import { sourceHealth } from '../lib/health';
import type { Status } from '../types';

const REFRESH_MS = 30_000;

/** One line of collector state, refreshed every 30 s. Shows only what the gateway reports. */
export function StatusBar() {
  const source = useSource();
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    const load = () => {
      source
        .status()
        .then((s) => {
          if (!stopped) {
            setStatus(s);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!stopped) setFailed(true);
        });
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [source]);

  if (failed) {
    return (
      <footer className="statusbar" role="status">
        <span>
          <span className="dot dot-error" />
          Gateway not reachable
        </span>
      </footer>
    );
  }
  if (!status) return <footer className="statusbar" role="status" />;
  const health = sourceHealth(status.tasks);
  return (
    <footer className="statusbar" role="status">
      <span>
        <span className={`dot ${status.collector_running ? 'dot-healthy' : 'dot-error'}`} />
        Collector {status.collector_running ? 'running' : 'stopped'}
      </span>
      <span>
        <span className={`dot ${health.failing.length ? 'dot-review' : 'dot-healthy'}`} />
        {health.ok} of {health.total} sources healthy
        {health.unavailable.length > 0 ? ` · ${String(health.unavailable.length)} not available on this platform` : ''}
      </span>
      <span>Last sample {formatAge(status.latest_metric_at)}</span>
      <span>{platformLabel(status.gateway_platform)}</span>
      <span>v{status.version}</span>
    </footer>
  );
}
