import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readTokenFromLocation } from './App';
import { DataSourceContext } from './lib/context';
import { fakeSource } from './test/fakeSource';
import { Overview } from './views/Overview';
import { Applications, KernelDrivers, Services } from './views/Inventory';
import { Inspector } from './components/Inspector';
import { InspectorContext, fieldLabel, fieldValue, type InspectorItem } from './lib/inspector';
import { useMemo, useState } from 'react';
import { Compatibility, Events, PreUpdate } from './views/Investigate';
import { CommandCenter } from './views/CommandCenter';
import { CommandPalette } from './components/CommandPalette';
import { GatewayCheck } from './components/GatewayCheck';
import { toColumns, summarize } from './lib/chartData';
import { fireEvent, within } from '@testing-library/react';
import { KnowledgeNetwork } from './views/KnowledgeNetwork';
import { EndpointTwin } from './views/EndpointTwin';
import { Diagnostics } from './views/Diagnostics';
import { Performance } from './views/Performance';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.location.hash = '';
});

describe('token hand-over', () => {
  it('moves a token from the URL fragment to session storage and clears the fragment', () => {
    const token = 'a'.repeat(43);
    window.location.hash = `#token=${token}`;
    expect(readTokenFromLocation()).toBe(token);
    expect(sessionStorage.getItem('appcompat.token')).toBe(token);
    expect(window.location.hash).not.toContain(token);
  });

  it('ignores short tokens', () => {
    window.location.hash = '#token=short';
    expect(readTokenFromLocation()).toBeNull();
  });
});

describe('views with no collected data', () => {
  it('overview shows dashes and labels a non-Windows host', async () => {
    const source = fakeSource({
      system: () =>
        Promise.resolve({
          data: {
            platform: 'linux',
            hostname: 'h',
            os: { system: 'Linux', release: '6', version: 'x', architecture: 'x86_64' },
            cpu: { model: null, physical_cores: 2, logical_cores: 4, max_mhz: null },
            memory: { total_bytes: 1024, swap_total_bytes: 0 },
            boot_time: 0,
            disks: [],
          },
          provenance: {
            snapshot_id: 1,
            source: 'psutil',
            platform: 'linux',
            collected_at: 0,
            last_seen_at: 0,
            missing: [],
          },
        }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <Overview />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/running on Linux, not Windows/)).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getAllByText('waiting for samples').length).toBe(2);
  });

  it('applications explain that nothing was collected', async () => {
    render(
      <DataSourceContext.Provider value={fakeSource()}>
        <Applications />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/No application inventory collected yet/)).toBeTruthy();
  });

  it('compatibility says no rules instead of inventing findings', async () => {
    render(
      <DataSourceContext.Provider value={fakeSource()}>
        <Compatibility />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/does not invent findings/)).toBeTruthy();
  });

  it('compatibility shows a match with its source, and says no match is not compatibility', async () => {
    const base = await fakeSource().compatibility();
    const finding = {
      rule_id: 'example.rule',
      title: 'Example known issue',
      category: 'compatibility',
      severity: 'medium' as const,
      target: 'services',
      outcome: 'match' as const,
      item: { name: 'ExampleService' },
      evidence: { name: 'ExampleService' },
      reference: 'https://example.org/advisory',
      recommendation: null,
      source_title: 'Example advisory',
      status: 'resolved' as const,
      last_verified: '2026-12-10',
      conditions_not_checked: ['A setting the collector cannot read'],
      pack: 'user:example.json',
    };
    render(
      <DataSourceContext.Provider
        value={fakeSource({
          compatibility: () =>
            Promise.resolve({
              ...base,
              rules_loaded: 1,
              outcome: 'match',
              outcome_text: 'One or more known issues in the loaded rules match this computer.',
              findings: [finding],
            }),
        })}
      >
        <Compatibility />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText('Example known issue')).toBeTruthy();
    expect(screen.getByText('Example advisory').getAttribute('href')).toBe('https://example.org/advisory');
    expect(screen.getByText(/Not checked by AppCompatCheck: A setting the collector cannot read/)).toBeTruthy();
  });

  it('compatibility with rules and no match does not claim compatibility', async () => {
    const base = await fakeSource().compatibility();
    render(
      <DataSourceContext.Provider
        value={fakeSource({
          compatibility: () =>
            Promise.resolve({
              ...base,
              rules_loaded: 3,
              outcome: 'no_match',
              outcome_text:
                'No matching known issue in the currently loaded knowledge base. This is not evidence of compatibility: the rules cover only a few published issues.',
            }),
        })}
      >
        <Compatibility />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/not evidence of compatibility/)).toBeTruthy();
  });

  it('kernel drivers explain that nothing was collected', async () => {
    render(
      <DataSourceContext.Provider value={fakeSource()}>
        <KernelDrivers />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/No kernel driver inventory collected yet/)).toBeTruthy();
  });

  it('command palette filters pages and goes to the chosen one with the keyboard', () => {
    const went: string[] = [];
    let closed = false;
    render(
      <CommandPalette
        onClose={() => {
          closed = true;
        }}
        onGo={(id) => went.push(id)}
      />,
    );
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'kernel' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Kernel driversEndpoint']);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(went).toEqual(['kernel-drivers']);
    expect(closed).toBe(true);
  });

  it('command center never presents a non-Windows host as the Windows endpoint', async () => {
    render(
      <DataSourceContext.Provider
        value={fakeSource({
          system: () =>
            Promise.resolve({
              data: {
                platform: 'linux',
                hostname: 'dev',
                os: { system: 'Linux', release: '6.0', version: '', architecture: 'x86_64' },
                cpu: { model: null, physical_cores: null, logical_cores: null, max_mhz: null },
                memory: { total_bytes: 1, swap_total_bytes: 0 },
                boot_time: 0,
                disks: [],
              },
              provenance: {
                snapshot_id: 1,
                collected_at: 0,
                last_seen_at: 0,
                platform: 'linux',
                source: 'test',
                missing: [],
              },
            }),
        })}
      >
        <CommandCenter />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/nothing here\s+is Windows endpoint data/)).toBeTruthy();
    expect(await screen.findByText('Linux 6.0')).toBeTruthy();
  });

  it('command center shows the true incident total, not the size of a page', async () => {
    render(
      <DataSourceContext.Provider
        value={fakeSource({
          eventSummary: () =>
            Promise.resolve({
              total: 1234,
              critical: 0,
              top: [{ provider: 'Example-Provider', event_id: 20, category: 'system_error', count: 900, last: 1 }],
            }),
        })}
      >
        <CommandCenter />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText('1234')).toBeTruthy();
    expect(screen.getByText('Example-Provider · event 20')).toBeTruthy();
  });

  it('warns when the running collector is older than the dashboard', async () => {
    const old = { ...(await fakeSource().status()) };
    delete old.api_level;
    render(
      <DataSourceContext.Provider value={fakeSource({ status: () => Promise.resolve(old) })}>
        <GatewayCheck />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/older than this dashboard/)).toBeTruthy();
    expect(screen.getByText('scripts\\windows\\stop-collector.ps1')).toBeTruthy();
  });

  it('chart columns break at gaps and summaries weight by sample count', () => {
    const history = {
      since: 0,
      until: 400,
      bucket_seconds: 100,
      points: [
        {
          ts: 0,
          samples: 1,
          cpu_avg: 10,
          cpu_max: 10,
          memory_avg: null,
          memory_max: null,
          disk_read_bps: null,
          disk_write_bps: null,
          net_recv_bps: null,
          net_sent_bps: null,
          platform: 'win32',
        },
        {
          ts: 300,
          samples: 3,
          cpu_avg: 50,
          cpu_max: 90,
          memory_avg: null,
          memory_max: null,
          disk_read_bps: null,
          disk_write_bps: null,
          net_recv_bps: null,
          net_sent_bps: null,
          platform: 'win32',
        },
      ],
    };
    expect(toColumns(history, ['cpu_avg'])).toEqual([
      [0, 100, 300],
      [10, null, 50],
    ]);
    expect(summarize(history, 'cpu_avg')).toEqual({ min: 10, mean: 40, max: 50 });
    expect(summarize(history, 'memory_avg')).toBeNull();
  });

  it('opens a row in the inspector by keyboard, resizes it and closes it with Escape', async () => {
    function Harness() {
      const [item, setItem] = useState<InspectorItem | null>(null);
      const api = useMemo(
        () => ({
          item,
          show: setItem,
          close: () => {
            setItem(null);
          },
        }),
        [item],
      );
      return (
        <DataSourceContext.Provider
          value={fakeSource({
            services: () =>
              Promise.resolve({
                data: [
                  {
                    name: 'ExampleSvc',
                    display_name: 'Example Service',
                    status: 'running',
                    start_type: 'automatic',
                    executable: 'example.exe',
                    depends_on: ['RpcSs'],
                    delayed_start: null,
                  },
                ],
                provenance: {
                  snapshot_id: 1,
                  collected_at: 0,
                  last_seen_at: 0,
                  platform: 'win32',
                  source: 'test',
                  missing: [],
                },
              }),
          })}
        >
          <InspectorContext.Provider value={api}>
            <Services />
            <Inspector />
          </InspectorContext.Provider>
        </DataSourceContext.Provider>
      );
    }
    render(<Harness />);
    const cell = await screen.findByText('ExampleSvc');
    const row = cell.closest('tr');
    expect(row).toBeTruthy();
    fireEvent.keyDown(row as HTMLElement, { key: 'Enter' });
    const panel = screen.getByRole('complementary', { name: 'Details: Example Service' });
    expect(panel.textContent).toContain('Depends on');
    expect(panel.textContent).toContain('RpcSs');
    expect(panel.textContent).toContain('Delayed start—'); // unreported stays a dash
    expect(row?.getAttribute('aria-selected')).toBe('true');
    const handle = screen.getByRole('separator', { name: 'Resize details panel' });
    const before = Number(handle.getAttribute('aria-valuenow'));
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(Number(handle.getAttribute('aria-valuenow'))).toBe(before + 16);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('formats inspector values without inventing any', () => {
    expect(fieldValue(null)).toBe('—');
    expect(fieldValue([])).toBe('—');
    expect(fieldValue(false)).toBe('No');
    expect(fieldValue(0)).toBe('0');
    expect(fieldLabel('memory_rss_bytes')).toBe('Memory RSS bytes');
  });
});

describe('knowledge network', () => {
  const win = { snapshot_id: 1, source: 'cim', platform: 'win32', collected_at: 0, last_seen_at: 0, missing: [] };
  const service = (name: string, depends_on: string[]) => ({
    name,
    display_name: null,
    status: 'running',
    start_type: 'automatic',
    executable: null,
    depends_on,
  });

  it('shows recorded relations as a table when WebGL is unavailable', async () => {
    const source = fakeSource({
      services: () => Promise.resolve({ data: [service('Alpha', ['Beta']), service('Beta', [])], provenance: win }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <KnowledgeNetwork />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText('DependOnService of Alpha (registry)')).toBeTruthy();
    expect(screen.getByText(/WebGL is not available/)).toBeTruthy();
  });

  it('leaves out inventory that was not collected on Windows', async () => {
    const source = fakeSource({
      services: () =>
        Promise.resolve({ data: [service('Alpha', ['Beta'])], provenance: { ...win, platform: 'linux' } }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <KnowledgeNetwork />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText(/No relations to show/)).toBeTruthy();
    expect(screen.getByText(/No Windows inventory for services/)).toBeTruthy();
    expect(screen.queryByText(/DependOnService/)).toBeNull();
  });

  it('finds a path of recorded relations and filters by relation type', async () => {
    const source = fakeSource({
      services: () =>
        Promise.resolve({
          data: [service('Alpha', ['Beta']), service('Beta', ['Gamma']), service('Gamma', []), service('Delta', [])],
          provenance: win,
        }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <KnowledgeNetwork />
      </DataSourceContext.Provider>,
    );
    await screen.findByText('DependOnService of Alpha (registry)');
    fireEvent.change(screen.getByRole('searchbox', { name: 'From' }), { target: { value: 'alp' } });
    fireEvent.click(
      within(screen.getByRole('list', { name: 'From: matches' })).getByRole('button', { name: /^Alpha/ }),
    );
    fireEvent.change(screen.getByRole('searchbox', { name: 'To' }), { target: { value: 'gam' } });
    fireEvent.click(within(screen.getByRole('list', { name: 'To: matches' })).getByRole('button', { name: /^Gamma/ }));
    const steps = screen.getByRole('list', { name: 'Path' });
    expect(steps.querySelectorAll('li')).toHaveLength(2);
    expect(steps.textContent).toContain('DependOnService of Beta (registry)');
    // Delta has no recorded relation, so it is not a node and cannot be picked.
    fireEvent.change(screen.getByRole('searchbox', { name: 'To' }), { target: { value: 'delta' } });
    expect(screen.getByText(/No node matches/)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Relation type' }), { target: { value: 'made_by' } });
    expect(screen.getByText(/0 of 2/)).toBeTruthy();
  });
});

describe('endpoint twin', () => {
  it('draws nothing for a collector that is not on Windows', async () => {
    const source = fakeSource({
      system: () =>
        Promise.resolve({
          data: null,
          provenance: {
            snapshot_id: 1,
            source: 'psutil',
            platform: 'linux',
            collected_at: 0,
            last_seen_at: 0,
            missing: [],
          },
        }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <EndpointTwin />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText('No Windows endpoint to show')).toBeTruthy();
    expect(screen.queryByText('Layers')).toBeNull();
  });

  it('lists layers as a table without WebGL', async () => {
    const win = { snapshot_id: 1, source: 'cim', platform: 'win32', collected_at: 0, last_seen_at: 0, missing: [] };
    const source = fakeSource({
      services: () =>
        Promise.resolve({
          data: [{ name: 'a', display_name: null, status: 'running', start_type: null, executable: null }],
          provenance: win,
        }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <EndpointTwin />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByRole('button', { name: 'Running' })).toBeTruthy();
    expect(screen.getByText(/WebGL is not available/)).toBeTruthy();
    expect(screen.getAllByText(/Not collected/).length).toBeGreaterThan(0);
  });
});

describe('pre-update check', () => {
  it('checks a proposed build and states what a clean result does not mean', async () => {
    const finding = {
      rule_id: 'r1',
      title: 'Fixture known issue',
      category: 'compatibility',
      severity: 'high' as const,
      target: 'services',
      outcome: 'match' as const,
      item: { name: 'FixtureSvc' },
      evidence: {},
      reference: 'https://example.invalid/r1',
      recommendation: null,
      source_title: null,
      status: null,
      last_verified: null,
      conditions_not_checked: [],
      pack: 'bundled',
    };
    const asked: string[] = [];
    const source = fakeSource({
      preUpdate: (build) => {
        asked.push(build);
        return Promise.resolve({
          current: { windows_build: 26300, windows_full_build: '26300.9000', outcome: 'no_match' },
          proposed: {
            windows_build: 26300,
            windows_full_build: '26300.9800',
            outcome: 'match',
            outcome_text: 'Matches.',
          },
          rules_loaded: 1,
          rule_problems: [],
          coverage: [],
          rules: [],
          new_findings: [finding],
          cleared_findings: [],
          findings: [finding],
          needs_review: [],
          limits: 'No finding at the proposed build is not evidence that the update is safe.',
        });
      },
    });
    render(
      <DataSourceContext.Provider value={source}>
        <PreUpdate />
      </DataSourceContext.Provider>,
    );
    const input = screen.getByRole('textbox', { name: 'Proposed Windows build' });
    const button = screen.getByRole('button', { name: 'Check' });
    fireEvent.change(input, { target: { value: '26H2' } });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '26300.9800' } });
    fireEvent.click(button);
    expect(await screen.findByText('Fixture known issue')).toBeTruthy();
    expect(screen.getByText(/not evidence that the update is safe/)).toBeTruthy();
    expect(asked).toEqual(['26300.9800']);
  });
});

describe('grouped incidents', () => {
  it('lists repeated events as one incident with changes recorded before it, not as a cause', async () => {
    const source = fakeSource({
      incidentTimeline: () =>
        Promise.resolve({
          since: 0,
          until: 100_000,
          events_read: 3,
          events_truncated: false,
          gap_seconds: 1800,
          lookback_seconds: 86400,
          incidents: [
            {
              id: 'i1',
              provider: 'Application Error',
              event_id: 1000,
              category: 'app_crash',
              subject: null,
              level: 'error',
              count: 3,
              first: 90_000,
              last: 91_000,
              event_ids: [1, 2, 3],
              changes_before: ['installed_apps:1-2'],
            },
          ],
          changes: [
            {
              id: 'installed_apps:1-2',
              kind: 'installed_apps',
              before_id: 1,
              after_id: 2,
              not_before: 80_000,
              not_after: 85_000,
              added: 1,
              removed: 0,
              changed: 0,
              added_names: ['Fixture App'],
              removed_names: [],
              changed_names: [],
              skipped_sources: [],
            },
          ],
          note: 'Being close in time does not show that a change caused the incident.',
        }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <Events />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByRole('button', { name: 'Application Error · event 1000' })).toBeTruthy();
    expect(screen.getAllByText('Applications: 1 added').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/does not show that a change caused/).length).toBeGreaterThan(0);
  });
});

describe('collector diagnostics', () => {
  it('shows measured run statistics per source and never invents them', async () => {
    const source = fakeSource({
      diagnostics: (hours) =>
        Promise.resolve({
          since: 0,
          until: 0,
          hours,
          late_rule: 'Late when the last success is older than 2.5 x the interval plus 60 s',
          tasks: [
            {
              task: 'processes',
              last_success_at: Date.now() / 1000,
              last_duration_ms: 1750,
              last_error: null,
              last_error_at: null,
              expected_interval_s: 30,
              freshness: 'fresh',
              runs_ok: 10,
              runs_failed: 1,
              duration_ms: { p50: 1750, p95: 2400, max: 3100 },
              recent: [],
            },
            {
              task: 'services',
              last_success_at: null,
              last_duration_ms: null,
              last_error: 'Windows only: not collected on this platform',
              last_error_at: 1,
              expected_interval_s: 60,
              freshness: 'not_applicable',
              runs_ok: 0,
              runs_failed: 1,
              duration_ms: null,
              recent: [],
            },
          ],
        }),
    });
    render(
      <DataSourceContext.Provider value={source}>
        <Diagnostics />
      </DataSourceContext.Provider>,
    );
    expect(await screen.findByText('1.8 s / 2.4 s / 3.1 s')).toBeTruthy();
    expect(screen.getByText('Not collected on this platform')).toBeTruthy();
    expect(screen.getByText('10 / 1')).toBeTruthy();
  });
});

describe('performance page', () => {
  it('shows no numbers before a measurement and keeps the chosen quality', async () => {
    localStorage.clear();
    render(
      <DataSourceContext.Provider value={fakeSource()}>
        <Performance />
      </DataSourceContext.Provider>,
    );
    expect(screen.getByText('No measurements in this browser yet.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Low/ }));
    expect(localStorage.getItem('atlas.quality')).toBe('low');
    fireEvent.click(screen.getByRole('button', { name: 'Measure gateway' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Applications')).toBeTruthy();
    expect(within(table).getAllByRole('row')).toHaveLength(7);
    localStorage.clear();
  });
});
