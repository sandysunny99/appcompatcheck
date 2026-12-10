import { useDeferredValue, useState } from 'react';
import { ErrorBox, Loading, NotCollected, PageHeader, ProvenanceNote } from '../components/common';
import { useSource } from '../lib/context';
import { formatBytes, formatPercent } from '../lib/format';
import { useAsync } from '../lib/useAsync';

export function Applications() {
  const source = useSource();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim());
  const apps = useAsync(() => source.apps(deferred || undefined), [source, deferred]);
  const rows = apps.data?.data ?? [];
  return (
    <>
      <PageHeader title="Installed applications" subtitle="From the Windows Uninstall registry keys and Store (AppX) packages." />
      <input
        className="search"
        type="search"
        placeholder="Filter by name or publisher"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
        aria-label="Filter applications"
      />
      <ErrorBox error={apps.error} />
      <Loading show={apps.loading && !apps.data} />
      {apps.data && !apps.data.provenance ? <NotCollected what="application inventory" /> : null}
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Version</th>
              <th>Publisher</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>{a.name}</td>
                <td className="mono">{a.version ?? '—'}</td>
                <td title={a.publisher ?? undefined}>{a.publisher_name ?? a.publisher ?? '—'}</td>
                <td className="muted">
                  {a.source} · {a.scope}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {apps.data?.total !== undefined ? <p className="muted">{apps.data.total} applications</p> : null}
      <ProvenanceNote provenance={apps.data?.provenance} />
    </>
  );
}

export function Processes() {
  const source = useSource();
  const procs = useAsync(() => source.processes(), [source]);
  const rows = procs.data?.data ?? [];
  return (
    <>
      <PageHeader
        title="Processes"
        subtitle="Top processes by memory at the last collection. Command lines and user names are not collected."
        actions={
          <button type="button" onClick={procs.reload}>
            Refresh
          </button>
        }
      />
      <ErrorBox error={procs.error} />
      {procs.data && !procs.data.provenance ? <NotCollected what="process list" /> : null}
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>PID</th>
              <th>CPU</th>
              <th>Memory</th>
              <th>Threads</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.pid}>
                <td>{p.name ?? '—'}</td>
                <td className="mono">{p.pid}</td>
                <td>{formatPercent(p.cpu_percent)}</td>
                <td>{formatBytes(p.memory_rss_bytes)}</td>
                <td>{p.threads ?? '—'}</td>
                <td className="muted">{p.status ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ProvenanceNote provenance={procs.data?.provenance} />
    </>
  );
}

export function Drivers() {
  const source = useSource();
  const drivers = useAsync(() => source.drivers(), [source]);
  const rows = drivers.data?.data ?? [];
  return (
    <>
      <PageHeader title="Drivers" subtitle="Signed Plug and Play drivers from CIM (Win32_PnPSignedDriver)." />
      <ErrorBox error={drivers.error} />
      {drivers.data && !drivers.data.provenance ? <NotCollected what="driver inventory" /> : null}
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Device</th>
              <th>Class</th>
              <th>Version</th>
              <th>Provider</th>
              <th>Date</th>
              <th>Signed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d, i) => (
              <tr key={`${d.device}-${i}`}>
                <td>{d.device}</td>
                <td className="muted">{d.device_class ?? '—'}</td>
                <td className="mono">{d.version ?? '—'}</td>
                <td>{d.provider ?? '—'}</td>
                <td>{d.date ?? '—'}</td>
                <td>{d.signed === null ? '—' : d.signed ? 'Yes' : 'No'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ProvenanceNote provenance={drivers.data?.provenance} />
    </>
  );
}

export function Services() {
  const source = useSource();
  const services = useAsync(() => source.services(), [source]);
  const rows = services.data?.data ?? [];
  return (
    <>
      <PageHeader title="Services" subtitle="Windows services, their state and start type." />
      <ErrorBox error={services.error} />
      {services.data && !services.data.provenance ? <NotCollected what="service list" /> : null}
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Display name</th>
              <th>Status</th>
              <th>Start</th>
              <th>Binary</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.name}>
                <td className="mono">{s.name}</td>
                <td>{s.display_name ?? '—'}</td>
                <td>{s.status ?? '—'}</td>
                <td className="muted">{s.start_type ?? '—'}</td>
                <td className="mono muted">{s.executable ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ProvenanceNote provenance={services.data?.provenance} />
    </>
  );
}

