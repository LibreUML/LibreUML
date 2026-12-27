/** A lane that stands for a class or an actor is titled after it, on both surfaces. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { undoManager } from '../../core/undo/instance';
import type { ModelOperations } from '../modelOps';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-lanes-file';

const load = (nodes: Record<string, unknown>) => useVFSStore.getState().loadProject({
  id: 'proj-lanes', projectName: 'Test', version: '1.0.0', domainModelId: 'lanes-model', nodes, createdAt: 1, updatedAt: 1,
} as never);

const SURFACES: Array<{ name: string; scope: string; reset: () => void; model: () => SemanticModel; ops: () => ModelOperations }> = [
  {
    name: 'project model',
    scope: 'global',
    reset: () => {
      load({});
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('lanes-model');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState(),
  },
  {
    name: 'standalone file',
    scope: FILE_ID,
    reset: () => {
      load({
        [FILE_ID]: {
          id: FILE_ID, name: 'Loose.luml', type: 'FILE', parentId: null, diagramType: 'ACTIVITY_DIAGRAM',
          extension: '.luml', isExternal: false, standalone: true,
          content: { diagramId: FILE_ID, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
        },
      });
      ensureLocalModel(FILE_ID);
    },
    model: () => getLocalModel(FILE_ID) as SemanticModel,
    ops: () => standaloneModelOps(FILE_ID),
  },
];

describe.each(SURFACES)('lane titles — $name', ({ scope, reset, model, ops }) => {
  beforeEach(reset);

  const newClass = (name: string) => ops().createClass({ name, attributeIds: [], operationIds: [] });
  const newLane = (name: string) => ops().createActivityPartition({ name, activityId: 'a', index: 0 });
  const title = (id: string) => model().activityPartitions![id].name;

  it('takes the name of the responsible one, and follows its rename in one undo step', () => {
    const person = newClass('Persona');
    const lane = newLane('Lane 1');
    ops().updateActivityPartition(lane, { representsId: person });
    expect(title(lane)).toBe('Persona');

    ops().updateClass(person, { name: 'Cliente' });
    expect(title(lane)).toBe('Cliente');

    undoManager.undo(scope);
    expect(title(lane)).toBe('Persona');
    expect(model().classes[person].name).toBe('Persona');
  });

  it('follows an actor, and changes title when the responsible one changes', () => {
    const actor = ops().createActor({ name: 'Cajero' });
    const person = newClass('Persona');
    const lane = newLane('Lane 1');
    ops().updateActivityPartition(lane, { representsId: actor });
    ops().updateActor(actor, { name: 'Vendedor' });
    expect(title(lane)).toBe('Vendedor');
    ops().updateActivityPartition(lane, { representsId: person });
    expect(title(lane)).toBe('Persona');
  });

  it('keeps a title somebody wrote', () => {
    const person = newClass('Persona');
    const lane = newLane('Atención');
    ops().updateActivityPartition(lane, { representsId: person });
    ops().updateClass(person, { name: 'Cliente' });
    expect(title(lane)).toBe('Atención');
  });

  it('can be titled by hand after being linked', () => {
    const person = newClass('Persona');
    const lane = newLane('Lane 1');
    ops().updateActivityPartition(lane, { representsId: person });
    ops().updateActivityPartition(lane, { name: 'Lane 9' });
    expect(title(lane)).toBe('Lane 9');
  });
});
