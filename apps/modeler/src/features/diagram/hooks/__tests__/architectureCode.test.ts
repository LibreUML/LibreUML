/**
 * "View code": a class diagram of what a component traces, made once and reused.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { canShowCode, CODE_LEVEL, openComponentCode } from '../controllers/architectureCode';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useUiStore } from '../../../../store/uiStore';
import { useToastStore } from '../../../../store/toast.store';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const element = (id: string, type: string, name: string, extra: object = {}) => ({ id, viewpoint: 'C4', type, name, ...extra });

const model = () =>
  ({
    classes: { Order: { id: 'Order', name: 'Order' }, Cart: { id: 'Cart', name: 'Cart' }, Other: { id: 'Other', name: 'Other' } },
    interfaces: { Repo: { id: 'Repo', name: 'Repo' } },
    useCases: { buy: { id: 'buy', name: 'Buy' } },
    enums: {}, packages: {},
    relations: {
      has: { id: 'has', kind: 'ASSOCIATION', sourceId: 'Cart', targetId: 'Order' },
      uses: { id: 'uses', kind: 'DEPENDENCY', sourceId: 'Order', targetId: 'Repo' },
      away: { id: 'away', kind: 'ASSOCIATION', sourceId: 'Order', targetId: 'Other' },
    },
    archElements: {
      orders: element('orders', 'COMPONENT', 'Orders', { parentId: 'api', traces: ['Order', 'buy', 'Cart', 'Repo', 'gone'] }),
      empty: element('empty', 'COMPONENT', 'Empty', { parentId: 'api', traces: ['buy'] }),
      api: element('api', 'CONTAINER', 'Api', { parentId: 'shop' }),
      shop: element('shop', 'SYSTEM', 'Shop'),
    },
    archRelations: {},
    updatedAt: 1,
  }) as unknown as SemanticModel;

const load = (standalone = false) => {
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
    nodes: {
      f: {
        id: 'f', type: 'FILE', name: 'f', parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
        isExternal: false, standalone, createdAt: 1, updatedAt: 1,
        content: { diagramId: 'f', nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'COMPONENT', archScopeId: 'api' },
        ...(standalone ? { localModel: model() } : {}),
      },
    },
  } as never);
  useModelStore.getState().loadModel(model());
  useWorkspaceStore.getState().openTab('f');
  useUiStore.getState().closeModals();
  useToastStore.setState({ toasts: [] });
};

const codeFiles = () =>
  Object.values(useVFSStore.getState().project!.nodes).filter(
    (n): n is VFSFile => n.type === 'FILE' && (n as VFSFile).diagramType === 'CLASS_DIAGRAM',
  );
const view = () => codeFiles()[0].content as DiagramView;
const active = () => useWorkspaceStore.getState().activeTabId;

describe('viewing the code of a component', () => {
  beforeEach(() => load());

  it('is offered for what is made of code', () => {
    expect(canShowCode({ viewpoint: 'C4', type: 'COMPONENT' })).toBe(true);
    expect(canShowCode({ viewpoint: 'C4', type: 'CONTAINER' })).toBe(false);
  });

  it('draws the traced classes and interfaces, and the relations among them only', () => {
    openComponentCode('orders');
    expect(codeFiles()).toHaveLength(1);
    expect(view().nodes.map((n) => n.elementId)).toEqual(['Order', 'Cart', 'Repo']);
    expect(view().edges.map((e) => e.relationId).sort()).toEqual(['has', 'uses']);
    expect(new Set(view().nodes.map((n) => `${n.x},${n.y}`)).size).toBe(3);
    expect(active()).toBe(codeFiles()[0].id);
  });

  it('goes back to the same diagram, as the user left it', () => {
    openComponentCode('orders');
    const made = codeFiles()[0].id;
    useVFSStore.getState().updateFileContent(made, { ...view(), nodes: view().nodes.slice(1) });
    useWorkspaceStore.getState().openTab('f');

    openComponentCode('orders');
    expect(codeFiles()).toHaveLength(1);
    expect(view().nodes).toHaveLength(2);
    expect(active()).toBe(made);
  });

  it('still opens after a traced class is deleted', () => {
    openComponentCode('orders');
    useWorkspaceStore.getState().openTab('f');
    useModelStore.getState().deleteClass('Order');
    openComponentCode('orders');
    expect(codeFiles()).toHaveLength(1);
    expect(active()).toBe(codeFiles()[0].id);
    expect(useModelStore.getState().model!.archElements!.orders.traces).not.toContain('Order');
  });

  it('says how to add code when there is none, and opens where it is added', () => {
    openComponentCode('empty');
    expect(codeFiles()).toHaveLength(0);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(useUiStore.getState().activeModal).toBe('arch-element-props');
    expect(useUiStore.getState().editingId).toBe('empty');
  });

  it('asks a standalone file to join the project first', () => {
    load(true);
    openComponentCode('orders');
    expect(codeFiles()).toHaveLength(0);
    expect(useUiStore.getState().activeModal).toBe('arch-join-confirm');
    expect(useUiStore.getState().archJoinLevel).toBe(CODE_LEVEL);
  });
});
