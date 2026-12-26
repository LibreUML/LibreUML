/** State machines on both store surfaces: the project model and a file's own. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { canTransition, getOrCreateStateMachineId, transitionRefusal } from '../stateMachineModelOps';
import { undoManager } from '../../core/undo/instance';
import type { ModelOperations } from '../modelOps';
import type { SemanticModel, StateVertexKind } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-state-file';

function freshStandaloneFile() {
  useVFSStore.getState().loadProject({
    id: 'proj-state', projectName: 'Test', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Order.luml', type: 'FILE', parentId: null, diagramType: 'STATE_MACHINE_DIAGRAM',
        extension: '.luml', isExternal: false, standalone: true,
        content: { diagramId: FILE_ID, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
      } as never,
    },
    createdAt: 1, updatedAt: 1,
  } as never);
  ensureLocalModel(FILE_ID);
}

const SURFACES: Array<{ name: string; reset: () => void; model: () => SemanticModel; ops: () => ModelOperations }> = [
  {
    name: 'project model',
    reset: () => {
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('test-state-model');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState(),
  },
  { name: 'standalone file', reset: freshStandaloneFile, model: () => getLocalModel(FILE_ID) as SemanticModel, ops: () => standaloneModelOps(FILE_ID) },
];

describe.each(SURFACES)('state machine operations — $name', ({ reset, model, ops }) => {
  beforeEach(reset);

  const machine = () => ops().createStateMachine({ name: 'Order' });
  const vertex = (stateMachineId: string, vertexType: StateVertexKind, name = '', parentStateId?: string) =>
    ops().createStateVertex({ stateMachineId, vertexType, name, ...(parentStateId ? { parentStateId } : {}) });
  const transition = (sourceId: string, targetId: string) =>
    ops().createRelation({ kind: 'TRANSITION', sourceId, targetId });
  const vertices = () => Object.keys(model().stateVertices ?? {});
  const transitions = () => Object.keys(model().relations);

  it('keeps a state with its behaviours and drops the emptied ones', () => {
    const id = vertex(machine(), 'STATE', 'Open');
    ops().updateStateVertex(id, { entry: 'lock()', exit: 'free()' });
    ops().updateStateVertex(id, { exit: '  ' });
    expect(model().stateVertices![id]).toMatchObject({ name: 'Open', entry: 'lock()' });
    expect(model().stateVertices![id]).not.toHaveProperty('exit');
  });

  it('deleting a composite state takes what is inside and their transitions, and nothing else', () => {
    const m = machine();
    const outer = vertex(m, 'STATE', 'Active');
    const inner = vertex(m, 'STATE', 'Paying', outer);
    const deeper = vertex(m, 'STATE', 'Card', inner);
    const other = vertex(m, 'STATE', 'Closed');
    const last = vertex(m, 'FINAL');
    transition(deeper, other);
    transition(other, outer);
    const kept = transition(other, last);

    ops().deleteStateVertex(outer);

    expect(vertices().sort()).toEqual([other, last].sort());
    expect(transitions()).toEqual([kept]);
  });

  it('deleting a machine takes its vertices and transitions', () => {
    const m = machine();
    transition(vertex(m, 'INITIAL'), vertex(m, 'STATE', 'Open'));
    const elsewhere = vertex(machine(), 'STATE', 'Other');

    ops().deleteStateMachine(m);

    expect(vertices()).toEqual([elsewhere]);
    expect(transitions()).toEqual([]);
  });

  it('nests a vertex only in a state of its machine that is not inside it', () => {
    const m = machine();
    const outer = vertex(m, 'STATE', 'A');
    const inner = vertex(m, 'STATE', 'B');
    const choice = vertex(m, 'CHOICE');
    const foreign = vertex(machine(), 'STATE', 'C');
    const parent = (id: string) => model().stateVertices![id].parentStateId;

    ops().setStateParent(inner, outer);
    expect(parent(inner)).toBe(outer);
    ops().setStateParent(outer, inner);
    ops().setStateParent(outer, outer);
    ops().setStateParent(outer, choice);
    ops().setStateParent(outer, foreign);
    expect(parent(outer)).toBeUndefined();
    ops().setStateParent(inner, undefined);
    expect(model().stateVertices![inner]).not.toHaveProperty('parentStateId');
  });

  it('a deleted class stops being what the machine is the life cycle of', () => {
    const order = ops().createClass({ name: 'Order', attributeIds: [], operationIds: [] });
    const m = machine();
    ops().updateStateMachine(m, { contextClassifierId: order });

    ops().deleteClass(order);

    expect(model().stateMachines![m].contextClassifierId).toBeUndefined();
  });

  it('adds a diagram to the machine it already draws', () => {
    const m = machine();
    const open = vertex(m, 'STATE', 'Open');
    const draft = structuredClone(model());
    expect(getOrCreateStateMachineId(draft, [{ elementId: open }], 'x')).toBe(m);
    const fresh = getOrCreateStateMachineId(draft, [], 'x');
    expect(fresh).not.toBe(m);
    expect(draft.stateMachines![fresh].name).toBe('x');
  });
});

describe('undo of a standalone state machine', () => {
  beforeEach(freshStandaloneFile);

  it('brings back a deleted state with its transitions in one step', () => {
    const ops = standaloneModelOps(FILE_ID);
    const m = ops.createStateMachine({ name: 'Order' });
    const a = ops.createStateVertex({ stateMachineId: m, vertexType: 'STATE', name: 'A' });
    const b = ops.createStateVertex({ stateMachineId: m, vertexType: 'STATE', name: 'B' });
    ops.createRelation({ kind: 'TRANSITION', sourceId: a, targetId: b });
    const before = structuredClone(getLocalModel(FILE_ID)!);

    ops.deleteStateVertex(a);
    undoManager.undo(FILE_ID);

    const after = getLocalModel(FILE_ID)!;
    expect(after.stateVertices).toEqual(before.stateVertices);
    expect(after.relations).toEqual(before.relations);
  });
});

describe('which transitions mean anything', () => {
  it('none leaves a final or terminate, none enters an initial', () => {
    expect(canTransition('STATE', 'STATE')).toBe(true);
    expect(canTransition('INITIAL', 'STATE')).toBe(true);
    expect(canTransition('STATE', 'FINAL')).toBe(true);
    expect(canTransition('FINAL', 'STATE')).toBe(false);
    expect(canTransition('TERMINATE', 'STATE')).toBe(false);
    expect(canTransition('STATE', 'INITIAL')).toBe(false);
  });

  it('says why, and that a note or a class is no end of one', () => {
    const model = { stateVertices: {
      s: { vertexType: 'STATE' }, i: { vertexType: 'INITIAL' }, f: { vertexType: 'FINAL' },
    } } as unknown as SemanticModel;
    expect(transitionRefusal(model, 's', 's')).toBeNull();
    expect(transitionRefusal(model, 's', 'i')).toBe('entersStart');
    expect(transitionRefusal(model, 'f', 's')).toBe('leavesEnd');
    expect(transitionRefusal(model, 's', 'a-note')).toBe('notATransition');
  });
});
