import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

export interface ChartSeries {
  label: string;
  /** CSS custom property name, e.g. --healthy */
  color: string;
  dash?: number[];
}

interface Props {
  data: [number[], ...(number | null)[][]];
  series: ChartSeries[];
  format: (value: number) => string;
  max?: number | undefined;
  height?: number;
  /** Text alternative for screen readers: what the chart shows, with figures. */
  summary: string;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#a0a7af';
}

/** uPlot line chart that follows the design tokens and its container width. */
export default function TimeChart({ data, series, format, max, height = 160, summary }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const axis = {
      stroke: cssVar('--text-3'),
      grid: { stroke: cssVar('--line'), width: 1 },
      ticks: { stroke: cssVar('--line'), width: 1 },
      font: '11px "IBM Plex Sans", "Segoe UI", sans-serif',
    };
    const chart = new uPlot(
      {
        width: el.clientWidth || 600,
        height,
        legend: { show: true },
        cursor: { drag: { x: false, y: false } },
        scales: {
          x: { time: true },
          y: max === undefined ? { range: (_u, _min, hi) => [0, hi || 1] } : { range: [0, max] },
        },
        axes: [axis, { ...axis, size: 64, values: (_u, ticks) => ticks.map((t) => format(t)) }],
        series: [
          {},
          ...series.map((s) => ({
            label: s.label,
            stroke: cssVar(s.color),
            width: 1.5,
            ...(s.dash ? { dash: s.dash } : {}),
            spanGaps: false,
            points: { show: false },
            value: (_u: uPlot, v: number | null) => (v === null ? '—' : format(v)),
          })),
        ],
      },
      data,
      el,
    );
    const resize = new ResizeObserver(() => {
      chart.setSize({ width: el.clientWidth, height });
    });
    resize.observe(el);
    return () => {
      resize.disconnect();
      chart.destroy();
    };
  }, [data, series, format, max, height]);

  return <div ref={host} className="time-chart" role="img" aria-label={summary} />;
}
