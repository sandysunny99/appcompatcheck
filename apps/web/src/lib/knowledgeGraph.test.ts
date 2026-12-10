import { describe, expect, it } from 'vitest';
import { buildGraph, relationsOf, type GraphLayers } from './knowledgeGraph';
import type { CompatibilityReport, KernelDriver, Service } from '../types';

const ALL: GraphLayers = { services: true, drivers: true, apps: true, findings: true };

const svc = (name: string, depends_on: string[] | null = null): Service => ({
  name,
  display_name: null,
  status: 'running',
  start_type: 'automatic',
  executable: null,
  depends_on,
});

const drv = (name: string, company: string | null): KernelDriver => ({
  name,
  display_name: null,
  type: 'kernel',
  start_type: 'boot',
  image: `${name}.sys`,
  location: 'system_drivers',
  file_present: true,
  file_version: '1.0',
  company,
  product: null,
});

describe('buildGraph', () => {
  it('links only recorded dependencies, resolving names case-insensitively', () => {
    const g = buildGraph(
      {
        services: [svc('A', ['b', 'Tcpip', 'Missing']), svc('B')],
        kernelDrivers: [drv('tcpip', 'Microsoft Corporation')],
      },
      ALL,
    );
    const deps = g.links.filter((l) => l.relation === 'depends_on');
    expect(deps.map((l) => l.target)).toEqual(['svc:b', 'drv:tcpip', 'dep:missing']);
    expect(g.nodes.find((n) => n.id === 'dep:missing')?.kind).toBe('declared');
    expect(g.links.every((l) => l.evidence.length > 0)).toBe(true);
  });

  it('never links things by similar names', () => {
    // "AudioSrv" and "Audiosrv Helper" share a name but no recorded relation.
    const g = buildGraph(
      { services: [svc('AudioSrv'), svc('AudiosrvHelper')], apps: [], kernelDrivers: [drv('audio', null)] },
      ALL,
    );
    expect(g.links).toEqual([]);
    expect(g.nodes).toEqual([]);
  });

  it('respects layers and counts degree', () => {
    const input = { services: [svc('A', ['B']), svc('B')], kernelDrivers: [drv('x', 'Contoso')] };
    expect(buildGraph(input, { ...ALL, services: false }).links.map((l) => l.relation)).toEqual(['made_by']);
    const g = buildGraph(input, ALL);
    expect(g.nodes.find((n) => n.id === 'svc:b')?.degree).toBe(1);
    expect(relationsOf(g, 'svc:b')).toEqual([expect.objectContaining({ direction: 'in' })]);
  });

  it('adds known-issue matches only from findings', () => {
    const compat = {
      findings: [
        {
          rule_id: 'r1',
          title: 'Known issue',
          target: 'kernel_drivers',
          item: { name: 'x' },
          reference: 'https://example.invalid/r1',
        },
      ],
    } as unknown as CompatibilityReport;
    const g = buildGraph({ kernelDrivers: [drv('x', null)], compatibility: compat }, ALL);
    expect(g.links).toEqual([
      { source: 'drv:x', target: 'rule:r1', relation: 'matches_rule', evidence: 'Rule r1, https://example.invalid/r1' },
    ]);
  });
});
