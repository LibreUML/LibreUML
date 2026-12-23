/**
 * Going into an element opens ONE diagram per element and level, creating it the
 * first time, and it shares the repository instead of copying it.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import { openArchitectureLevel, reconcileArchitectureView } from '../controllers/architectureDiagram';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useModelStore } from '../../../../store/model.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { expensesModel } from '../../../../core/architecture/__tests__/fixtures';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

function modelWithExpenses(): SemanticModel {
  const a = expensesModel();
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
    useModelStore.getState().loadModel(modelWithExpenses());
    act(() => {
      useVFSStore.getState().loadProject({
        id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'g', semanticModel: modelWithExpenses(),
        nodes: { ctx: contextFile() }, createdAt: 1, updatedAt: 1,
      });
      useWorkspaceStore.getState().openTab('ctx');
    });
  });

  it('creates the container diagram of a system once, scoped to it, and opens it', () => {
    act(() => openArchitectureLevel('expenses', 'CONTAINER'));
    const created = files().filter((f) => f.id !== 'ctx');
    expect(created).toHaveLength(1);
    expect(created[0].content as DiagramView).toMatchObject({ archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'expenses' });
    expect(useWorkspaceStore.getState().activeTabId).toBe(created[0].id);
  });

  it('opens the same diagram the second time instead of creating another', () => {
    act(() => openArchitectureLevel('expenses', 'CONTAINER'));
    const first = useWorkspaceStore.getState().activeTabId;
    act(() => useWorkspaceStore.getState().openTab('ctx'));
    act(() => openArchitectureLevel('expenses', 'CONTAINER'));
    expect(files()).toHaveLength(2);
    expect(useWorkspaceStore.getState().activeTabId).toBe(first);
  });

  it('fills a newly opened level away from the canvas corner', () => {
    const empty = { diagramId: 'x', nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'expenses' };
    const filled = reconcileArchitectureView(empty, useModelStore.getState().model!)!;
    expect(Math.min(...filled.nodes.map((n) => n.x))).toBeGreaterThan(0);
    expect(Math.min(...filled.nodes.map((n) => n.y))).toBeGreaterThan(0);
    // What arrives later is placed beside what is there, not shifted again.
    const one = { ...filled, nodes: filled.nodes.slice(0, 1) };
    const refilled = reconcileArchitectureView(one, useModelStore.getState().model!)!;
    expect(refilled.nodes[0]).toEqual(one.nodes[0]);
    // Rows are 210 apart from the origin; a second margin would knock them off.
    expect(refilled.nodes.slice(1).map((n) => n.y % 210)).toEqual(refilled.nodes.slice(1).map(() => 0));
  });

  it('opens the context of a system as its own diagram, apart from its containers', () => {
    act(() => openArchitectureLevel('expenses', 'CONTAINER'));
    act(() => useWorkspaceStore.getState().openTab('ctx'));
    act(() => openArchitectureLevel('expenses', 'SYSTEM_CONTEXT'));
    const active = files().find((f) => f.id === useWorkspaceStore.getState().activeTabId)!;
    expect(active.content as DiagramView).toMatchObject({ archLevel: 'SYSTEM_CONTEXT', archScopeId: 'expenses' });
    expect(files()).toHaveLength(3);
  });

  it('opens components from a container, and nothing from an element with no deeper level', () => {
    act(() => openArchitectureLevel('app', 'COMPONENT'));
    expect(files().some((f) => (f.content as DiagramView).archLevel === 'COMPONENT' && (f.content as DiagramView).archScopeId === 'app')).toBe(true);
    const before = files().length;
    act(() => openArchitectureLevel('ui', 'COMPONENT'));
    act(() => openArchitectureLevel('user', 'SYSTEM_CONTEXT'));
    expect(files()).toHaveLength(before);
  });
});
