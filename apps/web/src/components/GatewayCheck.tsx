import { useSource } from '../lib/context';
import { useAsync } from '../lib/useAsync';

/** The newest gateway endpoint this dashboard calls (gateway/app.py API_LEVEL). */
export const REQUIRED_API_LEVEL = 4;

/** Warns when the dashboard files are newer than the collector process serving them,
 * which happens when the code is updated but the collector is not restarted. */
export function GatewayCheck() {
  const source = useSource();
  const status = useAsync(() => source.status(), [source]);
  const level = status.data?.api_level ?? 0;
  if (!status.data || level >= REQUIRED_API_LEVEL) return null;
  return (
    <div className="notice" role="alert">
      The collector that is running is older than this dashboard, so some pages will fail. Restart it: run{' '}
      <code>{'scripts\\windows\\stop-collector.ps1'}</code> and then{' '}
      <code>{'scripts\\windows\\start-collector.ps1'}</code>.
    </div>
  );
}
