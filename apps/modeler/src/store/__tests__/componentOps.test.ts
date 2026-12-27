/** Component diagrams on both store surfaces: the project model and a file's own. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { componentLineRefusal, interfaceLine } from '../componentModelOps';
import { componentDiagramValidator } from '../../core/validation/component-diagram.validator';
import { undoManager } from '../../core/undo/instance';
import type { ModelOperations } from '../modelOps';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import type { DomainNode } from '../../core/domain/models/nodes';

const FILE_ID = 'standalone-component-file';

function freshStandaloneFile() {
  useVFSStore.getState().loadProject({
    id: 'proj-component', projectName: 'Test', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Shop.luml', type: 'FILE', parentId: null, diagramType: 'COMPONENT_DIAGRAM',
        extension: '.luml', isExternal: false, standalone: true,
        content: { diagramId: FILE_ID, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
      } as never,
    },
    createdAt: 1, updatedAt: 1,
  } as never);
  ensureLocalModel(FILE_ID);
}

const SURFACES: Array<{ name: string; scope: string; reset: () => void; model: () => SemanticModel; ops: () => ModelOperations }> = [
  {
    name: 'project model',
    scope: 'global',
    reset: () => {
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('test-component-model');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState(),
  },
  { name: 'standalone file', scope: FILE_ID, reset: freshStandaloneFile, model: () => getLocalModel(FILE_ID) as SemanticModel, ops: () => standaloneModelOps(FILE_ID) },
];

describe.each(SURFACES)('component operations — $name', ({ scope, reset, model, ops }) => {
  beforeEach(reset);

  const component = (name: string) => ops().createComponent({ name });
  const contract = (name: string) => ops().createInterface({ name, operationIds: [] });
  const holder = (id: string) => model().components![id].parentComponentId;

  it('puts a component inside another and takes it out, one undo step each', () => {
    const shop = component('Shop');
    const orders = component('Orders');
    ops().setComponentParent(orders, shop);
    expect(holder(orders)).toBe(shop);
    undoManager.undo(scope);
    expect(holder(orders)).toBeUndefined();
  });

  it('refuses to close a circle of parts', () => {
    const shop = component('Shop');
    const orders = component('Orders');
    ops().setComponentParent(orders, shop);
    ops().setComponentParent(shop, orders);
    ops().setComponentParent(shop, shop);
    expect(holder(shop)).toBeUndefined();
  });

  it('deleting a component takes its parts and their lines, and leaves the interface', () => {
    const shop = component('Shop');
    const orders = component('Orders');
    ops().setComponentParent(orders, shop);
    const payments = contract('Payments');
    ops().createRelation({ kind: 'USAGE', sourceId: orders, targetId: payments });
    ops().deleteDeploymentElement(shop);
    expect(Object.keys(model().components!)).toEqual([]);
    expect(Object.keys(model().relations)).toEqual([]);
    expect(model().interfaces[payments]).toBeTruthy();
    undoManager.undo(scope);
    expect(holder(orders)).toBe(shop);
    expect(Object.keys(model().relations)).toHaveLength(1);
  });

  it('a line with an interface leaves the component, from whichever end it was drawn', () => {
    const orders = component('Orders');
    const payments = contract('Payments');
    const provides = { sourceId: orders, targetId: payments, kind: 'REALIZATION' };
    expect(interfaceLine(model(), orders, payments, 'ASSOCIATION')).toEqual(provides);
    expect(interfaceLine(model(), payments, orders, undefined)).toEqual(provides);
    expect(interfaceLine(model(), payments, orders, 'USAGE')).toEqual({ ...provides, kind: 'USAGE' });
    expect(interfaceLine(model(), orders, component('Stock'), 'USAGE')).toBeUndefined();
    expect(componentLineRefusal(model(), orders, payments)).toBeUndefined();
    expect(componentLineRefusal(model(), payments, orders)).toBe('fromComponent');
  });

  it('warns of an interface that is required and provided by nobody', () => {
    const orders = component('Orders');
    const billing = component('Billing');
    const payments = contract('Payments');
    ops().createRelation({ kind: 'USAGE', sourceId: orders, targetId: payments });
    const warnings = () => componentDiagramValidator.validateAssembly([payments], model()).warnings ?? [];
    expect(warnings()).toHaveLength(1);
    ops().createRelation({ kind: 'REALIZATION', sourceId: billing, targetId: payments });
    expect(warnings()).toHaveLength(0);
  });
});

describe('component connection rules', () => {
  const node = (type: string, id: string) => ({ id, type, name: id }) as unknown as DomainNode;
  const check = (from: string, to: string, kind: string) =>
    componentDiagramValidator.validateConnection(node(from, 'a'), node(to, 'b'), kind).isValid;

  it('lets a component provide, require and depend, and nothing run the other way', () => {
    expect(check('COMPONENT', 'INTERFACE', 'REALIZATION')).toBe(true);
    expect(check('COMPONENT', 'INTERFACE', 'USAGE')).toBe(true);
    expect(check('COMPONENT', 'COMPONENT', 'DEPENDENCY')).toBe(true);
    expect(check('COMPONENT', 'COMPONENT', 'USAGE')).toBe(false);
    expect(check('INTERFACE', 'COMPONENT', 'REALIZATION')).toBe(false);
    expect(check('INTERFACE', 'INTERFACE', 'DEPENDENCY')).toBe(false);
  });
});
