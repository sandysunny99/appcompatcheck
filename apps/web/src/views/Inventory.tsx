import { useDeferredValue, useState } from 'react';
import { ErrorBox, Loading, NotCollected, PageHeader, ProvenanceNote } from '../components/common';
import { useSource } from '../lib/context';
import { formatBytes, formatPercent, serviceStartLabel } from '../lib/format';
import { inspectable, useInspector } from '../lib/inspector';
import { useAsync } from '../lib/useAsync';

export function Applications() {
  const source = useSource();
  const inspector = useInspector();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim());
  const apps = useAsync(() => source.apps(deferred || undefined), [source, deferred]);
  const rows = apps.data?.data ?? [];
  return (
    <>
      <PageHeader
        title="Installed applications"
        subtitle="From the Windows Uninstall registry keys and Store (AppX) packages."
      />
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
              <tr
                key={a.id}
                {...inspectable(inspector, { id: a.id, kind: 'Application', title: a.name, fields: { ...a } })}
              >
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
  const inspector = useInspector();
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
              <tr
                key={p.pid}
                {...inspectable(inspector, {
                  id: String(p.pid),
                  kind: 'Process',
                  title: p.name ?? `PID ${String(p.pid)}`,
                  fields: { ...p },
                })}
              >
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

function signedLabel(signed: boolean | null): string {
  if (signed === null) return 'Not reported';
  return signed ? 'Signed' : 'Not signed';
}

export function Drivers() {
  const source = useSource();
  const inspector = useInspector();
  const drivers = useAsync(() => source.drivers(), [source]);
  const rows = drivers.data?.data ?? [];
  // Older snapshots have no has_driver field: treat a row as a driver when any driver detail is present.
  const withDriver = rows.filter((d) => d.has_driver ?? Boolean(d.version ?? d.provider ?? d.device_class));
  const withoutDriver = rows.filter((d) => !withDriver.includes(d));
  return (
    <>
      <PageHeader
        title="Drivers & devices"
        subtitle="Plug and Play device instances and their driver packages, from CIM (Win32_PnPSignedDriver)."
      />
      <ErrorBox error={drivers.error} />
      {drivers.data && !drivers.data.provenance ? <NotCollected what="driver inventory" /> : null}
      {rows.length > 0 ? (
        <p className="muted">
          {withDriver.length} devices with driver details · {withoutDriver.length} devices without driver details
        </p>
      ) : null}
      {withDriver.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Device</th>
              <th>Class</th>
              <th>Version</th>
              <th>Provider</th>
              <th>Date</th>
              <th>Signature</th>
            </tr>
          </thead>
          <tbody>
            {withDriver.map((d, i) => (
              <tr
                key={d.device_key ?? `${d.device}-${String(i)}`}
                {...inspectable(inspector, {
                  id: d.device_key ?? `${d.device}-${String(i)}`,
                  kind: 'Device driver',
                  title: d.device,
                  fields: { ...d },
                })}
              >
                <td>{d.device}</td>
                <td className="muted">{d.device_class ?? '—'}</td>
                <td className="mono">{d.version ?? '—'}</td>
                <td>{d.provider ?? '—'}</td>
                <td className="mono">{d.date ?? '—'}</td>
                <td>{signedLabel(d.signed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {withoutDriver.length > 0 ? (
        <details className="panel">
          <summary>Devices without driver details ({withoutDriver.length})</summary>
          <p className="muted">
            Windows listed these device instances without an INF file, driver version or provider. They are kept so the
            inventory is complete; missing details here are not evidence of a fault. Devices that share a name are
            separate instances.
          </p>
          <ul className="plain-list">
            {withoutDriver.map((d, i) => (
              <li key={d.device_key ?? `${d.device}-${String(i)}`}>{d.device}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <ProvenanceNote provenance={drivers.data?.provenance} />
    </>
  );
}

const LOCATION_LABEL: Record<string, string> = {
  system_drivers: 'System32\\drivers',
  windows: 'Windows folder',
  other: 'Outside the Windows folder',
};

export function KernelDrivers() {
  const source = useSource();
  const inspector = useInspector();
  const drivers = useAsync(() => source.kernelDrivers(), [source]);
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());
  const all = drivers.data?.data ?? [];
  const rows = all.filter(
    (d) => !q || [d.name, d.display_name, d.image, d.company].some((v) => (v ?? '').toLowerCase().includes(q)),
  );
  return (
    <>
      <PageHeader
        title="Kernel drivers"
        subtitle="Kernel and file system drivers registered with Windows (Services registry key), with the version read from each driver file. Includes drivers that are not Plug and Play devices."
      />
      <ErrorBox error={drivers.error} />
      {drivers.data && !drivers.data.provenance ? <NotCollected what="kernel driver inventory" /> : null}
      {all.length > 0 ? (
        <div className="filters">
          <input
            type="search"
            placeholder="Filter by name, file or company"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            aria-label="Filter kernel drivers"
          />
          <span className="muted">
            {rows.length} of {all.length}
          </span>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Driver</th>
              <th>File</th>
              <th>Version</th>
              <th>Company</th>
              <th>Start</th>
              <th>Location</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr
                key={d.name}
                {...inspectable(inspector, {
                  id: d.name,
                  kind: 'Kernel driver',
                  title: d.display_name ?? d.name,
                  fields: { ...d },
                })}
              >
                <td>
                  {d.display_name ?? d.name}
                  {d.display_name && d.display_name !== d.name ? <div className="muted mono">{d.name}</div> : null}
                </td>
                <td className="mono">
                  {d.image ?? '—'}
                  {d.file_present === false ? <div className="muted">file not found</div> : null}
                </td>
                <td className="mono">{d.file_version ?? '—'}</td>
                <td>{d.company ?? '—'}</td>
                <td>{d.start_type ?? '—'}</td>
                <td className="muted">{d.location ? (LOCATION_LABEL[d.location] ?? d.location) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ProvenanceNote provenance={drivers.data?.provenance} />
    </>
  );
}

const SERVICE_STATUSES = ['all', 'running', 'stopped', 'paused', 'start_pending', 'stop_pending'] as const;

export function Services() {
  const source = useSource();
  const inspector = useInspector();
  const services = useAsync(() => source.services(), [source]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string>('all');
  const q = useDeferredValue(query.trim().toLowerCase());
  const all = services.data?.data ?? [];
  const rows = all.filter(
    (s) =>
      (status === 'all' || s.status === status) &&
      (!q || s.name.toLowerCase().includes(q) || (s.display_name ?? '').toLowerCase().includes(q)),
  );
  return (
    <>
      <PageHeader
        title="Services"
        subtitle="Windows services, their state, start settings and declared dependencies. A stopped manual or trigger-start service is normal."
      />
      <div className="filters">
        <input
          className="search"
          type="search"
          placeholder="Filter by name"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          aria-label="Filter services"
        />
        <label>
          Status{' '}
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
            }}
          >
            {SERVICE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value.replace('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        {all.length > 0 ? (
          <span className="muted">
            {rows.length} of {all.length}
          </span>
        ) : null}
      </div>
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
              <th>Depends on</th>
              <th>Binary</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr
                key={s.name}
                {...inspectable(inspector, {
                  id: s.name,
                  kind: 'Service',
                  title: s.display_name ?? s.name,
                  fields: { ...s },
                })}
              >
                <td className="mono">{s.name}</td>
                <td>{s.display_name ?? '—'}</td>
                <td>{s.status ?? '—'}</td>
                <td className="muted">{serviceStartLabel(s)}</td>
                <td className="mono muted">{s.depends_on ? s.depends_on.join(', ') || 'none' : '—'}</td>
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
