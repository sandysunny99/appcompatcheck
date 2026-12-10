import { useEffect, useMemo, useState } from 'react';
import { LocalApiSource } from './adapters/localApi';
import { DataSourceContext } from './lib/context';
import { Overview } from './views/Overview';
import { Applications, Drivers, KernelDrivers, Processes, Services } from './views/Inventory';
import { Changes, Compatibility, Events } from './views/Investigate';
import { Settings } from './views/Settings';

const TOKEN_KEY = 'appcompat.token';

const NAV = [
  { group: 'Overview', items: [['overview', 'Live system']] },
  { group: 'Endpoint', items: [['apps', 'Applications'], ['processes', 'Processes'], ['services', 'Services'], ['drivers', 'Drivers'], ['kernel-drivers', 'Kernel drivers']] },
  { group: 'Investigate', items: [['incidents', 'Incidents'], ['changes', 'Recent changes'], ['compatibility', 'Compatibility']] },
  { group: 'System', items: [['settings', 'Privacy & settings']] },
] as const;

type Route = (typeof NAV)[number]['items'][number][0];
const ROUTES = new Set<string>(NAV.flatMap((g) => g.items.map(([id]) => id)));

/** Take a token handed over in the URL fragment (never sent to the server), keep it for this tab only. */
export function readTokenFromLocation(): string | null {
  const match = /(?:^#|&)token=([A-Za-z0-9_-]{32,})/.exec(window.location.hash);
  if (match?.[1]) {
    sessionStorage.setItem(TOKEN_KEY, match[1]);
    window.history.replaceState(null, '', `${window.location.pathname}#/overview`);
    return match[1];
  }
  return sessionStorage.getItem(TOKEN_KEY);
}

function currentRoute(): Route {
  const id = window.location.hash.replace(/^#\/?/, '');
  return (ROUTES.has(id) ? id : 'overview') as Route;
}

function Connect({ onToken }: { onToken: (token: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <main className="connect">
      <h1>ATLAS Intelligence</h1>
      <p className="muted">Powered by AppCompatCheck. Connect to the collector running on this computer.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim().length >= 32) onToken(value.trim());
        }}
      >
        <label htmlFor="token">Local API token</label>
        <input
          id="token"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
        />
        <p className="muted">
          Run <code>appcompat token</code> in a terminal on this computer and paste the value. It is kept for this tab only.
        </p>
        <button type="submit">Connect</button>
      </form>
    </main>
  );
}

export function App() {
  const [token, setToken] = useState<string | null>(() => readTokenFromLocation());
  const [route, setRoute] = useState<Route>(currentRoute);
  const source = useMemo(() => (token ? new LocalApiSource(token) : null), [token]);

  useEffect(() => {
    const onHash = () => {
      setRoute(currentRoute());
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  if (!source) {
    return (
      <Connect
        onToken={(t) => {
          sessionStorage.setItem(TOKEN_KEY, t);
          setToken(t);
        }}
      />
    );
  }

  const disconnect = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
  };

  return (
    <DataSourceContext.Provider value={source}>
      <div className="shell">
        <nav className="sidebar" aria-label="Main">
          <div className="brand">
            ATLAS <span>Intelligence</span>
            <small>Powered by AppCompatCheck</small>
          </div>
          {NAV.map((group) => (
            <div key={group.group} className="nav-group">
              <div className="nav-title">{group.group}</div>
              {group.items.map(([id, label]) => (
                <a key={id} href={`#/${id}`} aria-current={route === id ? 'page' : undefined}>
                  {label}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <main className="content">
          {route === 'overview' && <Overview />}
          {route === 'apps' && <Applications />}
          {route === 'processes' && <Processes />}
          {route === 'services' && <Services />}
          {route === 'drivers' && <Drivers />}
          {route === 'kernel-drivers' && <KernelDrivers />}
          {route === 'incidents' && <Events />}
          {route === 'changes' && <Changes />}
          {route === 'compatibility' && <Compatibility />}
          {route === 'settings' && <Settings onDisconnect={disconnect} />}
        </main>
      </div>
    </DataSourceContext.Provider>
  );
}
