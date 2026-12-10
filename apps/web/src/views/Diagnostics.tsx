import { useState } from 'react';
import { Empty, ErrorBox, Loading, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { formatAge, formatTime } from '../lib/format';
import { useInspector } from '../lib/inspector';
import { useAsync } from '../lib/useAsync';
import type { TaskDiagnostics } from '../types';

const FRESHNESS: Record<TaskDiagnostics['freshness'], { label: string; tone: string }> = {
  fresh: { label: 'Up to date', tone: 'healthy' },
  late: { label: 'Late', tone: 'review' },
  never: { label: 'Never succeeded', tone: 'error' },
  not_applicable: { label: 'Not collected on this platform', tone: 'none' },
  unknown: { label: 'Unknown interval', tone: 'none' },
};

const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)} s` : `${String(Math.round(v))} ms`);

function every(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 120) return `${String(Math.round(seconds))} s`;
  if (seconds < 7200) return `${String(Math.round(seconds / 60))} min`;
  return `${String(Math.round(seconds / 3600))} h`;
}

/** Per-source health from the collector's own run records: no estimates. */
export function Diagnostics() {
  const source = useSource();
  const inspector = useInspector();
  const [hours, setHours] = useState(24);
  const report = useAsync(() => source.diagnostics(hours), [source, hours]);
  const data = report.data;

  const show = (t: TaskDiagnostics) => {
    inspector.show({
      id: `diag:${t.task}`,
      kind: 'Collector source',
      title: t.task,
      fields: {
        status: FRESHNESS[t.freshness].label,
        expected_every: every(t.expected_interval_s),
        last_success: formatTime(t.last_success_at),
        last_duration: t.last_duration_ms === null ? null : ms(t.last_duration_ms),
        last_error: t.last_error,
        last_error_at: formatTime(t.last_error_at),
        ...Object.fromEntries(
          t.recent.map((r, i) => [
            `run_${String(i + 1)}`,
            `${formatTime(r.finished_at)}: ${r.ok ? 'ok' : 'failed'}, ${ms(r.duration_ms)}${r.error ? ` (${r.error})` : ''}`,
          ]),
        ),
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Collector diagnostics"
        subtitle="How each collection source has been doing: successes, failures, measured run times and whether its data is up to date."
        actions={
          <label>
            Window{' '}
            <select
              value={hours}
              onChange={(e) => {
                setHours(Number(e.target.value));
              }}
            >
              {[1, 6, 24, 72, 168].map((h) => (
                <option key={h} value={h}>
                  last {h < 48 ? `${String(h)} h` : `${String(h / 24)} days`}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <ErrorBox error={report.error} />
      <Loading show={report.loading && !data} />
      {data && data.tasks.length === 0 ? <Empty>The collector has not run yet.</Empty> : null}
      {data && data.tasks.length > 0 ? (
        <section className="panel">
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Status</th>
                <th>Last success</th>
                <th>Expected every</th>
                <th>Runs (ok / failed)</th>
                <th>Run time p50 / p95 / max</th>
                <th>Latest error</th>
              </tr>
            </thead>
            <tbody>
              {data.tasks.map((t) => (
                <tr key={t.task}>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        show(t);
                      }}
                    >
                      {t.task}
                    </button>
                  </td>
                  <td>
                    <span className={`cc-state ${FRESHNESS[t.freshness].tone}`}>{FRESHNESS[t.freshness].label}</span>
                  </td>
                  <td className="mono">{t.last_success_at ? formatAge(t.last_success_at) : '—'}</td>
                  <td className="mono">{every(t.expected_interval_s)}</td>
                  <td className="mono">
                    {t.runs_ok} / {t.runs_failed}
                  </td>
                  <td className="mono">
                    {t.duration_ms
                      ? `${ms(t.duration_ms.p50)} / ${ms(t.duration_ms.p95)} / ${ms(t.duration_ms.max)}`
                      : '—'}
                  </td>
                  <td className="muted">
                    {t.last_error && t.freshness !== 'not_applicable' && t.last_error_at
                      ? `${formatAge(t.last_error_at)}: ${t.last_error}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Counts and run times cover the last{' '}
            {data.hours < 48 ? `${String(data.hours)} hours` : `${String(data.hours / 24)} days`} of stored runs (up to
            500 per source), measured by the collector itself. {data.late_rule}; battery saving can stretch intervals.
            Runs recorded before this version are not counted.
          </p>
        </section>
      ) : null}
    </>
  );
}
