/** "Delete from Model" on a traced use case or class clears the trace (ADR-0010). */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useNodeActions } from '../useNodeActions';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import { undoManager } from '../../../core/undo/instance';
import type { LibreUMLProject, SemanticModel } from '../../../core/domain/vfs/vfs.types';

const FILE = 'file-1';

const baseModel = () =>
  ({
    id: 'dm-1', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {},
    dataTypes: {}, attributes: {}, operations: {}, actors: {},
    useCases: { u: { id: 'u', kind: 'USE_CASE', name: 'Save' } },
    relations: {}, packageNames: [], createdAt: 1, updatedAt: 1,
    archElements: { app: { id: 'app', viewpoint: 'C4', type: 'CONTAINER', name: 'App', traces: ['u'] } },
  }) as unknown as SemanticModel;

const baseProject = (standalone: boolean) =>
  ({
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE]: {
        id: FILE, name: 'A.luml', type: 'FILE', parentId: null,
        diagramType: 'USE_CASE_DIAGRAM', extension: '.luml', isExternal: false, standalone,
        content: { diagramId: FILE, nodes: [{ id: 'vn', elementId: 'u', x: 0, y: 0 }], edges: [] },
        ...(standalone ? { localModel: baseModel() } : {}),
        createdAt: 1, updatedAt: 1,
      },
    },
    createdAt: 1, updatedAt: 1,
  }) as unknown as LibreUMLProject;

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('deleteElementFromModel — traced element (%s)', (_label, standalone) => {
  beforeEach(() => {
    undoManager.clear();
    useVFSStore.getState().loadProject(baseProject(standalone));
    if (!standalone) useModelStore.getState().loadModel(baseModel());
  });

  it('leaves no trace to the deleted use case', () => {
    const model = () => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
    renderHook(() => useNodeActions({ activeTabId: FILE, isStandalone: standalone, updateFileContent: () => {} }))
      .result.current.deleteElementFromModel('vn');
    expect(model().useCases!.u).toBeUndefined();
    expect(model().archElements!.app.traces).toBeUndefined();
  });
});
