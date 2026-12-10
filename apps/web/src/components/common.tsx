import type { ReactNode } from 'react';
import type { Provenance } from '../types';
import { formatAge, formatTime, platformLabel } from '../lib/format';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </header>
  );
}

export function ProvenanceNote({ provenance }: { provenance: Provenance | null | undefined }) {
  if (!provenance) return null;
  return (
    <p className="provenance" title={`Snapshot ${provenance.snapshot_id}`}>
      Source: {provenance.source} on {platformLabel(provenance.platform)} · collected{' '}
      {formatTime(provenance.collected_at)} · last confirmed {formatAge(provenance.last_seen_at)}
      {provenance.missing.length > 0 ? ` · unavailable: ${provenance.missing.join(', ')}` : ''}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBox({ error }: { error: Error | undefined }) {
  if (!error) return null;
  return (
    <div className="error" role="alert">
      {error.message}
    </div>
  );
}

export function Loading({ show }: { show: boolean }) {
  return show ? (
    <p className="muted" aria-live="polite">
      Loading…
    </p>
  ) : null;
}

/** Shown when a Windows-only source has no data because the host is not Windows. */
export function NotCollected({ what }: { what: string }) {
  return (
    <Empty>
      No {what} collected yet. On Windows the collector fills this in within a few minutes of starting; on other
      platforms this source is not available.
    </Empty>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}
