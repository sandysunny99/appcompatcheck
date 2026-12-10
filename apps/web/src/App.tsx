import { useEffect, useMemo, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { GatewayCheck } from './components/GatewayCheck';
import { Inspector } from './components/Inspector';
import { InspectorContext, type InspectorItem } from './lib/inspector';
import { StatusBar } from './components/StatusBar';
import { LocalApiSource } from './adapters/localApi';
import { DataSourceContext } from './lib/context';
import { DEFAULT_ROUTE, NAV, ROUTES, routeFromHash, type Route } from './lib/nav';
import { CommandCenter } from './views/CommandCenter';
import { Overview } from './views/Overview';
import { Applications, Drivers, KernelDrivers, Processes, Services } from './views/Inventory';
import { Changes, Compatibility, Events, PreUpdate } from './views/Investigate';
import { Settings } from './views/Settings';
import { KnowledgeNetwork } from './views/KnowledgeNetwork';
import { Diagnostics } from './views/Diagnostics';
import { Performance } from './views/Performance';
import { EndpointTwin } from './views/EndpointTwin';

const TOKEN_KEY = 'appcompat.token';

/** Take a token handed over in the URL fragment (never sent to the server), keep it for this tab only. */
export function readTokenFromLocation(): string | null {
  const match = /(?:^#|&)token=([A-Za-z0-9_-]{32,})/.exec(window.location.hash);
  if (match?.[1]) {
    sessionStorage.setItem(TOKEN_KEY, match[1]);
    window.history.replaceState(null, '', `${window.location.pathname}#/${DEFAULT_ROUTE}`);
    return match[1];
  }
  return sessionStorage.getItem(TOKEN_KEY);
}

function currentRoute(): Route {
  return routeFromHash(window.location.hash);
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
          Run <code>appcompat token</code> in a terminal on this computer and paste the value. It is kept for this tab
          only.
        </p>
        <button type="submit">Connect</button>
      </form>
    </main>
  );
}

export function App() {
  const [token, setToken] = useState<string | null>(() => readTokenFromLocation());
  const [route, setRoute] = useState<Route>(currentRoute);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspected, setInspected] = useState<InspectorItem | null>(null);
  const inspector = useMemo(
    () => ({
      item: inspected,
      show: setInspected,
      close: () => {
        setInspected(null);
      },
    }),
    [inspected],
  );
  const source = useMemo(() => (token ? new LocalApiSource(token) : null), [token]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    const onHash = () => {
      setRoute(currentRoute());
      setInspected(null);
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

  const here = ROUTES.find((r) => r.id === route);

  const disconnect = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
  };

  return (
    <DataSourceContext.Provider value={source}>
      <InspectorContext.Provider value={inspector}>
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
          <div className="main-col">
            <header className="topbar">
              <div className="crumbs">
                {here?.group} / <strong>{here?.label}</strong>
              </div>
              <button
                type="button"
                className="palette-button"
                onClick={() => {
                  setPaletteOpen(true);
                }}
              >
                Go to page… <kbd>Ctrl K</kbd>
              </button>
            </header>
            <div className="main-body">
              <main className="content">
                <GatewayCheck />
                {route === 'command-center' && <CommandCenter />}
                {route === 'overview' && <Overview />}
                {route === 'twin' && <EndpointTwin />}
                {route === 'apps' && <Applications />}
                {route === 'processes' && <Processes />}
                {route === 'services' && <Services />}
                {route === 'drivers' && <Drivers />}
                {route === 'kernel-drivers' && <KernelDrivers />}
                {route === 'incidents' && <Events />}
                {route === 'changes' && <Changes />}
                {route === 'compatibility' && <Compatibility />}
                {route === 'preupdate' && <PreUpdate />}
                {route === 'network' && <KnowledgeNetwork />}
                {route === 'diagnostics' && <Diagnostics />}
                {route === 'performance' && <Performance />}
                {route === 'settings' && <Settings onDisconnect={disconnect} />}
              </main>
              <Inspector />
            </div>
          </div>
          <StatusBar />
        </div>
        {paletteOpen ? (
          <CommandPalette
            onClose={() => {
              setPaletteOpen(false);
            }}
            onGo={(id) => {
              window.location.hash = `#/${id}`;
            }}
          />
        ) : null}
      </InspectorContext.Provider>
    </DataSourceContext.Provider>
  );
}
