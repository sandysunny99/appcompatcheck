import { lazy, Suspense, useMemo, useState } from 'react';
import { useSource } from '../lib/context';
import { toColumns, summarize, type SeriesKey } from '../lib/chartData';
import { formatPercent, formatRate } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import type { MetricHistory } from '../types';
import type { ChartSeries } from './TimeChart';

const TimeChart = lazy(() => import('./TimeChart'));

const RANGES = [
  [60, '1 hour'],
  [6 * 60, '6 hours'],
  [24 * 60, '24 hours'],
  [7 * 24 * 60, '7 days'],
] as const;

interface ChartSpec {
  title: string;
  keys: SeriesKey[];
  series: ChartSeries[];
  format: (v: number) => string;
  max?: number;
}

const percent = (v: number) => formatPercent(v);
const rate = (v: number) => formatRate(v);

const CHARTS: ChartSpec[] = [
  {
    title: 'CPU',
    keys: ['cpu_avg', 'cpu_max'],
    series: [
      { label: 'average', color: '--healthy' },
      { label: 'peak', color: '--healthy', dash: [4, 4] },
    ],
    format: percent,
    max: 100,
  },
  {
    title: 'Memory',
    keys: ['memory_avg', 'memory_max'],
    series: [
      { label: 'average', color: '--info' },
      { label: 'peak', color: '--info', dash: [4, 4] },
    ],
    format: percent,
    max: 100,
  },
  {
    title: 'Disk',
    keys: ['disk_read_bps', 'disk_write_bps'],
    series: [
      { label: 'read', color: '--info' },
      { label: 'write', color: '--accent' },
    ],
    format: rate,
  },
  {
    title: 'Network',
    keys: ['net_recv_bps', 'net_sent_bps'],
    series: [
      { label: 'received', color: '--healthy' },
      { label: 'sent', color: '--accent' },
    ],
    format: rate,
  },
];

function describe(history: MetricHistory, spec: ChartSpec): string {
  const parts = spec.keys.map((key, i) => {
    const s = summarize(history, key);
    const label = spec.series[i]?.label ?? key;
    return s
      ? `${label}: lowest ${spec.format(s.min)}, mean ${spec.format(s.mean)}, highest ${spec.format(s.max)}`
      : `${label}: not measured`;
  });
  return `${spec.title} over the selected period. ${parts.join('; ')}.`;
}

function Chart({ history, spec }: { history: MetricHistory; spec: ChartSpec }) {
  const data = useMemo(() => toColumns(history, spec.keys), [history, spec.keys]);
  return (
    <div className="panel">
      <h2>{spec.title}</h2>
      <Suspense fallback={<div className="time-chart muted">Loading chart…</div>}>
        <TimeChart
          data={data}
          series={spec.series}
          format={spec.format}
          max={spec.max}
          summary={describe(history, spec)}
        />
      </Suspense>
    </div>
  );
}

/** Stored samples averaged per time bucket on the gateway; every sample counts, gaps stay gaps. */
export function HistoryCharts() {
  const source = useSource();
  const [minutes, setMinutes] = useState<number>(60);
  const history = useAsync(() => source.metricHistory(minutes), [source, minutes]);
  const data = history.data;
  const samples = data?.points.reduce((n, p) => n + p.samples, 0) ?? 0;
  return (
    <section>
      <h2 className="section-title">History</h2>
      <div className="filters" role="group" aria-label="Period">
        {RANGES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={minutes === value ? 'active' : undefined}
            aria-pressed={minutes === value}
            onClick={() => {
              setMinutes(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {history.error ? (
        <p className="muted">History is not available from this collector: {history.error.message}</p>
      ) : null}
      {data && samples === 0 ? <p className="muted">No samples stored for this period.</p> : null}
      {data && samples > 0 ? (
        <>
          <div className="grid two">
            {CHARTS.map((spec) => (
              <Chart key={spec.title} history={data} spec={spec} />
            ))}
          </div>
          <p className="provenance">
            {samples.toLocaleString()} samples, averaged into {data.points.length} buckets of{' '}
            {Math.round(data.bucket_seconds)} s. Dashed lines are the highest sample in each bucket. Breaks in a line
            are periods with no samples.
          </p>
        </>
      ) : null}
    </section>
  );
}
