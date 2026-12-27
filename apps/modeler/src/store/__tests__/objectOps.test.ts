/** Object diagrams on both store surfaces: the project model and a file's own. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { instanceName, linkIsBacked, slotAttributes } from '../objectModelOps';
import { objectDiagramValidator } from '../../core/validation/object-diagram.validator';
import { undoManager } from '../../core/undo/instance';
import { deleteElement } from '../../features/diagram/actions/deleteElement';
import type { ModelOperations } from '../modelOps';
import type { IRAttribute, SemanticModel } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-object-file';

function freshStandaloneFile() {
  useVFSStore.getState().loadProject({
    id: 'proj-object', projectName: 'Test', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Shop.luml', type: 'FILE', parentId: null, diagramType: 'OBJECT_DIAGRAM',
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
      // Deleting also takes the element off the drawings, so it needs a project.
      useVFSStore.getState().loadProject({
        id: 'proj-object', projectName: 'Test', version: '1.0.0', domainModelId: 'test-object-model',
        nodes: {}, createdAt: 1, updatedAt: 1,
      } as never);
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('test-object-model');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState(),
  },
  { name: 'standalone file', scope: FILE_ID, reset: freshStandaloneFile, model: () => getLocalModel(FILE_ID) as SemanticModel, ops: () => standaloneModelOps(FILE_ID) },
];

const attribute = (id: string, name: string): IRAttribute => ({ id, kind: 'ATTRIBUTE', name, type: 'String', visibility: 'private' });

describe.each(SURFACES)('object operations — $name', ({ scope, reset, model, ops }) => {
  beforeEach(reset);

  const newClass = (name: string, ...attributes: IRAttribute[]) => {
    const id = ops().createClass({ name, attributeIds: [], operationIds: [] });
    ops().setElementMembers(id, attributes, []);
    return id;
  };
  const object = (name: string, classifierId?: string) => ops().createObject({ name, classifierId });
  const slots = (id: string) => model().objectInstances![id].slots;
  const remove = (id: string) => deleteElement(id, scope === 'global' ? undefined : scope);

  it('has a slot for each attribute of its class and of what it inherits', () => {
    const person = newClass('Person', attribute('born', 'born'));
    const customer = newClass('Customer', attribute('mail', 'email'));
    ops().createRelation({ kind: 'GENERALIZATION', sourceId: customer, targetId: person });
    expect(slotAttributes(model(), customer).map((a) => a.name)).toEqual(['born', 'email']);
  });

  it('keeps the values its class has attributes for, in one undo step', () => {
    const customer = newClass('Customer', attribute('mail', 'email'), attribute('tel', 'phone'));
    const ana = object('ana', customer);
    ops().updateObject(ana, { slots: { mail: 'ana@shop.co', tel: '  ', other: 'x' } });
    expect(slots(ana)).toEqual({ mail: 'ana@shop.co' });
    undoManager.undo(scope);
    expect(slots(ana)).toEqual({});
  });

  it('drops the values when it becomes an instance of something else, or of nothing', () => {
    const customer = newClass('Customer', attribute('mail', 'email'));
    const supplier = newClass('Supplier');
    const ana = object('ana', customer);
    ops().updateObject(ana, { slots: { mail: 'ana@shop.co' } });
    ops().updateObject(ana, { classifierId: supplier });
    expect(model().objectInstances![ana].classifierId).toBe(supplier);
    expect(slots(ana)).toEqual({});
    ops().updateObject(ana, { classifierId: null });
    expect(model().objectInstances![ana].classifierId).toBeUndefined();
  });

  it('loses the value of an attribute that is removed from its class', () => {
    const customer = newClass('Customer', attribute('mail', 'email'), attribute('tel', 'phone'));
    const ana = object('ana', customer);
    ops().updateObject(ana, { slots: { mail: 'ana@shop.co', tel: '555' } });
    ops().setElementMembers(customer, [attribute('tel', 'mobile')], []);
    expect(slots(ana)).toEqual({ tel: '555' });
  });

  it('stays, untyped, when its class is deleted, and its links go with it when it is', () => {
    const customer = newClass('Customer', attribute('mail', 'email'));
    const ana = object('ana', customer);
    const shop = object('shop');
    ops().updateObject(ana, { slots: { mail: 'ana@shop.co' } });
    ops().createRelation({ kind: 'ASSOCIATION', sourceId: ana, targetId: shop });
    remove(customer);
    expect(model().objectInstances![ana]).toMatchObject({ name: 'ana' });
    expect(slots(ana)).toEqual({});
    expect(model().objectInstances![ana].classifierId).toBeUndefined();
    remove(ana);
    expect(Object.keys(model().objectInstances!)).toEqual([shop]);
    expect(Object.keys(model().relations)).toEqual([]);
  });

  it('warns of a link that no association of the classes allows', () => {
    const person = newClass('Person');
    const customer = newClass('Customer');
    const order = newClass('Order');
    ops().createRelation({ kind: 'GENERALIZATION', sourceId: customer, targetId: person });
    const ana = object('ana', customer);
    const first = object('first', order);
    ops().createRelation({ kind: 'ASSOCIATION', sourceId: first, targetId: ana });
    const warnings = () => objectDiagramValidator.validateLinks([ana, first], model()).warnings ?? [];
    expect(warnings()).toHaveLength(1);
    // Inherited: a person places orders, so a customer does.
    ops().createRelation({ kind: 'ASSOCIATION', sourceId: person, targetId: order });
    expect(warnings()).toHaveLength(0);
    expect(linkIsBacked(model(), ana, object('loose'))).toBe(true);
  });

  it('names the instances of a class after it', () => {
    const customer = newClass('Customer');
    expect(instanceName(model(), customer)).toBe('customer');
    object('customer', customer);
    expect(instanceName(model(), customer)).toBe('customer2');
  });
});
