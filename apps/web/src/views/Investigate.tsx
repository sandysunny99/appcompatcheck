import { useState } from 'react';
import { Empty, ErrorBox, Loading, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { formatEventSubject, formatTime, groupEvents } from '../lib/format';
import { useAsync } from '../lib/useAsync';

/** Display a scalar field from inventory data; anything else shows as empty. */
function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

const CATEGORIES = [
  ['', 'All'],
  ['app_crash', 'Application crashes'],
  ['app_hang', 'Application hangs'],
  ['service_failure', 'Service failures'],
  ['unexpected_shutdown', 'Unexpected shutdowns'],
  ['bugcheck', 'Bug checks'],
  ['system_error', 'System errors'],
  ['system_critical', 'Critical system events'],
] as const;

export function Events() {
  const source = useSource();
  const [days, setDays] = useState(7);
  const [category, setCategory] = useState('');
  const events = useAsync(() => source.events(days, category || undefined), [source, days, category]);
  return (
    <>
      <PageHeader title="Incidents" subtitle="Crashes, hangs and system errors from the Windows Event Log (messages are redacted)." />
      <div className="filters">
        <label>
          Period{' '}
          <select
            value={days}
            onChange={(e) => {
              setDays(Number(e.target.value));
            }}
          >
            {[1, 7, 14, 30].map((d) => (
              <option key={d} value={d}>
                last {d} day{d > 1 ? 's' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type{' '}
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
            }}
          >
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ErrorBox error={events.error} />
      <Loading show={events.loading && !events.data} />
      {events.data?.length === 0 ? <Empty>No stored events match. On non-Windows hosts the event log is not collected.</Empty> : null}
      {events.data && events.data.length > 0 ? (
        <section className="panel">
          <h3>Most frequent</h3>
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Event</th>
                <th>Type</th>
                <th>Count</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {groupEvents(events.data)
                .slice(0, 10)
                .map((g) => (
                  <tr key={g.key}>
                    <td>{g.provider}</td>
                    <td className="mono">{g.event_id}</td>
                    <td>{g.category.replace(/_/g, ' ')}</td>
                    <td className="mono">{g.count}</td>
                    <td className="mono">{formatTime(g.last)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ) : null}
      <ol className="timeline">
        {events.data?.map((e) => (
          <li key={e.id} className={`level-${e.level}`}>
            <div className="timeline-head">
              <span className="mono">{formatTime(e.time_created)}</span>
              <span className="tag">{e.category.replace(/_/g, ' ')}</span>
              <span className="muted">
                {e.provider} · event {e.event_id}
              </span>
            </div>
            {e.subject ? <div className="subject mono">{formatEventSubject(e.subject)}</div> : null}
            {e.message ? (
              <details>
                <summary>Message</summary>
                <pre>{e.message}</pre>
              </details>
            ) : (
              <div className="muted">Windows provided no message text for this event.</div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

const KINDS = [
  ['installed_apps', 'Applications'],
  ['drivers', 'Drivers'],
  ['services', 'Services'],
] as const;

export function Changes() {
  const source = useSource();
  const [kind, setKind] = useState<string>('installed_apps');
  const history = useAsync(() => source.snapshotHistory(kind), [source, kind]);
  const snaps = history.data ?? [];
  const after = snaps[0];
  const before = snaps[1];
  const diff = useAsync(
    () => (after && before ? source.compare(kind, before.id, after.id) : Promise.resolve(undefined)),
    [source, kind, after?.id, before?.id],
  );
  return (
    <>
      <PageHeader title="Recent changes" subtitle="Differences between the two most recent distinct inventory snapshots." />
      <div className="filters">
        {KINDS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={kind === value ? 'active' : ''}
            onClick={() => {
              setKind(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <ErrorBox error={history.error ?? diff.error} />
      {history.data && snaps.length === 0 ? <Empty>No inventory of this kind has been collected yet.</Empty> : null}
      {snaps.length === 1 && after ? (
        <Empty>
          No change observed. The inventory ({after.item_count} items) was first recorded {formatTime(after.collected_at)} and
          was last checked {formatTime(after.last_seen_at)} with identical content.
        </Empty>
      ) : null}
      {snaps.length < 2 ? null : diff.data ? (
        <>
          <p className="muted">
            Comparing {formatTime(before?.collected_at)} with {formatTime(after?.collected_at)}. The newer inventory was
            last checked {formatTime(after?.last_seen_at)}. Items missing from a later inventory are listed as removed
            only when that inventory was collected successfully.
          </p>
          {diff.data.skipped_sources?.length ? (
            <p className="muted">
              Not compared because collection failed in one of the two inventories: {diff.data.skipped_sources.join(', ')}.
            </p>
          ) : null}
          <div className="grid three">
            <div className="panel">
              <h2>Added ({diff.data.added.length})</h2>
              <ul>{diff.data.added.map((i, n) => <li key={n}>{text(i.name ?? i.device)} {text(i.version)}</li>)}</ul>
            </div>
            <div className="panel">
              <h2>Removed ({diff.data.removed.length})</h2>
              <ul>{diff.data.removed.map((i, n) => <li key={n}>{text(i.name ?? i.device)} {text(i.version)}</li>)}</ul>
            </div>
            <div className="panel">
              <h2>Changed ({diff.data.changed.length})</h2>
              <ul>
                {diff.data.changed.map((c) => (
                  <li key={c.key}>
                    {c.name ?? c.key}:{' '}
                    {Object.entries(c.changes)
                      .map(([field, v]) => `${field} ${String(v.before)} → ${String(v.after)}`)
                      .join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

export function Compatibility() {
  const source = useSource();
  const report = useAsync(() => source.compatibility(), [source]);
  const data = report.data;
  return (
    <>
      <PageHeader
        title="Compatibility"
        subtitle="Findings from your own rules. Each rule must cite the advisory or release note it is based on."
      />
      <ErrorBox error={report.error} />
      {data ? (
        <>
          <p className="muted">
            {data.rules_loaded} rule{data.rules_loaded === 1 ? '' : 's'} loaded
            {data.windows_build ? ` · Windows build ${data.windows_build}` : ''}.
          </p>
          {data.rule_problems.length > 0 ? (
            <div className="error">
              Some rules were rejected:
              <ul>{data.rule_problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          ) : null}
          {data.rules_loaded === 0 ? (
            <Empty>
              No rules installed. Add JSON rule files to the rules folder in the data directory (see
              docs/COMPATIBILITY_RULES.md). AppCompatCheck does not invent findings.
            </Empty>
          ) : data.findings.length === 0 ? (
            <Empty>No rule matched the current inventory.</Empty>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Finding</th>
                  <th>Item</th>
                  <th>Evidence</th>
                  <th>Reference</th>
                </tr>
              </thead>
              <tbody>
                {data.findings.map((f, i) => (
                  <tr key={`${f.rule_id}-${i}`}>
                    <td>
                      <span className={`sev sev-${f.severity}`}>{f.severity}</span>
                    </td>
                    <td>
                      {f.title}
                      {f.recommendation ? <div className="muted">{f.recommendation}</div> : null}
                    </td>
                    <td>{text(f.item.name ?? f.item.device)}</td>
                    <td className="mono">
                      {Object.entries(f.evidence)
                        .map(([k, v]) => `${k}=${String(v)}`)
                        .join(', ')}
                    </td>
                    <td>
                      {f.reference.startsWith('https://') ? (
                        <a href={f.reference} target="_blank" rel="noreferrer noopener">
                          source
                        </a>
                      ) : (
                        f.reference
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      ) : null}
    </>
  );
}
