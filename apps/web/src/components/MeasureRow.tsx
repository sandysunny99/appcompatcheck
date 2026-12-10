import { useState } from 'react';
import { describeStats, saveMeasurement, type RenderMeasurement } from '../lib/perf';

/** "Measure rendering" for a 3D view: turns the camera once around the model,
 * times every frame and keeps the result in this browser for the Performance page. */
export function MeasureRow({ run }: { run: () => Promise<RenderMeasurement | null> }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const start = () => {
    setBusy(true);
    setResult(null);
    run()
      .then((m) => {
        if (m) {
          saveMeasurement(m);
          setResult(`${describeStats(m.stats)}. Saved on the Performance page.`);
        } else {
          setResult('Not measured: the page was hidden or the view closed during the run.');
        }
      })
      .catch((e: unknown) => {
        setResult(`Not measured: ${e instanceof Error ? e.message : String(e)}`);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <div className="perf-row">
      <button type="button" onClick={start} disabled={busy}>
        {busy ? 'Measuring…' : 'Measure rendering'}
      </button>
      <span className="muted" role="status">
        {result ?? 'Turns the view once and times each frame.'}
      </span>
    </div>
  );
}
