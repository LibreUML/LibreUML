/**
 * F7 — creating participations and deleting ER elements, through the real
 * hooks and both store surfaces (project-backed and standalone).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useNodeActions } from '../useNodeActions';
import { useCanvasEventHandlers } from '../useCanvasEventHandlers';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel, standaloneModelOps } from '../../../store/standaloneModelOps';
import { undoManager } from '../../../core/undo/instance';
import type { LibreUMLProject, SemanticModel } from '../../../core/domain/vfs/vfs.types';

const FILE = 'file-1';

function baseModel(): SemanticModel {
  const now = Date.now();
  return {
    id: 'dm-1', name: 'M', version: '1.0.0', packages: {},
    classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
    actors: {}, useCases: {}, activityNodes: {}, activityPartitions: {},
    objectInstances: {}, components: {}, nodes: {}, artifacts: {}, lifelines: {}, messages: {},
    activations: {}, interactionFragments: {}, stateInvariants: {}, interactionUses: {}, gates: {},
    erEntities: {
      A: { id: 'A', kind: 'ER_ENTITY', name: 'Student', attributeIds: ['k'] },
      B: { id: 'B', kind: 'ER_ENTITY', name: 'Course', attributeIds: [] },
    },
    erAttributes: { k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true } },
    erRelationships: { R: { id: 'R', kind: 'ER_RELATIONSHIP', name: 'enrolls', attributeIds: [] } },
    erSpecializations: {},
    relations: {},
    packageNames: [], createdAt: now, updatedAt: now,
  } as unknown as SemanticModel;
}

function baseProject(standalone: boolean): LibreUMLProject {
  const now = Date.now();
  return {
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE]: {
        id: FILE, name: 'ER.luml', type: 'FILE', parentId: null,
        diagramType: 'ER_DIAGRAM', extension: '.luml', isExternal: false, standalone,
        content: {
          diagramId: FILE,
          nodes: [
            { id: 'vA', elementId: 'A', x: 0, y: 0 },
            { id: 'vB', elementId: 'B', x: 400, y: 0 },
            { id: 'vR', elementId: 'R', x: 200, y: 0 },
            { id: 'vk', elementId: 'k', x: 10, y: -60, parentPackageId: 'vA' },
          ],
          edges: [],
        },
        ...(standalone ? { localModel: baseModel() } : {}),
        createdAt: now, updatedAt: now,
      } as any,
    },
    createdAt: now, updatedAt: now,
  } as any;
}

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('ER diagram actions (%s)', (_label, standalone) => {
  beforeEach(() => {
    undoManager.clear();
    useVFSStore.getState().loadProject(baseProject(standalone));
    if (!standalone) useModelStore.getState().loadModel(baseModel());
  });

  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  const view = () => (useVFSStore.getState().project!.nodes[FILE] as any).content as { nodes: any[]; edges: any[] };
  const handlers = () =>
    renderHook(() => useCanvasEventHandlers({ activeTabId: FILE, isStandalone: standalone })).result.current;
  const actions = () =>
    renderHook(() => useNodeActions({ activeTabId: FILE, isStandalone: standalone, updateFileContent: () => {} })).result.current;
  const connect = (source: string, target: string, extra: object = {}) =>
    handlers().onConnect({ source, target, sourceHandle: null, targetHandle: null, ...extra } as never);
  const participations = () => Object.values(model().relations).filter((r) => r.kind === 'ER_PARTICIPATION');

  it('drawing relationship → entity creates a participation and its view edge in one step', () => {
    connect('vR', 'vA');
    const [p] = participations();
    expect(p).toMatchObject({ sourceId: 'R', targetId: 'A', erParticipation: { min: 0, max: null } });
    expect(view().edges).toHaveLength(1);
    expect(view().edges[0].relationId).toBe(p.id);
  });

  it('drawing entity → relationship normalizes the direction and swaps the anchors', () => {
    const a = { nodeId: 'vA', x: 1, y: 2 } as never;
    const b = { nodeId: 'vR', x: 3, y: 4 } as never;
    connect('vA', 'vR', { sourceAnchor: a, targetAnchor: b });
    const [p] = participations();
    expect(p).toMatchObject({ sourceId: 'R', targetId: 'A' });
    expect(view().edges[0]).toMatchObject({ sourceAnchor: b, targetAnchor: a });
  });

  it('second participation defaults to (1,1) so a new binary reads one-to-many', () => {
    connect('vR', 'vA');
    connect('vR', 'vB');
    expect(participations().map((p) => p.erParticipation)).toEqual([
      { min: 0, max: null },
      { min: 1, max: 1 },
    ]);
  });

  it('rejects entity–entity and attribute lines without touching anything', () => {
    connect('vA', 'vB');
    connect('vk', 'vA');
    expect(participations()).toHaveLength(0);
    expect(view().edges).toHaveLength(0);
  });

  it('undo removes the participation and the edge together', () => {
    connect('vR', 'vA');
    undoManager.undo(standalone ? FILE : 'global');
    expect(participations()).toHaveLength(0);
    expect(view().edges).toHaveLength(0);
  });

  it('deleting an entity from the model takes its attributes, its participations and their view nodes', () => {
    connect('vR', 'vA');
    connect('vR', 'vB');
    actions().deleteElementFromModel('vA');

    expect(model().erEntities!.A).toBeUndefined();
    expect(model().erAttributes!.k).toBeUndefined();
    expect(model().erEntities!.B).toBeDefined();
    expect(model().erRelationships!.R).toBeDefined();
    expect(participations().map((p) => p.targetId)).toEqual(['B']);
    expect(view().nodes.map((n) => n.id).sort()).toEqual(['vB', 'vR']);
    expect(view().edges.every((e) => !!model().relations[e.relationId])).toBe(true);
  });

  it('deleting a relationship keeps the entities and drops its participations', () => {
    connect('vR', 'vA');
    actions().deleteElementFromModel('vR');
    expect(model().erRelationships!.R).toBeUndefined();
    expect(model().erEntities!.A).toBeDefined();
    expect(participations()).toHaveLength(0);
  });

  it('deleting an attribute removes it from its owner', () => {
    actions().deleteElementFromModel('vk');
    expect(model().erAttributes!.k).toBeUndefined();
    expect(model().erEntities!.A.attributeIds).toEqual([]);
  });

  it('recursive relationship: the same entity twice gives two participations and two lines', () => {
    connect('vR', 'vA');
    connect('vR', 'vA');
    expect(participations()).toHaveLength(2);
    expect(participations().map((p) => p.targetId)).toEqual(['A', 'A']);
    expect(participations().map((p) => p.erParticipation)).toEqual([
      { min: 0, max: null },
      { min: 1, max: 1 },
    ]);
    expect(view().edges).toHaveLength(2);
    actions().deleteElementFromModel('vA');
    expect(participations()).toHaveLength(0);
  });

  it('n-ary relationship: third participant defaults to (0,N); deleting one entity keeps the others', () => {
    connect('vR', 'vA');
    connect('vR', 'vB');
    // a third entity, created through the real store op
    const cId = (standalone ? standaloneModelOps(FILE) : useModelStore.getState()).createErEntity({ name: 'Teacher' });
    useVFSStore.getState().updateFileContent(FILE, {
      ...view(), nodes: [...view().nodes, { id: 'vC', elementId: cId, x: 200, y: 200 }],
    } as never);
    connect('vR', 'vC');
    expect(participations().map((p) => p.erParticipation)).toEqual([
      { min: 0, max: null }, { min: 1, max: 1 }, { min: 0, max: null },
    ]);
    actions().deleteElementFromModel('vB');
    expect(participations().map((p) => p.targetId)).toEqual(['A', cId]);
    expect(view().edges).toHaveLength(2);
  });

  it('a line between a note and an entity is a generic dependency, not a participation', () => {
    useVFSStore.getState().updateFileContent(FILE, {
      ...view(), nodes: [...view().nodes, { id: 'vN', elementId: '', x: 0, y: 300 }],
    } as never);
    connect('vN', 'vA');
    expect(participations()).toHaveLength(0);
    expect(Object.values(model().relations).map((r) => r.kind)).toEqual(['DEPENDENCY']);
  });

  it('undoing "Delete from Model" restores model, attributes, participations, nodes and lines in one step', () => {
    connect('vR', 'vA');
    connect('vR', 'vB');
    actions().deleteElementFromModel('vA');
    expect(model().erEntities!.A).toBeUndefined();
    undoManager.undo(standalone ? FILE : 'global');
    expect(model().erEntities!.A).toBeDefined();
    expect(model().erAttributes!.k).toBeDefined();
    expect(participations()).toHaveLength(2);
    expect(view().nodes.map((n) => n.id)).toContain('vA');
    expect(view().nodes.map((n) => n.id)).toContain('vk');
  });

  it('deleting a UML element with this hook still leaves unrelated ER-free state untouched', () => {
    connect('vR', 'vA');
    const before = view().edges.length;
    actions().deleteElementFromModel('vB'); // entity with no participations
    expect(view().edges).toHaveLength(before);
    expect(participations()).toHaveLength(1);
  });

  it('«Relacionar» entity → entity creates the relationship, its node and both participations in one step', async () => {
    const { useWorkspaceStore } = await import('../../../store/workspace.store');
    useWorkspaceStore.getState().setTabConnectionMode(FILE, 'ER_RELATE');
    const relsBefore = Object.keys(model().erRelationships ?? {}).length;
    connect('vA', 'vB');
    expect(Object.keys(model().erRelationships!)).toHaveLength(relsBefore + 1);
    expect(participations()).toHaveLength(2);
    expect(participations().map((p) => p.targetId).sort()).toEqual(['A', 'B']);
    expect(view().edges).toHaveLength(2);
    undoManager.undo(standalone ? FILE : 'global');
    expect(Object.keys(model().erRelationships!)).toHaveLength(relsBefore);
    expect(participations()).toHaveLength(0);
    useWorkspaceStore.getState().setTabConnectionMode(FILE, 'ER_PARTICIPATION');
  });
});
