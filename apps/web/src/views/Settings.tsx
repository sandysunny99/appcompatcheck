import { ErrorBox, PageHeader } from '../components/common';
import { useSource } from '../lib/context';
import { formatTime } from '../lib/format';
import { useAsync } from '../lib/useAsync';

export function Settings({ onDisconnect }: { onDisconnect: () => void }) {
  const source = useSource();
  const status = useAsync(() => source.status(), [source]);
  const audit = useAsync(() => source.audit(), [source]);
  const settings = status.data?.settings;
  return (
    <>
      <PageHeader title="Privacy & settings" subtitle="What is collected, where it is stored and who read it." />
      <ErrorBox error={status.error ?? audit.error} />
      <section className="panel">
        <h2>Privacy</h2>
        <ul>
          <li>Data stays in a local SQLite database: {status.data?.data_dir ?? '—'}.</li>
          <li>The gateway listens on loopback only and requires this installation's token.</li>
          <li>Not collected: keystrokes, screenshots, clipboard, browser history, document contents, command lines.</li>
          <li>
            File metadata is read only from approved folders. Approved now:{' '}
            {Array.isArray(settings?.approved_directories) && settings.approved_directories.length > 0
              ? settings.approved_directories.join(', ')
              : 'none'}
            .
          </li>
          <li>Nothing on the computer is changed, moved or deleted by AppCompatCheck.</li>
        </ul>
        <button type="button" onClick={onDisconnect}>
          Forget token in this browser
        </button>
      </section>
      <section className="panel">
        <h2>Configuration</h2>
        <p className="muted">Edit config.json in the data directory, then restart `appcompat serve`.</p>
        <pre>{settings ? JSON.stringify(settings, null, 2) : '—'}</pre>
      </section>
      <section className="panel">
        <h2>Audit log</h2>
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {audit.data?.map((a) => (
              <tr key={a.id}>
                <td>{formatTime(a.ts)}</td>
                <td>{a.actor}</td>
                <td className="mono">{a.action}</td>
                <td className="mono muted">{JSON.stringify(a.detail)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
