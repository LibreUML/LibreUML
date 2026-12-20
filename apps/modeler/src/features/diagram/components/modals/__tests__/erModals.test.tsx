/**
 * F8 — ER property modals. Drive the real stores (project-backed and
 * standalone). Without an i18n instance `t()` returns the key, so
 * controls are found by key.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

import ErEntityPropsModal from '../ErEntityPropsModal';
import ErRelationshipPropsModal from '../ErRelationshipPropsModal';
import ErParticipationPropsModal from '../ErParticipationPropsModal';
import { useUiStore } from '../../../../../store/uiStore';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useModelStore } from '../../../../../store/model.store';
import { useWorkspaceStore } from '../../../../../store/workspace.store';
import { getLocalModel } from '../../../../../store/standaloneModelOps';
import { undoManager } from '../../../../../core/undo/instance';
import type { DiagramView, LibreUMLProject, SemanticModel } from '../../../../../core/domain/vfs/vfs.types';

const FILE = 'file-1';

const viewOf = () =>
  (useVFSStore.getState().project!.nodes[FILE] as unknown as { content: DiagramView }).content;

function baseModel(): SemanticModel {
  const now = Date.now();
  return {
    id: 'dm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {},
    dataTypes: {}, attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
    activityPartitions: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {},
    lifelines: {}, messages: {}, interactionFragments: {}, gates: {},
    erEntities: {
      A: { id: 'A', kind: 'ER_ENTITY', name: 'Student', attributeIds: ['k'] },
      B: { id: 'B', kind: 'ER_ENTITY', name: 'Course', attributeIds: [] },
    },
    erAttributes: { k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true, dataType: 'INT' } },
    erRelationships: { R: { id: 'R', kind: 'ER_RELATIONSHIP', name: 'enrolls', attributeIds: [] } },
    erSpecializations: {},
    relations: {
      pA: { id: 'pA', kind: 'ER_PARTICIPATION', sourceId: 'R', targetId: 'A', erParticipation: { min: 0, max: null } },
      pB: { id: 'pB', kind: 'ER_PARTICIPATION', sourceId: 'R', targetId: 'B', erParticipation: { min: 1, max: 1 } },
    },
    createdAt: now, updatedAt: now,
  } as unknown as SemanticModel;
}

function project(standalone: boolean): LibreUMLProject {
  const now = Date.now();
  return {
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
    nodes: {
      [FILE]: {
        id: FILE, name: 'ER.luml', type: 'FILE', parentId: null, diagramType: 'ER_DIAGRAM',
        extension: '.luml', isExternal: false, standalone,
        content: {
          diagramId: FILE,
          nodes: [
            { id: 'vA', elementId: 'A', x: 0, y: 0 },
            { id: 'vB', elementId: 'B', x: 500, y: 0 },
            { id: 'vR', elementId: 'R', x: 250, y: 0 },
          ],
          edges: [],
        },
        ...(standalone ? { localModel: baseModel() } : {}),
        createdAt: now, updatedAt: now,
      } as never,
    },
    createdAt: now, updatedAt: now,
  } as never;
}

describe.each([['project-backed', false], ['standalone', true]] as const)('ER modals (%s)', (_l, standalone) => {
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);

  beforeEach(() => {
    undoManager.clear();
    useVFSStore.getState().loadProject(project(standalone));
    if (!standalone) useModelStore.getState().loadModel(baseModel());
    useWorkspaceStore.setState({ activeTabId: FILE } as never);
    useUiStore.setState({ activeModal: null, editingId: null } as never);
  });

  it('entity modal: renames, marks weak, edits attributes, saves and syncs the diagram', () => {
    useUiStore.getState().openErEntityProps('A');
    render(<ErEntityPropsModal />);

    expect((screen.getAllByLabelText('er.modal.name')[0] as HTMLInputElement).value).toBe('Student');
    fireEvent.change(screen.getAllByLabelText('er.modal.name')[0], { target: { value: 'Pupil' } });
    fireEvent.click(screen.getByLabelText('er.modal.weakEntity'));

    fireEvent.click(screen.getByText('er.modal.addAttribute'));
    const rows = screen.getAllByTestId('er-attr-row');
    expect(rows).toHaveLength(2);
    fireEvent.change(within(rows[1]).getByLabelText('er.modal.attributeName'), { target: { value: 'phone' } });
    fireEvent.click(within(rows[1]).getByTitle('er.modal.multivalued'));

    fireEvent.click(screen.getByText('er.modal.save'));

    const a = model().erEntities!.A;
    expect(a.name).toBe('Pupil');
    expect(a.isWeak).toBe(true);
    const attrs = a.attributeIds.map((id) => model().erAttributes![id]);
    expect(attrs.map((x) => x.name)).toEqual(['id', 'phone']);
    expect(attrs[0]).toMatchObject({ id: 'k', isKey: true, dataType: 'INT' }); // existing id kept
    expect(attrs[1].isMultivalued).toBe(true);
    // Chen: the key and the new attribute get their ovals in the same save.
    const ovals = () => viewOf().nodes.filter((n) => model().erAttributes?.[n.elementId]);
    expect(ovals()).toHaveLength(2);

    // One single Ctrl+Z takes back name, weak flag, attributes and ovals.
    undoManager.undo(standalone ? FILE : 'global');
    expect(model().erEntities!.A).toMatchObject({ name: 'Student', attributeIds: ['k'] });
    expect(model().erEntities!.A.isWeak).toBeFalsy();
    expect(ovals()).toHaveLength(0);
    expect(useUiStore.getState().activeModal).toBeNull();
  });

  it('entity modal: dropping a row deletes the attribute from the model', () => {
    useUiStore.getState().openErEntityProps('A');
    render(<ErEntityPropsModal />);
    fireEvent.click(screen.getByLabelText('er.modal.removeAttribute'));
    fireEvent.click(screen.getByText('er.modal.save'));
    expect(model().erAttributes!.k).toBeUndefined();
    expect(model().erEntities!.A.attributeIds).toEqual([]);
  });

  it('entity modal: cancel changes nothing', () => {
    useUiStore.getState().openErEntityProps('A');
    render(<ErEntityPropsModal />);
    fireEvent.change(screen.getAllByLabelText('er.modal.name')[0], { target: { value: 'X' } });
    fireEvent.click(screen.getByText('er.modal.cancel'));
    expect(model().erEntities!.A.name).toBe('Student');
    expect(undoManager.getUndoStack(standalone ? FILE : 'global')).toHaveLength(0);
  });

  it('relationship modal: lists participants, edits role and cardinality, flags identifying', () => {
    useUiStore.getState().openErRelationshipProps('R');
    render(<ErRelationshipPropsModal />);
    const parts = screen.getAllByTestId('er-part-row');
    expect(parts.map((p) => p.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Student'), expect.stringContaining('Course')]));

    const first = parts.find((p) => p.textContent?.includes('Student'))!;
    fireEvent.change(within(first).getByLabelText('er.modal.role'), { target: { value: 'learner' } });
    fireEvent.change(within(first).getByLabelText('er.modal.min'), { target: { value: '1' } });
    fireEvent.change(within(first).getByLabelText('er.modal.max'), { target: { value: '5' } });
    fireEvent.click(screen.getByLabelText('er.modal.identifying'));
    fireEvent.click(screen.getByText('er.modal.save'));

    expect(model().relations.pA.erParticipation).toEqual({ min: 1, max: 5, role: 'learner' });
    expect(model().relations.pB.erParticipation).toEqual({ min: 1, max: 1 }); // untouched
    expect(model().erRelationships!.R.isIdentifying).toBe(true);
    // One single Ctrl+Z takes back roles, cardinality and the identifying flag.
    undoManager.undo(standalone ? FILE : 'global');
    expect(model().relations.pA.erParticipation).toEqual({ min: 0, max: null });
    expect(model().erRelationships!.R.isIdentifying).toBeFalsy();
  });

  it('relationship modal: an invalid max blocks Save', () => {
    useUiStore.getState().openErRelationshipProps('R');
    render(<ErRelationshipPropsModal />);
    const first = screen.getAllByTestId('er-part-row').find((p) => p.textContent?.includes('Student'))!;
    fireEvent.change(within(first).getByLabelText('er.modal.min'), { target: { value: '3' } });
    fireEvent.change(within(first).getByLabelText('er.modal.max'), { target: { value: '1' } }); // max < min
    // Saving is blocked while the typed value is invalid: nothing is persisted.
    const save = screen.getByText('er.modal.save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(within(first).getByRole('alert').textContent).toBe('er.modal.invalidCardinality');
    fireEvent.click(save);
    expect(model().relations.pA.erParticipation).toMatchObject({ min: 0, max: null });

    fireEvent.change(within(first).getByLabelText('er.modal.max'), { target: { value: '7' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(model().relations.pA.erParticipation).toMatchObject({ min: 3, max: 7 });
  });

  it('participation modal: presets, role and total/partial hint', () => {
    useUiStore.getState().openErParticipationProps('pA');
    render(<ErParticipationPropsModal />);
    expect(screen.getByText(/\(0,N\) ·/)).toBeTruthy();
    fireEvent.click(screen.getByText('(1,N)'));
    expect(screen.getByText(/er\.modal\.total/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('er.modal.role'), { target: { value: 'boss' } });
    fireEvent.click(screen.getByText('er.modal.save'));
    expect(model().relations.pA.erParticipation).toEqual({ min: 1, max: null, role: 'boss' });
  });

  it('renders nothing for another modal or a missing element', () => {
    useUiStore.getState().openErEntityProps('A');
    const { container } = render(<ErRelationshipPropsModal />);
    expect(container.innerHTML).toBe('');
    expect(document.querySelector('[data-testid="er-relationship-props"]')).toBeNull();
  });
});
