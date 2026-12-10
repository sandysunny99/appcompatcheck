import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readTokenFromLocation } from './App';
import { DataSourceContext } from './lib/context';
import { fakeSource } from './test/fakeSource';
import { Overview } from './views/Overview';
import { Applications } from './views/Inventory';
import { Compatibility } from './views/Investigate';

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
          provenance: { snapshot_id: 1, source: 'psutil', platform: 'linux', collected_at: 0, last_seen_at: 0, missing: [] },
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
});
