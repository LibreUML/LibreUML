/**
 * What each inherited gesture does on an architecture diagram, against the real
 * stores: taking something off a diagram never deletes it, deleting is asked
 * for, and lines change the relationship they stand for.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from 'i18next';
import { renderHook } from '@testing-library/react';
import {
  archDeletionImpact,
  buildArchitectureDiagramNodes,
  createArchElement,
  deleteArchElement,
  hiddenElementIds,
  hideFromDiagram,
  openArchitectureLevel,
  placeArchElement,
  reconcileArchitectureView,
  requestDeleteArchElement,
  retargetArchLine,
  showHiddenElements,
} from '../controllers/architectureDiagram';
import { architectureMenuOptions } from '../architectureMenus';
import { addStandaloneToProject } from '../../actions/addStandaloneToProject';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useNodeActions } from '../../../../hooks/canvas/useNodeActions';
import { useEdgeActions } from '../../../../hooks/canvas/useEdgeActions';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useUiStore } from '../../../../store/uiStore';
import { useToastStore } from '../../../../store/toast.store';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const element = (id: string, type: string, name: string, parentId?: string) =>
  ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}) });
const relation = (id: string, sourceId: string, targetId: string, label: string) =>
  ({ id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label });

const model = () =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {}, relations: {},
    archElements: {
      user: element('user', 'PERSON', 'User'),
      shop: element('shop', 'SYSTEM', 'Shop'),
      bank: element('bank', 'SYSTEM', 'Bank'),
      web: element('web', 'CONTAINER', 'Web', 'shop'),
    },
    archRelations: {
      r1: relation('r1', 'user', 'web', 'Buys on'),
      r2: relation('r2', 'shop', 'bank', 'Charges with'),
    },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const file = (id: string, standalone: boolean, content: Partial<DiagramView>) => {
  const view = { diagramId: id, nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'CONTEXT', ...content } as DiagramView;
  return {
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
    isExternal: false, standalone, createdAt: 1, updatedAt: 1,
    content: view,
    ...(standalone ? { localModel: model() } : {}),
  } as unknown as VFSFile;
};

const at = (elementId: string, x: number) => ({ id: `vn-${elementId}`, elementId, x, y: 0 });
const view = (id = 'f') => (useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView;
const drawn = (id = 'f') => view(id).nodes.map((n) => n.elementId).sort();

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('gestures on an architecture diagram (%s)', (_label, standalone) => {
  const current = () =>
    standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!;
  const elementIds = () => Object.keys(current().archElements ?? {}).sort();
  const relationIds = () => Object.keys(current().archRelations ?? {}).sort();
  // As Ctrl+Z does: the open diagram's steps and the model's.
  const undo = () => undoManager.undo('f');
  const nodeActions = () =>
    renderHook(() => useNodeActions({ activeTabId: 'f', isStandalone: standalone, updateFileContent: () => {} })).result.current;
  const edgeActions = () =>
    renderHook(() => useEdgeActions({ activeTabId: 'f', isStandalone: standalone, updateFileContent: () => {} })).result.current;

  beforeEach(() => {
    const empty = file('f', standalone, { nodes: [at('user', 0), at('shop', 300), at('bank', 600)] });
    const settled = reconcileArchitectureView(empty.content as DiagramView, model()) ?? (empty.content as DiagramView);
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global',
      nodes: { f: { ...empty, content: settled } }, createdAt: 1, updatedAt: 1,
    });
    useModelStore.setState({ model: model() });
    useUiStore.setState({ activeModal: null, editingId: null });
    useToastStore.setState({ toasts: [] });
    useWorkspaceStore.setState({ activeTabId: 'f' });
    undoManager.clear();
  });

  it('removing from the diagram keeps the element and its relationships in the model', () => {
    nodeActions().removeNodeFromDiagram('vn-user');
    expect(drawn()).toEqual(['bank', 'shop']);
    expect(view().edges.map((e) => e.relationId)).toEqual(['rel:r2']);
    expect(elementIds()).toEqual(['bank', 'shop', 'user', 'web']);
    expect(relationIds()).toEqual(['r1', 'r2']);
  });

  it('a removed element stays off when the diagram is brought up to date again', () => {
    nodeActions().removeNodeFromDiagram('vn-user');
    expect(reconcileArchitectureView(view(), current())).toBeNull();
    expect(hiddenElementIds(view(), current())).toEqual(['user']);
  });

  it('several removed at once come back with one undo', () => {
    expect(hideFromDiagram('f', ['vn-user', 'vn-bank'])).toBe(2);
    expect(drawn()).toEqual(['shop']);
    undo();
    expect(drawn()).toEqual(['bank', 'shop', 'user']);
    expect(view().edges).toHaveLength(2);
    expect(hiddenElementIds(view(), current())).toEqual([]);
  });

  it('show hidden puts them back where they were', () => {
    hideFromDiagram('f', ['vn-user']);
    showHiddenElements('f');
    expect(view().nodes.find((n) => n.elementId === 'user')).toMatchObject({ id: 'vn-user', x: 0, y: 0 });
    expect(view().edges).toHaveLength(2);
    expect(hiddenElementIds(view(), current())).toEqual([]);
  });

  it('dropping a removed element back places it where it is dropped', () => {
    hideFromDiagram('f', ['vn-bank']);
    expect(placeArchElement('f', 'bank', { x: 40, y: 50 })).toBe('placed');
    expect(view().nodes.find((n) => n.elementId === 'bank')).toMatchObject({ id: 'vn-bank', x: 40, y: 50 });
    expect(hiddenElementIds(view(), current())).toEqual([]);
  });

  it('an element with nothing hanging from it is deleted at once, in one undo step', () => {
    nodeActions().deleteElementFromModel('vn-bank');
    expect(useUiStore.getState().activeModal).toBeNull();
    expect(elementIds()).toEqual(['shop', 'user', 'web']);
    expect(relationIds()).toEqual(['r1']);
    expect(drawn()).toEqual(['shop', 'user']);
    undo();
    expect(elementIds()).toContain('bank');
    expect(relationIds()).toEqual(['r1', 'r2']);
    expect(drawn()).toContain('bank');
  });

  it('asks before deleting one that takes parts with it, and says what goes', () => {
    requestDeleteArchElement('f', 'shop');
    expect(useUiStore.getState()).toMatchObject({ activeModal: 'arch-delete-confirm', editingId: 'shop' });
    expect(elementIds()).toContain('shop');
    expect(archDeletionImpact('f', 'shop')).toMatchObject({ name: 'Shop', parts: 1, relations: 2 });
    deleteArchElement('f', 'shop');
    expect(elementIds()).toEqual(['bank', 'user']);
  });

  it('reverses the relationship behind a line, and refuses a summary line', () => {
    const direct = view().edges.find((e) => e.relationId === 'rel:r2')!;
    edgeActions().reverseEdgeById(direct.id);
    expect(current().archRelations!.r2).toMatchObject({ sourceId: 'bank', targetId: 'shop', label: 'Charges with' });
    undo();
    expect(current().archRelations!.r2).toMatchObject({ sourceId: 'shop', targetId: 'bank' });

    const summary = view().edges.find((e) => !e.relationId.startsWith('rel:'))!;
    expect(retargetArchLine('f', summary.id, 'reverse')).toBe(false);
    expect(useToastStore.getState().toasts.at(-1)?.message).toContain(i18n.t('architecture.toast.aggregatedEdit'));
    expect(current().archRelations!.r1).toMatchObject({ sourceId: 'user', targetId: 'web' });
  });

  it('dragging an end to another element moves the relationship there', () => {
    const direct = view().edges.find((e) => e.relationId === 'rel:r2')!;
    expect(edgeActions().relinkEdgeEndpoint(direct.id, 'target', 'vn-user')).toBe(true);
    expect(current().archRelations!.r2).toMatchObject({ sourceId: 'shop', targetId: 'user' });
    expect(edgeActions().relinkEdgeEndpoint(direct.id, 'target', 'vn-shop')).toBe(false);
  });

  it('keeps what is not part of the opened system off its boundary', () => {
    const inside = { ...view(), archLevel: 'CONTAINER', archScopeId: 'shop', nodes: [at('web', 0), { ...at('user', 10), y: 5 }], edges: [] };
    const next = reconcileArchitectureView(inside, current())!;
    const user = next.nodes.find((n) => n.elementId === 'user')!;
    expect(user.x !== 10 || user.y !== 5).toBe(true);
    expect(next.nodes.find((n) => n.elementId === 'web')).toMatchObject({ x: 0, y: 0 });
    // Once moved it stays put.
    expect(reconcileArchitectureView(next, current())).toBeNull();
  });

  it('asks to join the project before opening a level from a standalone file, and undoes whole', () => {
    openArchitectureLevel('shop', 'CONTAINER');
    if (!standalone) {
      expect(useUiStore.getState().activeModal).toBeNull();
      return;
    }
    expect(useUiStore.getState()).toMatchObject({ activeModal: 'arch-join-confirm', editingId: 'shop', archJoinLevel: 'CONTAINER' });
    const added = addStandaloneToProject('f');
    const file = () => useVFSStore.getState().project!.nodes.f as VFSFile;
    expect(file().standalone).toBe(false);
    expect(useModelStore.getState().model!.archElements![added.idMap!.get('shop')!]).toMatchObject({ name: 'Shop' });
    undoManager.undo('f');
    expect(file().standalone).toBe(true);
    expect(file().localModel?.archElements?.shop?.name).toBe('Shop');
    expect(useModelStore.getState().model!.archElements?.[added.idMap!.get('shop')!]).toBeUndefined();
  });

  it('keeps the system a context diagram is about on it', () => {
    const about = () => {
      const content = { ...view(), archLevel: 'SYSTEM_CONTEXT', archScopeId: 'shop' };
      useVFSStore.getState().updateFileContent('f', content);
      return content;
    };
    about();
    expect(menu({ type: 'node', id: 'vn-shop' }).labels).not.toContain('contextMenu.node.removeFromDiagram');
    // The level already open is not offered again; the other one is.
    expect(menu({ type: 'node', id: 'vn-shop' }).labels).toContain('architecture.open.CONTAINER');
    expect(menu({ type: 'node', id: 'vn-shop' }).labels).not.toContain('architecture.open.SYSTEM_CONTEXT');

    expect(hideFromDiagram('f', ['vn-shop'])).toBe(0);
    expect(view().nodes.map((n) => n.id)).toContain('vn-shop');
    expect(useToastStore.getState().toasts.at(-1)?.message).toBe(i18n.t('architecture.toast.focusStays'));

    // With something else selected too, that one still goes.
    expect(hideFromDiagram('f', ['vn-shop', 'vn-user'])).toBe(1);
    expect(view().nodes.map((n) => n.id)).toEqual(['vn-shop', 'vn-bank']);
  });

  it('does not duplicate an element', () => {
    expect(nodeActions().duplicateNode('vn-user')).toBeNull();
    expect(view().nodes).toHaveLength(3);
  });

  it('creates an element from the diagram, one undo step, only of a type the level holds', () => {
    const id = createArchElement('f', 'arch_system', 'Mail', { x: 5, y: 6 })!;
    expect(current().archElements![id]).toMatchObject({ name: 'Mail', type: 'SYSTEM' });
    expect(view().nodes.find((n) => n.elementId === id)).toMatchObject({ x: 5, y: 6 });
    undo();
    expect(elementIds()).toEqual(['bank', 'shop', 'user', 'web']);
    expect(createArchElement('f', 'arch_container', 'App', { x: 0, y: 0 })).toBeNull();
  });

  const menu = (target: { type: string; id?: string }) => {
    const calls: string[] = [];
    const options = architectureMenuOptions(target, {
      t: ((key: string) => key) as never,
      fileId: 'f',
      position: { x: 0, y: 0 },
      onRemoveNode: () => calls.push('remove'),
      onDeleteNodeFromModel: () => calls.push('delete'),
      onDeleteEdge: () => calls.push('deleteEdge'),
      onReverseEdge: () => calls.push('reverse'),
    });
    return { options, labels: options.map((o) => o.label), calls };
  };

  it('offers an element its own actions and none of a note or a class', () => {
    const { labels } = menu({ type: 'node', id: 'vn-shop' });
    expect(labels).toEqual([
      'architecture.menu.properties',
      'architecture.open.SYSTEM_CONTEXT',
      'architecture.open.CONTAINER',
      ...(standalone ? [] : ['selectionToolbar.decisions']),
      'contextMenu.node.removeFromDiagram',
      'contextMenu.node.deleteFromModel',
    ]);
  });

  it('offers on the background only what the level can create, plus what is hidden', () => {
    expect(menu({ type: 'pane' }).labels).toEqual([
      'architecture.menu.add', 'architecture.menu.add', 'architecture.menu.add', 'architecture.menu.language',
    ]);
    hideFromDiagram('f', ['vn-user']);
    expect(menu({ type: 'pane' }).labels.at(-2)).toBe('architecture.menu.showHidden');
  });

  it('switches the language of the diagrams from the background menu, and back', () => {
    const language = () => current().archLanguage;
    menu({ type: 'pane' }).options.at(-1)!.onClick();
    expect(language()).toBe('es');
    menu({ type: 'pane' }).options.at(-1)!.onClick();
    expect(language()).toBe('en');
  });

  it('names what it creates in the language of the diagrams', () => {
    menu({ type: 'pane' }).options.at(-1)!.onClick();
    menu({ type: 'pane' }).options[0].onClick();
    expect(Object.values(current().archElements!).map((e) => e.name)).toContain('Persona 1');
  });

  it('offers reversing and deleting only on a line that is one relationship', () => {
    const direct = view().edges.find((e) => e.relationId === 'rel:r2')!;
    const summary = view().edges.find((e) => !e.relationId.startsWith('rel:'))!;
    expect(menu({ type: 'edge', id: direct.id }).labels).toEqual([
      'architecture.menu.properties', 'contextMenu.edge.reverse', 'architecture.modal.delete',
    ]);
    expect(menu({ type: 'edge', id: summary.id }).labels).toEqual(['architecture.menu.properties']);
  });

  it('a diagram whose subject was deleted draws nothing and offers nothing', () => {
    const orphan = { ...view(), archLevel: 'CONTAINER', archScopeId: 'gone' };
    useVFSStore.getState().updateFileContent('f', orphan);
    expect(menu({ type: 'pane' }).options).toEqual([]);
    expect(createArchElement('f', 'arch_container', 'App', { x: 0, y: 0 })).toBeNull();
    const built = buildArchitectureDiagramNodes({
      diagramView: orphan, model: current(), isStandalone: standalone, activeTabId: 'f',
    } as never);
    expect(built).toEqual([]);
  });
});
