import { describe, expect, it } from 'vitest';
import { buildGraph, kindAnchor, relationsOf, searchNodes, shortestPath, type GraphLayers } from './knowledgeGraph';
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

describe('searchNodes', () => {
  const g = buildGraph({ services: [svc('Netman', ['RpcSs']), svc('RpcSs'), svc('NetSetupSvc', ['RpcSs'])] }, ALL);
  it('ranks names that start with the query first, then by links', () => {
    expect(searchNodes(g, 'rpc').map((n) => n.id)).toEqual(['svc:rpcss']);
    expect(searchNodes(g, 'net').map((n) => n.id)).toEqual(['svc:netman', 'svc:netsetupsvc']);
    expect(searchNodes(g, '   ')).toEqual([]);
  });
});

describe('shortestPath', () => {
  const g = buildGraph(
    {
      services: [svc('A', ['B']), svc('B', ['C']), svc('C'), svc('D', ['C']), svc('E', ['F']), svc('F')],
    },
    ALL,
  );
  it('follows recorded relations in either direction, with evidence on every step', () => {
    const path = shortestPath(g, 'svc:a', 'svc:d');
    expect(path?.map((s) => [s.link.source, s.link.target, s.forward])).toEqual([
      ['svc:a', 'svc:b', true],
      ['svc:b', 'svc:c', true],
      ['svc:d', 'svc:c', false],
    ]);
    expect(path?.every((s) => s.link.evidence.length > 0)).toBe(true);
  });
  it('returns null when nothing recorded connects them', () => {
    expect(shortestPath(g, 'svc:a', 'svc:e')).toBeNull();
    expect(shortestPath(g, 'svc:a', 'svc:a')).toEqual([]);
  });
});

describe('kindAnchor', () => {
  it('gives every kind its own fixed place', () => {
    const service = kindAnchor('service');
    expect(kindAnchor('service')).toEqual(service);
    expect(kindAnchor('rule')).not.toEqual(service);
  });
});
