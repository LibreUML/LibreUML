/** What the explorer does to packages, and what follows from it in every diagram. */
import { beforeEach, describe, expect, it } from 'vitest';
import { packageAt, packagePaths } from '../../../../core/domain/vfs/packages';
import { absolutePosition } from '../../../../core/domain/vfs/packageViews';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile, ViewNode } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { deleteElement } from '../../actions/deleteElement';
import { moveIntoPackage } from '../explorerPackages';
import { placePackage } from '../packagePlacement';

const FILE = 'f1';
const viewOf = (id: string) => (useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView;
const view = () => viewOf(FILE);
const file = (id: string, standalone: boolean) => ({
  id, name: `${id}.luml`, type: 'FILE', parentId: null, diagramType: 'PACKAGE_DIAGRAM',
  extension: '.luml', isExternal: false, standalone,
  content: { diagramId: id, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
});

describe.each([
  ['project', false],
  ['standalone file', true],
])('explorer packages on a %s', (_name, standalone) => {
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  const ops = () => (standalone ? standaloneModelOps(FILE) : useModelStore.getState());
  const scope = standalone ? FILE : 'global';
  const addClass = (name: string, packageName?: string) =>
    ops().createClass({ name, packageName, attributeIds: [], operationIds: [] });
  const idOf = (path: string) => packageAt(model(), path)!.id;
  const draw = (nodes: ViewNode[], id = FILE) =>
    useVFSStore.getState().updateFileContent(id, { ...viewOf(id), nodes: [...viewOf(id).nodes, ...nodes] });
  const node = (elementId: string, id = FILE) => viewOf(id).nodes.find((n) => n.elementId === elementId)!;

  beforeEach(() => {
    useModelStore.getState().initModel('dm');
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
      nodes: { [FILE]: file(FILE, standalone), other: file('other', false) },
      createdAt: 1, updatedAt: 1,
    } as never);
    if (standalone) ensureLocalModel(FILE);
    undoManager.clear();
  });

  it('makes a package and those above it, once', () => {
    expect(ops().addPackage(' shop . sales ')).toBe(true);
    expect(packagePaths(model())).toEqual(['shop', 'shop.sales']);
    expect(ops().addPackage('shop')).toBe(false);
    expect(undoManager.getUndoStack(scope)).toHaveLength(1);
  });

  it('renames a package with everything under it, as one step', () => {
    const a = addClass('A', 'shop');
    const b = addClass('B', 'shop.sales');
    const c = addClass('C', 'shopping');
    const id = idOf('shop');
    undoManager.clear();

    expect(ops().movePackage(id, 'store')).toBe(true);
    expect(packagePaths(model())).toEqual(['shopping', 'store', 'store.sales']);
    expect(idOf('store')).toBe(id);
    expect([a, b, c].map((x) => model().classes[x].packageName)).toEqual(['store', 'store.sales', 'shopping']);

    expect(undoManager.getUndoStack(scope)).toHaveLength(1);
    undoManager.undo(scope);
    expect(packagePaths(model())).toEqual(['shop', 'shop.sales', 'shopping']);
    expect(model().classes[b].packageName).toBe('shop.sales');
  });

  it('refuses a path that is taken, or inside the package itself', () => {
    ops().addPackage('shop.sales');
    ops().addPackage('store');
    undoManager.clear();
    expect(ops().movePackage(idOf('shop'), 'store')).toBe(false);
    expect(ops().movePackage(idOf('shop'), 'shop.sales.shop')).toBe(false);
    expect(ops().movePackage(idOf('shop'), ' ')).toBe(false);
    expect(packagePaths(model())).toEqual(['shop', 'shop.sales', 'store']);
    expect(undoManager.getUndoStack(scope)).toHaveLength(0);
  });

  it('moves an element into a drawn package, where it was on the canvas', () => {
    ops().addPackage('shop');
    placePackage({ fileId: FILE, path: 'shop' });
    const id = addClass('A');
    draw([{ id: 'v-a', elementId: id, x: 500, y: 400 }]);

    moveIntoPackage({ fileId: FILE, elementId: id, path: 'shop' });

    expect(model().classes[id].packageName).toBe('shop');
    expect(node(id).parentPackageId).toBe(node(idOf('shop')).id);
    expect(absolutePosition(node(id), view().nodes)).toEqual({ x: 500, y: 400 });
  });

  it('takes it out of the package it was drawn in when it goes to one that is not drawn', () => {
    const id = addClass('A', 'shop');
    ops().addPackage('store');
    placePackage({ fileId: FILE, path: 'shop' });
    draw([{ id: 'v-a', elementId: id, x: 30, y: 60, parentPackageId: node(idOf('shop')).id }]);
    const before = absolutePosition(node(id), view().nodes);
    undoManager.clear();

    ops().setElementPackage(id, 'store');

    expect(node(id).parentPackageId).toBeNull();
    expect(absolutePosition(node(id), view().nodes)).toEqual(before);
    undoManager.undo(scope);
    expect(node(id).parentPackageId).toBe(node(idOf('shop')).id);
    expect(model().classes[id].packageName).toBe('shop');
  });

  it('puts a sub-package below what its parent shows', () => {
    ops().addPackage('shop.sales');
    ops().addPackage('shop.stock');
    for (const path of ['shop', 'shop.sales', 'shop.stock']) placePackage({ fileId: FILE, path });
    const [shop, sales, stock] = ['shop', 'shop.sales', 'shop.stock'].map((p) => node(idOf(p)));
    expect([sales.parentPackageId, stock.parentPackageId]).toEqual([shop.id, shop.id]);
    expect(stock.y).toBeGreaterThan(sales.y);
  });

  it('deleting a package takes those inside it and keeps the classes', () => {
    const id = addClass('A', 'shop.sales');
    placePackage({ fileId: FILE, path: 'shop' });
    undoManager.clear();
    deleteElement(idOf('shop'), standalone ? FILE : undefined);
    expect(model().packages).toEqual({});
    expect(model().classes[id].packageName).toBeUndefined();
    expect(view().nodes).toEqual([]);
    undoManager.undo(scope);
    expect(packagePaths(model())).toEqual(['shop', 'shop.sales']);
    expect(model().classes[id].packageName).toBe('shop.sales');
  });
});

it('a move in one diagram of the project is seen in the others', () => {
  useModelStore.getState().initModel('dm');
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
    nodes: { [FILE]: file(FILE, false), other: file('other', false) }, createdAt: 1, updatedAt: 1,
  } as never);
  const store = useModelStore.getState();
  store.addPackage('shop.sales');
  store.addPackage('store');
  for (const id of [FILE, 'other']) for (const path of ['shop', 'shop.sales']) placePackage({ fileId: id, path });
  placePackage({ fileId: 'other', path: 'store' });
  const model = () => useModelStore.getState().model!;
  const sales = packageAt(model(), 'shop.sales')!.id;
  const at = (id: string, path: string) => viewOf(id).nodes.find((n) => n.elementId === packageAt(model(), path)?.id);
  undoManager.clear();

  store.movePackage(sales, 'store.sales');

  expect(at(FILE, 'store.sales')!.parentPackageId).toBeNull();
  expect(at('other', 'store.sales')!.parentPackageId).toBe(at('other', 'store')!.id);
  expect(undoManager.getUndoStack('global')).toHaveLength(1);
  undoManager.undo('global');
  expect(at('other', 'shop.sales')!.parentPackageId).toBe(at('other', 'shop')!.id);
});
