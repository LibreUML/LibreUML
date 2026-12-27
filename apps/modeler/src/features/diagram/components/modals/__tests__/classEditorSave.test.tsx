/** Saving the class editor is one undo step, in a project and in a loose file. */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

import SSoTClassEditorModal from '../SSoTClassEditorModal';
import { useUiStore } from '../../../../../store/uiStore';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useModelStore } from '../../../../../store/model.store';
import { useWorkspaceStore } from '../../../../../store/workspace.store';
import { getLocalModel } from '../../../../../store/standaloneModelOps';
import { undoManager } from '../../../../../core/undo/instance';
import type { SemanticModel } from '../../../../../core/domain/vfs/vfs.types';

const FILE = 'file-1';

const model = () => ({
  id: 'dm', name: 'M', version: '1', createdAt: 1, updatedAt: 1, packageNames: ['ventas'],
  packages: {}, interfaces: {}, enums: {}, dataTypes: {}, operations: {}, relations: {},
  actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {},
  classes: { person: { id: 'person', kind: 'CLASS', name: 'Persona', packageName: 'ventas', attributeIds: ['self'], operationIds: [] } },
  attributes: { self: { id: 'self', kind: 'ATTRIBUTE', name: 'jefe', type: 'Persona', visibility: 'private' } },
}) as unknown as SemanticModel;

function open(standalone: boolean) {
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
    nodes: {
      [FILE]: {
        id: FILE, name: 'C', type: 'FILE', parentId: null, diagramType: 'CLASS_DIAGRAM', extension: '.luml',
        isExternal: false, standalone, createdAt: 1, updatedAt: 1,
        ...(standalone ? { localModel: model() } : {}),
        content: { diagramId: FILE, nodes: [], edges: [] },
      },
    },
  } as never);
  useModelStore.getState().loadModel(model());
  useWorkspaceStore.setState({ activeTabId: FILE });
  useUiStore.getState().openSSoTClassEditor('person');
}

describe.each([
  { surface: 'project model', standalone: false, scope: 'global' },
  { surface: 'loose file', standalone: true, scope: FILE },
])('class editor — $surface', ({ standalone, scope }) => {
  beforeEach(() => open(standalone));

  const current = () => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);

  it('renames, renames the types that mention it and moves it out of its package in one step', () => {
    render(<SSoTClassEditorModal />);
    fireEvent.change(screen.getAllByDisplayValue('Persona')[0], { target: { value: 'Cliente' } });
    fireEvent.change(screen.getByDisplayValue('ventas'), { target: { value: '' } });
    act(() => { fireEvent.click(screen.getByText('modals.classEditor.save')); });

    expect(current().classes.person.name).toBe('Cliente');
    expect(current().classes.person.packageName).toBeUndefined();
    expect(current().attributes.self.type).toBe('Cliente');

    act(() => { undoManager.undo(scope); });
    expect(current().classes.person).toMatchObject({ name: 'Persona', packageName: 'ventas' });
    expect(current().attributes.self.type).toBe('Persona');
    expect(undoManager.canUndo(scope)).toBe(false);
  });
});
