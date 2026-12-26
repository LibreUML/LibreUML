/**
 * The Model Explorer lists actors, use cases and entities, and can remove them.
 * It used to list only classifiers, so a use case model read as empty.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import '../../../../../i18n/config';
import i18n from '../../../../../i18n/config';
import ModelElementSections from '../modelExplorer/ModelElementSections';
import { countOtherElements } from '../modelExplorer/elementKinds';
import { DRAG_TYPE_EXISTING } from '../../../../../canvas/hooks/useKonvaDnD';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useModelStore } from '../../../../../store/model.store';
import { useUiStore } from '../../../../../store/uiStore';
import type { LibreUMLProject, SemanticModel } from '../../../../../core/domain/vfs/vfs.types';

const FILE_ID = 'file-1';

const model = (): SemanticModel => ({
  id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
  attributes: {}, operations: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {},
  artifacts: {}, packageNames: [], createdAt: 0, updatedAt: 0,
  actors: {
    a2: { id: 'a2', name: 'Actor 10', kind: 'ACTOR' },
    a1: { id: 'a1', name: 'Actor 2', kind: 'ACTOR' },
  },
  useCases: { u: { id: 'u', name: 'Pagar', kind: 'USECASE' } },
  relations: { r: { id: 'r', kind: 'ASSOCIATION', sourceId: 'a1', targetId: 'u' } },
});

beforeEach(async () => {
  cleanup();
  await i18n.changeLanguage('es');
  const project: LibreUMLProject = {
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 0, updatedAt: 0,
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'D.luml', type: 'FILE', parentId: null, diagramType: 'USE_CASE_DIAGRAM',
        extension: '.luml', isExternal: false, standalone: true, createdAt: 0, updatedAt: 0, localModel: model(),
        content: {
          diagramId: FILE_ID,
          nodes: [{ id: 'vn-a', elementId: 'a1', x: 0, y: 0 }, { id: 'vn-u', elementId: 'u', x: 0, y: 0 }],
          edges: [{ id: 've', relationId: 'r' }],
        },
      } as never,
    },
  };
  useVFSStore.getState().loadProject(project);
  useModelStore.setState({ model: model() });
  useUiStore.setState({ activeModal: null, editingId: null });
});

const file = () => useVFSStore.getState().project!.nodes[FILE_ID] as never as {
  localModel: SemanticModel;
  content: { nodes: unknown[]; edges: unknown[] };
};

describe('Model Explorer: actors and use cases', () => {
  it('lists each kind in its own folder, in natural order, leaving empty kinds out', () => {
    render(<ModelElementSections model={model()} />);
    expect(screen.getByText('Actores')).toBeTruthy();
    expect(screen.getByText('Casos de uso')).toBeTruthy();
    expect(screen.queryByText('Entidades de dominio')).toBeNull();
    const names = screen.getAllByText(/^(Actor \d+|Pagar)$/).map((n) => n.textContent);
    expect(names).toEqual(['Actor 2', 'Actor 10', 'Pagar']);
    expect(countOtherElements(model())).toBe(3);
  });

  it('drags an element out by its id', () => {
    render(<ModelElementSections model={model()} />);
    const data: Record<string, string> = {};
    fireEvent.dragStart(screen.getByText('Pagar').closest('[draggable="true"]')!, {
      dataTransfer: { setData: (type: string, value: string) => { data[type] = value; } },
    });
    expect(data[DRAG_TYPE_EXISTING]).toBe('u');
  });

  it('opens the properties on double click', () => {
    render(<ModelElementSections model={model()} />);
    fireEvent.doubleClick(screen.getByText('Actor 2'));
    expect(useUiStore.getState()).toMatchObject({ activeModal: 'actor-props', editingId: 'a1' });
  });

  it('asks before deleting from a project', () => {
    render(<ModelElementSections model={model()} />);
    fireEvent.contextMenu(screen.getByText('Actor 2'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Eliminar del Proyecto' }));
    expect(useUiStore.getState()).toMatchObject({ activeModal: 'global-delete', editingId: 'a1' });
  });

  it('deletes from a standalone file the element, its relations and its shapes', () => {
    render(<ModelElementSections model={file().localModel} standaloneFileId={FILE_ID} />);
    fireEvent.contextMenu(screen.getByText('Actor 2'));
    act(() => {
      fireEvent.click(screen.getByRole('menuitem', { name: /Eliminar/ }));
    });
    expect(file().localModel.actors!.a1).toBeUndefined();
    expect(file().localModel.relations.r).toBeUndefined();
    expect(file().content.nodes).toHaveLength(1);
    expect(file().content.edges).toHaveLength(0);
  });

  it.each([
    ['deleteActor', 'a1', 'actors'],
    ['deleteUseCase', 'u', 'useCases'],
  ] as const)('%s removes the element and its relations from the project model', (action, id, bag) => {
    useModelStore.getState()[action](id);
    const after = useModelStore.getState().model!;
    expect(after[bag]![id]).toBeUndefined();
    expect(after.relations.r).toBeUndefined();
  });
});
