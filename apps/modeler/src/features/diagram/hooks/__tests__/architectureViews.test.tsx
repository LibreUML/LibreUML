/**
 * The views of one architecture read as one document: names follow the model,
 * the path leads back up, the tree groups by system and what is deleted takes
 * its diagrams along.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import ProjectStructure from '../../components/layout/ProjectStructure';
import '../../../../i18n/config';
import i18n from 'i18next';
import { archPath, archTree, archViewOf, planViewRenames, viewsStoredIn, type ArchTree } from '../controllers/architectureViews';
import { archDeletionImpact, buildArchitectureDiagramNodes, deleteArchElement, openArchitectureLevel } from '../controllers/architectureDiagram';
import { useArchViewNames } from '../useArchViewNames';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const element = (id: string, type: string, name: string, parentId?: string, extra: object = {}) =>
  ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}), ...extra });

const model = () =>
  ({
    classes: { Order: { id: 'Order', name: 'Order', attributeIds: [], operationIds: [] } },
    interfaces: {}, enums: {}, packages: {}, relations: {}, attributes: {}, operations: {},
    archElements: {
      user: element('user', 'PERSON', 'User'),
      shop: element('shop', 'SYSTEM', 'Shop'),
      bank: element('bank', 'SYSTEM', 'Bank', undefined, { external: true }),
      api: element('api', 'CONTAINER', 'API', 'shop'),
      orders: element('orders', 'COMPONENT', 'Orders', 'api', { traces: ['Order'] }),
      prod: element('prod', 'ENVIRONMENT', 'Production'),
    },
    archRelations: {},
    archScenarios: {
      buy: { id: 'buy', viewpoint: 'C4', name: 'Buy', steps: [{ id: 's1', sourceId: 'user', targetId: 'api', label: 'orders' }] },
    },
    updatedAt: 1,
  }) as unknown as SemanticModel;

let at = 0;
const file = (id: string, name: string, content: Partial<DiagramView>, diagramType = 'ARCHITECTURE_DIAGRAM') =>
  ({
    id, type: 'FILE', name, parentId: null, extension: '.luml', diagramType,
    isExternal: false, standalone: false, createdAt: ++at, updatedAt: 1,
    content: { diagramId: id, nodes: [], edges: [], archViewpoint: 'C4', ...content },
  }) as unknown as VFSFile;

const files = () => [
  file('land', 'Panorama', { archLevel: 'CONTEXT' }),
  file('ctx', 'Shop · Context', { archLevel: 'SYSTEM_CONTEXT', archScopeId: 'shop' }),
  file('cont', 'Shop · Containers', { archLevel: 'CONTAINER', archScopeId: 'shop' }),
  file('comp', 'API · Components', { archLevel: 'COMPONENT', archScopeId: 'api' }),
  file('code', 'Orders · Code', { archCodeOf: 'orders' }, 'CLASS_DIAGRAM'),
  file('dyn', 'Buy', { archScenarioId: 'buy' }),
  file('dep', 'Production · Deployment', { archLevel: 'DEPLOYMENT', archScopeId: 'prod' }),
  file('plain', 'Classes', {}, 'CLASS_DIAGRAM'),
];

const load = (list: VFSFile[] = files()) => {
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global',
    nodes: Object.fromEntries(list.map((f) => [f.id, f])), createdAt: 1, updatedAt: 1,
  });
  useModelStore.setState({ model: model() });
  useWorkspaceStore.setState({ openTabs: ['cont'], activeTabId: 'cont' });
  undoManager.clear();
};

const nodes = () => useVFSStore.getState().project!.nodes;
const nameOf = (id: string) => nodes()[id]?.name;
const rename = (id: string, name: string) => act(() => { useModelStore.getState().updateArchElement(id, { name }); });

beforeEach(async () => {
  at = 0;
  await i18n.changeLanguage('en');
  load();
});
afterEach(cleanup);

describe('names of the level diagrams', () => {
  it('follow the element they open, and come back when the rename is undone', () => {
    renderHook(() => useArchViewNames());
    rename('shop', 'Store');
    expect([nameOf('ctx'), nameOf('cont')]).toEqual(['Store · Context', 'Store · Containers']);
    rename('orders', 'Sales');
    expect(nameOf('code')).toBe('Sales · Code');

    act(() => { undoManager.undo('cont'); });
    act(() => { undoManager.undo('cont'); });
    expect(nameOf('cont')).toBe('Shop · Containers');
  });

  it('stay as written once renamed by hand', () => {
    renderHook(() => useArchViewNames());
    act(() => { useVFSStore.getState().renameNode('cont', 'What runs'); });
    rename('shop', 'Store');
    expect(nameOf('cont')).toBe('What runs');
    expect(nameOf('ctx')).toBe('Store · Context');
  });

  it('catches up a diagram named in the other language before names were tracked', () => {
    load([file('cont', 'Old name · Contenedores', { archLevel: 'CONTAINER', archScopeId: 'shop' })]);
    expect(planViewRenames(nodes(), model())).toEqual([{ fileId: 'cont', name: 'Shop · Containers' }]);
  });

  it('leaves alone what only its author names', () => {
    load([
      file('land', 'Everything', { archLevel: 'CONTEXT' }),
      file('dep', 'My servers', { archLevel: 'DEPLOYMENT', archScopeId: 'prod' }),
      file('cont', 'Mine', { archLevel: 'CONTAINER', archScopeId: 'shop' }),
    ]);
    expect(planViewRenames(nodes(), model())).toEqual([]);
  });
});

describe('path to a view', () => {
  const path = (id: string) => archPath(nodes(), model(), id).map((s) => `${s.label}${s.current ? ' *' : ''}`);

  it('goes from the landscape down, naming each element once', () => {
    expect(path('comp')).toEqual(['Panorama', 'Shop · Context', 'Containers', 'API · Components *']);
    expect(path('code')).toEqual(['Panorama', 'Shop · Context', 'Containers', 'API · Components', 'Orders · Code *']);
  });

  it('is short for what hangs from no element', () => {
    expect(path('land')).toEqual(['Panorama *']);
    expect(path('dyn')).toEqual(['Panorama', 'Buy *']);
    expect(path('plain')).toEqual([]);
  });

  it('knows which steps have a diagram already', () => {
    load([file('comp', 'API · Components', { archLevel: 'COMPONENT', archScopeId: 'api' })]);
    expect(archPath(nodes(), model(), 'comp').map((s) => s.fileId)).toEqual([undefined, undefined, 'comp']);
  });
});

describe('tree of the architecture', () => {
  const shape = (tree: ArchTree) => ({
    top: tree.top.map((r) => r.label),
    systems: tree.systems.map((s) => ({
      name: s.name,
      rows: s.rows.map((r) => r.label),
      inside: s.groups.map((g) => ({ name: g.name, rows: g.rows.map((r) => r.label) })),
    })),
    bottom: tree.bottom.map((r) => r.label),
  });

  it('groups the diagrams by system and container', () => {
    expect(shape(archTree(nodes(), model()))).toEqual({
      top: ['Panorama'],
      systems: [{ name: 'Shop', rows: ['Context', 'Containers', 'Buy'], inside: [{ name: 'API', rows: ['Components', 'Code: Orders'] }] }],
      bottom: ['Production · Deployment'],
    });
  });

  it('keeps a diagram whose element is gone in sight', () => {
    load([file('cont', 'Lost', { archLevel: 'CONTAINER', archScopeId: 'gone' })]);
    expect(shape(archTree(nodes(), model())).bottom).toEqual(['Lost']);
  });

  it('leaves class diagrams and loose files where they are', () => {
    expect(archViewOf(nodes().plain)).toBeNull();
    expect(archViewOf({ ...nodes().cont, standalone: true } as VFSFile)).toBeNull();
  });
});

describe('deleting a folder', () => {
  it('spares the views stored in it, however deep, since the folder never showed them', () => {
    const folder = (id: string, parentId: string | null) => ({ id, type: 'FOLDER', name: id, parentId, createdAt: 1, updatedAt: 1 });
    load([
      folder('docs', null) as unknown as VFSFile,
      folder('old', 'docs') as unknown as VFSFile,
      { ...file('cont', 'Containers', { archLevel: 'CONTAINER', archScopeId: 'shop' }), parentId: 'old' },
      { ...file('plain', 'Classes', {}, 'CLASS_DIAGRAM'), parentId: 'docs' },
      file('land', 'Panorama', { archLevel: 'CONTEXT' }),
    ]);
    expect(viewsStoredIn(nodes(), 'docs')).toEqual(['cont']);
  });
});

describe('the explorer', () => {
  const folder = { id: 'docs', type: 'FOLDER', name: 'docs', parentId: null, createdAt: 1, updatedAt: 1 } as unknown as VFSFile;

  it('lists the views under the architecture, and keeps them when their folder is deleted', () => {
    load([folder, { ...file('cont', 'Shop · Containers', { archLevel: 'CONTAINER', archScopeId: 'shop' }), parentId: 'docs' }]);
    render(<ProjectStructure />);
    expect(screen.getByTestId('arch-tree').textContent).toContain('Containers');

    fireEvent.contextMenu(screen.getByText('docs'));
    fireEvent.click(screen.getByText('Delete'));
    expect(nodes().docs).toBeUndefined();
    expect(nodes().cont).toMatchObject({ parentId: null });
  });
});

describe('going into a level', () => {
  it('takes the place of the tab in front', () => {
    openArchitectureLevel('api', 'COMPONENT');
    expect(useWorkspaceStore.getState()).toMatchObject({ openTabs: ['comp'], activeTabId: 'comp' });
  });

  it('opens a tab when coming from another kind of diagram', () => {
    useWorkspaceStore.setState({ openTabs: ['plain'], activeTabId: 'plain' });
    openArchitectureLevel('shop', 'CONTAINER');
    expect(useWorkspaceStore.getState().openTabs).toEqual(['plain', 'cont']);
  });

  it('marks the boxes that have a level inside, and goes there', () => {
    const view: DiagramView = {
      diagramId: 'cont', archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'shop', edges: [],
      nodes: ['user', 'bank', 'api'].map((id) => ({ id: `vn-${id}`, elementId: id, x: 0, y: 0 })),
    };
    const built = buildArchitectureDiagramNodes({ diagramView: view, model: model(), isStandalone: false, activeTabId: 'cont' } as never);
    const enter = Object.fromEntries(built.map((n) => [n.domainId, (n.data as { onEnter?: () => void }).onEnter]));
    expect(enter.user).toBeUndefined();
    enter.api!();
    expect(useWorkspaceStore.getState().activeTabId).toBe('comp');
  });
});

describe('deleting an element', () => {
  it('takes its level diagrams along, in one step that brings them back', () => {
    useWorkspaceStore.setState({ openTabs: ['land', 'cont'], activeTabId: 'land' });
    expect(archDeletionImpact('land', 'shop')?.diagrams.sort()).toEqual(['API · Components', 'Shop · Containers', 'Shop · Context']);

    deleteArchElement('land', 'shop');
    expect(Object.keys(nodes()).sort()).toEqual(['code', 'dep', 'dyn', 'land', 'plain']);
    expect(useWorkspaceStore.getState().openTabs).toEqual(['land']);

    undoManager.undo('land');
    expect(nodes().cont?.name).toBe('Shop · Containers');
    expect(useModelStore.getState().model!.archElements?.shop?.name).toBe('Shop');
  });

  it('keeps them when asked to', () => {
    deleteArchElement('land', 'shop', { withDiagrams: false });
    expect(nodes().cont).toBeTruthy();
  });
});
