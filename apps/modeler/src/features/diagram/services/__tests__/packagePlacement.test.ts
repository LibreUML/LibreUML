import { beforeEach, describe, expect, it } from 'vitest';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { placePackage, placePackageHierarchy } from '../packagePlacement';

const FILE = 'f1';

const view = () =>
  (useVFSStore.getState().project!.nodes[FILE] as VFSFile).content as DiagramView;

/** shop { Order } and shop.sales { Invoice }, with a relation between the two. */
function seed(standalone: boolean) {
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
  const ops = standalone ? standaloneModelOps(FILE) : useModelStore.getState();
  const order = ops.createClass({ name: 'Order', packageName: 'shop', attributeIds: [], operationIds: [] });
  const invoice = ops.createClass({ name: 'Invoice', packageName: 'shop.sales', attributeIds: [], operationIds: [] });
  ops.createRelation({ kind: 'DEPENDENCY', sourceId: order, targetId: invoice });
  undoManager.clear();
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  const packageId = (name: string) => Object.values(model().packages).find((p) => p.name === name)?.id;
  const nodeOf = (elementId: string | undefined) => view().nodes.find((n) => n.elementId === elementId)!;
  return { order, invoice, model, packageId, nodeOf };
}

describe.each([
  ['project', false],
  ['standalone file', true],
])('placing a package on a %s', (_name, standalone) => {
  const scope = standalone ? FILE : 'global';
  const at = { x: 100, y: 50 };

  beforeEach(() => undoManager.clear());

  it('creates the package and draws it, on its own', () => {
    const { packageId, nodeOf, model } = seed(standalone);
    placePackage({ activeTabId: FILE, packageFullPath: 'shop', position: at, isStandaloneFile: standalone });

    expect(nodeOf(packageId('shop'))).toMatchObject({ x: 100, y: 50, parentPackageId: null });
    expect(view().nodes).toHaveLength(1);
    expect(model().packageNames).not.toContain('shop');
    expect(undoManager.getUndoStack(scope)).toHaveLength(1);
  });

  it('draws a package that already exists without creating it again', () => {
    const { model } = seed(standalone);
    const input = { activeTabId: FILE, packageFullPath: 'shop', position: at, isStandaloneFile: standalone };
    placePackage(input);
    useVFSStore.getState().updateFileContent(FILE, { diagramId: FILE, nodes: [], edges: [] } as never);
    placePackage(input);

    expect(Object.keys(model().packages)).toHaveLength(1);
    expect(view().nodes).toHaveLength(1);
  });

  it('nests the classes and sub-packages inside, with their relations', () => {
    const { order, invoice, packageId, nodeOf } = seed(standalone);
    placePackageHierarchy({ activeTabId: FILE, parentPath: 'shop', position: at, isStandaloneFile: standalone });

    const shop = nodeOf(packageId('shop'));
    const sales = nodeOf(packageId('shop.sales'));
    expect(sales.parentPackageId).toBe(shop.id);
    expect(nodeOf(order).parentPackageId).toBe(shop.id);
    expect(nodeOf(invoice).parentPackageId).toBe(sales.id);
    expect(view().edges).toHaveLength(1);
    // The sub-package sits below the parent's own classes.
    expect(sales.y).toBeGreaterThan(nodeOf(order).y);
  });

  it('places the hierarchy as one undo step', () => {
    const { model } = seed(standalone);
    placePackageHierarchy({ activeTabId: FILE, parentPath: 'shop', position: at, isStandaloneFile: standalone });
    expect(undoManager.getUndoStack(scope)).toHaveLength(1);

    undoManager.undo(scope);
    expect(view().nodes).toEqual([]);
    expect(Object.keys(model().packages)).toEqual([]);
  });
});
