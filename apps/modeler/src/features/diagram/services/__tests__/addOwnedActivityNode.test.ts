import { beforeEach, describe, expect, it } from 'vitest';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { addOwnedActivityNode } from '../addOwnedActivityNode';

const FILE = 'f1';
const view = () =>
  (useVFSStore.getState().project!.nodes[FILE] as VFSFile).content as DiagramView;

describe.each([
  ['project', false],
  ['standalone file', true],
])('addOwnedActivityNode on a %s', (_name, standalone) => {
  const scope = standalone ? FILE : 'global';
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);

  beforeEach(() => {
    useModelStore.getState().initModel('dm');
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
      nodes: {
        [FILE]: {
          id: FILE, name: 'd.luml', type: 'FILE', parentId: null, diagramType: 'ACTIVITY_DIAGRAM',
          extension: '.luml', isExternal: false, standalone,
          content: { diagramId: FILE, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
        },
      },
      createdAt: 1, updatedAt: 1,
    } as never);
    if (standalone) ensureLocalModel(FILE);
    undoManager.clear();
  });

  it('adds a pin to the activity of its action, on the diagram, in one step', () => {
    const ops = standalone ? standaloneModelOps(FILE) : useModelStore.getState();
    const activity = ops.createActivity({ name: 'Buy' });
    const action = ops.createActivityNode({ name: 'Pay', activityId: activity, activityType: 'ACTION' });
    useVFSStore.getState().updateFileContent(FILE, {
      diagramId: FILE, nodes: [{ id: 'v-act', elementId: action, x: 100, y: 100 }], edges: [],
    } as never);
    undoManager.clear();

    const pin = addOwnedActivityNode({
      fileId: FILE, isStandalone: standalone, label: 'Add Input Pin', activityType: 'INPUT_PIN',
      owner: { ownerActionId: action }, position: { x: 64, y: 100 }, viewNodes: view().nodes,
    });

    expect(model().activityNodes[pin]).toMatchObject({ activityType: 'INPUT_PIN', activityId: activity, ownerActionId: action });
    expect(view().nodes[1]).toMatchObject({ elementId: pin, x: 64, y: 100 });
    expect(undoManager.getUndoStack(scope).map((e) => e.label)).toEqual(['Add Input Pin']);

    undoManager.undo(scope);
    expect(model().activityNodes[pin]).toBeUndefined();
    expect(view().nodes).toHaveLength(1);
  });
});
