/**
 * ArchitectureRepositoryPanel — renders the repository tree against the REAL
 * stores: nesting, "drawn in" counts, edit on click, go-to-diagram on dblclick.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import ArchitectureRepositoryPanel from '../ArchitectureRepositoryPanel';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useModelStore } from '../../../../../store/model.store';
import { useWorkspaceStore } from '../../../../../store/workspace.store';
import { useUiStore } from '../../../../../store/uiStore';
import { expensesModel } from '../../../../../core/architecture/__tests__/fixtures';
import type { LibreUMLProject, SemanticModel, VFSFile } from '../../../../../core/domain/vfs/vfs.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function semantic(): SemanticModel {
  const arch = expensesModel();
  return {
    id: 'global', name: 'M', version: '1.0.0',
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
    attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
    objectInstances: {}, components: {}, nodes: {}, artifacts: {},
    lifelines: {}, messages: {}, interactionFragments: {}, gates: {}, relations: {},
    archElements: arch.elements, archRelations: arch.relations,
    createdAt: 1, updatedAt: 1,
  } as SemanticModel;
}

function project(): LibreUMLProject {
  const ctx = {
    id: 'ctx', type: 'FILE', name: 'Contexto', parentId: null, extension: '.luml',
    diagramType: 'ARCHITECTURE_DIAGRAM', isExternal: false, standalone: false,
    content: {
      diagramId: 'ctx',
      nodes: [
        { id: 'v1', elementId: 'user', x: 0, y: 0 },
        { id: 'v2', elementId: 'expenses', x: 0, y: 0 },
      ],
      edges: [],
    },
    createdAt: 1, updatedAt: 1,
  } as unknown as VFSFile;
  return {
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global',
    semanticModel: semantic(), nodes: { ctx }, createdAt: 1, updatedAt: 1,
  };
}

describe('ArchitectureRepositoryPanel', () => {
  beforeEach(() => {
    useModelStore.getState().loadModel(semantic());
    useWorkspaceStore.setState({ openTabs: [], activeTabId: null });
    useUiStore.setState({ activeModal: null, editingId: null });
    act(() => useVFSStore.getState().loadProject(project()));
  });

  it('renders nothing when the repository is empty', () => {
    act(() => useModelStore.getState().loadModel({ ...semantic(), archElements: {}, archRelations: {} }));
    const { container } = render(<ArchitectureRepositoryPanel />);
    expect(container.querySelector('[data-testid="arch-repository"]')).toBeNull();
  });

  it('lists every element nested under its parent, with where it is drawn', () => {
    render(<ArchitectureRepositoryPanel />);
    for (const name of ['Usuario', 'Gastos', 'App móvil', 'Base local', 'Pantallas']) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    // Drawn in one diagram: the count. Never drawn: the marker.
    expect(screen.getByTestId('arch-repo-row-user').textContent).toContain('▣1');
    expect(screen.getByTestId('arch-repo-row-app').textContent).toContain('∅');
    // Relations of `app`: r1, r2, r3, r4.
    expect(screen.getByTestId('arch-repo-row-app').textContent).toContain('↔4');
  });

  it('hides the parts of a collapsed element', () => {
    render(<ArchitectureRepositoryPanel />);
    const row = screen.getByTestId('arch-repo-row-expenses');
    act(() => {
      fireEvent.click(row.querySelector('button')!);
    });
    expect(screen.queryByText('App móvil')).toBeNull();
    // Collapsing does not open the editor.
    expect(useUiStore.getState().activeModal).toBeNull();
  });

  it('opens the element editor on click and its diagram from the mark at the end of the row', () => {
    render(<ArchitectureRepositoryPanel />);
    act(() => {
      fireEvent.click(screen.getByTestId('arch-repo-row-expenses'));
    });
    expect(useUiStore.getState().activeModal).toBe('arch-element-props');
    expect(useUiStore.getState().editingId).toBe('expenses');

    useUiStore.setState({ activeModal: null, editingId: null });
    act(() => {
      fireEvent.click(within(screen.getByTestId('arch-repo-row-expenses')).getByRole('button', { name: /openDiagram|diagram of/i }));
    });
    expect(useWorkspaceStore.getState().activeTabId).toBe('ctx');
    // Going there is not also editing.
    expect(useUiStore.getState().activeModal).toBeNull();
  });

  it('can be dragged, carrying the element it stands for', () => {
    render(<ArchitectureRepositoryPanel />);
    const data: Record<string, string> = {};
    fireEvent.dragStart(screen.getByTestId('arch-repo-row-user'), {
      dataTransfer: { setData: (k: string, v: string) => { data[k] = v; } },
    });
    expect(data).toEqual({ 'application/libreuml-arch-element': 'user' });
  });

  it('shows a standalone file its own repository, not the project one', () => {
    const own = project();
    own.nodes.alone = {
      ...(own.nodes.ctx as VFSFile), id: 'alone', name: 'Suelto', standalone: true,
      content: { diagramId: 'alone', nodes: [], edges: [] },
      localModel: { ...semantic(), archElements: { z: { id: 'z', viewpoint: 'C4', type: 'SYSTEM', name: 'Aparte' } }, archRelations: {} },
    } as VFSFile;
    act(() => {
      useVFSStore.getState().loadProject(own);
      useWorkspaceStore.setState({ openTabs: ['alone'], activeTabId: 'alone' });
    });
    render(<ArchitectureRepositoryPanel />);
    expect(screen.getByText('Aparte')).toBeTruthy();
    expect(screen.queryByText('Gastos')).toBeNull();
  });
});
