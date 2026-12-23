/** Drawing an element that already exists, against the real stores. */
import { beforeEach, describe, expect, it } from 'vitest';
import { placeArchElement, reconcileArchitectureView } from '../controllers/architectureDiagram';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const archElements = {
  app: { id: 'app', viewpoint: 'C4', type: 'CONTAINER', name: 'App', parentId: 'expenses' },
  expenses: { id: 'expenses', viewpoint: 'C4', type: 'SYSTEM', name: 'Gastos' },
  bank: { id: 'bank', viewpoint: 'C4', type: 'SYSTEM', name: 'Bank', external: true },
  screens: { id: 'screens', viewpoint: 'C4', type: 'COMPONENT', name: 'Screens', parentId: 'app' },
};

const file = (id: string, diagramType: string, extra: object = {}) =>
  ({
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType, isExternal: false, standalone: false,
    content: { diagramId: id, nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'expenses' },
    createdAt: 1, updatedAt: 1, ...extra,
  }) as unknown as VFSFile;

const drawn = (id: string) =>
  ((useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView).nodes.map((n) => n.elementId);

describe('placeArchElement', () => {
  beforeEach(() => {
    const model = { archElements, archRelations: {} } as unknown as SemanticModel;
    useModelStore.setState({ model });
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', createdAt: 1, updatedAt: 1,
      nodes: {
        cont: file('cont', 'ARCHITECTURE_DIAGRAM'),
        cls: file('cls', 'CLASS_DIAGRAM'),
        alone: file('alone', 'ARCHITECTURE_DIAGRAM', { standalone: true, content: { diagramId: 'alone', nodes: [], edges: [] }, localModel: { archElements: { own: { id: 'own', viewpoint: 'C4', type: 'SYSTEM', name: 'Own' } } } }),
      },
    });
    useModelStore.setState({ model });
    undoManager.clear();
  });

  it('draws an unrelated neighbour, which then stays, and one undo takes it away', () => {
    expect(placeArchElement('cont', 'bank', { x: 5, y: 6 })).toBe('placed');
    expect(drawn('cont')).toEqual(['bank']);
    const view = (useVFSStore.getState().project!.nodes.cont as VFSFile).content as DiagramView;
    expect(view.nodes[0]).toMatchObject({ x: 5, y: 6 });
    const next = reconcileArchitectureView(view, useModelStore.getState().model!);
    expect(next!.nodes.map((n) => n.elementId).sort()).toEqual(['app', 'bank']);
    undoManager.undo('cont');
    expect(drawn('cont')).toEqual([]);
  });

  it('refuses what the level does not show, what is already there and other diagrams', () => {
    expect(placeArchElement('cont', 'screens', { x: 0, y: 0 })).toBe('notShown');
    expect(placeArchElement('cont', 'expenses', { x: 0, y: 0 })).toBe('notShown');
    expect(placeArchElement('cont', 'nobody', { x: 0, y: 0 })).toBe('notShown');
    expect(placeArchElement('cls', 'bank', { x: 0, y: 0 })).toBe('notHere');
    expect(drawn('cont')).toEqual([]);
    placeArchElement('cont', 'bank', { x: 0, y: 0 });
    expect(placeArchElement('cont', 'bank', { x: 0, y: 0 })).toBe('already');
    expect(drawn('cont')).toEqual(['bank']);
  });

  it('reads a standalone file from its own repository', () => {
    expect(placeArchElement('alone', 'bank', { x: 0, y: 0 })).toBe('notShown');
    expect(placeArchElement('alone', 'own', { x: 0, y: 0 })).toBe('placed');
  });
});
