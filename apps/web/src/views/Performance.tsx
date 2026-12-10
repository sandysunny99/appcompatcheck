import { useState } from 'react';
import { PageHeader } from '../components/common';
import type { DataSource } from '../adapters/source';
import { useSource } from '../lib/context';
import { formatTime } from '../lib/format';
import {
  clearMeasurements,
  MEASURE_FRAMES,
  measurementReport,
  readMeasurements,
  SLOW_FRAME_MS,
  type RenderMeasurement,
} from '../lib/perf';
import { QUALITIES, QUALITY, readQualityPref, writeQualityPref, type Quality } from '../lib/prefs';

const GATEWAY_RUNS = 5;

/** Gateway calls timed from this browser; all read-only. */
const CALLS: [string, (s: DataSource) => Promise<unknown>][] = [
  ['Status', (s) => s.status()],
  ['System profile', (s) => s.system()],
  ['Applications', (s) => s.apps()],
  ['Processes', (s) => s.processes()],
  ['Services', (s) => s.services()],
  ['Compatibility', (s) => s.compatibility()],
];

interface CallTiming {
  name: string;
  median: number;
  max: number;
  failed: number;
}

const ms = (v: number) => `${v.toFixed(1)} ms`;

async function timeGateway(source: DataSource): Promise<CallTiming[]> {
  const out: CallTiming[] = [];
  for (const [name, call] of CALLS) {
    const times: number[] = [];
    let failed = 0;
    for (let i = 0; i < GATEWAY_RUNS; i += 1) {
      const t0 = performance.now();
      try {
        await call(source);
        times.push(performance.now() - t0);
      } catch {
        failed += 1;
      }
    }
    times.sort((a, b) => a - b);
    out.push({
      name,
      median: times[Math.ceil(times.length / 2) - 1] ?? Number.NaN,
      max: times[times.length - 1] ?? Number.NaN,
      failed,
    });
  }
  return out;
}

function gatewayLines(rows: readonly CallTiming[]): string[] {
  return rows.map(
    (r) =>
      `gateway ${r.name}: median ${Number.isNaN(r.median) ? '—' : ms(r.median)}, slowest ${Number.isNaN(r.max) ? '—' : ms(r.max)}` +
      (r.failed ? `, ${String(r.failed)} failed` : ''),
  );
}

/** Quality modes and measurements taken in this browser. Numbers appear only after a measurement ran. */
export function Performance() {
  const source = useSource();
  const [quality, setQuality] = useState<Quality>(readQualityPref);
  const [runs, setRuns] = useState<RenderMeasurement[]>(readMeasurements);
  const [gateway, setGateway] = useState<CallTiming[] | null>(null);
  const [timing, setTiming] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const choose = (q: Quality) => {
    setQuality(q);
    writeQualityPref(q);
  };
  const measureGateway = () => {
    setTiming(true);
    void timeGateway(source)
      .then(setGateway)
      .finally(() => {
        setTiming(false);
      });
  };
  const report = measurementReport(runs, [
    `browser: ${navigator.userAgent}`,
    `screen: ${String(window.screen.width)}x${String(window.screen.height)} devicePixelRatio=${String(window.devicePixelRatio)}`,
    ...(gateway ? gatewayLines(gateway) : []),
  ]);
  const copy = () => {
    navigator.clipboard
      .writeText(report)
      .then(() => {
        setCopied('Copied.');
      })
      .catch(() => {
        setCopied('Copy is not allowed here; select the text below instead.');
      });
  };

  return (
    <>
      <PageHeader
        title="Performance"
        subtitle="3D quality and measurements taken on this computer, in this browser. Nothing here is estimated."
      />
      <section className="panel">
        <h2>3D quality</h2>
        <fieldset className="quality-options">
          <legend className="muted">Applies the next time the Endpoint twin or Knowledge network opens.</legend>
          {QUALITIES.map((q) => (
            <label key={q}>
              <input
                type="radio"
                name="quality"
                value={q}
                checked={quality === q}
                onChange={() => {
                  choose(q);
                }}
              />{' '}
              <strong>{QUALITY[q].label}</strong> <span className="muted">{QUALITY[q].summary}</span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="panel">
        <h2>3D rendering</h2>
        <p className="muted">
          Use <strong>Measure rendering</strong> under the Endpoint twin or the Knowledge network. It turns the view
          once ({MEASURE_FRAMES} frames) and records the time between frames. The frame rate cannot go above the
          screen&apos;s refresh rate, and a frame over {SLOW_FRAME_MS} ms counts as a stutter.
        </p>
        {runs.length === 0 ? (
          <p className="muted">No measurements in this browser yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>View</th>
                <th>Quality</th>
                <th>Canvas</th>
                <th>Objects</th>
                <th>Frames/s</th>
                <th>Median</th>
                <th>95th pct</th>
                <th>Slowest</th>
                <th>Stutters</th>
                <th>GPU</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((m) => (
                <tr key={m.at + m.view}>
                  <td>{formatTime(Date.parse(m.at) / 1000)}</td>
                  <td>{m.view === 'twin' ? 'Endpoint twin' : 'Knowledge network'}</td>
                  <td>{QUALITY[m.quality].label}</td>
                  <td className="mono">
                    {m.width}×{m.height} @{m.pixelRatio}
                  </td>
                  <td>{m.objects}</td>
                  <td>{m.stats.fps.toFixed(0)}</td>
                  <td>{ms(m.stats.p50)}</td>
                  <td>{ms(m.stats.p95)}</td>
                  <td>{ms(m.stats.max)}</td>
                  <td>{m.stats.slowFrames}</td>
                  <td className="muted">{m.gpu ?? 'not exposed'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {runs.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              clearMeasurements();
              setRuns([]);
            }}
          >
            Clear measurements
          </button>
        ) : null}
      </section>

      <section className="panel">
        <h2>Gateway response time</h2>
        <p className="muted">
          Times {GATEWAY_RUNS} read-only requests per endpoint from this browser to the local gateway. For how long the
          collector itself takes, see <a href="#/diagnostics">Collector diagnostics</a>.
        </p>
        <button type="button" onClick={measureGateway} disabled={timing}>
          {timing ? 'Measuring…' : 'Measure gateway'}
        </button>
        {gateway ? (
          <table>
            <thead>
              <tr>
                <th>Request</th>
                <th>Median</th>
                <th>Slowest</th>
                <th>Failed</th>
              </tr>
            </thead>
            <tbody>
              {gateway.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{Number.isNaN(r.median) ? '—' : ms(r.median)}</td>
                  <td>{Number.isNaN(r.max) ? '—' : ms(r.max)}</td>
                  <td>{r.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>

      <section className="panel">
        <h2>Report</h2>
        <p className="muted">
          Plain text of the measurements above, to share if you choose. It holds the browser version, screen size and
          GPU name, and no installed software, file paths or user names.
        </p>
        <button type="button" onClick={copy}>
          Copy report
        </button>{' '}
        <span role="status" className="muted">
          {copied}
        </span>
        <textarea className="perf-report mono" readOnly value={report} rows={8} aria-label="Report text" />
      </section>
    </>
  );
}
