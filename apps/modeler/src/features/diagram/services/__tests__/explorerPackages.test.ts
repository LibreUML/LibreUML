import { beforeEach, describe, expect, it } from 'vitest';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { addPackageToCanvas, moveIntoDrawnPackage, renamePackage } from '../explorerPackages';
import { deletePackage } from '../deletePackage';

const FILE = 'f1';
const view = () =>
  (useVFSStore.getState().project!.nodes[FILE] as VFSFile).content as DiagramView;

describe.each([
  ['project', false],
  ['standalone file', true],
])('explorer packages on a %s', (_name, standalone) => {
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  const ops = () => (standalone ? standaloneModelOps(FILE) : useModelStore.getState());
  const addClass = (name: string, packageName: string) =>
    ops().createClass({ name, packageName, attributeIds: [], operationIds: [] });

  beforeEach(() => {
    useModelStore.getState().initModel('dm');
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
      nodes: {
        [FILE]: {
          id: FILE, name: 'd.luml', type: 'FILE', parentId: null, diagramType: 'PACKAGE_DIAGRAM',
          extension: '.luml', isExternal: false, standalone,
          content: { diagramId: FILE, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
        },
      },
      createdAt: 1, updatedAt: 1,
    } as never);
    if (standalone) ensureLocalModel(FILE);
    undoManager.clear();
  });

  it('renames a package that only exists as a name, with everything under it', () => {
    ops().addPackageName('shop');
    ops().addPackageName('shop.sales');
    const a = addClass('A', 'shop');
    const b = addClass('B', 'shop.sales');
    const c = addClass('C', 'shopping');

    const renamed = renamePackage({
      ops: ops(), model: model(), irPackage: undefined, packagePath: 'shop', newName: 'store',
    });

    expect(renamed).toBe('store');
    expect(model().packageNames).toEqual(expect.arrayContaining(['store', 'store.sales']));
    expect(model().packageNames).not.toContain('shop');
    expect(model().packageNames).not.toContain('shop.sales');
    expect(model().classes[a].packageName).toBe('store');
    expect(model().classes[b].packageName).toBe('store.sales');
    expect(model().classes[c].packageName).toBe('shopping');
  });

  it('puts a package on the diagram, leaving no plain name behind', () => {
    ops().addPackageName('shop');

    addPackageToCanvas({ fileId: FILE, isStandalone: standalone, packagePath: 'shop' });

    const [node] = view().nodes;
    expect(model().packages[node.elementId].name).toBe('shop');
    expect(model().packageNames).not.toContain('shop');
  });

  it('moves an element into a drawn package', () => {
    addPackageToCanvas({ fileId: FILE, isStandalone: standalone, packagePath: 'shop' });
    const id = addClass('A', '');
    const current = view();
    useVFSStore.getState().updateFileContent(FILE, {
      ...current, nodes: [...current.nodes, { id: 'v-a', elementId: id, x: 0, y: 0 }],
    });

    moveIntoDrawnPackage({
      fileId: FILE, isStandalone: standalone, elementId: id, viewNodeId: 'v-a',
      packageViewNodeId: current.nodes[0].id, packagePath: 'shop',
    });

    expect(model().classes[id].packageName).toBe('shop');
    expect(view().nodes[1].parentPackageId).toBe(current.nodes[0].id);
  });

  it('deletes a package that only exists as a name', () => {
    ops().addPackageName('shop');
    const id = addClass('A', 'shop');

    deletePackage({
      fileId: FILE, isStandalone: standalone, localModel: model(), packageName: 'shop', deleteClasses: false,
    });

    expect(model().packageNames).not.toContain('shop');
    expect(model().classes[id].packageName).toBeUndefined();
  });
});
