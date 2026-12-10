import { useState } from 'react';
import { Empty, ErrorBox, Loading, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { formatEventSubject, formatTime } from '../lib/format';
import { useInspector } from '../lib/inspector';
import { useAsync } from '../lib/useAsync';
import type {
  CoverageRow,
  Finding,
  Incident,
  IncidentTimeline,
  PreUpdateReport,
  RecordedChange,
  RuleSummary,
} from '../types';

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
  const summary = useAsync(() => source.eventSummary(days, category || undefined), [source, days, category]);
  const timeline = useAsync(() => source.incidentTimeline(days), [source, days]);
  return (
    <>
      <PageHeader
        title="Incidents"
        subtitle="Crashes, hangs and system errors from the Windows Event Log (messages are redacted)."
      />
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
      <ErrorBox error={events.error ?? summary.error ?? timeline.error} />
      <Loading show={events.loading && !events.data} />
      {events.data?.length === 0 ? (
        <Empty>No stored events match. On non-Windows hosts the event log is not collected.</Empty>
      ) : null}
      {summary.data && summary.data.total > 0 ? (
        <section className="panel">
          <h3>Most frequent</h3>
          <p className="muted">
            {summary.data.total} event{summary.data.total === 1 ? '' : 's'} in this period
            {summary.data.critical ? `, ${String(summary.data.critical)} critical` : ''}.
            {events.data && events.data.length < summary.data.total
              ? ` The timeline below shows the latest ${String(events.data.length)}.`
              : ''}
          </p>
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
              {summary.data.top.map((g) => (
                <tr key={`${g.provider}|${String(g.event_id)}|${g.category}`}>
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
      {timeline.data ? <IncidentGroups timeline={timeline.data} category={category} /> : null}
      <h2 className="section-title">Latest events</h2>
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

const KIND_LABEL: Record<string, string> = {
  installed_apps: 'Applications',
  drivers: 'Drivers',
  kernel_drivers: 'Kernel drivers',
  services: 'Services',
};

function changeSummary(c: RecordedChange): string {
  const parts = [
    c.added ? `${String(c.added)} added` : '',
    c.removed ? `${String(c.removed)} removed` : '',
    c.changed ? `${String(c.changed)} changed` : '',
  ].filter(Boolean);
  return `${KIND_LABEL[c.kind] ?? c.kind}: ${parts.join(', ')}`;
}

function changeNames(c: RecordedChange): string {
  return [...c.added_names.map((n) => `+${n}`), ...c.removed_names.map((n) => `-${n}`), ...c.changed_names]
    .slice(0, 5)
    .join(', ');
}

const hours = (s: number) => `${String(Math.round(s / 3600))} h`;

/** Repeated events grouped into incidents, next to inventory changes recorded before them (by time only). */
function IncidentGroups({ timeline, category }: { timeline: IncidentTimeline; category: string }) {
  const inspector = useInspector();
  const changes = new Map(timeline.changes.map((c) => [c.id, c]));
  const incidents = timeline.incidents.filter((i) => !category || i.category === category);
  const show = (i: Incident) => {
    const before = i.changes_before.map((id) => changes.get(id)).filter((c): c is RecordedChange => Boolean(c));
    inspector.show({
      id: i.id,
      kind: 'Incident',
      title: `${i.provider} · event ${String(i.event_id)}`,
      fields: {
        type: i.category.replace(/_/g, ' '),
        subject: i.subject ? formatEventSubject(i.subject) : null,
        level: i.level,
        occurrences: i.count,
        first: formatTime(i.first),
        last: formatTime(i.last),
        ...Object.fromEntries(
          before.map((c, n) => [
            `change_before_${String(n + 1)}`,
            `${changeSummary(c)} (${changeNames(c)}), between ${formatTime(c.not_before)} and ${formatTime(c.not_after)}`,
          ]),
        ),
        note: timeline.note,
      },
    });
  };
  return (
    <section className="panel">
      <h3>Grouped incidents</h3>
      <p className="muted">
        The same event repeating with gaps of less than {Math.round(timeline.gap_seconds / 60)} minutes counts as one
        incident. Changes are inventory differences recorded in the {hours(timeline.lookback_seconds)} before an
        incident started. {timeline.note}
        {timeline.events_truncated ? ` Only the latest ${String(timeline.events_read)} events were grouped.` : ''}
      </p>
      {incidents.length === 0 ? (
        <Empty>No incidents in this period.</Empty>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Incident</th>
              <th>Occurrences</th>
              <th>First – last</th>
              <th>Changes recorded before</th>
            </tr>
          </thead>
          <tbody>
            {incidents.slice(0, 100).map((i) => (
              <tr key={i.id} className={`level-${i.level}`}>
                <td>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      show(i);
                    }}
                  >
                    {i.provider} · event {i.event_id}
                  </button>
                  <div className="muted">
                    {i.category.replace(/_/g, ' ')}
                    {i.subject ? ` · ${formatEventSubject(i.subject)}` : ''}
                  </div>
                </td>
                <td className="mono">{i.count}</td>
                <td className="mono">
                  {formatTime(i.first)}
                  {i.count > 1 ? ` – ${formatTime(i.last)}` : ''}
                </td>
                <td>
                  {i.changes_before.length === 0 ? (
                    <span className="muted">None recorded</span>
                  ) : (
                    i.changes_before.map((id) => {
                      const c = changes.get(id);
                      return c ? (
                        <div key={id}>
                          {changeSummary(c)} <span className="muted">{changeNames(c)}</span>
                        </div>
                      ) : null;
                    })
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {incidents.length > 100 ? <p className="muted">Showing the latest 100 incidents.</p> : null}
      {timeline.changes.length > 0 ? (
        <details>
          <summary>Recorded inventory changes ({timeline.changes.length})</summary>
          <ul className="change-list">
            {timeline.changes.map((c) => (
              <li key={c.id}>
                <span className="mono">
                  {formatTime(c.not_before)} – {formatTime(c.not_after)}
                </span>{' '}
                {changeSummary(c)} <span className="muted">{changeNames(c)}</span> <a href="#/changes">Compare</a>
              </li>
            ))}
          </ul>
          <p className="muted">
            Each change happened at some point between the two times: after the older snapshot was last seen and no
            later than the newer one was collected.
          </p>
        </details>
      ) : null}
    </section>
  );
}

const KINDS = [
  ['installed_apps', 'Applications'],
  ['drivers', 'Drivers'],
  ['kernel_drivers', 'Kernel drivers'],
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
      <PageHeader
        title="Recent changes"
        subtitle="Differences between the two most recent distinct inventory snapshots."
      />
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
          No change observed. The inventory ({after.item_count} items) was first recorded{' '}
          {formatTime(after.collected_at)} and was last checked {formatTime(after.last_seen_at)} with identical content.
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
              Not compared because collection failed in one of the two inventories:{' '}
              {diff.data.skipped_sources.join(', ')}.
            </p>
          ) : null}
          <div className="grid three">
            <div className="panel">
              <h2>Added ({diff.data.added.length})</h2>
              <ul>
                {diff.data.added.map((i, n) => (
                  <li key={n}>
                    {text(i.name ?? i.device)} {text(i.version)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="panel">
              <h2>Removed ({diff.data.removed.length})</h2>
              <ul>
                {diff.data.removed.map((i, n) => (
                  <li key={n}>
                    {text(i.name ?? i.device)} {text(i.version)}
                  </li>
                ))}
              </ul>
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

const TARGET_LABEL: Record<string, string> = {
  installed_apps: 'Applications',
  drivers: 'Drivers & devices',
  kernel_drivers: 'Kernel drivers',
  services: 'Services',
};

const COVERAGE_LABEL: Record<CoverageRow['state'], string> = {
  assessed: 'Assessed',
  no_rules: 'Not assessed: no rules for this inventory',
  not_collected: 'Not assessed: not collected on Windows',
};

const APPLICABILITY_LABEL: Record<RuleSummary['applicability'], string> = {
  applies: 'Applies to this build',
  not_applicable: 'Not for this Windows build',
  build_unknown: 'Not assessed: Windows build unknown',
  not_collected: 'Not assessed: inventory not collected',
};

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  mitigated: 'Mitigated',
  resolved: 'Resolved',
};

function SourceLink({ finding }: { finding: Pick<Finding, 'reference' | 'source_title' | 'last_verified'> }) {
  const label = finding.source_title ?? 'source';
  return (
    <>
      {finding.reference.startsWith('https://') ? (
        <a href={finding.reference} target="_blank" rel="noreferrer noopener">
          {label}
        </a>
      ) : (
        finding.reference
      )}
      {finding.last_verified ? <div className="muted">checked {finding.last_verified}</div> : null}
    </>
  );
}

function FindingTable({ rows }: { rows: Finding[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Severity</th>
          <th>Known issue</th>
          <th>Item</th>
          <th>Evidence</th>
          <th>Source</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((f, i) => (
          <tr key={`${f.rule_id}-${String(i)}`}>
            <td>
              <span className={`sev sev-${f.severity}`}>{f.severity}</span>
              {f.status ? <div className="muted">{STATUS_LABEL[f.status] ?? f.status}</div> : null}
            </td>
            <td>
              {f.title}
              {f.recommendation ? <div className="muted">{f.recommendation}</div> : null}
              {f.conditions_not_checked.length > 0 ? (
                <div className="muted">Not checked by AppCompatCheck: {f.conditions_not_checked.join('; ')}</div>
              ) : null}
            </td>
            <td>{text(f.item.display_name ?? f.item.name ?? f.item.device)}</td>
            <td className="mono">
              {Object.entries(f.evidence)
                .map(([k, v]) => `${k}=${v === null || v === undefined ? 'not read' : text(v)}`)
                .join(', ')}
            </td>
            <td>
              <SourceLink finding={f} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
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
        subtitle="Known issues from cited rules: a small pack built by hand from Microsoft release-health pages, plus your own rule files. No match is not evidence of compatibility."
      />
      <ErrorBox error={report.error} />
      {data ? (
        <>
          <p className="muted">
            {data.rules_loaded} rule{data.rules_loaded === 1 ? '' : 's'} loaded
            {data.windows_full_build
              ? ` · Windows build ${data.windows_full_build}`
              : data.windows_build
                ? ` · Windows build ${String(data.windows_build)}`
                : ' · Windows build not known'}
            .
          </p>
          {data.rule_problems.length > 0 ? (
            <div className="error">
              Some rules were rejected:
              <ul>
                {data.rule_problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {data.rules_loaded === 0 ? (
            <Empty>
              No rules loaded. Turn on the bundled rule pack in config.json or add JSON rule files to the rules folder
              in the data directory (see docs/COMPATIBILITY_RULES.md). AppCompatCheck does not invent findings.
            </Empty>
          ) : data.outcome === 'match' || data.outcome === 'needs_review' ? (
            <div className="notice">{data.outcome_text}</div>
          ) : (
            <Empty>{data.outcome_text}</Empty>
          )}
          {data.findings.length > 0 ? (
            <section>
              <h2 className="section-title">Matches</h2>
              <FindingTable rows={data.findings} />
            </section>
          ) : null}
          {data.needs_review.length > 0 ? (
            <section>
              <h2 className="section-title">Needs review</h2>
              <p className="muted">
                The item matched a rule&apos;s name, but its version could not be read, so it was not counted as a
                match.
              </p>
              <FindingTable rows={data.needs_review} />
            </section>
          ) : null}
          {data.coverage.length > 0 ? (
            <section>
              <h2 className="section-title">Coverage</h2>
              <table>
                <thead>
                  <tr>
                    <th>Inventory</th>
                    <th>State</th>
                    <th>Items</th>
                    <th>Rules applicable / loaded</th>
                    <th>Matches</th>
                  </tr>
                </thead>
                <tbody>
                  {data.coverage.map((c) => (
                    <tr key={c.target}>
                      <td>{TARGET_LABEL[c.target] ?? c.target}</td>
                      <td>{COVERAGE_LABEL[c.state]}</td>
                      <td className="mono">{c.items ?? '—'}</td>
                      <td className="mono">
                        {c.rules_applicable} / {c.rules}
                      </td>
                      <td className="mono">
                        {c.findings}
                        {c.needs_review > 0 ? ` (+${String(c.needs_review)} to review)` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          {data.rules.length > 0 ? (
            <details className="panel">
              <summary>Loaded rules ({data.rules.length})</summary>
              <table>
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Pack</th>
                    <th>Microsoft status</th>
                    <th>On this computer</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rules.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.title}
                        <div className="muted mono">{r.id}</div>
                      </td>
                      <td className="muted">{r.pack}</td>
                      <td>{r.status ? (STATUS_LABEL[r.status] ?? r.status) : '—'}</td>
                      <td>{APPLICABILITY_LABEL[r.applicability]}</td>
                      <td>
                        <SourceLink finding={r} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ) : null}
        </>
      ) : null}
    </>
  );
}

const BUILD_PATTERN = /^\d{5}(\.\d{1,6})?$/;

const APPLICABILITY_SHORT: Record<RuleSummary['applicability'], string> = {
  applies: 'Applies',
  not_applicable: 'Does not apply',
  build_unknown: 'Needs the full build',
  not_collected: 'Inventory not collected',
};

/** Read-only: what the loaded rules say at a proposed Windows build. Nothing is installed or changed. */
export function PreUpdate() {
  const source = useSource();
  const current = useAsync(() => source.compatibility(), [source]);
  const [build, setBuild] = useState('');
  const [result, setResult] = useState<PreUpdateReport | null>(null);
  const [error, setError] = useState<Error | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const valid = BUILD_PATTERN.test(build.trim());
  const now =
    current.data?.windows_full_build ?? (current.data?.windows_build ? String(current.data.windows_build) : null);

  const check = async () => {
    if (!valid) return;
    setBusy(true);
    setError(undefined);
    try {
      setResult(await source.preUpdate(build.trim()));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setBusy(false);
    }
  };

  const proposedLabel = result ? (result.proposed.windows_full_build ?? String(result.proposed.windows_build)) : '';
  const changed = result
    ? result.rules.filter(
        (r) => r.current_applicability !== r.proposed_applicability || r.current_findings !== r.proposed_findings,
      )
    : [];

  return (
    <>
      <PageHeader
        title="Pre-update check"
        subtitle="What the loaded known-issue rules would say about this computer at another Windows build, using the inventory as last collected. Read-only: nothing is downloaded, installed or changed."
      />
      <ErrorBox error={current.error ?? error} />
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <input
          type="text"
          inputMode="decimal"
          aria-label="Proposed Windows build"
          placeholder="Build, e.g. 26300.10248"
          value={build}
          onChange={(e) => {
            setBuild(e.target.value);
          }}
        />
        <button type="submit" disabled={!valid || busy}>
          {busy ? 'Checking…' : 'Check'}
        </button>
        <span className="muted">
          {now ? `This computer: build ${now}.` : 'The current build has not been collected on Windows.'} Use the build
          and revision (for example 26300.10248); without the revision, rules that need it are not assessed.
        </span>
      </form>
      {build && !valid ? (
        <p className="muted">Use five digits, optionally followed by a dot and the revision.</p>
      ) : null}
      <Loading show={busy} />
      {result ? (
        <>
          <div className="notice">{result.limits}</div>
          <p>
            At build <span className="mono">{proposedLabel}</span>: {result.proposed.outcome_text}
          </p>
          <section>
            <h2 className="section-title">New at {proposedLabel}</h2>
            {result.new_findings.length > 0 ? (
              <FindingTable rows={result.new_findings} />
            ) : (
              <Empty>
                No rule would match anything new at this build. This is not evidence that the update is safe.
              </Empty>
            )}
          </section>
          {result.cleared_findings.length > 0 ? (
            <section>
              <h2 className="section-title">Would no longer match</h2>
              <p className="muted">These match today; the rule does not cover the proposed build.</p>
              <FindingTable rows={result.cleared_findings} />
            </section>
          ) : null}
          {result.needs_review.length > 0 ? (
            <section>
              <h2 className="section-title">Needs review at {proposedLabel}</h2>
              <FindingTable rows={result.needs_review} />
            </section>
          ) : null}
          <section>
            <h2 className="section-title">Rules ({result.rules_loaded} loaded)</h2>
            <table>
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Inventory</th>
                  <th>Now{now ? ` (${now})` : ''}</th>
                  <th>At {proposedLabel}</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {result.rules.map((r) => (
                  <tr key={r.id} className={changed.includes(r) ? 'row-changed' : undefined}>
                    <td>
                      {r.title}
                      <div className="muted mono">{r.id}</div>
                    </td>
                    <td>{TARGET_LABEL[r.target] ?? r.target}</td>
                    <td>
                      {r.current_applicability ? APPLICABILITY_SHORT[r.current_applicability] : '—'}
                      {r.current_findings > 0 ? `, ${String(r.current_findings)} match` : ''}
                    </td>
                    <td>
                      {APPLICABILITY_SHORT[r.proposed_applicability]}
                      {r.proposed_findings > 0 ? `, ${String(r.proposed_findings)} match` : ''}
                      {r.proposed_needs_review > 0 ? `, ${String(r.proposed_needs_review)} to review` : ''}
                    </td>
                    <td>
                      <a href={r.reference} target="_blank" rel="noreferrer noopener">
                        Reference
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </>
  );
}
