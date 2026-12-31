/** On a use case diagram a line finds its own best points, unless an end was placed by hand. */
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useVFSCanvasController } from '../useVFSCanvasController';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import type { SemanticModel, VFSFile, ViewEdge } from '../../../../core/domain/vfs/vfs.types';

const drawn = (diagramType: string, edge: Partial<ViewEdge>) => {
  const model = {
    classes: {}, interfaces: {}, enums: {}, packages: {},
    useCases: { a: { id: 'a', name: 'A' }, b: { id: 'b', name: 'B' } },
    relations: { r: { id: 'r', kind: 'EXTEND', sourceId: 'a', targetId: 'b' } },
    updatedAt: 1,
  } as unknown as SemanticModel;
  const file = {
    id: 'f', type: 'FILE', name: 'f', parentId: null, extension: '.luml', diagramType,
    isExternal: false, standalone: false, createdAt: 1, updatedAt: 1,
    content: {
      diagramId: 'f',
      nodes: [{ id: 'va', elementId: 'a', x: 0, y: 0 }, { id: 'vb', elementId: 'b', x: 0, y: 200 }],
      edges: [{ id: 'e', relationId: 'r', waypoints: [], routingMode: 'straight', ...edge }],
    },
  } as unknown as VFSFile;
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', nodes: { f: file }, createdAt: 1, updatedAt: 1,
  });
  useModelStore.setState({ model });
  useWorkspaceStore.setState({ activeTabId: 'f' });
  return renderHook(() => useVFSCanvasController()).result.current.edges[0];
};

const captured = { sourceAnchor: { nx: 1, ny: 0.5 }, targetAnchor: { nx: 0, ny: 0.5 } };

describe('anchors on a use case diagram', () => {
  it('ignores the points taken when the line was drawn', () => {
    const edge = drawn('USE_CASE_DIAGRAM', captured);
    expect(edge.sourceAnchor).toBeUndefined();
    expect(edge.targetAnchor).toBeUndefined();
  });

  it('keeps an end that was placed by hand', () => {
    const edge = drawn('USE_CASE_DIAGRAM', { ...captured, targetAnchor: { nx: 0.5, ny: 1, pinned: true } });
    expect(edge.sourceAnchor).toBeUndefined();
    expect(edge.targetAnchor).toMatchObject({ nx: 0.5, ny: 1 });
  });

  it('leaves other diagrams as they were', () => {
    const edge = drawn('CLASS_DIAGRAM', captured);
    expect(edge.sourceAnchor).toEqual(captured.sourceAnchor);
    expect(edge.targetAnchor).toEqual(captured.targetAnchor);
  });
});
