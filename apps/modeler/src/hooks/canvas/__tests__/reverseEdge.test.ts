/** Turning a relation round: the line is placed again for its new direction, in every diagram that draws it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useEdgeActions } from '../useEdgeActions';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { undoManager } from '../../../core/undo/instance';
import type { DiagramView, IRRelation, SemanticModel, VFSFile, ViewEdge } from '../../../core/domain/vfs/vfs.types';

const model = (over: Partial<IRRelation> = {}) =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {},
    relations: { r: { id: 'r', kind: 'INCLUDE', sourceId: 'a', targetId: 'b', ...over } },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const edge = (over: Partial<ViewEdge> = {}): ViewEdge => ({
  id: 'e', relationId: 'r', waypoints: [{ x: 1, y: 1 }, { x: 2, y: 2 }], routingMode: 'straight',
  sourceAnchor: { nx: 1, ny: 0.5 }, targetAnchor: { nx: 0, ny: 0.5 }, ...over,
});

const file = (id: string, standalone: boolean, drawn: ViewEdge, over: Partial<IRRelation> = {}) =>
  ({
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'USE_CASE_DIAGRAM',
    isExternal: false, standalone, createdAt: 1, updatedAt: 1,
    content: { diagramId: id, nodes: [], edges: [drawn] },
    ...(standalone ? { localModel: model(over) } : {}),
  }) as unknown as VFSFile;

const drawn = (id = 'f') => ((useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView).edges[0];

describe.each([['project-backed', false], ['standalone', true]] as const)('reversing a line (%s)', (_label, standalone) => {
  const relation = () =>
    (standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!).relations.r;
  const reverse = () =>
    renderHook(() => useEdgeActions({ activeTabId: 'f', isStandalone: standalone })).result.current.reverseEdgeById('e');
  const load = (nodes: Record<string, VFSFile>, over: Partial<IRRelation> = {}) => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', nodes, createdAt: 1, updatedAt: 1,
    });
    useModelStore.setState({ model: model(over) });
    useWorkspaceStore.setState({ activeTabId: 'f' });
    undoManager.clear();
  };

  beforeEach(() => load({ f: file('f', standalone, edge()) }));

  it('drops the anchors of the old direction and runs the bends the other way', () => {
    reverse();
    expect(relation()).toMatchObject({ sourceId: 'b', targetId: 'a' });
    expect(drawn().sourceAnchor).toBeUndefined();
    expect(drawn().targetAnchor).toBeUndefined();
    expect(drawn().waypoints).toEqual([{ x: 2, y: 2 }, { x: 1, y: 1 }]);
  });

  it('keeps an end placed by hand on its own node', () => {
    load({ f: file('f', standalone, edge({ targetAnchor: { nx: 0.5, ny: 1, pinned: true } })) });
    reverse();
    expect(drawn().sourceAnchor).toEqual({ nx: 0.5, ny: 1, pinned: true });
    expect(drawn().targetAnchor).toBeUndefined();
  });

  it('keeps a locked line on the points it was locked to', () => {
    load({ f: file('f', standalone, edge({ anchorLocked: true, sourceHandle: 'T', targetHandle: 'B' })) });
    reverse();
    expect(drawn()).toMatchObject({
      anchorLocked: true, sourceHandle: 'B', targetHandle: 'T',
      sourceAnchor: { nx: 0, ny: 0.5 }, targetAnchor: { nx: 1, ny: 0.5 },
    });
  });

  const association: Partial<IRRelation> = {
    kind: 'ASSOCIATION',
    sourceEnd: { elementId: 'a', multiplicity: '1', role: 'owner' },
    targetEnd: { elementId: 'b', multiplicity: '0..*', role: 'items', isNavigable: true, aggregation: 'shared' },
  };
  const loadRelation = (over: Partial<IRRelation>, line: Partial<ViewEdge> = {}) =>
    load({ f: file('f', standalone, edge(line), over) }, over);

  it('keeps multiplicity and role with their class, and turns the arrow and the diamond', () => {
    loadRelation(association);
    reverse();
    expect(relation().sourceEnd).toStrictEqual({ elementId: 'b', multiplicity: '0..*', role: 'items' });
    expect(relation().targetEnd).toStrictEqual({
      elementId: 'a', multiplicity: '1', role: 'owner', isNavigable: true, aggregation: 'shared',
    });
    undoManager.undo('f');
    expect(relation()).toMatchObject(association);
  });

  it('moves a number that only one end has along with its class', () => {
    loadRelation({ kind: 'ASSOCIATION', targetEnd: { elementId: 'b', multiplicity: '*' } });
    reverse();
    expect(relation().sourceEnd).toStrictEqual({ elementId: 'b', multiplicity: '*' });
    expect(relation().targetEnd).toStrictEqual({ elementId: 'a' });
  });

  it('turns the labels a line keeps on itself', () => {
    loadRelation({ kind: 'ASSOCIATION' }, { sourceMultiplicity: '1', targetRole: 'items' });
    reverse();
    expect(drawn()).toMatchObject({ targetMultiplicity: '1', sourceRole: 'items' });
    expect(drawn()).not.toHaveProperty('sourceMultiplicity');
    expect(drawn()).not.toHaveProperty('targetRole');
  });

  it('comes back with one undo', () => {
    reverse();
    undoManager.undo('f');
    expect(relation()).toMatchObject({ sourceId: 'a', targetId: 'b' });
    expect(drawn()).toEqual(edge());
  });

  it.skipIf(standalone)('does the same in the other diagrams of the project, and leaves standalone files alone', () => {
    load({ f: file('f', false, edge()), g: file('g', false, edge()), s: file('s', true, edge()) });
    reverse();
    expect(drawn('g').sourceAnchor).toBeUndefined();
    expect(drawn('s')).toEqual(edge());
  });
});
