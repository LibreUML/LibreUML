/** Turning a relation round: the line is placed again for its new direction, in every diagram that draws it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useEdgeActions } from '../useEdgeActions';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { undoManager } from '../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile, ViewEdge } from '../../../core/domain/vfs/vfs.types';

const model = () =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {},
    relations: { r: { id: 'r', kind: 'INCLUDE', sourceId: 'a', targetId: 'b' } },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const edge = (over: Partial<ViewEdge> = {}): ViewEdge => ({
  id: 'e', relationId: 'r', waypoints: [{ x: 1, y: 1 }, { x: 2, y: 2 }], routingMode: 'straight',
  sourceAnchor: { nx: 1, ny: 0.5 }, targetAnchor: { nx: 0, ny: 0.5 }, ...over,
});

const file = (id: string, standalone: boolean, drawn: ViewEdge) =>
  ({
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'USE_CASE_DIAGRAM',
    isExternal: false, standalone, createdAt: 1, updatedAt: 1,
    content: { diagramId: id, nodes: [], edges: [drawn] },
    ...(standalone ? { localModel: model() } : {}),
  }) as unknown as VFSFile;

const drawn = (id = 'f') => ((useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView).edges[0];

describe.each([['project-backed', false], ['standalone', true]] as const)('reversing a line (%s)', (_label, standalone) => {
  const relation = () =>
    (standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!).relations.r;
  const reverse = () =>
    renderHook(() => useEdgeActions({ activeTabId: 'f', isStandalone: standalone })).result.current.reverseEdgeById('e');
  const load = (nodes: Record<string, VFSFile>) => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', nodes, createdAt: 1, updatedAt: 1,
    });
    useModelStore.setState({ model: model() });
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
