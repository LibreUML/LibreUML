/**
 * Going into an element opens ONE diagram per element and level, creating it the
 * first time, and it shares the repository instead of copying it.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import { openArchitectureLevel } from '../controllers/architectureDiagram';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useModelStore } from '../../../../store/model.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { tarroModel } from '../../../../core/architecture/__tests__/fixtures';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

function modelWithTarro(): SemanticModel {
  const a = tarroModel();
  return {
    id: 'g', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
    attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
    components: {}, nodes: {}, artifacts: {}, relations: {}, createdAt: 1, updatedAt: 1,
    archElements: a.elements, archRelations: a.relations,
  } as SemanticModel;
}

const contextFile = (): VFSFile => ({
  id: 'ctx', type: 'FILE', name: 'Contexto', parentId: null, extension: '.luml',
  diagramType: 'ARCHITECTURE_DIAGRAM', isExternal: false, standalone: false,
  content: { diagramId: 'ctx', nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'CONTEXT' },
  createdAt: 1, updatedAt: 1,
} as VFSFile);

const files = () =>
  Object.values(useVFSStore.getState().project!.nodes).filter((n): n is VFSFile => n.type === 'FILE');

describe('openArchitectureLevel', () => {
  beforeEach(() => {
    useModelStore.getState().loadModel(modelWithTarro());
    act(() => {
      useVFSStore.getState().loadProject({
        id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'g', semanticModel: modelWithTarro(),
        nodes: { ctx: contextFile() }, createdAt: 1, updatedAt: 1,
      });
      useWorkspaceStore.getState().openTab('ctx');
    });
  });

  it('creates the container diagram of a system once, scoped to it, and opens it', () => {
    act(() => openArchitectureLevel('tarro'));
    const created = files().filter((f) => f.id !== 'ctx');
    expect(created).toHaveLength(1);
    expect(created[0].content as DiagramView).toMatchObject({ archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'tarro' });
    expect(useWorkspaceStore.getState().activeTabId).toBe(created[0].id);
  });

  it('opens the same diagram the second time instead of creating another', () => {
    act(() => openArchitectureLevel('tarro'));
    const first = useWorkspaceStore.getState().activeTabId;
    act(() => useWorkspaceStore.getState().openTab('ctx'));
    act(() => openArchitectureLevel('tarro'));
    expect(files()).toHaveLength(2);
    expect(useWorkspaceStore.getState().activeTabId).toBe(first);
  });

  it('opens components from a container, and nothing from an element with no deeper level', () => {
    act(() => openArchitectureLevel('app'));
    expect(files().some((f) => (f.content as DiagramView).archLevel === 'COMPONENT' && (f.content as DiagramView).archScopeId === 'app')).toBe(true);
    const before = files().length;
    act(() => openArchitectureLevel('ui'));
    act(() => openArchitectureLevel('user'));
    expect(files()).toHaveLength(before);
  });
});
