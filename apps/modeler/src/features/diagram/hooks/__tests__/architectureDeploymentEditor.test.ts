/**
 * The deployment editor against the real stores, on a file of the project and on
 * a standalone one: what is drawn inside what, what a drag changes, and that each
 * gesture is one undo step.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildArchitectureDiagramNodes,
  canRelateArch,
  createArchElement,
  elementsShownBy,
  hideFromDiagram,
  holdersFor,
  makeDeploymentView,
  moveArchElementTo,
  nestingOf,
  moveNestedNodes,
  placeArchElement,
  quickLinkArch,
  reconcileArchitectureView,
  showHiddenElements,
} from '../controllers/architectureDiagram';
import { FRAME_PAD, NODE_SIZE } from '../../../../core/architecture';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useToastStore } from '../../../../store/toast.store';
import { useUiStore } from '../../../../store/uiStore';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import type { ArchElementViewModel } from '../../../../adapters/view-models/node.view-model';

const element = (id: string, type: string, name: string, parentId?: string, extra: object = {}) =>
  ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}), ...extra });

// Cloud > Server > web's copy; the database's copy on a Phone beside it.
const model = () =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {}, relations: {},
    archElements: {
      shop: element('shop', 'SYSTEM', 'Shop'),
      web: element('web', 'CONTAINER', 'Web', 'shop', { technology: 'React' }),
      db: element('db', 'CONTAINER', 'Db', 'shop'),
      prod: element('prod', 'ENVIRONMENT', 'Production'),
      cloud: element('cloud', 'DEPLOYMENT_NODE', 'Cloud', 'prod'),
      server: element('server', 'DEPLOYMENT_NODE', 'Server', 'cloud', { replicas: 2 }),
      phone: element('phone', 'DEPLOYMENT_NODE', 'Phone', 'prod'),
      iweb: element('iweb', 'INSTANCE', 'Web', 'server', { instanceOf: 'web' }),
      idb: element('idb', 'INSTANCE', 'Db', 'phone', { instanceOf: 'db' }),
    },
    archRelations: {},
    updatedAt: 1,
  }) as unknown as SemanticModel;

const blank = () =>
  ({ diagramId: 'f', edges: [], archViewpoint: 'C4', archLevel: 'DEPLOYMENT', archScopeId: 'prod', nodes: [] }) as unknown as DiagramView;

const placed = () => ({
  ...blank(),
  nodes: [
    ['cloud', 0, 0], ['server', 0, 0], ['iweb', 200, 200], ['phone', 0, 0], ['idb', 800, 200],
  ].map(([id, x, y]) => ({ id: `vn-${id}`, elementId: id as string, x: x as number, y: y as number })),
});

const file = (standalone: boolean) => ({
  id: 'f', type: 'FILE', name: 'f', parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
  isExternal: false, standalone, createdAt: 1, updatedAt: 1,
  content: reconcileArchitectureView(placed() as DiagramView, model()) ?? placed(),
  ...(standalone ? { localModel: model() } : {}),
}) as unknown as VFSFile;

const view = () => (useVFSStore.getState().project!.nodes.f as VFSFile).content as DiagramView;
const at = (id: string) => view().nodes.find((n) => n.elementId === id)!;

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('the deployment editor (%s)', (_label, standalone) => {
  const current = () =>
    standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!;
  const holder = (id: string) => current().archElements![id].parentId;
  const undo = () => undoManager.undo('f');
  const toasts = () => useToastStore.getState().toasts.length;
  const built = () => buildArchitectureDiagramNodes({ diagramView: view(), model: current(), isStandalone: standalone, activeTabId: 'f', handleNoteUpdate: () => {} });
  const vm = (id: string) => built().find((n) => n.domainId === id)!.data as ArchElementViewModel;
  /** Moves a box and everything drawn inside it, as a drag does. */
  const drag = (ids: string[], dx: number, dy: number) =>
    moveNestedNodes('f', new Map(ids.map((id) => [`vn-${id}`, { x: at(id).x + dx, y: at(id).y + dy }])));

  beforeEach(() => {
    undoManager.clear();
    useToastStore.setState({ toasts: [] });
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
      nodes: { f: file(standalone) },
    } as never);
    useModelStore.getState().loadModel(standalone ? ({ ...model(), archElements: {}, archRelations: {} } as SemanticModel) : model());
    useWorkspaceStore.getState().openTab('f');
  });

  it('keeps a frame’s own place where its box is', () => {
    expect(at('server')).toMatchObject({ x: 200 - FRAME_PAD, y: 200 - FRAME_PAD });
    expect(at('cloud')).toMatchObject({ x: 200 - 2 * FRAME_PAD, y: 200 - 2 * FRAME_PAD });
    expect(reconcileArchitectureView(view(), current())).toBeNull();
  });

  it('builds frames before what they hold, and draws a copy as its original', () => {
    // Whatever order the diagram stores them in.
    useVFSStore.getState().updateFileContent('f', { ...view(), nodes: [...view().nodes].reverse() });
    const order = built().map((n) => n.domainId);
    expect(order.indexOf('cloud')).toBeLessThan(order.indexOf('server'));
    expect(order.indexOf('server')).toBeLessThan(order.indexOf('iweb'));
    expect(vm('server')).toMatchObject({ frame: true, replicas: 2, holderViewId: 'vn-cloud' });
    expect(vm('iweb')).toMatchObject({ frame: false, elementType: 'CONTAINER', technology: 'React', holderViewId: 'vn-server' });
  });

  it('edits the original from a copy, and a double click goes to where it is defined', () => {
    vm('iweb').onOpenProps!();
    expect(useUiStore.getState().editingId).toBe('web');
    useUiStore.getState().closeModals();
    expect(vm('server').onOpenDefinition).toBeUndefined();
    expect(vm('iweb').onOpenDefinition).toBeTypeOf('function');
  });

  it('renames the original when a copy is renamed', () => {
    vm('iweb').onRename!('Storefront');
    expect(current().archElements!.web.name).toBe('Storefront');
    expect(current().archElements!.iweb.name).toBe('Storefront');
  });

  it('moves a node with its contents without changing who holds what', () => {
    const before = { ...at('iweb') };
    expect(drag(['server', 'iweb'], 0, 20)).toBe(true);
    expect(at('iweb').y).toBe(before.y + 20);
    expect(holder('server')).toBe('cloud');
    expect(holder('iweb')).toBe('server');
    undo();
    expect(at('iweb').y).toBe(before.y);
  });

  it('runs a copy on the node it is dropped into, in one undo step', () => {
    const serverAt = { x: at('server').x, y: at('server').y };
    drag(['iweb'], 600, 0);
    expect(holder('iweb')).toBe('phone');
    // The node left empty stays where it was.
    expect(at('server')).toMatchObject(serverAt);
    undo();
    expect(holder('iweb')).toBe('server');
    expect(at('iweb')).toMatchObject({ x: 200, y: 200 });
  });

  it('leaves an emptied node where it was last seen', () => {
    drag(['iweb'], 20, 0);
    drag(['iweb'], 600, 0);
    expect(at('server')).toMatchObject({ x: 220 - FRAME_PAD, y: 200 - FRAME_PAD });
  });

  it('lets a node out of the one that held it', () => {
    drag(['server', 'iweb'], 0, 900);
    expect(holder('server')).toBe('prod');
    // What it carries stays its own: it was not grabbed, so nothing is asked of it.
    expect(holder('iweb')).toBe('server');
    expect(toasts()).toBe(0);
    expect(at('iweb').y).toBe(1100);
    undo();
    expect(holder('server')).toBe('cloud');
  });

  it('refuses to leave a copy outside every node, puts it back and says so', () => {
    drag(['iweb'], 0, 900);
    expect(holder('iweb')).toBe('server');
    expect(at('iweb')).toMatchObject({ x: 200, y: 200 });
    // There is nothing to undo.
    expect(undoManager.canUndo('f')).toBe(false);
    expect(toasts()).toBe(1);
  });

  it('keeps a part inside its holder when it only moves to the edge of it', () => {
    drag(['iweb'], NODE_SIZE.width / 2, 0);
    expect(holder('iweb')).toBe('server');
    expect(toasts()).toBe(0);
  });

  it('gives a new box to the node under the pointer, wherever its corner is', () => {
    const inside = { x: at('cloud').x + 5, y: at('cloud').y + 5 };
    const id = createArchElement('f', 'arch_infra_node', 'Balancer', { x: -500, y: -500 }, inside)!;
    expect(holder(id)).toBe('cloud');
    const outside = createArchElement('f', 'arch_deployment_node', 'Laptop', { x: -900, y: -900 })!;
    expect(holder(outside)).toBe('prod');
  });

  it('takes the innermost node under the pointer', () => {
    const id = createArchElement('f', 'arch_infra_node', 'Proxy', { x: -500, y: -500 }, { x: at('server').x + 5, y: at('server').y + 5 })!;
    expect(holder(id)).toBe('server');
  });

  it('does the same for a box made with the quick linker', () => {
    const under = { x: at('phone').x + 5, y: at('phone').y + 5 };
    quickLinkArch('f', 'vn-cloud', 'arch_infra_node', 'Balancer', { x: -500, y: -500 }, under);
    const made = Object.values(current().archElements!).find((e) => e.name === 'Balancer');
    expect(made?.parentId).toBe('phone');
  });

  it('runs a container dropped on a node, and asks for a node otherwise', () => {
    expect(placeArchElement('f', 'web', { x: -900, y: -900 })).toBe('needsNode');
    expect(placeArchElement('f', 'web', { x: at('phone').x + 5, y: at('phone').y + 5 })).toBe('placed');
    const copies = () => Object.values(current().archElements!).filter((e) => e.parentId === 'phone').map((e) => e.instanceOf).sort();
    expect(copies()).toEqual(['db', 'web']);
    expect(view().nodes).toHaveLength(6);
    undo();
    expect(copies()).toEqual(['db']);
    expect(view().nodes).toHaveLength(5);
  });

  it('takes what a node holds off the diagram with it, keeping the model', () => {
    drag(['iweb'], 60, 20);
    hideFromDiagram('f', ['vn-cloud']);
    expect(view().nodes.map((n) => n.elementId).sort()).toEqual(['idb', 'phone']);
    expect(holder('iweb')).toBe('server');
    // And brings it all back where it was.
    showHiddenElements('f');
    expect(at('iweb')).toMatchObject({ x: 260, y: 220 });
  });

  it('moves a box into another node from a list, drawn inside it, in one undo step', () => {
    expect(holdersFor('f', 'iweb').map((e) => e.id)).toEqual(['cloud', 'phone']);
    // Not into what it holds, and not where it already is.
    expect(holdersFor('f', 'cloud').map((e) => e.id)).toEqual(['phone']);
    expect(holdersFor('f', 'server').map((e) => e.id)).toEqual(['phone', 'prod']);

    const ids = view().nodes.map((n) => n.id).sort();
    const apart = at('iweb').x - at('server').x;
    expect(moveArchElementTo('f', 'server', 'phone')).toBe(true);
    // The same boxes on the diagram, arranged as they were.
    expect(view().nodes.map((n) => n.id).sort()).toEqual(ids);
    expect(at('iweb').x - at('server').x).toBe(apart);
    expect(holder('server')).toBe('phone');
    expect(holder('iweb')).toBe('server');
    const nodes = built();
    expect(nodes).toHaveLength(5);
    const boxes = nestingOf(current(), view().nodes).boxes;
    const inside = boxes.get(view().nodes.find((n) => n.elementId === 'server')!.id)!;
    const around = boxes.get('vn-phone')!;
    expect(inside.x).toBeGreaterThanOrEqual(around.x);
    expect(inside.x + inside.width).toBeLessThanOrEqual(around.x + around.width);
    // Beside what was already there, not stretching the node back to where it came from.
    const neighbour = boxes.get('vn-idb')!;
    expect(inside.x).toBeGreaterThanOrEqual(neighbour.x + neighbour.width);

    undo();
    expect(holder('server')).toBe('cloud');
    expect(at('iweb')).toMatchObject({ x: 200, y: 200 });
  });

  it('refuses a line to a copy', () => {
    expect(canRelateArch('f', 'iweb', 'idb')).toBe(false);
    expect(canRelateArch('f', 'web', 'cloud')).toBe(false);
    expect(canRelateArch('f', 'cloud', 'phone')).toBe(true);
    expect(canRelateArch('f', 'web', 'db')).toBe(true);
  });

  it('counts its environment among what it shows', () => {
    expect(elementsShownBy(view())).toContain('prod');
    expect(elementsShownBy({ ...view(), archLevel: 'CONTAINER', archScopeId: 'shop' })).not.toContain('shop');
  });
});

describe('a diagram that does not nest', () => {
  it('leaves a drag to the ordinary path', () => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
      nodes: { f: { ...file(false), content: { diagramId: 'f', nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'CONTEXT' } } },
    } as never);
    useModelStore.getState().loadModel(model());
    expect(moveNestedNodes('f', new Map())).toBe(false);
  });
});

describe('a new deployment diagram', () => {
  beforeEach(() => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
      nodes: { f: { ...file(false), content: { diagramId: 'f', nodes: [], edges: [] } } },
    } as never);
    useModelStore.getState().loadModel(model());
  });

  const environments = () => Object.values(useModelStore.getState().model!.archElements!).filter((e) => e.type === 'ENVIRONMENT').map((e) => e.name);

  it('makes the environment it is of', () => {
    makeDeploymentView('f', 'Staging');
    expect(environments()).toEqual(['Production', 'Staging']);
    expect(view()).toMatchObject({ archLevel: 'DEPLOYMENT', archViewpoint: 'C4' });
    expect(useModelStore.getState().model!.archElements![view().archScopeId!].name).toBe('Staging');
  });

  it('or shows one that exists', () => {
    makeDeploymentView('f', 'Anything', 'prod');
    expect(environments()).toEqual(['Production']);
    expect(view().archScopeId).toBe('prod');
  });
});
