import { describe, it, expect } from 'vitest';
import i18n from '../../../i18n/config';
import { deploymentDiagramValidator as validator } from '../deployment-diagram.validator';
import type { SemanticModel } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';

const node = (id: string, type: 'DEPLOYMENT_NODE' | 'ARTIFACT' | 'COMPONENT' | 'NOTE', name = id) =>
  ({ id, type, name }) as unknown as DomainNode;
const text = (key: string, values?: Record<string, unknown>) => {
  expect(i18n.exists(`deployment.validation.${key}`)).toBe(true);
  return i18n.t(`deployment.validation.${key}`, values) as string;
};

describe('deployment rules', () => {
  const server = node('server', 'DEPLOYMENT_NODE');
  const phone = node('phone', 'DEPLOYMENT_NODE');
  const war = node('war', 'ARTIFACT');
  const check = (from: DomainNode, to: DomainNode, kind: string) =>
    validator.validateConnection(from, to, kind).errors ?? [];

  it('lets paths join nodes, artifacts deploy on nodes and anything depend', () => {
    expect(check(server, phone, 'ASSOCIATION')).toEqual([]);
    expect(check(war, server, 'DEPLOYMENT')).toEqual([]);
    expect(check(server, war, 'DEPENDENCY')).toEqual([]);
  });

  it('says why a line cannot be', () => {
    expect(check(server, war, 'DEPLOYMENT')).toEqual([text('deployDirection')]);
    expect(check(server, phone, 'DEPLOYMENT')).toEqual([text('deployDirection')]);
    expect(check(war, server, 'ASSOCIATION')).toEqual([text('pathNeedsNodes')]);
    expect(check(server, server, 'ASSOCIATION')).toEqual([text('selfLine')]);
    expect(check(node('n', 'NOTE'), server, 'DEPENDENCY')).toEqual([text('notDeployment')]);
  });

  it('reads «manifest» from an artifact to a component, and warns about one no artifact manifests', () => {
    const orders = node('orders', 'COMPONENT');
    expect(check(war, orders, 'MANIFESTATION')).toEqual([]);
    expect(check(orders, war, 'MANIFESTATION')).toEqual([text('manifestDirection')]);
    expect(check(orders, server, 'DEPENDENCY')).toEqual([]);
    const model = {
      components: { built: { id: 'built', name: 'a' }, ghost: { id: 'ghost', name: 'b' } },
      relations: { r: { id: 'r', kind: 'MANIFESTATION', sourceId: 'war', targetId: 'built' } },
    } as unknown as SemanticModel;
    expect(validator.validateManifestation(['built', 'ghost'], model).warnings)
      .toEqual([text('unmanifested', { name: 'b' })]);
  });

  it('warns about an artifact that runs nowhere, not about one nested or deployed', () => {
    const model = {
      artifacts: {
        nested: { id: 'nested', name: 'a', parentNodeId: 'server' },
        deployed: { id: 'deployed', name: 'b' },
        loose: { id: 'loose', name: 'c' },
      },
      relations: { r: { id: 'r', kind: 'DEPLOYMENT', sourceId: 'deployed', targetId: 'server' } },
    } as unknown as SemanticModel;
    expect(validator.validateDeployment(['nested', 'deployed', 'loose'], model).warnings)
      .toEqual([text('undeployed', { name: 'c' })]);
  });
});
