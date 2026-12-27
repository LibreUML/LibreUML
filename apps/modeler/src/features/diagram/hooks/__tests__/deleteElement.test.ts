/**
 * Deleting an element leaves no link to it anywhere, whichever model holds it,
 * and one undo brings the element, its links and its drawings back.
 */
import { describe, expect, it } from 'vitest';
import { deleteElement } from '../../actions/deleteElement';
import { removeElement, unlinkRemoved } from '../../../../store/modelOps/removeElement';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { undoManager } from '../../../../core/undo/instance';
import type { SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

/** One of everything that can point at a class, an interface, an actor, a use case or an operation. */
const linked = () =>
  ({
    id: 'm', name: 'M', version: '1', createdAt: 1, updatedAt: 1,
    packages: { P: { id: 'P', name: 'pay' } },
    classes: { C: { id: 'C', kind: 'CLASS', name: 'Customer', attributeIds: ['at'], operationIds: ['op'], packageName: 'pay' } },
    interfaces: { I: { id: 'I', kind: 'INTERFACE', name: 'Payable', operationIds: ['iop'] } },
    enums: {}, dataTypes: {},
    attributes: { at: { id: 'at', name: 'email' } },
    operations: { op: { id: 'op', name: 'pay', parameters: [] }, iop: { id: 'iop', name: 'charge', parameters: [] } },
    actors: { A: { id: 'A', kind: 'ACTOR', name: 'Buyer' } },
    useCases: { U: { id: 'U', kind: 'USECASE', name: 'Buy' } },
    relations: { r: { id: 'r', kind: 'ASSOCIATION', sourceId: 'C', targetId: 'I' } },
    archElements: { sys: { id: 'sys', name: 'Shop', traces: ['C', 'U'] } },
    activities: { act: { id: 'act', name: 'x', realizesUseCaseId: 'U', contextClassifierId: 'C' } },
    activityNodes: {
      obj: { id: 'obj', activityId: 'act', classifierId: 'I', name: 'obj' },
      call: { id: 'call', activityId: 'act', callsOperationId: 'op', name: 'call' },
    },
    activityPartitions: { lane: { id: 'lane', activityId: 'act', representsId: 'A', name: 'lane' } },
    stateMachines: { sm: { id: 'sm', name: 'sm', contextClassifierId: 'C' } },
    lifelines: {
      lc: { id: 'lc', kind: 'LIFELINE', name: 'old name', participantKind: 'CLASS', represents: 'C' },
      li: { id: 'li', kind: 'LIFELINE', name: 'Payable', participantKind: 'INTERFACE', represents: 'I' },
      la: { id: 'la', kind: 'LIFELINE', name: 'Buyer', participantKind: 'ACTOR', represents: 'A' },
    },
    messages: {
      pay: { id: 'pay', name: 'pay', operationId: 'op' },
      charge: { id: 'charge', name: 'charge', operationId: 'iop' },
    },
    components: { comp: { id: 'comp', name: 'c', providedInterfaces: ['I'], requiredInterfaces: [] } },
  }) as unknown as SemanticModel;

const REFERENCES = ['represents', 'representsId', 'classifierId', 'callsOperationId', 'operationId',
  'realizesUseCaseId', 'contextClassifierId', 'sourceId', 'targetId'];
const LISTS = ['traces', 'providedInterfaces'];

/** Every id any element still points at. */
function pointedAt(model: SemanticModel): Set<string> {
  const found = new Set<string>();
  for (const collection of Object.values(model as unknown as Record<string, unknown>)) {
    if (!collection || typeof collection !== 'object') continue;
    for (const element of Object.values(collection as Record<string, Record<string, unknown>>)) {
      if (!element || typeof element !== 'object') continue;
      for (const key of REFERENCES) if (typeof element[key] === 'string') found.add(element[key] as string);
      for (const key of LISTS) for (const id of (element[key] as string[] | undefined) ?? []) found.add(id);
    }
  }
  return found;
}

describe('removeElement', () => {
  it('leaves nothing inside a package that is gone', () => {
    const model = linked();
    removeElement(model, 'P');
    expect(model.packages).toEqual({});
    expect(model.classes.C).toMatchObject({ name: 'Customer' });
    expect(model.classes.C.packageName).toBeUndefined();
  });

  it.each([
    ['C', ['C', 'op', 'at']],
    ['I', ['I', 'iop']],
    ['A', ['A']],
    ['U', ['U']],
  ])('leaves nothing pointing at %s', (id, gone) => {
    const model = linked();
    expect(pointedAt(model).has(id)).toBe(true);
    removeElement(model, id);
    expect(gone.filter((g) => pointedAt(model).has(g))).toEqual([]);
  });

  it('takes a class with its members and keeps the lifeline under the name it was showing', () => {
    const model = linked();
    removeElement(model, 'C');
    expect([model.classes.C, model.attributes.at, model.operations.op]).toEqual([undefined, undefined, undefined]);
    expect(model.lifelines!.lc).toMatchObject({ name: 'Customer', participantKind: 'CLASS' });
    expect(model.operations.iop).toBeDefined();
  });

  it('unlinks the calls to an operation that stops existing', () => {
    const model = linked();
    unlinkRemoved(model, new Set(['op']));
    expect(model.messages!.pay.operationId).toBeUndefined();
    expect(model.activityNodes.call.callsOperationId).toBeUndefined();
    expect(model.messages!.charge.operationId).toBe('iop');
  });
});

const drawing = (id: string, elementIds: string[], standalone = false, localModel?: SemanticModel) => ({
  id, type: 'FILE' as const, name: id, parentId: null, extension: '.luml' as const, diagramType: 'CLASS_DIAGRAM' as const,
  isExternal: false, standalone, createdAt: 1, updatedAt: 1, ...(localModel ? { localModel } : {}),
  content: {
    diagramId: id,
    nodes: elementIds.map((elementId) => ({ id: `${id}-${elementId}`, elementId, x: 0, y: 0 })),
    edges: [{ id: `${id}-edge`, relationId: 'r' }],
  },
});

const load = (files: ReturnType<typeof drawing>[]) => {
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', createdAt: 1, updatedAt: 1,
    nodes: Object.fromEntries(files.map((f) => [f.id, f])),
  });
  // Loading a project brings its own model, so ours goes in afterwards.
  useModelStore.setState({ model: linked() });
  undoManager.clear();
};

const drawn = (fileId: string) => {
  const content = (useVFSStore.getState().project!.nodes[fileId] as VFSFile).content as {
    nodes: { elementId: string }[]; edges: unknown[];
  };
  return [content.nodes.map((n) => n.elementId), content.edges.length];
};

describe('deleteElement', () => {
  it('takes it out of the project model and every diagram, and one undo returns all of it', () => {
    load([drawing('one', ['C', 'I']), drawing('two', ['C'])]);
    expect(deleteElement('C')).toBe('Customer');
    expect(useModelStore.getState().model!.classes.C).toBeUndefined();
    expect([drawn('one'), drawn('two')]).toEqual([[['I'], 0], [[], 0]]);

    undoManager.undo('two');
    const model = useModelStore.getState().model!;
    expect(model.classes.C.name).toBe('Customer');
    expect(model.lifelines!.lc.represents).toBe('C');
    expect(model.messages!.pay.operationId).toBe('op');
    expect([drawn('one'), drawn('two')]).toEqual([[['C', 'I'], 1], [['C'], 1]]);
    expect(undoManager.canUndo('two')).toBe(false);
  });

  it("does the same inside a standalone file, without touching the project's model", () => {
    load([drawing('solo', ['C', 'I'], true, linked())]);
    deleteElement('C', 'solo');
    const local = () => (useVFSStore.getState().project!.nodes.solo as VFSFile).localModel!;
    expect(local().classes.C).toBeUndefined();
    expect(local().stateMachines!.sm.contextClassifierId).toBeUndefined();
    expect(drawn('solo')).toEqual([['I'], 0]);
    expect(useModelStore.getState().model!.classes.C).toBeDefined();

    undoManager.undo('solo');
    expect(local().classes.C).toBeDefined();
    expect(drawn('solo')).toEqual([['C', 'I'], 1]);
  });

  it('is what the store operations do too, so a member edit unlinks its callers', () => {
    load([drawing('solo', [], true, linked())]);
    standaloneModelOps('solo').setElementMembers('C', [], []);
    const local = (useVFSStore.getState().project!.nodes.solo as VFSFile).localModel!;
    expect(local.messages!.pay.operationId).toBeUndefined();
  });

  it('deletes an element that has no name of its own', () => {
    load([drawing('one', ['bare'])]);
    useModelStore.setState({
      model: { ...linked(), erSpecializations: { bare: { id: 'bare', name: '' } } } as unknown as SemanticModel,
    });
    expect(deleteElement('bare')).toBe('');
    expect(useModelStore.getState().model!.erSpecializations!.bare).toBeUndefined();
    expect(drawn('one')).toEqual([[], 1]);
  });

  it('says so when there is nothing to delete', () => {
    load([drawing('one', ['C'])]);
    expect(deleteElement('nobody')).toBeNull();
    expect(undoManager.canUndo('one')).toBe(false);
  });
});
