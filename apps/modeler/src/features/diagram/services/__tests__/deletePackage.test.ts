import { beforeEach, describe, expect, it } from 'vitest';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { packageAt } from '../../../../core/domain/vfs/packages';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { deletePackage } from '../deletePackage';

const FILE = 'f1';

function project(standalone: boolean) {
  return {
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
    nodes: {
      [FILE]: {
        id: FILE, name: 'd.luml', type: 'FILE', parentId: null, diagramType: 'CLASS_DIAGRAM',
        extension: '.luml', isExternal: false, standalone,
        content: { diagramId: FILE, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
      },
    },
    createdAt: 1, updatedAt: 1,
  } as never;
}

const view = () =>
  (useVFSStore.getState().project!.nodes[FILE] as VFSFile).content as DiagramView;

/** A package "shop" with one class in it and one outside, related to each other. */
function seed(standalone: boolean) {
  useModelStore.getState().initModel('dm');
  useVFSStore.getState().loadProject(project(standalone));
  if (standalone) ensureLocalModel(FILE);
  const ops = standalone ? standaloneModelOps(FILE) : useModelStore.getState();
  const inside = ops.createClass({ name: 'Order', packageName: 'shop.sales', attributeIds: [], operationIds: [] });
  const outside = ops.createClass({ name: 'User', attributeIds: [], operationIds: [] });
  const relation = ops.createRelation({ kind: 'ASSOCIATION', sourceId: inside, targetId: outside });
  useVFSStore.getState().updateFileContent(FILE, {
    diagramId: FILE,
    nodes: [
      { id: 'v-pkg', elementId: packageAt(standalone ? getLocalModel(FILE) : useModelStore.getState().model, 'shop')!.id, x: 100, y: 50 },
      { id: 'v-in', elementId: inside, x: 10, y: 20, parentPackageId: 'v-pkg' },
      { id: 'v-out', elementId: outside, x: 0, y: 0 },
    ],
    edges: [{ id: 'e1', relationId: relation, sourceId: 'v-in', targetId: 'v-out' }],
  } as never);
  undoManager.clear();
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  return { inside, outside, relation, model };
}

const run = (standalone: boolean, deleteClasses: boolean) =>
  deletePackage({
    fileId: FILE,
    packageId: packageAt(standalone ? getLocalModel(FILE) : useModelStore.getState().model, 'shop')!.id,
    deleteClasses,
  });

describe.each([
  ['project', false],
  ['standalone file', true],
])('deletePackage on a %s', (_name, standalone) => {
  const scope = standalone ? FILE : 'global';

  beforeEach(() => undoManager.clear());

  it('keeps the classes, without a package, when asked to', () => {
    const { inside, relation, model } = seed(standalone);
    expect(run(standalone, false)).toBe(true);

    expect(model().classes[inside]).toBeDefined();
    expect(model().classes[inside].packageName).toBeUndefined();
    expect(model().packages).toEqual({});
    expect(model().relations[relation]).toBeDefined();
    expect(view().nodes.map((n) => n.id)).toEqual(['v-in', 'v-out']);
    // It stays where it was on the canvas.
    expect(view().nodes[0]).toMatchObject({ parentPackageId: null, x: 110, y: 70 });
    expect(view().edges).toHaveLength(1);
  });

  it('takes the classes, their relations and their lines with it', () => {
    const { inside, outside, relation, model } = seed(standalone);
    run(standalone, true);

    expect(model().classes[inside]).toBeUndefined();
    expect(model().classes[outside]).toBeDefined();
    expect(model().relations[relation]).toBeUndefined();
    expect(view().nodes.map((n) => n.id)).toEqual(['v-out']);
    expect(view().edges).toEqual([]);
  });

  it('is one undo step', () => {
    const { inside, relation, model } = seed(standalone);
    run(standalone, true);
    expect(undoManager.getUndoStack(scope)).toHaveLength(1);

    undoManager.undo(scope);
    expect(model().classes[inside].packageName).toBe('shop.sales');
    expect(model().relations[relation]).toBeDefined();
    expect(view().nodes).toHaveLength(3);
    expect(view().edges).toHaveLength(1);
  });
});
