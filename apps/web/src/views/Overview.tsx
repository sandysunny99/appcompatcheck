import { useEffect, useState } from 'react';
import { ErrorBox, PageHeader, ProvenanceNote, Stat } from '../components/common';
import { HistoryCharts } from '../components/HistoryCharts';
import { Sparkline } from '../components/Sparkline';
import { useSource } from '../lib/context';
import { formatAge, formatBytes, formatPercent, formatRate, formatTime, platformLabel } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import type { MetricSample } from '../types';

const WINDOW = 120; // samples kept on screen (10 minutes at the default 5 s interval)

export function Overview() {
  const source = useSource();
  const system = useAsync(() => source.system(), [source]);
  const status = useAsync(() => source.status(), [source]);
  const [samples, setSamples] = useState<MetricSample[]>([]);
  const [live, setLive] = useState<'connecting' | 'live' | 'offline'>('connecting');

  useEffect(() => {
    const controller = new AbortController();
    source
      .metrics(10)
      .then((history) => {
        setSamples(history.slice(-WINDOW));
      })
      .catch(() => undefined);
    source
      .streamMetrics((sample) => {
        setLive('live');
        setSamples((prev) => (prev.at(-1)?.ts === sample.ts ? prev : [...prev, sample].slice(-WINDOW)));
      }, controller.signal)
      .catch(() => {
        if (!controller.signal.aborted) setLive('offline');
      });
    return () => {
      controller.abort();
    };
  }, [source]);

  const latest = samples.at(-1);
  const profile = system.data?.data;
  const win = profile?.os.windows;
  const platform = system.data?.provenance?.platform;

  return (
    <>
      <PageHeader
        title="Live system"
        subtitle="Live readings from this computer's collector. Values that have not been measured show as —."
        actions={
          <span className={`live live-${live}`}>
            {live === 'live' ? 'Live' : live === 'offline' ? 'Stream offline' : 'Connecting'}
          </span>
        }
      />
      <ErrorBox error={system.error ?? status.error} />
      {platform && platform !== 'win32' ? (
        <div className="notice">
          This collector is running on {platformLabel(platform)}, not Windows. Windows-only sources (applications,
          drivers, services, event log) are not collected here.
        </div>
      ) : null}

      <section className="grid stats">
        <Stat label="CPU" value={formatPercent(latest?.cpu_percent)} />
        <Stat
          label="Memory"
          value={formatPercent(latest?.memory_percent)}
          hint={`${formatBytes(latest?.memory_used_bytes)} of ${formatBytes(latest?.memory_total_bytes)}`}
        />
        <Stat
          label="Disk"
          value={formatRate(latest?.disk_read_bps)}
          hint={`write ${formatRate(latest?.disk_write_bps)}`}
        />
        <Stat
          label="Network"
          value={formatRate(latest?.net_recv_bps)}
          hint={`sent ${formatRate(latest?.net_sent_bps)}`}
        />
      </section>

      <section className="grid two">
        <div className="panel">
          <h2>CPU %</h2>
          <Sparkline values={samples.map((s) => s.cpu_percent)} max={100} label="CPU usage" tone="teal" />
        </div>
        <div className="panel">
          <h2>Memory %</h2>
          <Sparkline values={samples.map((s) => s.memory_percent)} max={100} label="Memory usage" tone="blue" />
        </div>
      </section>
      <p className="provenance">
        {latest ? `Last sample ${formatAge(latest.ts)} from ${platformLabel(latest.platform)}.` : 'No samples yet.'}
        {latest?.on_battery ? ` On battery (${formatPercent(latest.battery_percent)}).` : ''}
      </p>

      <HistoryCharts />

      <section className="panel">
        <h2>System</h2>
        {profile ? (
          <dl className="facts">
            <dt>Operating system</dt>
            <dd>
              {win?.product_name ?? `${profile.os.system} ${profile.os.release}`}
              {win?.display_version ? ` ${win.display_version}` : ''}
              {win?.full_build ? ` (build ${win.full_build})` : ''}
            </dd>
            <dt>Architecture</dt>
            <dd>{profile.os.architecture}</dd>
            <dt>Processor</dt>
            <dd>
              {profile.cpu.model ?? '—'} · {profile.cpu.physical_cores ?? '—'} cores /{' '}
              {profile.cpu.logical_cores ?? '—'} threads
            </dd>
            <dt>Memory</dt>
            <dd>{formatBytes(profile.memory.total_bytes)}</dd>
            <dt>Graphics</dt>
            <dd>
              {profile.gpus?.map((g) => `${g.name ?? 'GPU'} (driver ${g.driver_version ?? '—'})`).join(', ') ?? '—'}
            </dd>
            <dt>Booted</dt>
            <dd>{formatTime(profile.boot_time)}</dd>
            <dt>Disks</dt>
            <dd>
              {profile.disks.map((d) => (
                <div key={d.mountpoint}>
                  {d.mountpoint} {formatBytes(d.used_bytes)} / {formatBytes(d.total_bytes)} ({formatPercent(d.percent)})
                </div>
              ))}
            </dd>
          </dl>
        ) : (
          <p className="muted">No system profile collected yet.</p>
        )}
        <ProvenanceNote provenance={system.data?.provenance} />
      </section>

      <section className="panel">
        <h2>Collector health</h2>
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Last success</th>
              <th>Last problem</th>
            </tr>
          </thead>
          <tbody>
            {status.data?.tasks.map((t) => (
              <tr key={t.task}>
                <td>{t.task}</td>
                <td>{formatAge(t.last_success_at)}</td>
                <td className="muted">{t.last_error ? `${t.last_error} (${formatAge(t.last_error_at)})` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
