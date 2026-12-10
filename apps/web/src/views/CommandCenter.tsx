import { ErrorBox, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { formatAge, formatTime, platformLabel } from '../lib/format';
import { sourceHealth } from '../lib/health';
import { useAsync } from '../lib/useAsync';
import type { DataSource } from '../adapters/source';
import type { SnapshotDiff, SnapshotMeta } from '../types';

const CHANGE_KINDS = [
  ['installed_apps', 'Applications'],
  ['drivers', 'Drivers & devices'],
  ['kernel_drivers', 'Kernel drivers'],
  ['services', 'Services'],
] as const;

const INCIDENT_DAYS = 7;

interface KindChange {
  kind: string;
  label: string;
  latest: SnapshotMeta | null;
  diff: SnapshotDiff | null;
}

/** Latest two distinct snapshots of each kind and their difference; nothing when fewer than two exist. */
async function recentChanges(source: DataSource): Promise<KindChange[]> {
  return Promise.all(
    CHANGE_KINDS.map(async ([kind, label]) => {
      const history = await source.snapshotHistory(kind);
      const [after, before] = history;
      const diff = after && before ? await source.compare(kind, before.id, after.id) : null;
      return { kind, label, latest: after ?? null, diff };
    }),
  );
}

function State({ tone, children }: { tone: 'healthy' | 'review' | 'error' | 'info' | 'none'; children: string }) {
  return <span className={`cc-state ${tone}`}>{children}</span>;
}

export function CommandCenter() {
  const source = useSource();
  const system = useAsync(() => source.system(), [source]);
  const status = useAsync(() => source.status(), [source]);
  const compat = useAsync(() => source.compatibility(), [source]);
  const events = useAsync(() => source.eventSummary(INCIDENT_DAYS), [source]);
  const changes = useAsync(() => recentChanges(source), [source]);

  const profile = system.data?.data;
  const platform = system.data?.provenance?.platform;
  const win = platform === 'win32' ? profile?.os.windows : undefined;
  const health = status.data ? sourceHealth(status.data.tasks) : null;
  const critical = events.data?.critical ?? 0;
  const eventTask = status.data?.tasks.find((t) => t.task === 'events');
  const eventLogCollected = Boolean(eventTask?.last_success_at);
  const report = compat.data;

  return (
    <>
      <PageHeader
        title="Command Center"
        subtitle="Where this computer stands, from the latest collected data. Each card links to the page with the evidence."
      />
      <ErrorBox error={system.error ?? status.error ?? compat.error ?? events.error ?? changes.error} />
      {platform && platform !== 'win32' ? (
        <div className="notice">
          This collector is running on {platformLabel(platform)}, not Windows. Windows-only cards stay empty; nothing
          here is Windows endpoint data.
        </div>
      ) : null}

      <section className="cc-grid">
        <article className="cc-card">
          <h2>
            Endpoint <a href="#/overview">Live system</a>
          </h2>
          {profile ? (
            <>
              <div className="cc-big">
                {win?.product_name ?? `${profile.os.system} ${profile.os.release}`}
                {win?.display_version ? ` ${win.display_version}` : ''}
              </div>
              <div className="cc-line">
                <span className="muted">Build</span>
                <span className="mono">{win?.full_build ?? '—'}</span>
              </div>
              <div className="cc-line">
                <span className="muted">Booted</span>
                <span>{formatTime(profile.boot_time)}</span>
              </div>
            </>
          ) : (
            <p className="muted">No system profile collected yet.</p>
          )}
        </article>

        <article className="cc-card">
          <h2>
            Collector <a href="#/diagnostics">Diagnostics</a>
          </h2>
          {status.data && health ? (
            <>
              <div className="cc-big">
                {health.ok} / {health.total}
              </div>
              <State tone={!status.data.collector_running ? 'error' : health.failing.length ? 'review' : 'healthy'}>
                {!status.data.collector_running
                  ? 'Collector stopped'
                  : health.failing.length
                    ? `${String(health.failing.length)} source${health.failing.length === 1 ? '' : 's'} failing`
                    : 'All sources collecting'}
              </State>
              {health.failing.map((t) => (
                <div key={t.task} className="cc-line">
                  <span>{t.task}</span>
                  <span className="muted">{formatAge(t.last_error_at)}</span>
                </div>
              ))}
              {health.unavailable.length > 0 ? (
                <p className="muted">
                  {health.unavailable.length} Windows-only sources are not available on this platform.
                </p>
              ) : null}
            </>
          ) : (
            <p className="muted">Waiting for the gateway.</p>
          )}
        </article>

        <article className="cc-card">
          <h2>
            Compatibility <a href="#/compatibility">Details</a>
          </h2>
          {report ? (
            <>
              <div className="cc-big">
                {report.findings.length} match
                {report.findings.length === 1 ? '' : 'es'}
              </div>
              <State
                tone={
                  report.outcome === 'match'
                    ? 'review'
                    : report.outcome === 'needs_review'
                      ? 'info'
                      : report.outcome === 'no_match'
                        ? 'healthy'
                        : 'none'
                }
              >
                {report.outcome === 'no_match'
                  ? 'No matching known issue in the loaded rules'
                  : report.outcome === 'not_assessed'
                    ? 'Nothing assessed yet'
                    : report.outcome_text}
              </State>
              <div className="cc-line">
                <span className="muted">Rules loaded</span>
                <span>{report.rules_loaded}</span>
              </div>
              <div className="cc-line">
                <span className="muted">Inventories assessed</span>
                <span>
                  {report.coverage.filter((c) => c.state === 'assessed').length} of {report.coverage.length}
                </span>
              </div>
              {report.needs_review.length > 0 ? (
                <div className="cc-line">
                  <span className="muted">Needs review</span>
                  <span>{report.needs_review.length}</span>
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted">Loading…</p>
          )}
        </article>

        <article className="cc-card">
          <h2>
            Incidents, last {INCIDENT_DAYS} days <a href="#/incidents">Timeline</a>
          </h2>
          {events.data ? (
            <>
              <div className="cc-big">{events.data.total}</div>
              <State tone={critical ? 'error' : events.data.total ? 'review' : eventLogCollected ? 'healthy' : 'none'}>
                {critical
                  ? `${String(critical)} critical`
                  : events.data.total
                    ? 'Errors recorded'
                    : eventLogCollected
                      ? 'No incidents recorded'
                      : 'Event log not collected yet'}
              </State>
              {events.data.top.slice(0, 3).map((g) => (
                <div key={`${g.provider}|${String(g.event_id)}`} className="cc-line">
                  <span>
                    {g.provider} · event {g.event_id}
                  </span>
                  <span className="muted">×{g.count}</span>
                </div>
              ))}
            </>
          ) : (
            <p className="muted">Loading…</p>
          )}
        </article>

        <article className="cc-card">
          <h2>
            Recent changes <a href="#/changes">Compare</a>
          </h2>
          {changes.data ? (
            changes.data.map((c) => (
              <div key={c.kind} className="cc-line">
                <span>{c.label}</span>
                <span className="muted">
                  {!c.latest
                    ? 'not collected'
                    : !c.diff
                      ? 'no change observed'
                      : `+${String(c.diff.added.length)} −${String(c.diff.removed.length)} ~${String(c.diff.changed.length)} · ${formatAge(c.latest.collected_at)}`}
                </span>
              </div>
            ))
          ) : (
            <p className="muted">Loading…</p>
          )}
        </article>
      </section>
    </>
  );
}
