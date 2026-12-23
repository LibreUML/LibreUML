/** The quick linker on architecture diagrams, against the real stores. */
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { quickLinkArch } from '../controllers/architectureDiagram';
import { useQuickLinker } from '../../../../hooks/canvas/useQuickLinker';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useUiStore } from '../../../../store/uiStore';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const model = () =>
  ({
    archElements: {
      expenses: { id: 'expenses', viewpoint: 'C4', type: 'SYSTEM', name: 'Gastos' },
      user: { id: 'user', viewpoint: 'C4', type: 'PERSON', name: 'User' },
    },
    archRelations: {}, updatedAt: 1,
  }) as unknown as SemanticModel;

const file = (id: string, standalone: boolean) =>
  ({
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
    isExternal: false, standalone, createdAt: 1, updatedAt: 1,
    content: { diagramId: id, nodes: [{ id: 'vn', elementId: 'user', x: 0, y: 0 }], edges: [], archViewpoint: 'C4', archLevel: 'CONTEXT' },
    ...(standalone ? { localModel: model() } : {}),
  }) as unknown as VFSFile;

const view = (id: string) => (useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView;

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('quick linker on an architecture diagram (%s)', (_label, standalone) => {
  const current = () =>
    standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!;
  const elements = () => Object.values(current().archElements ?? {});
  const relations = () => Object.values(current().archRelations ?? {});

  beforeEach(() => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', nodes: { f: file('f', standalone) }, createdAt: 1, updatedAt: 1,
    });
    useModelStore.setState({ model: model() });
    useUiStore.setState({ activeModal: null, editingId: null });
    undoManager.clear();
  });

  it('creates the element where the line ended and the relationship to it, undone at once', () => {
    const id = quickLinkArch('f', 'vn', 'arch_system', 'Bank', { x: 30, y: 40 })!;
    expect(elements()).toHaveLength(3);
    const bank = elements().find((e) => e.name === 'Bank')!;
    expect(relations()).toMatchObject([{ id, sourceId: 'user', targetId: bank.id, label: '' }]);
    expect(view('f').nodes[1]).toMatchObject({ elementId: bank.id, x: 30, y: 40 });
    expect(useUiStore.getState()).toMatchObject({ activeModal: 'arch-relation-props', editingId: id });

    undoManager.undo(standalone ? 'f' : 'global');
    expect(elements()).toHaveLength(2);
    expect(relations()).toHaveLength(0);
    expect(view('f').nodes).toHaveLength(1);
  });

  it('writes nothing for a type the level cannot create', () => {
    expect(quickLinkArch('f', 'vn', 'arch_container', 'App', { x: 0, y: 0 })).toBeNull();
    expect(elements()).toHaveLength(2);
    expect(view('f').nodes).toHaveLength(1);
  });

  it('is what the quick linker does on this kind of diagram', () => {
    renderHook(() => useQuickLinker({ activeTabId: 'f' })).result.current.createNodeAndConnect('vn', 'arch_system', { x: 500, y: 500 });
    expect(elements().map((e) => e.name)).toContain('System 1');
    expect(relations()).toHaveLength(1);
    expect(Object.values(current().relations ?? {})).toHaveLength(0);
  });
});
